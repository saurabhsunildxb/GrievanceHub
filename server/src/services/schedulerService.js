const crypto = require('crypto');
const prisma = require('../config/prisma');
const env = require('../config/env');
const grievanceService = require('./grievanceService');
const notificationService = require('./notificationService');
const { getEffectiveNow } = require('../utils/testClock');

const INSTANCE_ID = `worker-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;

let timerHandle = null;

async function ensureJobRow(jobName) {
  await prisma.scheduledJob.createMany({
    data: [{ jobName, lockedUntil: new Date(0) }],
    skipDuplicates: true,
  });
}

async function runWithLease(
  jobName,
  handler,
  { asOfDate = new Date(), workerId = INSTANCE_ID, leaseMs = 55000, cooldownMs = 1000 } = {}
) {
  await ensureJobRow(jobName);

  const leaseUntil = new Date(asOfDate.getTime() + leaseMs);

  const claimed = await prisma.scheduledJob.updateMany({
    where: {
      jobName,
      OR: [
        { lockedUntil: { lte: asOfDate } },
        // Recover automatically if a previous simulated test-clock run left lockedUntil in the future
        { lockedUntil: { gt: leaseUntil } },
      ],
    },
    data: {
      lockedUntil: leaseUntil,
      lockedBy: workerId,
      lastRunAt: asOfDate,
    },
  });

  if (claimed.count === 0) {
    return { jobName, acquired: false, skipped: true };
  }

  try {
    const result = await handler(asOfDate);
    const updatedJob = await prisma.scheduledJob.update({
      where: { jobName },
      data: {
        lockedUntil: new Date(asOfDate.getTime() + cooldownMs),
        lastSuccessAt: asOfDate,
        lastError: null,
        runCount: { increment: 1 },
      },
      select: { runCount: true },
    });
    if (env.NODE_ENV !== 'test') {
      console.info(
        `[Scheduler][Lease] job=${jobName} worker=${workerId} asOf=${asOfDate.toISOString()} runCount=${updatedJob.runCount}`
      );
    }
    return { jobName, acquired: true, skipped: false, runCount: updatedJob.runCount, result };
  } catch (err) {
    await prisma.scheduledJob.update({
      where: { jobName },
      data: {
        lockedUntil: asOfDate,
        lastError: err.message || 'Unknown scheduler error',
      },
    });
    throw err;
  }
}

async function runSchedulerCycle(options = {}) {
  const asOfDate = options.asOfDate || (await getEffectiveNow());
  const workerId = options.workerId || INSTANCE_ID;
  const source = options.source || 'direct';
  const leaseMs = options.leaseMs || env.SCHEDULER_LEASE_MS || 55000;
  const cooldownMs = options.cooldownMs !== undefined ? options.cooldownMs : 1000;

  if (env.NODE_ENV !== 'test') {
    console.info(
      `[Scheduler][Cycle] source=${source} worker=${workerId} asOf=${asOfDate.toISOString()} cooldownMs=${cooldownMs}`
    );
  }

  const acknowledgementCheck = await runWithLease(
    'ACKNOWLEDGEMENT_SLA_CHECK',
    (dt) => grievanceService.checkAcknowledgementSlaBreaches(dt),
    { asOfDate, workerId, leaseMs, cooldownMs }
  );

  const escalation = await runWithLease(
    'SLA_ESCALATION',
    (dt) => grievanceService.escalateOverdueGrievances(dt),
    { asOfDate, workerId, leaseMs, cooldownMs }
  );

  const autoClose = await runWithLease(
    'AUTO_CLOSE_RESOLVED',
    (dt) => grievanceService.autoCloseExpiredResolutions(dt),
    { asOfDate, workerId, leaseMs, cooldownMs }
  );

  const outbox = await runWithLease(
    'NOTIFICATION_OUTBOX',
    (dt) => notificationService.processOutboxBatch({ asOfDate: dt }),
    { asOfDate, workerId, leaseMs, cooldownMs }
  );

  return { acknowledgementCheck, escalation, autoClose, outbox };
}

async function getSchedulerStatus() {
  return prisma.scheduledJob.findMany({
    orderBy: { jobName: 'asc' },
  });
}

function startScheduler() {
  if (env.NODE_ENV === 'test' || env.SCHEDULER_ENABLED === false) {
    return;
  }
  if (timerHandle) {
    return;
  }

  const intervalMs = env.SCHEDULER_INTERVAL_MS || 60000;

  // Run once on startup to catch up on any missed work across restarts
  runSchedulerCycle({ source: 'startup' }).catch((err) => {
    console.error('[Scheduler] Initial cycle failed:', err.message);
  });

  timerHandle = setInterval(() => {
    runSchedulerCycle({ source: 'interval' }).catch((err) => {
      console.error('[Scheduler] Periodic cycle failed:', err.message);
    });
  }, intervalMs);

  if (typeof timerHandle.unref === 'function') {
    timerHandle.unref();
  }
}

function stopScheduler() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
}

module.exports = {
  runWithLease,
  runSchedulerCycle,
  getSchedulerStatus,
  startScheduler,
  stopScheduler,
};
