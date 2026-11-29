/**
 * Every reader and writer of a person's memory is accounted for (collaboration security rules 8 and 19): what touches
 * the memory tables, or reaches the store through a principal, is one of the files below, each with why it is safe.
 * The principals a turn or a run reads with are made only in `memory/principal.ts`, `turnPrincipal.ts` and
 * `memory/runMemory.ts`, and the first two ask the one memory rule; a run's starting memory is asked of it by dispatch.
 * A new file that reads memory fails here until it is gated and listed.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = path.resolve(__dirname, '../../..')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return name === '__tests__' || name === 'node_modules' ? [] : sources(full)
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : []
  })
}

const files = sources(SRC).map(f => ({ rel: path.relative(SRC, f).split(path.sep).join('/'), text: readFileSync(f, 'utf8') }))

/** Who may touch memory, and why. */
const ALLOWED: Record<string, string> = {
  // The rule's callers: each reads with a principal the rule decided.
  'memory/principal.ts': 'the memory tools\' principal, decided by the one memory rule',
  'conversations/memory/turnPrincipal.ts': 'the probe\'s principal, decided by the one memory rule',
  'memory/runMemory.ts': 'a run\'s starting memory; dispatch passes no person where the rule refuses (memoryBarred)',
  'agents/runContext.ts': 'calls memoryForRun with no person where the rule refuses',
  'server/controlplane/memoryOps.ts': 'the tools, with memoryPrincipalOf\'s principal',
  'conversations/memory/index.ts': 'the lead\'s tools, with memoryPrincipalOf\'s principal',
  'conversations/memory/leadMemoryTools.ts': 'the lead\'s tools, with memoryPrincipalOf\'s principal',
  'conversations/memory/turnMemory.ts': 'the probe, with turnPrincipal\'s principal',
  'conversations/memory/heldMemoryMark.ts': 'whether a turn was shown or recalled memory, to stop it at a join; no content',
  'conversations/memory/privateNote.ts': 'the probe for the note, only where the rule kept memory out for others; written to the person\'s own Private channel',
  // The store itself, reached only with a principal or for the person's own rows.
  'memory/memoryService.ts': 'the store',
  'memory/memoryRows.ts': 'the store\'s rows',
  'conversations/memory/probe.ts': 'the store\'s search, for a principal',
  // The person's own screen, for them alone.
  'memory/scopeChange.ts': 'the person widening their own memory',
  'memory/screen/queries.ts': 'the person\'s own memory screen',
  'memory/screen/measurements.ts': 'counts for the person\'s own memory screen',
  // Upkeep, which gives no content to a turn, run or person.
  'memory/tidy.ts': 'upkeep',
  'memory/reembed.ts': 'upkeep',
  'memory/barTuner.ts': 'similarity figures, no content',
  'settings/erasePerson.ts': 'erasing a person',
  'conversations/members/operations.ts': 'whether an answer used memory, for the add dialog\'s warning; no content',
}

const TOUCHES = /\.(memoryItem|memoryOutcome)\.|from '[./]*(memory\/memoryService|memory\/scopes|memory\/probe|memory\/runMemory|memory\/principal|memory\/turnPrincipal|memory\/memoryRows)'|from '\.\/(memoryService|scopes|probe|runMemory|principal|turnPrincipal|memoryRows)'/

describe('every reader of a person\'s memory is accounted for @SC-2286', () => {
  const touching = files.filter(f => TOUCHES.test(f.text)).map(f => f.rel)

  it('names no file that is not listed', () => {
    expect(touching.filter(rel => !(rel in ALLOWED))).toEqual([])
  })

  it('finds the files it lists, so a rename does not pass it silently', () => {
    expect(Object.keys(ALLOWED).filter(rel => !touching.includes(rel))).toEqual([])
  })

  it('has the principals of turns and runs ask the one memory rule', () => {
    const text = (rel: string) => files.find(f => f.rel === rel)!.text
    expect(text('memory/principal.ts')).toMatch(/mayUseMemory\(/)
    expect(text('memory/principal.ts')).toMatch(/sessionMayUseMemory\(/)
    expect(text('conversations/memory/turnPrincipal.ts')).toMatch(/mayUseMemory\(/)
    expect(text('agents/dispatchService.ts')).toMatch(/memoryBarred: !\(await sessionMayUseMemory\(/)
    expect(text('conversations/memory/privateNote.ts')).toMatch(/memoryDecision\(/)
  })
})
