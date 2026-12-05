/** @type {import('jest').Config} */
export default {
  rootDir: 'src',
  testMatch: ['**/__tests__/**/*.spec.ts'],
  transform: { [String.raw`^.+\.ts$`]: 'ts-jest' },
  testEnvironment: 'node',
  coverageDirectory: '../coverage',
};
