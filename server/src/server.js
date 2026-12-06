const app = require('./app');
const env = require('./config/env');
const prisma = require('./config/prisma');
const { startScheduler, stopScheduler } = require('./services/schedulerService');

const server = app.listen(env.PORT, () => {
  console.log(`GrievanceHub API server running on http://localhost:${env.PORT}`);
  startScheduler();
});

async function shutdown(signal) {
  console.log(`Received ${signal}. Closing server...`);
  stopScheduler();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
