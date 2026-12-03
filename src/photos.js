import path from 'node:path';
import { mkdir } from 'node:fs/promises';

let photoDir = null;

// preparation
export async function preparePhotoDir(dir) {
  photoDir = path.resolve(dir);
  await mkdir(photoDir, { recursive: true });
  return photoDir;
}
