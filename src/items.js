import path from 'node:path'
import express from 'express';
import multer from 'multer';
import { db } from './db.js';
import { HttpError, methodNotAllowed } from './errors.js';
import { MAX_PHOTO_SIZE, PHOTO_TYPES, detectPhotoType, photoPath, removePhoto, savePhoto } from './photos.js';

const MAX_NAME_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 1000;

const MAX_ID = 2**31 - 1; // risking overflow from postgres otherwise

// validation

function requireBodyType(req, types, description) {
  if (req.is(types) === false) { // false when unexpected body, null when none at all
    throw new HttpError(415, `Тіло запиту має бути ${description}`);
  }
}

function checkFields(body, allowed) {
  for (const field of Object.keys(body)) {
    if (!allowed.includes(field)) {
      throw new HttpError(400, `Поле ${field} не можна передавати: дозволено лише ${allowed.join(', ')}`);
    }
  }
}

function checkName(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new HttpError(400, 'Поле name має бути непорожнім рядком');
  }
  if (value.trim().length > MAX_NAME_LENGTH) {
    throw new HttpError(400, `Поле name має містити до ${MAX_NAME_LENGTH} символів`);
  }
  return value.trim();
}

function checkDescription(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Поле description має бути рядком');
  }
  if (value.trim().length > MAX_DESCRIPTION_LENGTH) {
    throw new HttpError(400, `Поле description має містити до ${MAX_DESCRIPTION_LENGTH} символів`);
  }
  return value.trim();
}

function checkPhoto(data) {
  const type = detectPhotoType(data);
  if (!type) {
    throw new HttpError(415, 'Фото має бути зображенням JPEG, PNG або WebP');
  }
  return type;
}

function parseId(value) {
    if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value) || Number(value) > MAX_ID) {
      throw new HttpError(400, `Ідентифікатор має бути цілим числом від 1 до ${MAX_ID}`);
    }
    return Number(value);
}  

// item
function toItem(row, req) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    photoUrl: row.photo_file ? `${req.protocol}://${req.get('host')}/items/${row.id}/photo` : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function itemNotFound(id) {
    return new HttpError(404, `Річ з ідентифікатором ${id} не знайдено`);
}
  
async function findItem(id) {
    const row = await db.oneOrNone('SELECT * FROM items WHERE id = $1', [id]);
    if (!row) throw itemNotFound(id);
    return row;
}

// multipart/form-data

// verify content
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_SIZE, fields: 10, fieldSize: 10 * 1024 },
});

// parse form with photos
function parseRegistrationForm(req, res, next) {
  upload.single('photo')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return next(new HttpError(413, `Фото завелике: дозволено до ${MAX_PHOTO_SIZE / 1024 / 1024} МБ`));
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return next(new HttpError(400, 'Форма може містити лише один файл  у полі photo'));
    }
    next(new HttpError(400, `Некоректна форма multipart/form-data: ${err.message}`));
  });
}

// operations

// POST /items
async function createItem(req, res) {
  requireBodyType(req, 'multipart/form-data', 'формою multipart/form-data');
  const body = req.body ?? {};
  if (body.photo !== undefined) {
    throw new HttpError(400, 'Фото треба передавати як файл у полі photo');
  }
  checkFields(body, ['name', 'description']);
  const name = checkName(body.name);
  const description = body.description === undefined ? '' : checkDescription(body.description);
  const photoType = req.file ? checkPhoto(req.file.buffer) : null;

  // can't have db pointing to nothin'
  const photoFile = photoType ? await savePhoto(req.file.buffer, photoType) : null;
  let row;
  try {
    row = await db.one(
      'INSERT INTO items (name, description, photo_file, photo_type) VALUES ($1, $2, $3, $4) RETURNING *',
      [name, description, photoFile, photoType],
    );
  } catch (err) {
    if (photoFile) await removePhoto(photoFile);
    throw err;
  }
  res.status(201).location(`/items/${row.id}`).json(toItem(row, req));
}

// GET /items
async function listItems(req, res) {
    const rows = await db.any('SELECT * FROM items ORDER BY id');
    res.json(rows.map((row) => toItem(row, req)));
}

// GET /items/{id}
async function getItem(req, res) {
    const row = await findItem(parseId(req.params.id));
    res.json(toItem(row, req));
}

// GET /items/{id}/photo
async function getPhoto(req, res) {
    const id = parseId(req.params.id);
    const row = await findItem(id);
    if (!row.photo_file) {
      throw new HttpError(404, `У речі ${id} ще немає фото`);
    }
    res.set({
      'Content-Type': row.photo_type,
      'Content-Disposition': `inline; filename="item-${id}${path.extname(row.photo_file)}"`,
      'Cache-Control': 'no-cache', // browser won't be confidently wrong
      'X-Content-Type-Options': 'nosniff', // no vibe-type checking
    });
    res.sendFile(photoPath(row.photo_file), { cacheControl: false });
}

