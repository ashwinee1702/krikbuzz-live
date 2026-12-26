import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

const body = (code, message, details) => ({
  error: { code, message, ...(details === undefined ? {} : { details }) },
});

export const notFoundHandler = (req, res) => {
  res.status(404).json(body('NOT_FOUND', `Route ${req.method} ${req.path} not found`));
};

/**
 * Maps every error to a consistent JSON body. Internal details (stack traces, SQL, Prisma
 * messages, secrets) are logged server-side and never sent to the client.
 */
export const errorHandler = (err, req, res, _next) => {
  const log = req.log ?? logger;

  if (err instanceof ZodError) {
    return res.status(400).json(body('VALIDATION_ERROR', 'Invalid request', err.flatten()));
  }
  if (err instanceof AppError) {
    return res.status(err.status).json(body(err.code, err.message, err.details));
  }
  if (err?.type === 'entity.parse.failed') return res.status(400).json(body('INVALID_JSON', 'Malformed JSON body'));
  if (err?.type === 'entity.too.large') return res.status(413).json(body('PAYLOAD_TOO_LARGE', 'Request body too large'));

  if (err?.expose && err.status >= 400 && err.status < 500) return res.status(err.status).json(body('BAD_REQUEST', 'Invalid request'));

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case 'P2002':
        return res.status(409).json(body('CONFLICT', 'Resource already exists'));
      case 'P2025':
        return res.status(404).json(body('NOT_FOUND', 'Resource not found'));
      case 'P2003':
        return res.status(409).json(body('CONFLICT', 'Related resource conflict'));
      default:
        log.error({ err, prismaCode: err.code }, 'Database error');
        return res.status(500).json(body('DATABASE_ERROR', 'A database error occurred'));
    }
  }
  if (err instanceof Prisma.PrismaClientInitializationError) {
    log.error({ err }, 'Database unavailable');
    return res.status(503).json(body('DATABASE_UNAVAILABLE', 'Service temporarily unavailable'));
  }

  log.error({ err }, 'Unhandled error');
  res.status(500).json(body('INTERNAL_ERROR', 'Something went wrong'));
};
