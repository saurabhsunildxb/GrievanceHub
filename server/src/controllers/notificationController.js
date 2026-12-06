const notificationService = require('../services/notificationService');
const { sendSuccess } = require('../utils/apiResponse');

async function listNotifications(req, res, next) {
  try {
    const result = await notificationService.listUserNotifications(req.user, req.query);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Notifications retrieved',
      data: {
        notifications: result.items,
        unreadCount: result.unreadCount,
      },
      meta: { pagination: result.pagination },
    });
  } catch (err) {
    return next(err);
  }
}

async function markRead(req, res, next) {
  try {
    const notification = await notificationService.markNotificationRead(req.user, req.params.id);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'Notification marked as read',
      data: { notification },
    });
  } catch (err) {
    return next(err);
  }
}

async function markAllRead(req, res, next) {
  try {
    const result = await notificationService.markAllRead(req.user);
    return sendSuccess(res, {
      statusCode: 200,
      message: 'All notifications marked as read',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listNotifications,
  markRead,
  markAllRead,
};
