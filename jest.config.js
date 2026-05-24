module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.js'],
  collectCoverageFrom: ['src/**/*.js', '!src/scripts/**', '!src/index.js'],
  transform: { '^.+\\.js$': 'babel-jest' },
};
