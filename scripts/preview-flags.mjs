#!/usr/bin/env node
// The feature flags at preview (adr-0236), read from core's list without installing or building anything, so Checks'
// first job and the regression runner can decide whether the Preview pass runs: the browser and cross-app suites again,
// with every flag at preview switched on. With none at preview there is nothing for it to prove.
//
//   node scripts/preview-flags.mjs     prints each flag at preview, one per line; nothing when none is
//
// It reads core/src/shared/featureFlags.ts as text: each entry of `FEATURE_FLAGS` at two spaces' indent, and its
// `stage:` at four. A list it cannot read (an entry with no stage, or a stage it does not know) fails rather than
// answering none, and core's tests check that it reads the list as core does.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const LIST = fileURLToPath(new URL('../core/src/shared/featureFlags.ts', import.meta.url))
const STAGES = new Set(['development', 'preview'])

/** Each flag in the list and its stage. Reads core's file when given no text. */
export function flagStagesIn(text = readFileSync(LIST, 'utf8')) {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => /^export const FEATURE_FLAGS = \{\s*$/.test(l))
  if (start < 0) throw new Error('No `export const FEATURE_FLAGS = {` in the list: it is not where this script looks.')
  const stages = {}
  let current = null
  for (const line of lines.slice(start + 1)) {
    if (/^\}/.test(line)) break
    const name = /^ {2}([A-Za-z_$][\w$]*): \{\s*$/.exec(line)
    if (name) {
      if (current && !stages[current]) throw new Error(`The flag ${current} has no stage in the list.`)
      if (name[1] in stages) throw new Error(`The flag ${name[1]} is in the list twice.`)
      current = name[1]
      stages[current] = null
      continue
    }
    const stage = /^ {4}stage: '([^']*)',?\s*$/.exec(line)
    if (stage && current) {
      if (!STAGES.has(stage[1])) throw new Error(`The flag ${current} is at ${stage[1]}, which is not a stage.`)
      stages[current] = stage[1]
    }
  }
  if (current && !stages[current]) throw new Error(`The flag ${current} has no stage in the list.`)
  return stages
}

/** The flags at preview, in the list's order. */
export function previewFlagsIn(text) {
  const stages = flagStagesIn(text)
  return Object.keys(stages).filter((flag) => stages[flag] === 'preview')
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    for (const flag of previewFlagsIn()) console.log(flag)
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  }
}
