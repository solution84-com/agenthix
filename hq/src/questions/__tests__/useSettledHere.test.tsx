// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { QuestionView } from '../operations'
import { useSettledHere } from '../components/useSettledHere'

const q = (id: string, state: QuestionView['state'] = 'OPEN') => ({ id, state }) as QuestionView
const seen = (list: readonly QuestionView[]) => list.map(x => `${x.id} ${x.state}`)
const use = (given: QuestionView[], givenAt: number, openId: string | null = null) =>
  renderHook(p => useSettledHere({ ...p, order: l => [...l] }), { initialProps: { given, givenAt, openId } })

describe('the questions a list shows @SC-2658', () => {
  it('keeps one settled here, before and after the list is read again, and shows it open once that is what was read', () => {
    const { result, rerender } = use([q('a'), q('b')], Date.now() - 1000)
    act(() => result.current.keep(q('a', 'DISMISSED')))
    expect(seen(result.current.shown)).toEqual(['a DISMISSED', 'b OPEN'])
    rerender({ given: [q('b')], givenAt: Date.now() + 1000, openId: null })
    expect(seen(result.current.shown).sort()).toEqual(['a DISMISSED', 'b OPEN'])
    rerender({ given: [q('a'), q('b')], givenAt: Date.now() + 2000, openId: null })
    expect(seen(result.current.shown)).toEqual(['a OPEN', 'b OPEN'])
  })

  it('keeps one that left the list only while it is open on the screen', () => {
    const { result, rerender } = use([q('a')], Date.now(), 'a')
    act(() => result.current.keep(q('a')))
    rerender({ given: [], givenAt: Date.now() + 1000, openId: 'a' })
    expect(seen(result.current.shown)).toEqual(['a OPEN'])
    rerender({ given: [], givenAt: Date.now() + 1000, openId: null })
    expect(result.current.shown).toEqual([])
  })

  it('lets an older answer that comes later change nothing', () => {
    const { result } = use([], Date.now() - 1000, 'a')
    act(() => result.current.keep(q('a')))
    act(() => result.current.keepAsOf(q('a', 'ANSWERED'), Date.now() - 500))
    expect(seen(result.current.shown)).toEqual(['a OPEN'])
  })
})
