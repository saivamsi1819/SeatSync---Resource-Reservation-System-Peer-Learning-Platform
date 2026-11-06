const { AppError } = require('../lib/errors');

/**
 * Creates an in-memory sliding-window rate limiter middleware.
 *
 * @param {Object} options
 * @param {number} options.windowMs - Window duration in milliseconds (default: 60,000 = 1 min).
 * @param {number} options.max - Maximum requests allowed per window per IP (default: 60).
 * @param {string} options.message - Error message when rate limit is exceeded.
 * @param {string} options.errorCode - Application error code.
 * @param {boolean} options.skipSuccessfulRequests - Whether to skip counting successful requests (e.g. for failed login limits).
 */
function rateLimit(options = {}) {
  const windowMs = options.windowMs || 60 * 1000;
  const max = options.max || 60;
  const message = options.message || 'Too many requests. Please try again later.';
  const errorCode = options.errorCode || 'RATE_LIMIT_EXCEEDED';

  // Store: Map<ip, Array<timestamp>>
  const hits = new Map();

  // Periodic cleanup every 2 minutes to prevent memory leaks
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [ip, timestamps] of hits.entries()) {
      const valid = timestamps.filter((t) => now - t < windowMs);
      if (valid.length === 0) {
        hits.delete(ip);
      } else {
        hits.set(ip, valid);
      }
    }
  }, 2 * 60 * 1000);

  // Do not block Node from exiting
  if (cleanupTimer.unref) {
    cleanupTimer.unref();
  }

  return function rateLimitMiddleware(req, res, next) {
    // Determine client identifier (respecting trust proxy)
    const ip =
      req.headers['x-forwarded-for']?.split(',')[0].trim() ||
      req.socket.remoteAddress ||
      req.ip ||
      'unknown-client';

    const now = Date.now();
    const timestamps = hits.get(ip) || [];

    // Filter hits within the current sliding window
    const windowHits = timestamps.filter((t) => now - t < windowMs);

    if (windowHits.length >= max) {
      const oldestHit = windowHits[0] || now;
      const resetTime = Math.ceil((oldestHit + windowMs - now) / 1000);
      res.setHeader('RateLimit-Limit', max);
      res.setHeader('RateLimit-Remaining', 0);
      res.setHeader('RateLimit-Reset', Math.max(1, resetTime));
      res.setHeader('Retry-After', Math.max(1, resetTime));
      return next(
        new AppError(429, errorCode, message, {
          retryAfterSeconds: Math.max(1, resetTime),
        })
      );
    }

    // Record the current hit
    windowHits.push(now);
    hits.set(ip, windowHits);

    // Standard IETF / RFC rate limiting headers
    const remaining = Math.max(0, max - windowHits.length);
    const oldestHit = windowHits[0] || now;
    const resetTime = Math.ceil((oldestHit + windowMs - now) / 1000);

    res.setHeader('RateLimit-Limit', max);
    res.setHeader('RateLimit-Remaining', remaining);
    res.setHeader('RateLimit-Reset', Math.max(1, resetTime));

    next();
  };
}

module.exports = { rateLimit };
