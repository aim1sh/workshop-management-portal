import { isAppError } from '../shared/errors.js';
import { v4 as uuidv4 } from 'uuid';

export function errorHandler(err, req, res, next) {
  const requestId = req.headers['x-request-id'] || uuidv4();

  // Log error with context
  if (process.env.NODE_ENV !== 'test') {
    console.error(`[ERROR] [${requestId}] ${req.method} ${req.url}:`, err);
  }

  // Handle custom AppError
  if (isAppError(err)) {
    return res.status(err.statusCode).json({
      code: err.code,
      message: err.message,
      fields: err.fields || undefined,
      requestId,
    });
  }

  // Handle PostgreSQL specific errors
  if (err.code === '23505') {
    // Unique violation
    return res.status(409).json({
      code: 'CONFLICT',
      message: 'A record with this unique identifier or value already exists.',
      detail: err.detail,
      requestId,
    });
  }

  if (err.code === '23503') {
    // Foreign key violation
    return res.status(400).json({
      code: 'INVALID_REFERENCE',
      message: 'Referenced entity does not exist.',
      detail: err.detail,
      requestId,
    });
  }

  if (err.code === '22P02') {
    // Invalid UUID / type syntax
    return res.status(400).json({
      code: 'INVALID_SYNTAX',
      message: 'Invalid identifier syntax or data format.',
      requestId,
    });
  }

  // Fallback 500
  const isDev = process.env.NODE_ENV === 'development';
  return res.status(500).json({
    code: 'INTERNAL_SERVER_ERROR',
    message: isDev ? err.message : 'An unexpected server error occurred.',
    requestId,
  });
}
