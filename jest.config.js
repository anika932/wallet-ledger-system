module.exports = {
  testEnvironment: 'node',
  testTimeout: 30000,
  setupFiles: ['<rootDir>/tests/loadEnv.js'],
  globalSetup: '<rootDir>/tests/globalSetup.js',
  maxWorkers: 1,
};