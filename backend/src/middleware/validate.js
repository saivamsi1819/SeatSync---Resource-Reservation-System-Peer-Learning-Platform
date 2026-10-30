const { AppError } = require('../lib/errors');

function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      return next(new AppError(400, 'VALIDATION_ERROR', 'Please check the submitted fields.', details));
    }

    req.body = result.data;
    next();
  };
}

module.exports = { validateBody };
