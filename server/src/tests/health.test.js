const request = require('supertest');
const app = require('../app');
const prisma = require('../config/prisma');

describe('Health Endpoint', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('GET /api/health returns 200 and confirms database connectivity', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      status: 'ok',
      database: 'connected',
    });
    expect(res.body.data.timestamp).toBeDefined();
  });
});
