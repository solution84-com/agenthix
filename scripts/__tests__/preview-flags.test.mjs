// node --test scripts/__tests__/preview-flags.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { flagStagesIn, previewFlagsIn } from '../preview-flags.mjs'

const list = (entries) => `/**
 * | Stage        | Development build |
 * | preview      | on                |
 */
export const FEATURE_STAGES = ['development', 'preview'] as const

export const FEATURE_FLAGS = {
${entries}
} as const satisfies Record<string, FeatureFlagEntry>

export function stageOf(flag) {
  return { stage: 'preview' }
}
`
const entry = (name, stage) => `  ${name}: {
    feature:
      'What it holds back, ' +
      "with a quote's apostrophe.",
    removeWhen: 'It goes live.',${stage === undefined ? '' : `\n    stage: '${stage}',`}
  },`

test('reads each flag and its stage from the list, and nothing outside it', () => {
  const text = list([entry('cloud', 'development'), entry('marketplace', 'preview'), entry('voice', 'development')].join('\n'))
  assert.deepEqual(flagStagesIn(text), { cloud: 'development', marketplace: 'preview', voice: 'development' })
  assert.deepEqual(previewFlagsIn(text), ['marketplace'])
})

test('answers none when no flag is at preview, or the list is empty', () => {
  assert.deepEqual(previewFlagsIn(list(entry('cloud', 'development'))), [])
  assert.deepEqual(previewFlagsIn(list('')), [])
})

test('refuses a list it cannot read, rather than answering none', () => {
  assert.throws(() => flagStagesIn('export const SOMETHING_ELSE = {}'), /FEATURE_FLAGS/)
  assert.throws(() => flagStagesIn(list(entry('cloud'))), /cloud.*no stage/)
  assert.throws(() => flagStagesIn(list(entry('cloud', 'beta'))), /cloud.*beta/)
  assert.throws(() => flagStagesIn(list(`${entry('cloud', 'preview')}\n${entry('cloud', 'preview')}`)), /twice/)
})

test("reads core's own list, and prints the flags at preview one per line", () => {
  const stages = flagStagesIn(undefined)
  assert.ok(Object.keys(stages).length > 0)
  const printed = execFileSync(process.execPath, ['scripts/preview-flags.mjs'], { encoding: 'utf8' })
  assert.deepEqual(printed.split('\n').filter(Boolean), Object.keys(stages).filter((f) => stages[f] === 'preview'))
})
