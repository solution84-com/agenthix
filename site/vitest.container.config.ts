import { ADDRESS_BLOCKS } from '@agenthix/core'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { defineConfig } from 'vitest/config'

// This checkout's own images (scripts/images/tag.mjs), unless the caller names others.
const image = (part: string) =>
  execFileSync('node', [path.join(import.meta.dirname, '../scripts/images/tag.mjs'), part], { encoding: 'utf8' }).trim()

// One file at a time, always: Vitest lets VITEST_MAX_WORKERS override the setting below.
delete process.env.VITEST_MAX_WORKERS

// Checks that run against a real agent container (`*.container.test.ts`):
// they need docker and the agent image, start one capped container at a time,
// and call no model — the model and the platform's tools are local stand-ins.
// Not part of `npm test`; run with `npm run test:container`.
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/*.container.test.ts', 'opencode-plugin/**/*.container.test.ts'],
    exclude: ['**/node_modules/**', 'dist/**', '.wasp/**'],
    globalSetup: ['../scripts/test-containers/setup.mjs'],
    maxWorkers: 1,
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 180_000,
    // Agent networks in the block for tests' networks, not the installations' agent block: an installation on the
    // same Docker machine drops traffic from its own slice of that block to the machine, and its rules stay while its
    // containers are stopped, so a control container there could not reach what it should. A file may set its own.
    env: {
      AGENT_NETWORK_RANGE: process.env.AGENT_NETWORK_RANGE || ADDRESS_BLOCKS.tests,
      AGENT_IMAGE: process.env.AGENT_IMAGE || image('agent'),
      AGENT_TEST_IMAGE: process.env.AGENT_TEST_IMAGE || image('agent'),
      EXECUTOR_TEST_IMAGE: process.env.EXECUTOR_TEST_IMAGE || image('executor'),
    },
  },
})
