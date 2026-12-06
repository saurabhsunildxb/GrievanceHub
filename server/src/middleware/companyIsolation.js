const { ForbiddenError, UnauthorizedError } = require('../utils/errors');
const { getOfficerLevel } = require('./authorize');

/**
 * Enforces company-level isolation for CONTRACTOR users and level-based scope
 * for officer roles. Attaches `req.dataScope` for downstream services/queries.
 */
function enforceCompanyIsolation(req, _res, next) {
  if (!req.user) {
    return next(new UnauthorizedError('Authentication required'));
  }

  const { role, companyId, id: userId } = req.user;

  if (role === 'CONTRACTOR') {
    if (!companyId) {
      return next(new ForbiddenError('Contractor is not associated with a company'));
    }

    const requestedCompanyId =
      req.params.companyId || req.query.companyId || req.body?.companyId;

    if (requestedCompanyId && requestedCompanyId !== companyId) {
      return next(new ForbiddenError('Access denied: cannot access another company\'s data'));
    }

    req.dataScope = { companyId };
    return next();
  }

  const officerLevel = getOfficerLevel(role);
  if (officerLevel) {
    req.dataScope = {
      currentLevel: officerLevel,
      officerId: userId,
    };
    return next();
  }

  // ADMIN has full administrative scope
  req.dataScope = {};
  return next();
}

module.exports = {
  enforceCompanyIsolation,
};
