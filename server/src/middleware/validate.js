const { BadRequestError } = require('../utils/errors');

function validate(schema, target = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[target]);
    if (!result.success) {
      const formattedErrors = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || target,
        message: issue.message,
      }));
      return next(new BadRequestError('Validation failed', formattedErrors));
    }

    req[target] = result.data;
    return next();
  };
}

module.exports = {
  validate,
};
