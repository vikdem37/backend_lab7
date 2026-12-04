export class HttpError extends Error {
    constructor(status, message) {
      super(message);
      this.status = status;
    }
}

// 405 handler
export function methodNotAllowed(allow) {
    return (req, res) => {
      res.set('Allow', allow).status(405).json({ error: `Метод ${req.method} не підтримується; дозволено: ${allow}` });
    };
}
  
// undefined route
export function notFound(req, res) {
    res.status(404).json({ error: `Шлях ${req.path} не існує` });
}
  
// final error handling middleware
export function errorHandler(err, req, res, next) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    // errors from express middlewares
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Тіло запиту не є коректним JSON' });
    }
    if (err.type === 'entity.too.large') {
      const limit = err.limit >= 1024 * 1024 ? `${err.limit / 1024 / 1024} МБ` : `${err.limit / 1024} КБ`;
      return res.status(413).json({ error: `Тіло запиту завелике: дозволено до ${limit}` });
    }
    if (err.type && err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ error: `Некоректне тіло запиту: ${err.message}` });
    }
    
    console.error(err);
    res.status(500).json({ error: 'Внутрішня помилка сервера' });
}
  