import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const ROOT = join(import.meta.dirname, '../..')
const configs = execFileSync('git', ['ls-files', '*vitest*.config.ts'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n')

test('a suite that runs one file at a time does so whatever VITEST_MAX_WORKERS says', () => {
  const serial = configs.filter((f) => !f.includes('/fixtures/') && /fileParallelism: false|maxWorkers: 1,/.test(readFileSync(join(ROOT, f), 'utf8')))
  assert.ok(serial.includes('site/vitest.integration.config.ts') && serial.includes('tests/cross-app/vitest.config.ts'))
  for (const f of serial) assert.match(readFileSync(join(ROOT, f), 'utf8'), /^delete process\.env\.VITEST_MAX_WORKERS$/m, f)
})
