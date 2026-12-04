import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { errorHandler, methodNotAllowed, notFound } from './errors.js';
import { itemsRouter } from './items.js';

const FORMS_DIR = fileURLToPath(new URL('../public/', import.meta.url));

function sendForm(file) {
  return (req, res) => res.sendFile(file, { root: FORMS_DIR });
}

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

  // form: registration
  app.route('/forms/registration').get(sendForm('registration.html')).all(methodNotAllowed('GET, HEAD'));

  // form: search
  app.route('/forms/search').get(sendForm('search.html')).all(methodNotAllowed('GET, HEAD'));

  // items
  app.use(itemsRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}