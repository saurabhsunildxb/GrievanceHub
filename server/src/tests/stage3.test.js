const request = require('supertest');
const app = require('../app');
const prisma = require('../config/prisma');
const grievanceService = require('../services/grievanceService');
const notificationService = require('../services/notificationService');
const schedulerService = require('../services/schedulerService');

async function loginAs(email) {
  const res = await request(app).post('/api/auth/login').send({
    email,
    password: 'Password123!',
  });
  return res.body.data.token;
}

describe('Stage 3: SLA Escalation, Pause/Resume, Scheduler, Notifications & Admin', () => {
  let contractor1Token;
  let contractor2Token;
  let l1Token;
  let adminToken;
  let nh44PackageId;

  const createdGrievanceIds = [];
  const createdUserIds = [];
  const createdHolidayIds = [];
  const createdPackageIds = [];
  const createdRuleIds = [];

  beforeAll(async () => {
    contractor1Token = await loginAs('contractor1@bharatinfra.in');
    contractor2Token = await loginAs('contractor2@deccanroads.in');
    l1Token = await loginAs('officer.l1@grievancehub.in');
    adminToken = await loginAs('admin@grievancehub.in');

    const pkg = await prisma.package.findUnique({ where: { code: 'PKG-NH44-01' } });
    nh44PackageId = pkg.id;
  });

  afterAll(async () => {
    if (createdGrievanceIds.length > 0) {
      await prisma.notificationOutbox.deleteMany({
        where: { grievanceId: { in: createdGrievanceIds } },
      });
      await prisma.grievance.deleteMany({
        where: { id: { in: createdGrievanceIds } },
      });
    }
    if (createdRuleIds.length > 0) {
      await prisma.routingRule.deleteMany({ where: { id: { in: createdRuleIds } } });
    }
    if (createdPackageIds.length > 0) {
      await prisma.package.deleteMany({ where: { id: { in: createdPackageIds } } });
    }
    if (createdHolidayIds.length > 0) {
      await prisma.holiday.deleteMany({ where: { id: { in: createdHolidayIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  it('escalates L1 -> L2 -> L3, stops at L3, skips closed grievances, and prevents duplicates under concurrent scheduler runs', async () => {
    const createRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'DRAWING_APPROVAL_DELAY',
        subject: 'GAD drawing approval pending for ROB',
        description: 'Structural GAD submission awaiting L1 clearance.',
      });

    const gid = createRes.body.data.grievance.id;
    createdGrievanceIds.push(gid);

    // Move clock past L1 deadline
    const l1Deadline = new Date(createRes.body.data.grievance.currentDeadline);
    const t1 = new Date(l1Deadline.getTime() + 60 * 60 * 1000);

    // Reset scheduler lease so concurrent test runs cleanly
    await prisma.scheduledJob.deleteMany({ where: { jobName: 'SLA_ESCALATION' } });

    // Run two scheduler cycles concurrently
    const [runA, runB] = await Promise.all([
      schedulerService.runSchedulerCycle({ asOfDate: t1, workerId: 'worker-A', leaseMs: 30000 }),
      schedulerService.runSchedulerCycle({ asOfDate: t1, workerId: 'worker-B', leaseMs: 30000 }),
    ]);

    const acquiredCount = [runA.escalation.acquired, runB.escalation.acquired].filter(Boolean).length;
    expect(acquiredCount).toBe(1);

    const afterL2 = await prisma.grievance.findUnique({
      where: { id: gid },
      include: { assignedOfficer: true, history: true },
    });
    expect(afterL2.currentLevel).toBe('LEVEL_2');
    expect(afterL2.status).toBe('ESCALATED');
    expect(afterL2.escalationCount).toBe(1);
    expect(afterL2.assignedOfficer.email).toBe('officer.l2@grievancehub.in');

    // Re-running escalation at same timestamp produces 0 duplicate escalations
    const dupRun = await grievanceService.escalateOverdueGrievances(t1);
    expect(dupRun.escalatedIds).not.toContain(gid);

    // Move clock past L2 deadline -> escalates to L3
    const t2 = new Date(afterL2.currentDeadline.getTime() + 60 * 60 * 1000);
    await grievanceService.escalateOverdueGrievances(t2);

    const afterL3 = await prisma.grievance.findUnique({
      where: { id: gid },
      include: { assignedOfficer: true },
    });
    expect(afterL3.currentLevel).toBe('LEVEL_3');
    expect(afterL3.escalationCount).toBe(2);
    expect(afterL3.assignedOfficer.email).toBe('officer.l3@grievancehub.in');

    // Move clock past L3 deadline -> never escalates beyond L3
    const t3 = new Date(afterL3.currentDeadline.getTime() + 60 * 60 * 1000);
    const beyondL3 = await grievanceService.escalateOverdueGrievances(t3);
    expect(beyondL3.escalatedIds).not.toContain(gid);

    const stillL3 = await prisma.grievance.findUnique({ where: { id: gid } });
    expect(stillL3.currentLevel).toBe('LEVEL_3');

    // Closed grievances are never escalated
    await prisma.grievance.update({
      where: { id: gid },
      data: { status: 'CLOSED', closedAt: t3, currentLevel: 'LEVEL_1' },
    });
    const closedRun = await grievanceService.escalateOverdueGrievances(
      new Date(t3.getTime() + 24 * 60 * 60 * 1000)
    );
    expect(closedRun.escalatedIds).not.toContain(gid);
  });

  it('pauses SLA on info request, excludes paused grievance from escalation, and extends deadline on resume', async () => {
    const createRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'LAND_SITE_HINDRANCE',
        subject: 'Encroachment hindrance at Km 54+200',
        description: 'Right of way blocked by temporary structures.',
      });

    const gid = createRes.body.data.grievance.id;
    createdGrievanceIds.push(gid);

    await request(app)
      .post(`/api/grievances/${gid}/acknowledge`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({});
    await request(app)
      .post(`/api/grievances/${gid}/start-review`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({});

    const contractorUser = await prisma.user.findUnique({
      where: { email: 'contractor1@bharatinfra.in' },
    });
    const officerUser = await prisma.user.findUnique({
      where: { email: 'officer.l1@grievancehub.in' },
    });

    // Controlled Monday 2026-12-07 10:00 IST -> Wednesday 2026-12-09 10:00 IST (2 Indian working days)
    const pauseTime = new Date('2026-12-07T04:30:00.000Z');
    const resumeTime = new Date('2026-12-09T04:30:00.000Z');

    const beforePause = await prisma.grievance.findUnique({ where: { id: gid } });
    const paused = await grievanceService.requestInfo(
      officerUser,
      gid,
      { message: 'Please submit joint site survey sketch.' },
      pauseTime
    );
    expect(paused.status).toBe('AWAITING_CONTRACTOR');
    expect(paused.pauses).toHaveLength(1);
    expect(paused.pauses[0].resumedAt).toBeNull();

    // Paused grievance must NOT escalate even if clock is far past currentDeadline
    const farFuture = new Date(beforePause.currentDeadline.getTime() + 30 * 24 * 60 * 60 * 1000);
    const escWhilePaused = await grievanceService.escalateOverdueGrievances(farFuture);
    expect(escWhilePaused.escalatedIds).not.toContain(gid);

    // Contractor responds -> SLA resumes and extends by 2 working days
    const resumed = await grievanceService.respondToInfo(
      contractorUser,
      gid,
      { message: 'Submitted signed survey sketch.' },
      resumeTime
    );
    expect(resumed.status).toBe('UNDER_REVIEW');
    expect(resumed.pauses[0].resumedAt).toBeTruthy();
    expect(resumed.pauses[0].pausedWorkingDays).toBe(2);
    expect(new Date(resumed.currentDeadline).getTime()).toBeGreaterThan(
      beforePause.currentDeadline.getTime()
    );
  });

  it('delivers outbox notifications with retry handling, deduplication, and contractor privacy', async () => {
    const uniqueKey = `test-dedupe-${Date.now()}`;
    const contractor1 = await prisma.user.findUnique({
      where: { email: 'contractor1@bharatinfra.in' },
    });

    await prisma.$transaction(async (tx) => {
      await notificationService.queueNotification(tx, {
        userId: contractor1.id,
        title: 'Test Outbox Notification',
        message: 'Public status update only',
        type: 'SYSTEM',
        recipientEmail: contractor1.email,
        dedupeKey: uniqueKey,
      });
      // Second call with same dedupeKey must not create duplicate outbox row
      await notificationService.queueNotification(tx, {
        userId: contractor1.id,
        title: 'Test Outbox Notification',
        message: 'Public status update only',
        type: 'SYSTEM',
        recipientEmail: contractor1.email,
        dedupeKey: uniqueKey,
      });
    });

    const outboxRows = await prisma.notificationOutbox.findMany({
      where: { dedupeKey: uniqueKey },
    });
    expect(outboxRows).toHaveLength(1);
    const outboxId = outboxRows[0].id;

    // Simulate temporary failure on first attempt -> stays PENDING with attempts=1
    await notificationService.processOutboxBatch({
      senderFn: async (item) => {
        if (item.id === outboxId) throw new Error('Simulated SMTP timeout');
      },
    });

    const afterFail = await prisma.notificationOutbox.findUnique({ where: { id: outboxId } });
    expect(afterFail.status).toBe('PENDING');
    expect(afterFail.attempts).toBe(1);
    expect(afterFail.lastError).toContain('Simulated SMTP timeout');

    // Retry after backoff -> succeeds -> SENT
    await notificationService.processOutboxBatch({
      asOfDate: new Date(afterFail.scheduledAt.getTime() + 1000),
    });

    const afterRetry = await prisma.notificationOutbox.findUnique({ where: { id: outboxId } });
    expect(afterRetry.status).toBe('SENT');
    expect(afterRetry.attempts).toBe(2);

    // Contractor 2 cannot see Contractor 1's notifications
    const c2Notifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${contractor2Token}`);
    expect(c2Notifs.status).toBe(200);
    expect(
      c2Notifs.body.data.notifications.some((n) => n.title === 'Test Outbox Notification')
    ).toBe(false);

    await prisma.notificationOutbox.delete({ where: { id: outboxId } });
  });

  it('enforces ADMIN authorization and validates users, packages, holidays, and routing rules', async () => {
    // Non-admin denied
    const forbidden = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${contractor1Token}`);
    expect(forbidden.status).toBe(403);

    // Admin lists users without passwordHash
    const usersRes = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(usersRes.status).toBe(200);
    expect(usersRes.body.data.users.every((u) => u.passwordHash === undefined)).toBe(true);

    // Invalid holiday date rejected (400) & valid holiday created (201) & duplicate rejected (409)
    const badHoliday = await request(app)
      .post('/api/admin/holidays')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ date: '2026-02-30', name: 'Impossible Date' });
    expect(badHoliday.status).toBe(400);

    const goodHoliday = await request(app)
      .post('/api/admin/holidays')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ date: '2026-11-10', name: 'Test Regional Holiday' });
    expect(goodHoliday.status).toBe(201);
    createdHolidayIds.push(goodHoliday.body.data.holiday.id);

    const dupHoliday = await request(app)
      .post('/api/admin/holidays')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ date: '2026-11-10', name: 'Duplicate Holiday' });
    expect(dupHoliday.status).toBe(409);

    // Invalid routing rule pointing LEVEL_1 rule to a CONTRACTOR is rejected (400)
    const contractorUser = await prisma.user.findUnique({
      where: { email: 'contractor1@bharatinfra.in' },
    });
    const badRule = await request(app)
      .post('/api/admin/routing-rules')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Bad Contractor Rule',
        level: 'LEVEL_1',
        targetOfficerId: contractorUser.id,
        slaWorkingDays: 3,
      });
    expect(badRule.status).toBe(400);

    // Admin creates package associated with Bharat Infra only
    const bharatCompany = await prisma.company.findUnique({ where: { code: 'BHARAT-INFRA-01' } });
    const pkgRes = await request(app)
      .post('/api/admin/packages')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `PKG-TEST-${Date.now().toString().slice(-4)}`,
        name: 'Test Restricted Package',
        companyIds: [bharatCompany.id],
      });
    expect(pkgRes.status).toBe(201);
    createdPackageIds.push(pkgRes.body.data.package.id);

    // Admin creates user and verifies passwordHash is omitted
    const newUserRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: `test.officer.${Date.now()}@grievancehub.in`,
        password: 'Password123!',
        fullName: 'Test L1 Officer',
        role: 'LEVEL_1_OFFICER',
      });
    expect(newUserRes.status).toBe(201);
    expect(newUserRes.body.data.user.passwordHash).toBeUndefined();
    createdUserIds.push(newUserRes.body.data.user.id);
  });
});
