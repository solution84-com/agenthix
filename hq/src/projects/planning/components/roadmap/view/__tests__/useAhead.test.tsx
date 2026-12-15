// @vitest-environment jsdom
/** What is ticked shows at once, and quick ticks all count, while the address follows (roadmap.md RD5b). */
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { asHeld, type ChosenFilters } from '../../../../paths'
import { useAhead } from '../useAhead'
import { withTicked } from '../viewWords'

it('shows each change at once, builds each on the last, and never goes back while the address catches up @SC-2479', () => {
  const onSet = vi.fn()
  const { result, rerender } = renderHook(({ held }) => useAhead<string[]>(held, onSet), { initialProps: { held: [] as string[] } })
  act(() => { result.current[1](now => [...now, 'a']); result.current[1](now => [...now, 'b']) })
  expect(result.current[0]).toEqual(['a', 'b'])
  expect(onSet.mock.calls.map(c => c[0])).toEqual([['a'], ['a', 'b']])
  rerender({ held: ['a'] })
  expect(result.current[0]).toEqual(['a', 'b'])
  rerender({ held: ['a', 'b'] })
  expect(result.current[0]).toEqual(['a', 'b'])
  // Back, or Clear.
  rerender({ held: [] })
  expect(result.current[0]).toEqual([])
  act(() => { result.current[1](now => [...now, 'c']) })
  expect(result.current[0]).toEqual(['c'])
})

it.each([
  ['another filter first', { priorities: ['HIGH'] }, [['from', 'BAKE'], ['from', 'VANS']]],
  ['Medium before High', {}, [['priorities', 'MEDIUM'], ['priorities', 'HIGH']]],
] as [string, ChosenFilters, ['from' | 'priorities', string][]][])('knows its own change though the address writes it in another order: %s @SC-2479', (_, start, ticks) => {
  const sent: ChosenFilters[] = []
  const { result, rerender } = renderHook(({ held }) => useAhead<ChosenFilters>(held, (next) => { sent.push(next) }, asHeld), { initialProps: { held: start } })
  const tick = ([key, value]: ['from' | 'priorities', string]) => act(() => { result.current[1](now => withTicked(now, key, value, true)) })
  ticks.forEach(tick)
  const both = result.current[0]
  rerender({ held: asHeld(sent[0]!) })
  expect(result.current[0]).toEqual(both)
  tick(['from', 'OVEN'])
  expect(result.current[0]).toEqual(asHeld(withTicked(both, 'from', 'OVEN', true)))
})
