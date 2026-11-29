/**
 * A steer (core's `run.steer`) in a `claude` process's turn. Pushed while the turn's tool calls run, the CLI adds it
 * to the next tool result and the model reads it there, in the same turn (proved in the image by
 * ClaudeSDKRuntime.steer.container.test.ts). Pushed once the last tool call is done, the CLI answers it as a turn of
 * its own right after the turn's result, unasked, with nothing in the stream saying a steer was read either way.
 *
 * So after a steered turn's result the process is watched for a moment: a turn it starts by itself is the steer's,
 * and is read as more of the same run, never as the next run's. When none starts, the steer was read in the turn; a
 * process that might still start one late is not given the next turn (`replaceBeforeNextTurn`), and meanwhile its
 * gate allows no tool call and its model relay token names no turn.
 */
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import type { RunEvent } from '../types'
import type { MessageReader } from './messageReader'

/** How long a steered turn's end waits for the process to start the steer's own turn. */
export const STEER_FOLLOW_MS = 3_000

/**
 * Whether the process went on, by itself, into a turn of its own after a steered turn's result. `steers` counts the
 * steers pushed so far: one pushed while this waits is waited for too.
 */
export async function steerTurnFollows(reader: MessageReader, steers: () => number, ms = STEER_FOLLOW_MS): Promise<boolean> {
  for (;;) {
    const seen = steers()
    const next = await reader.peekWithin(ms)
    if (next) return !next.done && isTurnStart(next.value)
    if (steers() === seen) return false
  }
}

function isTurnStart(message: SDKMessage): boolean {
  return message.type === 'system' && (message as { subtype?: string }).subtype === 'init'
}

type Usage = NonNullable<Extract<RunEvent, { type: 'status' }>['usage']>

/** A run's usage over the turns the process answered it in. */
export function addUsage(a: Usage | undefined, b: Usage | undefined): Usage | undefined {
  if (!a) return b
  if (!b) return a
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: (a.cacheReadTokens ?? 0) + (b.cacheReadTokens ?? 0),
    cacheWriteTokens: (a.cacheWriteTokens ?? 0) + (b.cacheWriteTokens ?? 0),
    totalTokens: a.totalTokens + b.totalTokens,
  }
}
