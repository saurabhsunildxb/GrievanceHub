const prisma = require('../config/prisma');
const env = require('../config/env');
const { BadRequestError, ForbiddenError } = require('./errors');

const TEST_CLOCK_KEY = 'TEST_CLOCK_NOW';

function isProduction() {
  return env.NODE_ENV === 'production';
}

async function getEffectiveNow() {
  if (isProduction()) {
    return new Date();
  }

  const setting = await prisma.systemSetting.findUnique({
    where: { key: TEST_CLOCK_KEY },
    select: { value: true },
  });

  if (setting?.value) {
    const parsed = new Date(setting.value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  return new Date();
}

async function getTestClockStatus() {
  const actualNow = new Date();
  if (isProduction()) {
    return {
      actualNow: actualNow.toISOString(),
      effectiveNow: actualNow.toISOString(),
      isSimulated: false,
      disabledInProduction: true,
    };
  }

  const setting = await prisma.systemSetting.findUnique({
    where: { key: TEST_CLOCK_KEY },
    select: { value: true },
  });

  const parsed = setting?.value ? new Date(setting.value) : null;
  const isSimulated = Boolean(parsed && !Number.isNaN(parsed.getTime()));

  return {
    actualNow: actualNow.toISOString(),
    effectiveNow: isSimulated ? parsed.toISOString() : actualNow.toISOString(),
    isSimulated,
    disabledInProduction: false,
  };
}

async function setTestClock(isoString) {
  if (isProduction()) {
    throw new ForbiddenError('Test clock is disabled in production');
  }

  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestError('Invalid ISO date/time for test clock');
  }

  await prisma.systemSetting.upsert({
    where: { key: TEST_CLOCK_KEY },
    update: {
      value: parsed.toISOString(),
      description: 'Development-only simulated effective current time (UTC ISO)',
    },
    create: {
      key: TEST_CLOCK_KEY,
      value: parsed.toISOString(),
      description: 'Development-only simulated effective current time (UTC ISO)',
    },
  });

  // Reset scheduler leases so moving the simulated clock backward never blocks jobs
  await prisma.scheduledJob.updateMany({
    data: { lockedUntil: new Date(0) },
  });

  return getTestClockStatus();
}

async function resetTestClock() {
  if (isProduction()) {
    throw new ForbiddenError('Test clock is disabled in production');
  }

  await prisma.systemSetting.deleteMany({
    where: { key: TEST_CLOCK_KEY },
  });

  await prisma.scheduledJob.updateMany({
    data: { lockedUntil: new Date(0) },
  });

  return getTestClockStatus();
}

module.exports = {
  getEffectiveNow,
  getTestClockStatus,
  setTestClock,
  resetTestClock,
};
