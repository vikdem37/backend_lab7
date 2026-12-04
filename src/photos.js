import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, unlink, writeFile } from 'node:fs/promises';

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_PHOTO_SIZE = 5 * 1024 * 1024; // 5 МБ

const EXTENSIONS = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let photoDir = null;

// preparation
export async function preparePhotoDir(dir) {
  photoDir = path.resolve(dir);
  await mkdir(photoDir, { recursive: true });
  return photoDir;
}

// magical check for magical numbers
export function detectPhotoType(data) {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return 'image/jpeg';
  }
  if (data.length >= 8 && data.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return 'image/png';
  }
  if (data.length >= 12 && data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

// save under a random name
export async function savePhoto(data, type) {
  const file = `${randomUUID()}${EXTENSIONS[type]}`;
  const target = path.join(photoDir, file);
  try {
    await writeFile(target, data);
  } catch (err) {
    await rm(target, { force: true }); // shoot on sight
    throw err;
  }
  return file;
}

export async function removePhoto(file) {
  try {
    await unlink(path.join(photoDir, file));
  } catch (err) {
    if (err.code !== 'ENOENT') { // all we can do is log
      console.error(`Не вдалося видалити файл фото ${file}: ${err.message}`);
    }
  }
}

// resolve path
export function photoPath(file) {
  return path.join(photoDir, file);
}