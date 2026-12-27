/** When an open page is handed its changed data instead of being loaded again (useArtefactOpen). */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/client/operations', () => ({ openArtefact: vi.fn() }))

import { redrawOf } from '../hooks/useArtefactOpen'
import type { FramedArtefact } from '../rows'
import type { ArtefactOpenAnswer } from '../tickets'

const ready = (path = 'index.html') => ({ state: 'ready', path, link: 'l', expiresAt: 'e' }) as unknown as ArtefactOpenAnswer
const view = (at: string, hashes?: Record<string, string>) => ({ id: 'a', title: 'T', kind: 'page', entry: 'index.html', files: [], updatedAt: at, hashes }) as unknown as FramedArtefact
const one = { 'index.html': 'i', 'a.json': '1', 'b.json': '1' }

describe('redrawOf @SC-2669', () => {
  it('gathers all that changed since the page was opened, over several publishes', () => {
    const first = redrawOf({ answer: ready(), view: view('1', one) }, ready(), view('2', { ...one, 'a.json': '2' }))
    expect(first).toEqual({ openedAt: '1', changed: ['a.json'] })
    const second = redrawOf({ answer: ready(), view: view('2', { ...one, 'a.json': '2' }), redraw: first }, ready(), view('3', { ...one, 'b.json': '2' }))
    expect(second).toEqual({ openedAt: '1', changed: ['a.json', 'b.json'] })
  })
  it('is nothing for the first opening, a file shown that is no page, a changed page, an artefact with no hashes, or Try again', () => {
    const next = view('2', { ...one, 'a.json': '2' })
    expect(redrawOf({}, ready(), next)).toBeUndefined()
    expect(redrawOf({ answer: ready('a.json'), view: view('1', one) }, ready('a.json'), next)).toBeUndefined()
    expect(redrawOf({ answer: ready(), view: view('1', one) }, ready(), view('2', { ...one, 'index.html': 'i2' }))).toBeUndefined()
    expect(redrawOf({ answer: ready(), view: view('1') }, ready(), view('2'))).toBeUndefined()
    expect(redrawOf({ answer: ready(), view: next }, ready(), next)).toBeUndefined()
    expect(redrawOf({ answer: { state: 'deleted' } as unknown as ArtefactOpenAnswer, view: view('1', one) }, ready(), next)).toBeUndefined()
  })
})
