const { execSync } = require('child_process');
const path = require('path');

module.exports = async function globalSetup() {
  require('./jest.setup');
  const serverDir = path.resolve(__dirname, '../..');
  execSync('npx prisma migrate deploy', {
    cwd: serverDir,
    env: process.env,
    stdio: 'inherit',
  });
  execSync('node prisma/seed.js', {
    cwd: serverDir,
    env: process.env,
    stdio: 'inherit',
  });
};
