const crypto = require('crypto');

/**
 * Structured request log with a correlation id. No emoji, no secrets.
 */
function requestLogger(req, res, next) {
  const requestId = req.get('x-request-id') || crypto.randomUUID();
  req.id = requestId;
  res.setHeader('x-request-id', requestId);

  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    console.log(
      JSON.stringify({
        level: res.statusCode >= 500 ? 'error' : 'info',
        requestId,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
        userId: req.user?.user_id ?? null,
      })
    );
  });

  next();
}

module.exports = { requestLogger };
