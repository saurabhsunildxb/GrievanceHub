const request = require('supertest');
const app = require('../app');
const prisma = require('../config/prisma');

describe('Authentication & Authorization (All 5 Roles)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  const roleAccounts = [
    { email: 'admin@grievancehub.in', role: 'ADMIN', companyCode: null },
    { email: 'contractor1@bharatinfra.in', role: 'CONTRACTOR', companyCode: 'BHARAT-INFRA-01' },
    { email: 'officer.l1@grievancehub.in', role: 'LEVEL_1_OFFICER', companyCode: null },
    { email: 'officer.l2@grievancehub.in', role: 'LEVEL_2_OFFICER', companyCode: null },
    { email: 'officer.l3@grievancehub.in', role: 'LEVEL_3_OFFICER', companyCode: null },
  ];

  it.each(roleAccounts)(
    'POST /api/auth/login and GET /api/auth/me succeed for $role ($email)',
    async ({ email, role, companyCode }) => {
      const loginRes = await request(app).post('/api/auth/login').send({
        email,
        password: 'Password123!',
      });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.success).toBe(true);
      expect(loginRes.body.data.token).toBeDefined();
      expect(loginRes.body.data.user).toMatchObject({
        email,
        role,
      });
      expect(loginRes.body.data.user.passwordHash).toBeUndefined();

      if (companyCode) {
        expect(loginRes.body.data.user.company).toMatchObject({ code: companyCode });
      }

      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${loginRes.body.data.token}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user).toMatchObject({ email, role });
    }
  );

  it('POST /api/auth/login fails with invalid password', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'contractor1@bharatinfra.in',
      password: 'WrongPassword!',
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('POST /api/auth/login fails validation on malformed email', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'not-an-email',
      password: 'Password123!',
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('GET /api/auth/me returns 401 without token', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});