// PATCH /items/{id}
async function updateItem(req, res) {
    const id = parseId(req.params.id);
    requireBodyType(req, 'application/json', 'JSON (Content-Type application/json)');
    const body = req.body;
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new HttpError(400, "Тіло запиту має бути JSON-об'єктом з полями name та/або description");
    }
    checkFields(body, ['name', 'description']);
    if (body.name === undefined && body.description === undefined) {
      throw new HttpError(400, 'Передайте хоча б одне з полів: name, description');
    }
    const name = body.name === undefined ? null : checkName(body.name);
    const description = body.description === undefined ? null : checkDescription(body.description);
  
    // COALESCE keeps the old value unless new value is provided
    const row = await db.oneOrNone(
      `UPDATE items
          SET name = COALESCE($2, name), description = COALESCE($3, description), updated_at = now()
        WHERE id = $1
        RETURNING *`,
      [id, name, description],
    );
    if (!row) throw itemNotFound(id);
    res.json(toItem(row, req));
}

// PUT /items/{id}/photo
async function replacePhoto(req, res) {
    const id = parseId(req.params.id);
    requireBodyType(req, PHOTO_TYPES, 'зображенням: Content-Type image/jpeg, image/png або image/webp');
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new HttpError(400, 'Тіло запиту порожнє: надішліть файл фото');
    }
    const photoType = checkPhoto(req.body);
  
    const photoFile = await savePhoto(req.body, photoType);
    let result;
    try {
      // FOR UPDATE handles row locking
      result = await db.tx(async (t) => {
        const old = await t.oneOrNone('SELECT photo_file FROM items WHERE id = $1 FOR UPDATE', [id]);
        if (!old) return null;
        const row = await t.one(
          'UPDATE items SET photo_file = $2, photo_type = $3, updated_at = now() WHERE id = $1 RETURNING *',
          [id, photoFile, photoType],
        );
        return { row, oldFile: old.photo_file };
      });
    } catch (err) {
      await removePhoto(photoFile);
      throw err;
    }
    if (!result) {
      await removePhoto(photoFile);
      throw itemNotFound(id);
    }
  
    if (result.oldFile) {
      await removePhoto(result.oldFile); // out with the old
      res.status(200);
    } else {
      res.status(201).location(`/items/${id}/photo`); // in with the new
    }
    res.json(toItem(result.row, req));
}

// DELETE /items/{id}
async function deleteItem(req, res) {
    const id = parseId(req.params.id);
    const row = await db.oneOrNone('DELETE FROM items WHERE id = $1 RETURNING photo_file', [id]);
    if (!row) throw itemNotFound(id);
    if (row.photo_file) await removePhoto(row.photo_file);
    res.status(204).end();
}

// POST /search, QUERY /search
async function searchItem(req, res) {
    requireBodyType(req, 'application/x-www-form-urlencoded', 'формою application/x-www-form-urlencoded');
    const body = req.body ?? {};
    checkFields(body, ['id', 'includePhoto']);
    if (body.id === undefined || body.id === '') {
      throw new HttpError(400, "Поле id обов'язкове");
    }
    if (body.includePhoto !== undefined && body.includePhoto !== 'on') {
      throw new HttpError(400, 'Поле includePhoto, якщо його передано, має значення on');
    }
    const item = toItem(await findItem(parseId(body.id)), req);
    if (body.includePhoto === undefined) {
      delete item.photoUrl;
    }
    res.json(item);
}

// each parser is scoped to the operation that needs it
const parseJson = express.json({ limit: '10kb' });
const parsePhoto = express.raw({ type: PHOTO_TYPES, limit: MAX_PHOTO_SIZE });
const parseSearchForm = express.urlencoded({ limit: '10kb' });

export const itemsRouter = express.Router();

itemsRouter.route('/items')
  .post(parseRegistrationForm, createItem)
  .get(listItems)
  .all(methodNotAllowed('GET, HEAD, POST'));

itemsRouter.route('/items/:id')
  .get(getItem)
  .patch(parseJson, updateItem)
  .delete(deleteItem)
  .all(methodNotAllowed('GET, HEAD, PATCH, DELETE'));

itemsRouter.route('/items/:id/photo')
  .get(getPhoto)
  .put(parsePhoto, replacePhoto)
  .all(methodNotAllowed('GET, HEAD, PUT'));

itemsRouter.route('/search')
  .post(parseSearchForm, searchItem)
  .query(parseSearchForm, searchItem)
  .all(methodNotAllowed('POST, QUERY'));
