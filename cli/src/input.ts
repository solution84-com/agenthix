/**
 * `--input <file>`: one command run once for each line of a file of JSON lines (`-` for standard input), each line one
 * call's arguments over the flags given. The calls run one after another; each prints one result line, a failure does
 * not stop the rest, and the run ends with a count of done and failed.
 */
import { UsageError, type Command } from './commands.js'
import { Failed, Refused, Unreachable } from './hqClient.js'
import type { Paged } from './paging.js'
import { EXIT, exitForCode, type Io } from './io.js'
import { printable, printableJson } from './output.js'
import { summaryOf, type OutputMode } from './render.js'
import { pickFields } from './table.js'

type Outcome = { ok: true; text: string; paged: Paged } | { ok: false; exit: number; reason: string }
type Call = (args: Record<string, unknown>) => Promise<Paged>

const SAYS: Record<number, string> = {
  [EXIT.failed]: 'failed',
  [EXIT.usage]: 'wrong usage',
  [EXIT.refused]: 'refused',
  [EXIT.notFound]: 'not found',
  [EXIT.unreachable]: 'unreachable',
}

/** The exit code of a run: 0 when every line was done; else the code every failure shares, or 1 when they differ. */
export function exitOfRun(failures: readonly number[]): number {
  if (failures.length === 0) return EXIT.done
  return failures.every(code => code === failures[0]) ? failures[0]! : EXIT.failed
}

async function callLine(call: Call, command: Command, flags: Record<string, unknown>, line: string): Promise<Outcome> {
  let args: unknown
  try {
    args = JSON.parse(line)
  } catch {
    return { ok: false, exit: EXIT.failed, reason: 'not JSON: each line is one JSON object of arguments' }
  }
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    return { ok: false, exit: EXIT.failed, reason: 'not a JSON object: each line is one object of arguments' }
  }
  const known = new Set(Object.keys(command.tool.inputSchema?.properties ?? {}))
  const unknown = Object.keys(args).filter(k => !known.has(k))
  if (unknown.length) return { ok: false, exit: EXIT.usage, reason: `${command.tool.name} takes no ${unknown.join(', ')}; nothing was sent` }
  try {
    const result = await call({ ...flags, ...args })
    return result.error ? { ok: false, exit: exitForCode(result.code), reason: result.text || 'hq could not do it.' } : { ok: true, text: result.text, paged: result }
  } catch (err) {
    const exit = err instanceof Refused ? EXIT.refused : err instanceof Unreachable ? EXIT.unreachable : EXIT.failed
    if (!(err instanceof Refused || err instanceof Unreachable || err instanceof Failed)) throw err
    return { ok: false, exit, reason: err.message }
  }
}

function resultOf(text: string, mode: OutputMode): unknown {
  let value: unknown = text
  try {
    value = JSON.parse(text)
  } catch {
    // Not JSON: the text as it came.
  }
  return mode.fields ? pickFields(value, mode.fields) : value
}

export async function runInput(call: Call, command: Command, flags: Record<string, unknown>, text: string, mode: OutputMode, io: Io): Promise<number> {
  const failures: number[] = []
  let done = 0
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim()
    if (!line) continue
    const n = i + 1
    let outcome = await callLine(call, command, flags, line)
    let result: unknown
    if (outcome.ok && mode.json) {
      try {
        result = resultOf(outcome.text, mode)
      } catch (err) {
        // A field the answer doesn't have: the call was made, but what was asked for can't be printed.
        if (!(err instanceof UsageError)) throw err
        outcome = { ok: false, exit: EXIT.usage, reason: `done, but ${err.message}` }
      }
    }
    if (outcome.ok) {
      done++
      io.out(mode.json ? printableJson({ line: n, ok: true, result }, true) : `line ${n}: done: ${lineSummary(outcome.paged)}`)
    } else {
      failures.push(outcome.exit)
      const reason = printable(outcome.reason).replace(/\s*\n\s*/g, ' ')
      io.out(mode.json ? printableJson({ line: n, ok: false, exit: outcome.exit, error: reason }, true) : `line ${n}: ${SAYS[outcome.exit] ?? 'failed'}: ${reason}`)
    }
  }
  // The count goes to standard error, so standard output stays one result a line.
  io.err(`${done} done, ${failures.length} failed.`)
  return exitOfRun(failures)
}

/** A list read across pages is said by its count; anything else by what it made or changed. */
function lineSummary(paged: Paged): string {
  if (paged.key === undefined) return summaryOf(paged.text)
  const of = paged.more ? ` of ${paged.total ?? 'more'} (--all for every one)` : ''
  return `${paged.count} ${printable(paged.key)}${of}`
}
