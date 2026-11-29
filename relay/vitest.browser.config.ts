import { defineConfig } from 'vitest/config'

/** The page artefact's browser test alone (src/__browser__/): real browsers, so never part of the unit run. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/__browser__/**/*.browser.ts'],
    maxWorkers: 1,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})
