import { HttpError } from '../core/errors';

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err && err.name === 'SequelizeValidationError') {
    return res.status(400).json({ error: 'Validation error', details: err.errors?.map(e => e.message) });
  }
  if (err && err.name === 'SequelizeUniqueConstraintError') {
    return res.status(409).json({ error: 'Unique constraint violation', details: err.errors?.map(e => e.message) });
  }
  console.error('[unhandled]', err);
  return res.status(500).json({ error: 'Internal server error' });
}
