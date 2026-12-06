const packageService = require('../services/packageService');
const { sendSuccess } = require('../utils/apiResponse');

async function listPackages(req, res, next) {
  try {
    const packages = await packageService.listActivePackages(req.user);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Active packages retrieved',
      data: { packages },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listPackages,
};
