const healthService = require('../services/healthService');
const { sendSuccess, sendError } = require('../utils/apiResponse');

async function getHealth(_req, res) {
  try {
    const data = await healthService.checkHealth();
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Service is healthy',
      data,
    });
  } catch (err) {
    return sendError(res, {
      statusCode: 503,
      message: 'Service unavailable: database connection failed',
      errors: [{ detail: err.message }],
    });
  }
}

module.exports = {
  getHealth,
};
