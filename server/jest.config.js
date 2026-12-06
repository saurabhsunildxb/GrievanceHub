module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/src/tests/**/*.test.js'],
  setupFiles: ['<rootDir>/src/tests/jest.setup.js'],
  globalSetup: '<rootDir>/src/tests/jest.globalSetup.js',
  verbose: true,
};
