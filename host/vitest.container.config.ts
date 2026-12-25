import { defineConfig } from 'vitest/config'

// One file at a time, always: Vitest lets VITEST_MAX_WORKERS override the setting below.
delete process.env.VITEST_MAX_WORKERS

// Needs Docker. The images are HOST_IMAGE and CONSOLE_IMAGE, else this checkout's own from the working tree, built first
// when missing or stale (src/__tests__/containerImageSetup.global.ts).
// Each file runs under a namespace of its own for the run and drives Docker only through the guard
// (`src/__tests__/containerGuard.ts`), which refuses to touch anything outside it, so the suite can run beside a real
// installation, each publishing only free ports it chooses. One file at a time all the same: they share the Docker
// daemon and the firewall tests time the host service's start.
export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    globalSetup: ['../scripts/test-containers/setup.mjs', './src/__tests__/containerImageSetup.global.ts'],
    include: ['**/*.container.test.ts'],
    exclude: ['**/node_modules/**', 'dist/**'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
})
