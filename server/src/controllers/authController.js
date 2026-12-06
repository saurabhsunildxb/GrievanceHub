const authService = require('../services/authService');
const { sendSuccess } = require('../utils/apiResponse');

async function login(req, res, next) {
  try {
    const result = await authService.login(req.body);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Login successful',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await authService.getProfile(req.user.id);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Authenticated user profile',
      data: { user },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  login,
  me,
};
