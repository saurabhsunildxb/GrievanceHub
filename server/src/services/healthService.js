const prisma = require('../config/prisma');
const { IST_TIMEZONE, formatIST } = require('../utils/istTime');

async function checkHealth() {
  await prisma.$queryRaw`SELECT 1`;
  const now = new Date();
  return {
    status: 'ok',
    database: 'connected',
    timezone: IST_TIMEZONE,
    timestamp: now.toISOString(),
    timestampIST: formatIST(now),
  };
}

module.exports = {
  checkHealth,
};
