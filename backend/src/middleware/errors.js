import { AppError, isBusy } from '../lib/errors.js';

export function unknownRoute(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', 'This address does not exist.'));
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof AppError) {
    const { status, code, message, fields, details } = error;
    return res.status(status).json({ error: { code, message, fields, details } });
  }
  // Bad JSON or a body that is too large, reported by Express itself.
  if (error.expose && error.status >= 400 && error.status < 500) {
    return res
      .status(error.status)
      .json({ error: { code: 'BAD_REQUEST', message: 'The request could not be read.' } });
  }
  if (isBusy(error)) {
    console.error(`[${req.id}] ${req.method} ${req.path} database busy (${error.code})`);
    return res
      .status(503)
      .set('Retry-After', '2')
      .json({
        error: {
          code: 'BUSY',
          message: 'We are very busy right now. Please try again in a moment.',
        },
      });
  }
  // Details go to the server log only. The id lets support match the two.
  console.error(`[${req.id}] ${req.method} ${req.path}`, error);
  res.status(500).json({
    error: {
      code: 'SERVER_ERROR',
      message: 'Something went wrong. Please try again.',
      requestId: req.id,
    },
  });
}
