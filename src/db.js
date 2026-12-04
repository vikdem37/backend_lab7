import 'dotenv/config';
import pgPromise from 'pg-promise';

const SETTINGS = ['DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];

export const missingDbSettings = SETTINGS.filter((name) => !process.env[name]);

const pgp = pgPromise();

export const db = pgp({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  connectionTimeoutMillis: 3000,
});