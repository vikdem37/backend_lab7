import { Command } from 'commander';
import { createApp } from './src/app.js';
import { db, missingDbSettings } from './src/db.js';
import { preparePhotoDir } from './src/photos.js';

// args

const program = new Command();

program
  .name('inventory')
  .description('Сервіс інвентаризації: облік речей з фото')
  .helpOption('--help', 'показати довідку') // -h звільнено для --host
  .requiredOption('-h, --host <address>', 'адреса, на якій працює сервер')
  .requiredOption('-p, --port <number>', 'порт сервера')
  .requiredOption('-d, --photo-dir <path>', 'тека для файлів фото (створюється, якщо її немає)')
  .parse();

const options = program.opts();
const host = options.host;
const port = Number(options.port);

if (!/^\d+$/.test(options.port) || port < 1 || port > 65535) {
  program.error('error: порт має бути цілим числом від 1 до 65535');
}

if (missingDbSettings.length > 0) {
  program.error(`error: не задано змінні оточення ${missingDbSettings.join(', ')} (див. .env.example)`);
}

// app

let photoDir;
try {
  photoDir = await preparePhotoDir(options.photoDir);
} catch (err) {
  console.error(`Не вдалося створити теку для фото ${options.photoDir}: ${err.message}`);
  process.exit(1);
}

try {
  const { version } = await db.one('SELECT version()');
  console.log(`Підключено до бази: ${version}`);
} catch (err) {
  console.error(`База даних поки недоступна: ${err.message}`);
}

createApp().listen(port, host, (err) => {
  if (err) {
    console.error(`Не вдалося запустити сервер на ${host}:${port}: ${err.message}`);
    process.exit(1);
  }
  console.log(`Сервер слухає ${host}:${port}; фото зберігаються в ${photoDir}`);
});
