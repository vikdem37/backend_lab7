import { readFileSync } from 'node:fs';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { errorHandler, methodNotAllowed, notFound } from './errors.js';
import { itemsRouter } from './items.js';

// app
// Now with middlewares and routes!
// half off for black friday

export function createApp() {
  const app = express();

  // build yams
  const spec = YAML.parse(readFileSync(new URL('../openapi.yml', import.meta.url), 'utf8'));
  const onlyGet = (req, res, next) =>
    req.method === 'GET' || req.method === 'HEAD' ? next() : methodNotAllowed('GET, HEAD')(req, res);
  app.use('/docs', onlyGet, swaggerUi.serve, swaggerUi.setup(spec));

  // items
  app.use(itemsRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}