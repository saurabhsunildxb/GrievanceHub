const prisma = require('../config/prisma');
const { NotFoundError } = require('../utils/errors');

async function queueNotification(
  tx,
  { userId, grievanceId = null, title, message, type = 'SYSTEM', recipientEmail = null, dedupeKey = null }
) {
  const notification = await tx.notification.create({
    data: {
      userId,
      grievanceId,
      title,
      message,
      type,
    },
  });

  if (recipientEmail) {
    if (dedupeKey) {
      await tx.notificationOutbox.upsert({
        where: { dedupeKey },
        update: {},
        create: {
          grievanceId,
          recipientEmail,
          subject: title,
          body: message,
          channel: 'EMAIL',
          status: 'PENDING',
          dedupeKey,
        },
      });
    } else {
      await tx.notificationOutbox.create({
        data: {
          grievanceId,
          recipientEmail,
          subject: title,
          body: message,
          channel: 'EMAIL',
          status: 'PENDING',
        },
      });
    }
  }

  return notification;
}

async function processOutboxBatch({
  limit = 25,
  asOfDate = new Date(),
  maxAttempts = 3,
  senderFn = null,
} = {}) {
  const candidates = await prisma.notificationOutbox.findMany({
    where: {
      status: 'PENDING',
      scheduledAt: { lte: asOfDate },
      attempts: { lt: maxAttempts },
    },
    orderBy: { createdAt: 'asc' },
    take: limit,
  });

  let sentCount = 0;
  let failedCount = 0;
  let retriedCount = 0;

  for (const item of candidates) {
    // Atomic claim: only one worker can transition PENDING -> PROCESSING
    const claimed = await prisma.notificationOutbox.updateMany({
      where: { id: item.id, status: 'PENDING' },
      data: { status: 'PROCESSING' },
    });

    if (claimed.count === 0) {
      continue;
    }

    try {
      if (senderFn) {
        await senderFn(item);
      }
      // When no external SMTP provider is configured, in-app notifications are persisted
      // and outbox entries are marked SENT after processing.
      await prisma.notificationOutbox.update({
        where: { id: item.id },
        data: {
          status: 'SENT',
          sentAt: asOfDate,
          attempts: item.attempts + 1,
          lastError: null,
        },
      });
      sentCount += 1;
    } catch (err) {
      const nextAttempts = item.attempts + 1;
      const exhausted = nextAttempts >= maxAttempts;

      await prisma.notificationOutbox.update({
        where: { id: item.id },
        data: {
          status: exhausted ? 'FAILED' : 'PENDING',
          attempts: nextAttempts,
          lastError: err.message || 'Delivery failed',
          scheduledAt: exhausted
            ? item.scheduledAt
            : new Date(asOfDate.getTime() + nextAttempts * 60 * 1000),
        },
      });

      if (exhausted) {
        failedCount += 1;
      } else {
        retriedCount += 1;
      }
    }
  }

  return {
    processed: candidates.length,
    sentCount,
    retriedCount,
    failedCount,
  };
}

async function listUserNotifications(user, { unreadOnly = false, page = 1, limit = 20 } = {}) {
  const where = {
    userId: user.id,
    ...(unreadOnly ? { isRead: false } : {}),
  };

  const skip = (page - 1) * limit;

  const [items, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        grievanceId: true,
        title: true,
        message: true,
        type: true,
        isRead: true,
        readAt: true,
        createdAt: true,
        grievance: {
          select: {
            id: true,
            grievanceNumber: true,
            status: true,
          },
        },
      },
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: user.id, isRead: false } }),
  ]);

  return {
    items,
    unreadCount,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function markNotificationRead(user, notificationId) {
  const updated = await prisma.notification.updateMany({
    where: { id: notificationId, userId: user.id },
    data: { isRead: true, readAt: new Date() },
  });

  if (updated.count === 0) {
    throw new NotFoundError('Notification not found');
  }

  return prisma.notification.findUnique({ where: { id: notificationId } });
}

async function markAllRead(user) {
  const result = await prisma.notification.updateMany({
    where: { userId: user.id, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });

  return { updatedCount: result.count };
}

module.exports = {
  queueNotification,
  processOutboxBatch,
  listUserNotifications,
  markNotificationRead,
  markAllRead,
};
