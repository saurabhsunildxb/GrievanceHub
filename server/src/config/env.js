const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

process.env.TZ = process.env.TZ || 'Asia/Kolkata';

const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT) || 5000,
  TZ: process.env.TZ,
  DATABASE_URL: process.env.DATABASE_URL,
  JWT_SECRET: process.env.JWT_SECRET || 'dev-fallback-secret-change-me',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '8h',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173',
  SCHEDULER_ENABLED: process.env.SCHEDULER_ENABLED !== 'false',
  SCHEDULER_INTERVAL_MS: Number(process.env.SCHEDULER_INTERVAL_MS) || 60000,
  SCHEDULER_LEASE_MS: Number(process.env.SCHEDULER_LEASE_MS) || 55000,
};

if (!env.DATABASE_URL && env.NODE_ENV !== 'test') {
  throw new Error('Missing required environment variable: DATABASE_URL');
}

module.exports = env;
