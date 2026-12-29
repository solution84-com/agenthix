import { defineConfig } from 'vitest/config'

// The files share one cluster and change its machines' firewall, so they run one at a time.
export default defineConfig({
  test: {
    include: ['**/*.test.ts'],
    globalSetup: ['./globalSetup.ts'],
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 60_000,
    hookTimeout: 900_000,
  },
})
