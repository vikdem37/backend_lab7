import path from 'node:path'
import express from 'express';
import multer from 'multer';
import { db } from './db.js';
import { HttpError, methodNotAllowed } from './errors.js';
import { MAX_PHOTO_SIZE, detectPhotoType, photoPath, removePhoto, savePhoto } from './photos.js';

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

export const itemsRouter = express.Router();

itemsRouter.route('/items')
  .post(parseRegistrationForm, createItem)
  .get(listItems)
  .all(methodNotAllowed('GET, HEAD, POST'));

itemsRouter.route('/items/:id')
  .get(getItem)
  .all(methodNotAllowed('GET, HEAD'));

itemsRouter.route('/items/:id/photo')
  .get(getPhoto)
  .all(methodNotAllowed('GET, HEAD'));
