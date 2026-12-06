const request = require('supertest');
const app = require('../app');
const prisma = require('../config/prisma');
const { hashPassword } = require('../utils/password');
const { toISTParts } = require('../utils/istTime');

async function loginAs(email) {
  const res = await request(app).post('/api/auth/login').send({
    email,
    password: 'Password123!',
  });
  return res.body.data.token;
}

describe('Assignment 2: Routing Precedence, Tie-Breaking, Fallback & Snapshot Isolation', () => {
  let adminToken;
  let contractor1Token;
  let company1Id;

  const createdGrievanceIds = [];
  const createdRuleIds = [];
  const createdPackageIds = [];
  const createdUserIds = [];

  let pkgA;
  let pkgB;
  let l1Primary;
  let l1Alt1;
  let l1Alt2;
  let l1Alt3;
  let l2Alt1;
  let l2Alt2;
  let l3Alt1;
  let l3Alt2;

  beforeAll(async () => {
    adminToken = await loginAs('admin@grievancehub.in');
    contractor1Token = await loginAs('contractor1@bharatinfra.in');

    const c1 = await prisma.user.findUnique({ where: { email: 'contractor1@bharatinfra.in' } });
    company1Id = c1.companyId;
    l1Primary = await prisma.user.findUnique({ where: { email: 'officer.l1@grievancehub.in' } });

    const pwHash = await hashPassword('Password123!');

    const createOfficer = async (email, fullName, role) => {
      const u = await prisma.user.create({
        data: { email, passwordHash: pwHash, fullName, role, isActive: true },
      });
      createdUserIds.push(u.id);
      return u;
    };

    l1Alt1 = await createOfficer('routing.l1.alt1@grievancehub.in', 'Routing L1 Alt 1', 'LEVEL_1_OFFICER');
    l1Alt2 = await createOfficer('routing.l1.alt2@grievancehub.in', 'Routing L1 Alt 2', 'LEVEL_1_OFFICER');
    l1Alt3 = await createOfficer('routing.l1.alt3@grievancehub.in', 'Routing L1 Alt 3', 'LEVEL_1_OFFICER');
    l2Alt1 = await createOfficer('routing.l2.alt1@grievancehub.in', 'Routing L2 Alt 1', 'LEVEL_2_OFFICER');
    l2Alt2 = await createOfficer('routing.l2.alt2@grievancehub.in', 'Routing L2 Alt 2', 'LEVEL_2_OFFICER');
    l3Alt1 = await createOfficer('routing.l3.alt1@grievancehub.in', 'Routing L3 Alt 1', 'LEVEL_3_OFFICER');
    l3Alt2 = await createOfficer('routing.l3.alt2@grievancehub.in', 'Routing L3 Alt 2', 'LEVEL_3_OFFICER');

    const createPkg = async (code, name) => {
      const p = await prisma.package.create({
        data: {
          code,
          name,
          isActive: true,
          companyPackages: { create: [{ companyId: company1Id }] },
        },
      });
      createdPackageIds.push(p.id);
      return p;
    };

    pkgA = await createPkg('PKG-ROUTE-A', 'Routing Test Package A');
    pkgB = await createPkg('PKG-ROUTE-B', 'Routing Test Package B');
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
      await prisma.grievance.deleteMany({ where: { id: { in: createdGrievanceIds } } });
    }
    if (createdRuleIds.length > 0) {
      await prisma.routingRule.deleteMany({ where: { id: { in: createdRuleIds } } });
    }
    if (createdPackageIds.length > 0) {
      await prisma.package.deleteMany({ where: { id: { in: createdPackageIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  async function createRule(data) {
    const r = await prisma.routingRule.create({ data: { isActive: true, priority: 100, ...data } });
    createdRuleIds.push(r.id);
    return r;
  }

  async function submitGrievance(packageId, category, subject) {
    const res = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId,
        category,
        subject,
        description: 'Routing regression test grievance description.',
      });
    expect(res.statusCode).toBe(201);
    const g = res.body.data.grievance;
    createdGrievanceIds.push(g.id);
    return g;
  }

  it('enforces specificity precedence (package+category > package > category > global) and priority tie-breaking', async () => {
    // Global L1 rule (score 0, priority 10) -> l1Alt3
    await createRule({
      name: 'RT-Global-L1',
      packageId: null,
      category: null,
      level: 'LEVEL_1',
      targetOfficerId: l1Alt3.id,
      slaWorkingDays: 7,
      priority: 10,
    });

    // Category-only L1 rule for UTILITY_SHIFTING (score 1, priority 50) -> l1Alt2
    await createRule({
      name: 'RT-Cat-Utility-L1',
      packageId: null,
      category: 'UTILITY_SHIFTING',
      level: 'LEVEL_1',
      targetOfficerId: l1Alt2.id,
      slaWorkingDays: 6,
      priority: 50,
    });

    // Package-only L1 rule for pkgA (score 2, priority 80) -> l1Alt1
    await createRule({
      name: 'RT-PkgA-L1',
      packageId: pkgA.id,
      category: null,
      level: 'LEVEL_1',
      targetOfficerId: l1Alt1.id,
      slaWorkingDays: 5,
      priority: 80,
    });

    // Package+Category L1 rules for (pkgA, UTILITY_SHIFTING) (score 3):
    // Priority tie-break: priority 15 (l1Alt2) vs priority 30 (l1Alt3) -> l1Alt2 wins
    const exactLowPriority = await createRule({
      name: 'RT-PkgA-Utility-P30',
      packageId: pkgA.id,
      category: 'UTILITY_SHIFTING',
      level: 'LEVEL_1',
      targetOfficerId: l1Alt3.id,
      slaWorkingDays: 4,
      priority: 30,
    });
    const exactHighPriority = await createRule({
      name: 'RT-PkgA-Utility-P15',
      packageId: pkgA.id,
      category: 'UTILITY_SHIFTING',
      level: 'LEVEL_1',
      targetOfficerId: l1Alt2.id,
      slaWorkingDays: 3,
      priority: 15,
    });

    // 1. (pkgA, UTILITY_SHIFTING) -> score 3, priority 15 wins -> l1Alt2
    const gExact = await submitGrievance(pkgA.id, 'UTILITY_SHIFTING', 'Exact package+category priority test');
    expect(gExact.assignedOfficerId).toBe(l1Alt2.id);

    // 2. (pkgA, SAFETY_COMPLIANCE -> use OTHER) -> score 2 (package-only) beats category/global -> l1Alt1
    const gPkgOnly = await submitGrievance(pkgA.id, 'OTHER', 'Package-only precedence test');
    expect(gPkgOnly.assignedOfficerId).toBe(l1Alt1.id);

    // 3. (pkgB, UTILITY_SHIFTING) -> score 1 (category-only) beats global (even though global has priority 10 < 50) -> l1Alt2
    const gCatOnly = await submitGrievance(pkgB.id, 'UTILITY_SHIFTING', 'Category-only precedence test');
    expect(gCatOnly.assignedOfficerId).toBe(l1Alt2.id);

    // 4. (pkgB, OTHER) -> score 0 (global default) -> l1Alt3
    const gGlobal = await submitGrievance(pkgB.id, 'OTHER', 'Global default precedence test');
    expect(gGlobal.assignedOfficerId).toBe(l1Alt3.id);

    // Clean up these rules so subsequent tests can verify fallback when no rule matches
    await prisma.routingRule.deleteMany({
      where: {
        id: {
          in: createdRuleIds.splice(0, createdRuleIds.length),
        },
      },
    });
    expect(exactLowPriority.id).toBeDefined();
    expect(exactHighPriority.id).toBeDefined();
  });

  it('falls back to an active officer when no matching active routing rule exists', async () => {
    // pkgB + OTHER has no package-specific or global L1 rule in seed (seeded L1 rules are for NH-44 and Expressway)
    const gFallback = await submitGrievance(pkgB.id, 'OTHER', 'Fallback active L1 officer test');
    // Earliest active LEVEL_1_OFFICER is seeded officer.l1@grievancehub.in
    expect(gFallback.assignedOfficerId).toBe(l1Primary.id);
  });

  it('preserves existing grievance L1 assignment and saved L2/L3 routing snapshot across rule updates/deactivations', async () => {
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: '2026-10-05T10:00:00+05:30' });

    // Create creation-time rules for pkgA across L1, L2, L3
    const rL1 = await createRule({
      name: 'RT-Snap-L1',
      packageId: pkgA.id,
      category: 'PAYMENT_DELAY',
      level: 'LEVEL_1',
      targetOfficerId: l1Alt1.id,
      slaWorkingDays: 2,
      priority: 5,
    });
    const rL2 = await createRule({
      name: 'RT-Snap-L2',
      packageId: pkgA.id,
      category: 'PAYMENT_DELAY',
      level: 'LEVEL_2',
      targetOfficerId: l2Alt1.id,
      slaWorkingDays: 3,
      priority: 5,
    });
    const rL3 = await createRule({
      name: 'RT-Snap-L3',
      packageId: pkgA.id,
      category: 'PAYMENT_DELAY',
      level: 'LEVEL_3',
      targetOfficerId: l3Alt1.id,
      slaWorkingDays: 4,
      priority: 5,
    });

    // Submit grievance BEFORE rule changes
    const existingG = await submitGrievance(pkgA.id, 'PAYMENT_DELAY', 'Pre-update grievance snapshot test');
    expect(existingG.assignedOfficerId).toBe(l1Alt1.id);

    // Update L1, L2, L3 rules to point to different officers (and deactivate old L1 rule)
    await request(app)
      .patch(`/api/admin/routing-rules/${rL1.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });

    await createRule({
      name: 'RT-Snap-L1-New',
      packageId: pkgA.id,
      category: 'PAYMENT_DELAY',
      level: 'LEVEL_1',
      targetOfficerId: l1Alt2.id,
      slaWorkingDays: 7,
      priority: 1,
    });

    await request(app)
      .patch(`/api/admin/routing-rules/${rL2.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetOfficerId: l2Alt2.id, slaWorkingDays: 5 });

    await request(app)
      .patch(`/api/admin/routing-rules/${rL3.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetOfficerId: l3Alt2.id, slaWorkingDays: 5 });

    // Existing grievance retains its original L1 officer
    const existingAfterUpdate = await prisma.grievance.findUnique({ where: { id: existingG.id } });
    expect(existingAfterUpdate.assignedOfficerId).toBe(l1Alt1.id);

    // New grievance created AFTER rule update uses the new L1 rule
    const newG = await submitGrievance(pkgA.id, 'PAYMENT_DELAY', 'Post-update grievance new routing test');
    expect(newG.assignedOfficerId).toBe(l1Alt2.id);

    // Escalate existing grievance L1 -> L2: must use its saved snapshot (l2Alt1, 3 working days), NOT l2Alt2
    const pastL1 = new Date(new Date(existingG.currentDeadline).getTime() + 60 * 60 * 1000);
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: pastL1.toISOString() });

    await request(app)
      .post('/api/admin/scheduler/run')
      .set('Authorization', `Bearer ${adminToken}`);

    const existingAtL2 = await prisma.grievance.findUnique({ where: { id: existingG.id } });
    expect(existingAtL2.currentLevel).toBe('LEVEL_2');
    expect(existingAtL2.assignedOfficerId).toBe(l2Alt1.id);

    // Escalate existing grievance L2 -> L3: must use its saved snapshot (l3Alt1), NOT l3Alt2
    const pastL2 = new Date(existingAtL2.currentDeadline.getTime() + 60 * 60 * 1000);
    await request(app)
      .post('/api/admin/test-clock')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ effectiveNow: pastL2.toISOString() });

    await request(app)
      .post('/api/admin/scheduler/run')
      .set('Authorization', `Bearer ${adminToken}`);

    const existingAtL3 = await prisma.grievance.findUnique({ where: { id: existingG.id } });
    expect(existingAtL3.currentLevel).toBe('LEVEL_3');
    expect(existingAtL3.assignedOfficerId).toBe(l3Alt1.id);
    expect(toISTParts(existingAtL3.currentDeadline).isoDate).toBeDefined();
  });
});
