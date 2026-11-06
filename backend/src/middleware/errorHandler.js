const { AppError } = require('../lib/errors');

function notFound(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', `No route for ${req.method} ${req.originalUrl}.`));
}

/**
 * The only place PostgreSQL and domain errors become HTTP responses.
 * Controllers and services never format error payloads themselves.
 */
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  // Connection-level failures.
  if (err.code === 'ECONNREFUSED' || err.code === '3D000' || err.code === '57P03') {
    console.error(`[error] database unavailable: ${err.message}`);
    return res.status(503).json({
      success: false,
      error: 'DATABASE_UNAVAILABLE',
      message: 'The database is not available. Please try again shortly.',
    });
  }

  // Exclusion constraint (overlap / maintenance): 23P01.
  if (err.code === '23P01') {
    return res.status(409).json({
      success: false,
      error: 'BOOKING_CONFLICT',
      message:
        'The requested slot conflicts with an existing booking or maintenance window. ' +
        'A 15-minute changeover is required between bookings.',
    });
  }

  // Unique violation: 23505.
  if (err.code === '23505') {
    const messages = {
      users_email_unique: 'An account with this email already exists.',
      users_roll_number_unique: 'An account with this roll number already exists.',
      users_single_admin: 'Only one administrator account is allowed.',
      fee_transactions_idempotency_key_key: 'This payment was already submitted.',
      learning_requests_live_unique: 'You already have an active request for this listing.',
      registration_members_roll_unique: 'This roll number is already in the team.',
      session_participants_pkey: 'This learner is already enrolled.',
    };
    return res.status(409).json({
      success: false,
      error: 'DUPLICATE',
      message: messages[err.constraint] || 'This record already exists.',
    });
  }

  // CHECK violation: 23514. Trigger messages are intentionally user-facing.
  if (err.code === '23514') {
    if (err.constraint === 'wallet_balance_nonnegative') {
      return res.status(400).json({
        success: false,
        error: 'INSUFFICIENT_FUNDS',
        message: 'Insufficient wallet balance for this payment.',
      });
    }
    return res.status(400).json({
      success: false,
      error: 'RULE_VIOLATION',
      message: err.message || 'A database rule rejected this change.',
    });
  }

  // Foreign key: 23503.
  if (err.code === '23503') {
    return res.status(400).json({
      success: false,
      error: 'REFERENCE_ERROR',
      message: 'A referenced record does not exist.',
    });
  }

  // NOT NULL: 23502.
  if (err.code === '23502') {
    return res.status(400).json({
      success: false,
      error: 'MISSING_FIELD',
      message: `The field "${err.column}" is required.`,
    });
  }

  // Payload too large (body-parser / image upload limit).
  if (err.type === 'entity.too.large' || err.status === 413) {
    return res.status(413).json({
      success: false,
      error: 'PAYLOAD_TOO_LARGE',
      message: 'The uploaded payload is too large. Images must be 5 MB or smaller.',
    });
  }

  // Serialization failure / deadlock: 40001, 40P01.
  if (err.code === '40001' || err.code === '40P01') {
    return res.status(409).json({
      success: false,
      error: 'CONCURRENCY_CONFLICT',
      message: 'A concurrent request conflicted with yours. Please retry.',
    });
  }

  console.error('[error]', {
    requestId: req.id,
    name: err.name,
    message: err.message,
    code: err.code,
    stack: process.env.NODE_ENV === 'production' ? undefined : err.stack,
  });

  return res.status(500).json({
    success: false,
    error: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred.',
  });
}

module.exports = { errorHandler, notFound };
