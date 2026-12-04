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
    console.error(err);
    res.status(500).json({ error: 'Внутрішня помилка сервера' });
  }
  