import { configDefaults, defineConfig } from 'vitest/config'
import { helpDocs } from './scripts/docs-plugin.ts'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  // The documentation's pages (docs/help), as the app reads them.
  plugins: [helpDocs()],
  test: {
    projects: [
      {
        // The web app's own units (src/web).
        extends: true,
        test: {
          name: 'web',
          environment: 'node',
          env: { VITE_MOCK_START_AS: 'Jon Abara' },
          include: ['tests/web/**/*.test.ts'],
          exclude: [...configDefaults.exclude, 'tests/web/integration/**'],
        },
      },
      {
        extends: true,
        test: {
          name: 'lint-rules',
          environment: 'node',
          include: ['tests/lint/**/*.test.ts'],
          testTimeout: 120_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'server',
          environment: 'node',
          include: ['tests/server/**/*.test.ts'],
        },
      },
      {
        // The figures MCP of invented numbers (tests/figures/README.md): never shipped.
        extends: true,
        test: {
          name: 'figures',
          environment: 'node',
          include: ['tests/figures/**/*.test.ts'],
        },
      },
      {
        // footnote db on the real PostgreSQL it downloads (128 MB once on a Mac), so `npm test`
        // leaves it out: run `npm run test:embedded-postgres`.
        extends: true,
        test: {
          name: 'embedded-postgres',
          environment: 'node',
          include: ['tests/embedded-postgres/**/*.test.ts'],
          testTimeout: 300_000,
          hookTimeout: 120_000,
        },
      },
      {
        // Needs PostgreSQL 18, so `npm test` leaves it out: run `npm run test:integration`.
        extends: true,
        test: {
          name: 'integration',
          globalSetup: ['tests/integration/global-setup.ts'],
          hookTimeout: 30_000,
          testTimeout: 30_000,
          environment: 'node',
          include: ['tests/integration/**/*.test.ts', 'tests/web/integration/**/*.test.ts'],
          env: {
            TEST_DATABASE_URL:
              process.env.TEST_DATABASE_URL ?? 'postgres://localhost:5432/postgres',
          },
        },
      },
    ],
  },
})
