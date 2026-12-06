const { Prisma } = require('@prisma/client');
const { AppError } = require('../utils/errors');
const { sendError } = require('../utils/apiResponse');
const env = require('../config/env');

function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return sendError(res, {
      statusCode: err.statusCode,
      message: err.message,
      errors: err.errors,
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return sendError(res, {
        statusCode: 409,
        message: 'A record with this unique value already exists',
      });
    }
    if (err.code === 'P2025') {
      return sendError(res, {
        statusCode: 404,
        message: 'Requested record was not found',
      });
    }
  }

  if (env.NODE_ENV !== 'test') {
    console.error('[Unhandled Error]', err);
  }

  return sendError(res, {
    statusCode: 500,
    message: env.NODE_ENV === 'production' ? 'Internal server error' : err.message || 'Internal server error',
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
