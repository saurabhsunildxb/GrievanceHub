const { ForbiddenError, UnauthorizedError } = require('../utils/errors');

const ROLE_TO_LEVEL = {
  LEVEL_1_OFFICER: 'LEVEL_1',
  LEVEL_2_OFFICER: 'LEVEL_2',
  LEVEL_3_OFFICER: 'LEVEL_3',
};

function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required'));
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(req.user.role)) {
      return next(new ForbiddenError('Insufficient role permissions for this resource'));
    }

    return next();
  };
}

function getOfficerLevel(role) {
  return ROLE_TO_LEVEL[role] || null;
}

module.exports = {
  ROLE_TO_LEVEL,
  authorize,
  getOfficerLevel,
};
