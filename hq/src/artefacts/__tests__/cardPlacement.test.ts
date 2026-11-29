import { describe, expect, it } from 'vitest'
import type { ThreadItem } from '../../conversations/hooks/threadBlocks'
import { END_KEY, LIVE_KEY, placeArtefactCards } from '../cardPlacement'
import { artefact } from './artefactFixture'

// Minute n of a morning; a message's number on screen is its time, but placement reads the time it was written.
const at = (n: number) => new Date(Date.UTC(2026, 10, 24, 10, n)).toISOString()
const ms = (n: number) => Date.parse(at(n))
const msg = (n: number, channelId?: string) => ({ id: `m${n}`, seq: n, createdAt: at(n), ...(channelId ? { channelId } : {}) }) as never
const turn = (key: string, minutes: number[], channelId?: string): ThreadItem =>
  ({ kind: 'turn', key, turnId: key, cards: [], words: minutes.map(n => msg(n, channelId)), set: [], made: [] }) as unknown as ThreadItem
const person = (n: number): ThreadItem => ({ kind: 'message', message: msg(n) }) as unknown as ThreadItem
const shown = (n: number) => ({ shownAfterSeq: 1, firstShownAt: at(n) })

const ids = (m: Map<string, { id: string }[]>) => Object.fromEntries([...m].map(([k, v]) => [k, v.map(a => a.id)]))

describe("an artefact card's place in the thread @SC-2243", () => {
  it('goes under the first reply written after it was first shown', () => {
    const items = [person(1), turn('t1', [2]), person(3), turn('t2', [5, 6])]
    const placed = placeArtefactCards([artefact({ id: 'a', ...shown(4) })], { items, live: false, oldestSeq: ms(1), hasMore: false })
    expect(ids(placed)).toEqual({ t2: ['a'] })
  })

  it('reads the time a message was written, not its number, which a part counts on its own', () => {
    const items = [person(1), { ...(turn('t1', [5]) as object), words: [{ id: 'x', seq: 3, createdAt: at(5) }] } as unknown as ThreadItem]
    expect(ids(placeArtefactCards([artefact({ id: 'a', ...shown(4) })], { items, live: false, oldestSeq: ms(1), hasMore: false }))).toEqual({ t1: ['a'] })
  })

  it('goes under the reply still being written, or after everything when no reply has come', () => {
    const items = [person(1), turn('t1', [2]), person(3)]
    expect(ids(placeArtefactCards([artefact({ id: 'a', ...shown(4) })], { items, live: true, oldestSeq: ms(1), hasMore: false }))).toEqual({ [LIVE_KEY]: ['a'] })
    expect(ids(placeArtefactCards([artefact({ id: 'a', ...shown(4) })], { items, live: false, oldestSeq: ms(1), hasMore: false }))).toEqual({ [END_KEY]: ['a'] })
  })

  it("draws a channel's artefact under a turn of that channel only, so in its block, and never at the end", () => {
    const items = [person(1), turn('main', [3]), turn('pay', [4], 'ch-pay'), turn('lab', [5], 'ch-lab')]
    const views = [artefact({ id: 'chan', channelId: 'ch-pay', ...shown(2) }), artefact({ id: 'none', channelId: 'ch-other', ...shown(2) })]
    expect(ids(placeArtefactCards(views, { items, live: true, oldestSeq: ms(1), hasMore: false }))).toEqual({ pay: ['chan'] })
  })

  it('waits for its page when shown before the oldest message loaded, and leaves drafts, the deleted and Share snapshots out', () => {
    const items = [person(10), turn('t', [11])]
    const views = [
      artefact({ id: 'old', ...shown(4) }),
      artefact({ id: 'draft', state: 'draft', ...shown(10) }), artefact({ id: 'gone', state: 'deleted', ...shown(10) }),
      artefact({ id: 'snapshot', shownAfterSeq: null, firstShownAt: at(10) }),
    ]
    expect(ids(placeArtefactCards(views, { items, live: false, oldestSeq: ms(10), hasMore: true }))).toEqual({})
    // Everything is loaded: an old one is drawn where it belongs.
    expect(ids(placeArtefactCards([artefact({ id: 'old', ...shown(4) })], { items, live: false, oldestSeq: ms(10), hasMore: false }))).toEqual({ t: ['old'] })
  })

  it('keeps cards in one reply in the order they were first shown', () => {
    const items = [person(1), turn('t', [5])]
    const placed = placeArtefactCards([
      artefact({ id: 'second', shownAfterSeq: 1, firstShownAt: '2026-11-24T10:00:02.000Z' }),
      artefact({ id: 'first', shownAfterSeq: 1, firstShownAt: '2026-11-24T10:00:01.000Z' }),
    ], { items, live: false, oldestSeq: ms(0), hasMore: false })
    expect(ids(placed)).toEqual({ t: ['first', 'second'] })
  })
})
