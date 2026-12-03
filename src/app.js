import express from 'express';
import { errorHandler, notFound } from './errors.js';

// app
// Now with middlewares and routes!
// half off for black friday

export function createApp() {
  const app = express();

  app.use(notFound); // can't be helped, 404
  app.use(errorHandler)
  return app;
}
