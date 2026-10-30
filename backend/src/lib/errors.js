/**
 * Application error with a stable machine-readable code.
 * HTTP status is chosen at the boundary; services throw domain errors.
 */
class AppError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    if (details !== undefined) this.details = details;
    Error.captureStackTrace?.(this, AppError);
  }
}

module.exports = { AppError };
