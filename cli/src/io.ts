/** What a run of the client reaches outside itself, and the exit codes it ends with. */
import type { Fetch, ToolErrorCode } from './hqClient.js'
import type { Stdin } from './system.js'
import type { Env, FileAccess } from './token.js'

/** What a script can tell apart. Each number keeps its meaning; a new one is added, never reused. */
export const EXIT = { done: 0, failed: 1, usage: 2, refused: 3, notFound: 4, unreachable: 5 } as const

/** A tool error hq coded: a refusal, nothing there, or hq unable to reach what it needs. Any other is a failure. */
const EXIT_FOR_CODE: Partial<Record<NonNullable<ToolErrorCode>, number>> = { forbidden: EXIT.refused, not_found: EXIT.notFound, unavailable: EXIT.unreachable }

export function exitForCode(code: ToolErrorCode): number {
  return (code && EXIT_FOR_CODE[code]) ?? EXIT.failed
}

/** `stdin` is absent where there is none to read, as in most tests. */
export type Io = { env: Env; files: FileAccess; fetch: Fetch; stdin?: Stdin; out(text: string): void; err(text: string): void; version: string }
