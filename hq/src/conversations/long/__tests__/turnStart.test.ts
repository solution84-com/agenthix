/** Compaction at a turn's start is for the part the turn answers in: its marks, and its fold. */
import { describe, expect, it, vi } from 'vitest'
import type { ResolvedAccess } from '../../contract'
import type { SegmentCompactor } from '../compactor'
import { createCompactAtStart } from '../turnStart'

const access = { model: 'tiny-test-model' } as ResolvedAccess
const signal = new AbortController().signal

function compactorOf(due: boolean) {
  const compactor = {
    due: vi.fn(async () => due),
    compact: vi.fn(async () => ({ segmentId: 's1', message: {} as never, usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 } })),
  }
  return compactor as typeof compactor & SegmentCompactor
}

describe('compaction at the start of a turn', () => {
  it("asks whether the turn's own part is due, and folds that part", async () => {
    const compactor = compactorOf(true)
    await createCompactAtStart(compactor, () => {})('conv', access, ['m1'], signal, 'ch-pay')
    expect(compactor.due).toHaveBeenCalledWith('conv', 'tiny-test-model', 'ch-pay')
    expect(compactor.compact).toHaveBeenCalledWith('conv', access, 'marks', { inputIds: ['m1'], signal, channelId: 'ch-pay' })
  })

  it('is for the main conversation when no channel is named', async () => {
    const compactor = compactorOf(true)
    await createCompactAtStart(compactor, () => {})('conv', access, [], signal)
    expect(compactor.due).toHaveBeenCalledWith('conv', 'tiny-test-model', null)
    expect(compactor.compact).toHaveBeenCalledWith('conv', access, 'marks', { inputIds: [], signal, channelId: null })
  })

  it('folds nothing when the part is not due', async () => {
    const compactor = compactorOf(false)
    expect(await createCompactAtStart(compactor, () => {})('conv', access, [], signal, 'ch-pay')).toBeNull()
    expect(compactor.compact).not.toHaveBeenCalled()
  })
})
