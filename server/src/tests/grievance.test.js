const request = require('supertest');
const app = require('../app');
const prisma = require('../config/prisma');
const grievanceService = require('../services/grievanceService');

async function loginAs(email) {
  const res = await request(app).post('/api/auth/login').send({
    email,
    password: 'Password123!',
  });
  return res.body.data.token;
}

describe('Grievance Management & Workflow (Stage 2)', () => {
  let contractor1Token;
  let contractor2Token;
  let l1Token;
  let l2Token;
  let adminToken;
  let nh44PackageId;
  const createdGrievanceIds = [];

  beforeAll(async () => {
    contractor1Token = await loginAs('contractor1@bharatinfra.in');
    contractor2Token = await loginAs('contractor2@deccanroads.in');
    l1Token = await loginAs('officer.l1@grievancehub.in');
    l2Token = await loginAs('officer.l2@grievancehub.in');
    adminToken = await loginAs('admin@grievancehub.in');

    const pkg = await prisma.package.findUnique({ where: { code: 'PKG-NH44-01' } });
    nh44PackageId = pkg.id;
  });

  afterAll(async () => {
    if (createdGrievanceIds.length > 0) {
      await prisma.grievance.deleteMany({
        where: { id: { in: createdGrievanceIds } },
      });
    }
    await prisma.$disconnect();
  });

  it('rejects invalid grievance data with 400', async () => {
    const res = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: 'not-a-uuid',
        category: 'INVALID_CAT',
        subject: 'Hi',
        description: 'Short',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('creates a grievance, routes to L1 officer, calculates IST deadline, and enforces isolation & workflow', async () => {
    // 1. Contractor 1 creates grievance
    const createRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'PAYMENT_DELAY',
        subject: 'RA Bill #22 delayed beyond 30 days on NH-44',
        description: 'Payment for Km 12-18 bituminous macadam work is pending clearance.',
        amount: 1850000,
        relatedReference: 'RA-BILL-22',
        attachments: [{ name: 'RA_Bill_22.pdf', url: 'https://docs.example.in/ra22.pdf' }],
      });

    expect(createRes.status).toBe(201);
    const grievance = createRes.body.data.grievance;
    createdGrievanceIds.push(grievance.id);

    expect(grievance.grievanceNumber).toMatch(/^GRV-\d{4}-\d{4}$/);
    expect(grievance.status).toBe('SUBMITTED');
    expect(grievance.currentLevel).toBe('LEVEL_1');
    expect(grievance.assignedOfficer.email).toBe('officer.l1@grievancehub.in');
    expect(grievance.history).toHaveLength(1);
    expect(grievance.history[0].action).toBe('SUBMITTED');

    // 2. Contractor 1 can list and view own grievance
    const listOwn = await request(app)
      .get('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`);
    expect(listOwn.status).toBe(200);
    expect(listOwn.body.data.grievances.some((g) => g.id === grievance.id)).toBe(true);

    // 3. Contractor 2 (different company) is denied access (403)
    const deniedOtherCompany = await request(app)
      .get(`/api/grievances/${grievance.id}`)
      .set('Authorization', `Bearer ${contractor2Token}`);
    expect(deniedOtherCompany.status).toBe(403);

    // 4. L2 Officer is denied access to L1 grievance (403)
    const deniedL2 = await request(app)
      .get(`/api/grievances/${grievance.id}`)
      .set('Authorization', `Bearer ${l2Token}`);
    expect(deniedL2.status).toBe(403);

    // 5. Admin can access all grievances
    const adminView = await request(app)
      .get(`/api/grievances/${grievance.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminView.status).toBe(200);

    // 6. Invalid status transition: SUBMITTED -> RESOLVED is rejected
    const invalidTransition = await request(app)
      .post(`/api/grievances/${grievance.id}/resolve`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({ resolutionSummary: 'Trying to resolve prematurely without review' });
    expect(invalidTransition.status).toBe(400);

    // 7. Valid transitions: SUBMITTED -> ACKNOWLEDGED -> UNDER_REVIEW -> AWAITING_CONTRACTOR -> UNDER_REVIEW
    const ackRes = await request(app)
      .post(`/api/grievances/${grievance.id}/acknowledge`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({});
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.grievance.status).toBe('ACKNOWLEDGED');

    const reviewRes = await request(app)
      .post(`/api/grievances/${grievance.id}/start-review`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({});
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.grievance.status).toBe('UNDER_REVIEW');

    const reqInfoRes = await request(app)
      .post(`/api/grievances/${grievance.id}/request-info`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({ message: 'Please upload signed measurement book extract.' });
    expect(reqInfoRes.status).toBe(200);
    expect(reqInfoRes.body.data.grievance.status).toBe('AWAITING_CONTRACTOR');

    const respondInfoRes = await request(app)
      .post(`/api/grievances/${grievance.id}/respond-info`)
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({ message: 'Uploaded MB extract pages 14-19.' });
    expect(respondInfoRes.status).toBe(200);
    expect(respondInfoRes.body.data.grievance.status).toBe('UNDER_REVIEW');

    // 8. Internal note privacy
    const secretNoteText = 'INTERNAL ONLY: Escalate audit check with accounts team';
    const addNoteRes = await request(app)
      .post(`/api/grievances/${grievance.id}/internal-notes`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({ note: secretNoteText });
    expect(addNoteRes.status).toBe(201);

    const contractorNotesGet = await request(app)
      .get(`/api/grievances/${grievance.id}/internal-notes`)
      .set('Authorization', `Bearer ${contractor1Token}`);
    expect(contractorNotesGet.status).toBe(403);

    const contractorNotesPost = await request(app)
      .post(`/api/grievances/${grievance.id}/internal-notes`)
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({ note: 'Sneaky note' });
    expect(contractorNotesPost.status).toBe(403);

    const contractorDetail = await request(app)
      .get(`/api/grievances/${grievance.id}`)
      .set('Authorization', `Bearer ${contractor1Token}`);
    expect(contractorDetail.status).toBe(200);
    expect(contractorDetail.body.data.grievance.internalNotes).toBeUndefined();
    expect(JSON.stringify(contractorDetail.body)).not.toContain(secretNoteText);

    // 9. Officer resolves -> Contractor disputes -> Reopened -> Officer resolves -> Contractor accepts
    const resolveRes1 = await request(app)
      .post(`/api/grievances/${grievance.id}/resolve`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({ resolutionSummary: 'Partial payment of ₹10,00,000 released.' });
    expect(resolveRes1.status).toBe(200);
    expect(resolveRes1.body.data.grievance.status).toBe('RESOLVED');
    expect(resolveRes1.body.data.grievance.resolutionDeadline).toBeDefined();

    const disputeRes = await request(app)
      .post(`/api/grievances/${grievance.id}/dispute`)
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({ reason: 'Balance ₹8,50,000 is still pending without explanation.' });
    expect(disputeRes.status).toBe(200);
    expect(disputeRes.body.data.grievance.status).toBe('REOPENED');

    const reviewRes2 = await request(app)
      .post(`/api/grievances/${grievance.id}/start-review`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({});
    expect(reviewRes2.status).toBe(200);

    const resolveRes2 = await request(app)
      .post(`/api/grievances/${grievance.id}/resolve`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({ resolutionSummary: 'Remaining ₹8,50,000 cleared via RTGS.' });
    expect(resolveRes2.status).toBe(200);

    const acceptRes = await request(app)
      .post(`/api/grievances/${grievance.id}/accept`)
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({ comment: 'Full amount received, thank you.' });
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.grievance.status).toBe('CLOSED');
    expect(acceptRes.body.data.grievance.closedAt).toBeDefined();

    // Verify audit trail has full immutable history
    const finalHistory = acceptRes.body.data.grievance.history.map((h) => h.action);
    expect(finalHistory).toEqual([
      'SUBMITTED',
      'ACKNOWLEDGED',
      'STATUS_CHANGED',
      'INFO_REQUESTED',
      'INFO_PROVIDED',
      'RESOLVED',
      'DISPUTED',
      'STATUS_CHANGED',
      'RESOLVED',
      'ACCEPTED',
    ]);
  });

  it('auto-closes resolved grievances after 10 working days without contractor response', async () => {
    const createRes = await request(app)
      .post('/api/grievances')
      .set('Authorization', `Bearer ${contractor1Token}`)
      .send({
        packageId: nh44PackageId,
        category: 'RFI_INSPECTION_DELAY',
        subject: 'RFI-402 inspection pending for culvert',
        description: 'Inspection delayed by 4 days at chainage 22+100.',
      });

    const grievanceId = createRes.body.data.grievance.id;
    createdGrievanceIds.push(grievanceId);

    await request(app)
      .post(`/api/grievances/${grievanceId}/acknowledge`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({});
    await request(app)
      .post(`/api/grievances/${grievanceId}/start-review`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({});
    const resolved = await request(app)
      .post(`/api/grievances/${grievanceId}/resolve`)
      .set('Authorization', `Bearer ${l1Token}`)
      .send({ resolutionSummary: 'Culvert inspection completed and signed off.' });

    const futureDate = new Date(
      new Date(resolved.body.data.grievance.resolutionDeadline).getTime() + 60 * 60 * 1000
    );

    const autoCloseResult = await grievanceService.autoCloseExpiredResolutions(futureDate);
    expect(autoCloseResult.closedIds).toContain(grievanceId);

    const after = await request(app)
      .get(`/api/grievances/${grievanceId}`)
      .set('Authorization', `Bearer ${contractor1Token}`);
    expect(after.body.data.grievance.status).toBe('CLOSED');
    expect(after.body.data.grievance.history.some((h) => h.action === 'AUTO_CLOSED')).toBe(true);
  });
});
