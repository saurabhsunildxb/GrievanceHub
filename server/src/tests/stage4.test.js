const request = require('supertest');
const app = require('../app');
const prisma = require('../config/prisma');
const grievanceService = require('../services/grievanceService');
const schedulerService = require('../services/schedulerService');
const { isIndianWorkingDay, toISTParts } = require('../utils/istTime');

async function loginAs(email) {
  const res = await request(app).post('/api/auth/login').send({
    email,
    password: 'Password123!',
  });
  return res.body.data.token;
}

describe('Stage 4: Alignment, Acknowledgement SLA, Duplicates, Analytics, Test Clock & Privacy', () => {
  let contractor1Token;
  let contractor2Token;
  let l1Token;
  let adminToken;
  let nh44PackageId;

  const createdGrievanceIds = [];
  const createdHolidayIds = [];

  beforeAll(async () => {
    contractor1Token = await loginAs('contractor1@bharatinfra.in');
    contractor2Token = await loginAs('contractor2@deccanroads.in');
    l1Token = await loginAs('officer.l1@grievancehub.in');
    adminToken = await loginAs('admin@grievancehub.in');

    const pkg = await prisma.package.findUnique({ where: { code: 'PKG-NH44-01' } });
    nh44PackageId = pkg.id;
  });

  afterEach(async () => {
    await request(app)
      .post('/api/admin/test-clock/reset')
      .set('Authorization', `Bearer ${adminToken}`);
  });

  afterAll(async () => {
    await prisma.systemSetting.deleteMany({ where: { key: 'TEST_CLOCK_NOW' } });
    await prisma.scheduledJob.deleteMany({});
    if (createdGrievanceIds.length > 0) {
      await prisma.notificationOutbox.deleteMany({
        where: { grievanceId: { in: createdGrievanceIds } },
      });
      await prisma.grievance.deleteMany({
        where: { id: { in: createdGrievanceIds } },
      });
    }
    if (createdHolidayIds.length > 0) {
      await prisma.holiday.deleteMany({
        where: { id: { in: createdHolidayIds } },
      });
    }
    await prisma.$disconnect();
  });

  it('supports admin test clock advancing and resetting, and blocks non-admins', async () => {
    const forbidden = await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({ effectiveNow: '2031-05-02T11:30:00.000Z' });
    expect(forbidden.statusCode).toBe(403);

    const setRes = await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2031-05-02T11:30:00.000Z' });
    expect(setRes.statusCode).toBe(200);
    expect(setRes.body.data.isSimulated).toBe(true);
    expect(setRes.body.data.effectiveNow).toBe('2031-05-02T11:30:00.000Z');

    const statusRes = await request(app)
      .get('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statusRes.statusCode).toBe(200);
    expect(statusRes.body.data.isSimulated).toBe(true);

    const resetRes = await request(app)
      .post('/api/admin/test-clock/reset')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(resetRes.statusCode).toBe(200);
    expect(resetRes.body.data.isSimulated).toBe(false);
  });

  it('enforces Friday 17:00 with Monday holiday, post-18:00 IST cutoff, and 2nd/4th Saturday rules', async () => {
    const holidayRes = await request(app)
      .post('/api/admin/holidays')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        date: '2031-05-05',
        name: 'Test Monday Holiday 2031',
        description: 'Deterministic SLA test holiday',
      });
    expect(holidayRes.statusCode).toBe(201);
    createdHolidayIds.push(holidayRes.body.data.holiday.id);

    // 1. Friday 17:00 IST (2031-05-02 17:00 IST) -> before 18:00 cutoff
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2031-05-02T17:00:00+05:30' });

    const fri17Res = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'Friday 17:00 IST submission SLA check',
        description: 'Testing Friday 17:00 IST submission with Monday holiday.',
      });
    expect(fri17Res.statusCode).toBe(201);
    const g1 = fri17Res.body.data.grievance;
    createdGrievanceIds.push(g1.id);

    // 2031-05-03 (1st Sat = working), 05-04 (Sun), 05-05 (Mon holiday), 05-06 (Tue = 2nd working day)
    const ack1 = toISTParts(new Date(g1.acknowledgementDeadline));
    expect(ack1.isoDate).toBe('2031-05-06');
    expect(ack1.hours).toBe(17);

    // 7 working days: 05-03 (1), 05-06 (2), 05-07 (3), 05-08 (4), 05-09 (5), [05-10 2nd Sat skip, 05-11 Sun skip], 05-12 (6), 05-13 (7)
    const res1 = toISTParts(new Date(g1.originalDeadline));
    expect(res1.isoDate).toBe('2031-05-13');
    expect(res1.hours).toBe(17);

    // 2. Friday 18:30 IST (2031-05-02 18:30 IST) -> after 18:00 cutoff -> starts 2031-05-03 09:00 IST
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2031-05-02T18:30:00+05:30' });

    const fri1830Res = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'Friday 18:30 IST post-cutoff submission',
        description: 'Testing post-18:00 IST cutoff advancing to next working day 09:00 IST.',
      });
    expect(fri1830Res.statusCode).toBe(201);
    const g2 = fri1830Res.body.data.grievance;
    createdGrievanceIds.push(g2.id);

    // Effective start 2031-05-03 09:00 IST -> +2 working days (skip 05-04 Sun, 05-05 Mon holiday) -> 2031-05-07 09:00 IST
    const ack2 = toISTParts(new Date(g2.acknowledgementDeadline));
    expect(ack2.isoDate).toBe('2031-05-07');
    expect(ack2.hours).toBe(9);

    // 3. 2nd Saturday (2031-05-10) and 4th Saturday (2031-05-24) -> non-working -> start Monday 09:00 IST
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2031-05-10T10:00:00+05:30' });

    const sat2Res = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'OTHER',
        subject: 'Second Saturday submission SLA check',
        description: 'Testing 2nd Saturday non-working day rule.',
      });
    expect(sat2Res.statusCode).toBe(201);
    const g3 = sat2Res.body.data.grievance;
    createdGrievanceIds.push(g3.id);
    // Starts Mon 2031-05-12 09:00 IST -> +2 working days -> Wed 2031-05-14 09:00 IST
    expect(toISTParts(new Date(g3.acknowledgementDeadline)).isoDate).toBe('2031-05-14');

    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2031-05-24T10:00:00+05:30' });

    const sat4Res = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'OTHER',
        subject: 'Fourth Saturday submission SLA check',
        description: 'Testing 4th Saturday non-working day rule.',
      });
    expect(sat4Res.statusCode).toBe(201);
    const g4 = sat4Res.body.data.grievance;
    createdGrievanceIds.push(g4.id);
    // Starts Mon 2031-05-26 09:00 IST -> +2 working days -> Wed 2031-05-28 09:00 IST
    expect(toISTParts(new Date(g4.acknowledgementDeadline)).isoDate).toBe('2031-05-28');
  });

  it('monitors acknowledgement SLA via scheduler without bypassing normal lifecycle', async () => {
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2031-06-02T10:00:00+05:30' });

    const createRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'RFI_INSPECTION_DELAY',
        subject: 'Acknowledgement SLA monitoring test grievance',
        description: 'Testing missed 2-working-day acknowledgement SLA detection.',
      });
    expect(createRes.statusCode).toBe(201);
    const gid = createRes.body.data.grievance.id;
    createdGrievanceIds.push(gid);

    const ackDeadline = new Date(createRes.body.data.grievance.acknowledgementDeadline);
    const afterAckTime = new Date(ackDeadline.getTime() + 60 * 60 * 1000);

    await prisma.scheduledJob.deleteMany({
      where: { jobName: { in: ['ACKNOWLEDGEMENT_SLA_CHECK', 'SLA_ESCALATION'] } },
    });

    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: afterAckTime.toISOString() });

    const cycle1 = await schedulerService.runSchedulerCycle({ asOfDate: afterAckTime, cooldownMs: 0 });
    expect(cycle1.acknowledgementCheck.result.breachedIds).toContain(gid);

    // Re-run should not duplicate the acknowledgement breach history entry
    const cycle2 = await grievanceService.checkAcknowledgementSlaBreaches(afterAckTime);
    expect(cycle2.breachedIds).not.toContain(gid);

    const afterCheck = await prisma.grievance.findUnique({
      where: { id: gid },
      include: { history: { orderBy: { createdAt: 'asc' } } },
    });
    expect(afterCheck.status).toBe('SUBMITTED');
    const ackBreachEntries = afterCheck.history.filter(
      (h) => h.action === 'BREACHED' && h.fromStatus === 'SUBMITTED'
    );
    expect(ackBreachEntries).toHaveLength(1);

    // Normal lifecycle is preserved: officer can still acknowledge -> start-review -> resolve
    const ackRes = await request(app)
      .post(`/api/grievances/${gid}/acknowledge`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({ comment: 'Acknowledged after SLA warning' });
    expect(ackRes.statusCode).toBe(200);
    expect(ackRes.body.data.grievance.status).toBe('ACKNOWLEDGED');
  });

  it('transitions to BREACHED after Level 3 deadline expires and stops further escalation', async () => {
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2031-07-01T10:00:00+05:30' });

    const createRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'UTILITY_SHIFTING',
        subject: 'Level 3 breach transition test',
        description: 'Will escalate L1 -> L2 -> L3 -> BREACHED.',
      });
    const gid = createRes.body.data.grievance.id;
    createdGrievanceIds.push(gid);

    // L1 -> L2
    const t1 = new Date(new Date(createRes.body.data.grievance.currentDeadline).getTime() + 60 * 60 * 1000);
    await grievanceService.escalateOverdueGrievances(t1);

    // L2 -> L3
    const gL2 = await prisma.grievance.findUnique({ where: { id: gid } });
    const t2 = new Date(gL2.currentDeadline.getTime() + 60 * 60 * 1000);
    await grievanceService.escalateOverdueGrievances(t2);

    // L3 -> BREACHED
    const gL3 = await prisma.grievance.findUnique({ where: { id: gid } });
    const t3 = new Date(gL3.currentDeadline.getTime() + 60 * 60 * 1000);
    const breachRun = await grievanceService.escalateOverdueGrievances(t3);
    expect(breachRun.breachedIds).toContain(gid);

    const breached = await prisma.grievance.findUnique({ where: { id: gid } });
    expect(breached.status).toBe('BREACHED');
    expect(breached.currentLevel).toBe('LEVEL_3');

    // No further escalation or duplicate breach after BREACHED
    const t4 = new Date(t3.getTime() + 5 * 24 * 60 * 60 * 1000);
    const afterBreach = await grievanceService.escalateOverdueGrievances(t4);
    expect(afterBreach.escalatedIds).not.toContain(gid);
    expect(afterBreach.breachedIds).not.toContain(gid);
  });

  it('detects duplicates within 30 days, avoids unrelated matches, and enforces company isolation on linking', async () => {
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2031-08-01T10:00:00+05:30' });

    const baseRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'RA Bill 22 payment delay at Km 18 culvert',
        description: 'Base grievance for duplicate and linking tests.',
      });
    expect(baseRes.statusCode).toBe(201);
    const baseId = baseRes.body.data.grievance.id;
    createdGrievanceIds.push(baseId);

    // Similar subject, same company/package/category within 30 days -> match
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2031-08-10T10:00:00+05:30' });

    const dupRes = await request(app)
      .post('/api/grievances/check-duplicates')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'RA Bill 22 payment delay at Km 18',
      });
    expect(dupRes.statusCode).toBe(200);
    expect(dupRes.body.data.duplicates.some((d) => d.id === baseId)).toBe(true);

    // Unrelated subject or different category -> no match
    const unrelatedRes = await request(app)
      .post('/api/grievances/check-duplicates')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'Bitumen batching plant calibration certificate',
      });
    expect(unrelatedRes.statusCode).toBe(200);
    expect(unrelatedRes.body.data.duplicates.some((d) => d.id === baseId)).toBe(false);

    // Link earlier grievance in same company
    const linkedRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'Follow-up on RA Bill 22 payment delay',
        description: 'Linking to earlier grievance in same company.',
        linkedGrievanceId: baseId,
      });
    expect(linkedRes.statusCode).toBe(201);
    expect(linkedRes.body.data.grievance.linkedGrievanceId).toBe(baseId);
    createdGrievanceIds.push(linkedRes.body.data.grievance.id);

    // Contractor2 cannot link to or access Contractor1's grievance
    const crossLinkRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor2Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'Cross-company link attempt',
        description: 'Should fail because baseId belongs to contractor1 company.',
        linkedGrievanceId: baseId,
      });
    expect(crossLinkRes.statusCode).toBe(400);

    const crossGetRes = await request(app)
      .get(`/api/grievances/${baseId}`)
      .set('Authorization', `Bearer ${contractor2Token}`);
    expect(crossGetRes.statusCode).toBe(403);
  });

  it('computes dashboard analytics (ageing buckets, breach rate, average resolution days) and protects internal attachments', async () => {
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2031-09-01T10:00:00+05:30' });

    const gRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'EXTENSION_OF_TIME',
        subject: 'Analytics and internal attachment privacy test',
        description: 'Testing analytics buckets and internal note attachment privacy.',
      });
    const gid = gRes.body.data.grievance.id;
    createdGrievanceIds.push(gid);

    // Officer adds internal note with attachment
    const noteRes = await request(app)
      .post(`/api/grievances/${gid}/internal-notes`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({
        note: 'Internal audit memo attached',
        attachments: [{ name: 'audit-memo.pdf', url: 'https://internal.example.local/audit-memo.pdf' }],
      });
    expect(noteRes.statusCode).toBe(201);
    expect(noteRes.body.data.internalNote.attachments).toHaveLength(1);

    // Contractor cannot access internal notes or internal attachments
    const contractorNotesGet = await request(app)
      .get(`/api/grievances/${gid}/internal-notes`)
      .set('Authorization', `Bearer ${contractor1Token}`);
    expect(contractorNotesGet.statusCode).toBe(403);

    const contractorDetailGet = await request(app)
      .get(`/api/grievances/${gid}`)
      .set('Authorization', `Bearer ${contractor1Token}`);
    expect(contractorDetailGet.statusCode).toBe(200);
    expect(contractorDetailGet.body.data.grievance.internalNotes).toBeUndefined();

    // Advance clock by ~20 calendar days and verify analytics endpoint
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2031-09-22T10:00:00+05:30' });

    const analyticsRes = await request(app)
      .get('/api/grievances/analytics')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(analyticsRes.statusCode).toBe(200);
    const { analytics } = analyticsRes.body.data;
    expect(analytics.summary.totalGrievances).toBeGreaterThanOrEqual(1);
    expect(analytics.openByLevel).toHaveProperty('LEVEL_1');
    expect(analytics.ageingBuckets).toHaveProperty('0_7');
    expect(analytics.ageingBuckets).toHaveProperty('8_15');
    expect(analytics.ageingBuckets).toHaveProperty('16_30');
    expect(analytics.ageingBuckets).toHaveProperty('OVER_30');
    expect(typeof analytics.summary.averageResolutionWorkingDays).toBe('number');
    expect(Array.isArray(analytics.breachRateByOfficer)).toBe(true);
  });

  it('escalates an overdue SUBMITTED L1 grievance to L2 via manual scheduler run even after a stale future-clock lease', async () => {
    // Submit grievance on Sun 6 Dec 2026 12:07 IST -> effective start Mon 7 Dec 09:00 IST -> L1 deadline Wed 16 Dec 09:00 IST
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2026-12-06T12:07:00+05:30' });

    const createRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'Manual SLA escalation regression test',
        description: 'Submitted 6 Dec 2026 12:07 IST; should escalate when clock is 18 Dec 2026 10:00 IST.',
      });
    expect(createRes.statusCode).toBe(201);
    const gid = createRes.body.data.grievance.id;
    createdGrievanceIds.push(gid);
    expect(createRes.body.data.grievance.status).toBe('SUBMITTED');
    expect(createRes.body.data.grievance.currentLevel).toBe('LEVEL_1');
    expect(toISTParts(new Date(createRes.body.data.grievance.currentDeadline)).isoDate).toBe('2026-12-16');

    // Simulate stale future-dated ScheduledJob lease left from an earlier 2031 run
    await prisma.scheduledJob.upsert({
      where: { jobName: 'SLA_ESCALATION' },
      update: { lockedUntil: new Date('2031-06-04T05:30:00.000Z') },
      create: { jobName: 'SLA_ESCALATION', lockedUntil: new Date('2031-06-04T05:30:00.000Z') },
    });

    // Advance test clock to 18 Dec 2026 10:00 AM IST
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2026-12-18T10:00:00+05:30' });

    // Trigger manual "Run Cycle Now" endpoint
    const run1 = await request(app)
      .post('/api/admin/scheduler/run')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(run1.statusCode).toBe(200);
    expect(run1.body.data.escalation.acquired).toBe(true);
    expect(run1.body.data.escalation.result.escalatedIds).toContain(gid);

    const afterRun1 = await prisma.grievance.findUnique({
      where: { id: gid },
      include: {
        assignedOfficer: { select: { email: true, role: true } },
        history: { orderBy: { createdAt: 'asc' } },
        notifications: true,
        outboxItems: true,
      },
    });

    expect(afterRun1.currentLevel).toBe('LEVEL_2');
    expect(afterRun1.status).toBe('ESCALATED');
    expect(afterRun1.escalationCount).toBe(1);
    expect(afterRun1.assignedOfficer.email).toBe('officer.l2@grievancehub.in');
    // +5 working days from Fri 18 Dec 10:00 IST (skipping 19 Dec 3rd Sat? No: 19=Sat(3rd), 20=Sun, 21=Mon, 22=Tue, 23=Wed, 24=Thu) -> 24 Dec 2026
    expect(toISTParts(afterRun1.currentDeadline).isoDate).toBe('2026-12-24');

    const escalatedHistory = afterRun1.history.filter((h) => h.action === 'ESCALATED');
    expect(escalatedHistory).toHaveLength(1);
    const escalatedOutbox = afterRun1.outboxItems.filter((o) =>
      String(o.dedupeKey || '').startsWith(`escalate:${gid}:LEVEL_2:`)
    );
    expect(escalatedOutbox).toHaveLength(2); // L2 officer + contractor

    // Second manual run must NOT duplicate escalation or history/notifications
    const run2 = await request(app)
      .post('/api/admin/scheduler/run')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(run2.statusCode).toBe(200);
    expect(run2.body.data.escalation.acquired).toBe(true);
    expect(run2.body.data.escalation.result.escalatedIds).not.toContain(gid);

    const afterRun2 = await prisma.grievance.findUnique({
      where: { id: gid },
      include: { history: true, outboxItems: true },
    });
    expect(afterRun2.escalationCount).toBe(1);
    expect(afterRun2.history.filter((h) => h.action === 'ESCALATED')).toHaveLength(1);
    expect(
      afterRun2.outboxItems.filter((o) =>
        String(o.dedupeKey || '').startsWith(`escalate:${gid}:LEVEL_2:`)
      )
    ).toHaveLength(2);
  });

  it('does not trigger scheduler on setTestClock and advances L1 -> L2 -> L3 -> BREACHED strictly one stage per overdue deadline', async () => {
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2026-12-06T12:07:00+05:30' });

    const createRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'Single-cycle non-cascading SLA escalation test',
        description: 'Ensures one cycle at 18 Dec 22:00 IST escalates only L1 -> L2.',
      });
    expect(createRes.statusCode).toBe(201);
    const gid = createRes.body.data.grievance.id;
    createdGrievanceIds.push(gid);

    await prisma.scheduledJob.deleteMany({});

    // Setting test clock to 18 Dec 2026 10:00 PM IST must NOT execute scheduler jobs
    const setClockRes = await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2026-12-18T22:00:00+05:30' });
    expect(setClockRes.statusCode).toBe(200);

    const jobsBeforeRun = await prisma.scheduledJob.findMany();
    expect(jobsBeforeRun).toHaveLength(0);
    const beforeRunGrievance = await prisma.grievance.findUnique({ where: { id: gid } });
    expect(beforeRunGrievance.status).toBe('SUBMITTED');
    expect(beforeRunGrievance.currentLevel).toBe('LEVEL_1');

    // Run 1 cycle at 18 Dec 2026 10:00 PM IST -> exactly one L1 -> L2 escalation
    const run1 = await request(app)
      .post('/api/admin/scheduler/run')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(run1.statusCode).toBe(200);
    expect(run1.body.data.escalation.result.escalatedIds).toContain(gid);

    const afterL2 = await prisma.grievance.findUnique({
      where: { id: gid },
      include: {
        assignedOfficer: { select: { email: true } },
        history: { orderBy: { createdAt: 'asc' } },
      },
    });
    expect(afterL2.currentLevel).toBe('LEVEL_2');
    expect(afterL2.status).toBe('ESCALATED');
    expect(afterL2.status).not.toBe('BREACHED');
    expect(afterL2.escalationCount).toBe(1);
    expect(afterL2.assignedOfficer.email).toBe('officer.l2@grievancehub.in');
    expect(afterL2.history.filter((h) => h.toLevel === 'LEVEL_3')).toHaveLength(0);

    // Run again at the exact same timestamp -> no duplicate escalation and no further level advancement
    const run2 = await request(app)
      .post('/api/admin/scheduler/run')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(run2.statusCode).toBe(200);
    expect(run2.body.data.escalation.result.escalatedIds).not.toContain(gid);

    const stillL2 = await prisma.grievance.findUnique({
      where: { id: gid },
      include: { history: true },
    });
    expect(stillL2.currentLevel).toBe('LEVEL_2');
    expect(stillL2.escalationCount).toBe(1);
    expect(stillL2.history.filter((h) => h.action === 'ESCALATED')).toHaveLength(1);

    // Advance clock beyond L2 deadline -> exactly one L2 -> L3 escalation
    const pastL2 = new Date(afterL2.currentDeadline.getTime() + 60 * 60 * 1000);
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: pastL2.toISOString() });

    const run3 = await request(app)
      .post('/api/admin/scheduler/run')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(run3.statusCode).toBe(200);
    expect(run3.body.data.escalation.result.escalatedIds).toContain(gid);

    const afterL3 = await prisma.grievance.findUnique({
      where: { id: gid },
      include: {
        assignedOfficer: { select: { email: true } },
        history: true,
      },
    });
    expect(afterL3.currentLevel).toBe('LEVEL_3');
    expect(afterL3.status).toBe('ESCALATED');
    expect(afterL3.escalationCount).toBe(2);
    expect(afterL3.assignedOfficer.email).toBe('officer.l3@grievancehub.in');
    expect(afterL3.history.filter((h) => h.toLevel === 'LEVEL_3' && h.action === 'ESCALATED')).toHaveLength(1);

    // Advance clock beyond L3 deadline -> BREACHED exactly once
    const pastL3 = new Date(afterL3.currentDeadline.getTime() + 60 * 60 * 1000);
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: pastL3.toISOString() });

    const run4 = await request(app)
      .post('/api/admin/scheduler/run')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(run4.statusCode).toBe(200);
    expect(run4.body.data.escalation.result.breachedIds).toContain(gid);

    const afterBreach = await prisma.grievance.findUnique({
      where: { id: gid },
      include: { history: true },
    });
    expect(afterBreach.status).toBe('BREACHED');
    expect(
      afterBreach.history.filter((h) => h.action === 'BREACHED' && h.toStatus === 'BREACHED')
    ).toHaveLength(1);
  });

  it('excludes seeded Monday 26 January 2026 (Republic Day) from working-day SLA calculations', async () => {
    const republicDay = await prisma.holiday.findUnique({
      where: { date: new Date('2026-01-26T00:00:00.000Z') },
    });
    expect(republicDay).not.toBeNull();
    expect(republicDay.name).toBe('Republic Day');

    // Submit on Fri 23 Jan 2026 17:00 IST (before 18:00 cutoff).
    // 24 Jan = 4th Sat (skip), 25 Jan = Sun (skip), 26 Jan = Mon Republic Day (skip).
    // Day 1 = Tue 27 Jan, Day 2 = Wed 28 Jan (L1 ack), Day 3 = Thu 29 Jan, Day 4 = Fri 30 Jan,
    // Day 5 = Sat 31 Jan (5th Sat, working), 1 Feb = Sun (skip), Day 6 = Mon 2 Feb, Day 7 = Tue 3 Feb (L1 res).
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2026-01-23T17:00:00+05:30' });

    const createRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'Republic Day 2026 holiday exclusion SLA test',
        description: 'Verifies Monday 26 January 2026 is excluded from working-day SLA calculations.',
      });
    expect(createRes.statusCode).toBe(201);

    const grievance = createRes.body.data.grievance;
    createdGrievanceIds.push(grievance.id);

    const ackParts = toISTParts(new Date(grievance.acknowledgementDeadline));
    const resParts = toISTParts(new Date(grievance.originalDeadline));

    expect(ackParts.isoDate).toBe('2026-01-28');
    expect(ackParts.hours).toBe(17);
    expect(resParts.isoDate).toBe('2026-02-03');
    expect(resParts.hours).toBe(17);
  });

  it('advances Friday 23 January 2026 18:01 IST submission past 4th Saturday, Sunday, and Republic Day to Tuesday 27 January 2026 09:00 IST', async () => {
    // 23 Jan 2026 18:01 IST (after 18:00 cutoff):
    // 24 Jan = 4th Sat (skip), 25 Jan = Sun (skip), 26 Jan = Republic Day (skip) -> effective start Tue 27 Jan 09:00 IST.
    // Ack (2 working days): 28 Jan (1), 29 Jan (2) -> Thu 29 Jan 2026 09:00 IST.
    // Res (7 working days): 28 Jan (1), 29 Jan (2), 30 Jan (3), 31 Jan 5th Sat (4), [1 Feb Sun skip], 2 Feb (5), 3 Feb (6), 4 Feb (7) -> Wed 4 Feb 2026 09:00 IST.
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2026-01-23T18:01:00+05:30' });

    const createRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'Friday 18:01 IST post-cutoff with Republic Day test',
        description: 'Verifies post-18:00 IST cutoff rolls to 27 Jan 2026 09:00 IST.',
      });
    expect(createRes.statusCode).toBe(201);

    const grievance = createRes.body.data.grievance;
    createdGrievanceIds.push(grievance.id);

    const ackParts = toISTParts(new Date(grievance.acknowledgementDeadline));
    const resParts = toISTParts(new Date(grievance.originalDeadline));

    expect(ackParts.isoDate).toBe('2026-01-29');
    expect(ackParts.hours).toBe(9);
    expect(ackParts.minutes).toBe(0);
    expect(resParts.isoDate).toBe('2026-02-04');
    expect(resParts.hours).toBe(9);
    expect(resParts.minutes).toBe(0);
  });

  it('excludes 2nd Saturday and counts 1st, 3rd, and 5th Saturdays as working days (Feb 2026)', async () => {
    expect(isIndianWorkingDay(new Date('2026-02-07T11:00:00+05:30'))).toBe(true); // 1st Sat
    expect(isIndianWorkingDay(new Date('2026-02-14T11:00:00+05:30'))).toBe(false); // 2nd Sat
    expect(isIndianWorkingDay(new Date('2026-02-21T11:00:00+05:30'))).toBe(true); // 3rd Sat
    expect(isIndianWorkingDay(new Date('2026-01-31T11:00:00+05:30'))).toBe(true); // 5th Sat

    // 1. Fri 6 Feb 2026 11:00 IST -> 1st Sat (7 Feb) counted, 2nd Sat (14 Feb) excluded
    // Ack (2d): 7 Feb (1), [8 Feb Sun skip], 9 Feb (2) -> 2026-02-09 11:00 IST
    // Res (7d): 7 Feb (1), 9..13 Feb (2..6), [14 Feb 2nd Sat skip, 15 Feb Sun skip], 16 Feb (7) -> 2026-02-16 11:00 IST
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2026-02-06T11:00:00+05:30' });

    const res1 = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'Feb 2026 1st Saturday working & 2nd Saturday excluded',
        description: 'Verifies 7 Feb counted and 14 Feb excluded.',
      });
    expect(res1.statusCode).toBe(201);
    createdGrievanceIds.push(res1.body.data.grievance.id);

    expect(toISTParts(new Date(res1.body.data.grievance.acknowledgementDeadline)).isoDate).toBe('2026-02-09');
    expect(toISTParts(new Date(res1.body.data.grievance.originalDeadline)).isoDate).toBe('2026-02-16');

    // 2. Fri 13 Feb 2026 11:00 IST -> 2nd Sat (14 Feb) excluded, 3rd Sat (21 Feb) counted
    // Ack (2d): [14 Feb 2nd Sat skip, 15 Feb Sun skip], 16 Feb (1), 17 Feb (2) -> 2026-02-17 11:00 IST
    // Res (7d): 16..20 Feb (1..5), 21 Feb 3rd Sat (6), [22 Feb Sun skip], 23 Feb (7) -> 2026-02-23 11:00 IST
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2026-02-13T11:00:00+05:30' });

    const res2 = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'Feb 2026 2nd Saturday excluded & 3rd Saturday working',
        description: 'Verifies 14 Feb excluded and 21 Feb counted.',
      });
    expect(res2.statusCode).toBe(201);
    createdGrievanceIds.push(res2.body.data.grievance.id);

    expect(toISTParts(new Date(res2.body.data.grievance.acknowledgementDeadline)).isoDate).toBe('2026-02-17');
    expect(toISTParts(new Date(res2.body.data.grievance.originalDeadline)).isoDate).toBe('2026-02-23');

    // 3. Fri 30 Jan 2026 11:00 IST -> 5th Sat (31 Jan) and 1st Sat (7 Feb) both counted
    // Ack (2d): 31 Jan 5th Sat (1), [1 Feb Sun skip], 2 Feb (2) -> 2026-02-02 11:00 IST
    // Res (7d): 31 Jan (1), 2..6 Feb (2..6), 7 Feb 1st Sat (7) -> 2026-02-07 11:00 IST
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2026-01-30T11:00:00+05:30' });

    const res3 = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'Jan-Feb 2026 5th Saturday working test',
        description: 'Verifies 31 Jan 5th Saturday and 7 Feb 1st Saturday are counted.',
      });
    expect(res3.statusCode).toBe(201);
    createdGrievanceIds.push(res3.body.data.grievance.id);

    expect(toISTParts(new Date(res3.body.data.grievance.acknowledgementDeadline)).isoDate).toBe('2026-02-02');
    expect(toISTParts(new Date(res3.body.data.grievance.originalDeadline)).isoDate).toBe('2026-02-07');
  });
});
