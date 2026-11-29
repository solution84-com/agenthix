/**
 * The messages of one `claude` process, read one at a time, with a look ahead that waits a bounded time: after a
 * steered turn's result, whether the process goes on into another turn of its own (claudeSteer.ts). A message seen
 * by the look ahead is the next one read.
 */
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'

export class MessageReader {
  private ahead: Promise<IteratorResult<SDKMessage>> | null = null

  constructor(private readonly messages: AsyncIterator<SDKMessage>) {}

  next(): Promise<IteratorResult<SDKMessage>> {
    const ahead = this.ahead
    this.ahead = null
    return ahead ?? this.messages.next()
  }

  /**
   * The next message, when one comes within `ms`, kept to be read next; null when none came in time, the read
   * still waiting for it. A read that fails is left for `next()` to report.
   */
  async peekWithin(ms: number): Promise<IteratorResult<SDKMessage> | null> {
    this.ahead ??= this.messages.next()
    const ahead = this.ahead
    ahead.catch(() => {})
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), ms); timer.unref() })
    try {
      return await Promise.race([ahead.catch(() => null), timeout])
    } finally {
      clearTimeout(timer)
    }
  }
}
