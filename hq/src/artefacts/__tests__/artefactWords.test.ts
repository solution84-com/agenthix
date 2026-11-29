import { describe, expect, it } from 'vitest'
import { NOW, ago, artefact } from './artefactFixture'
import {
  agoWords, cardLine, deletedWords, fileBadgeWords, frameAnswerOf, groupByRecency, inShownOrder, updatedWords,
} from '../artefactWords'

describe('what the artefact screens say', () => {
  it('says how long ago, in the words of the references', () => {
    expect(agoWords(ago(10_000), NOW)).toBe('just now')
    expect(agoWords(ago(12 * 60_000), NOW)).toBe('12 min ago')
    expect(agoWords(ago(2 * 3_600_000), NOW)).toBe('2 h ago')
    expect(agoWords('2026-11-23T09:00:00.000Z', NOW)).toBe('yesterday')
    expect(agoWords('2026-11-03T09:00:00.000Z', NOW)).toBe('3 Nov')
    expect(agoWords(null, NOW)).toBe('')
  })

  it("gives the card's line its kind, its files and when it changed", () => {
    expect(cardLine(artefact(), NOW)).toBe('Page · 3 files · updated just now')
    expect(cardLine(artefact({ kind: 'diagram', files: [{ path: 'flow.mmd', size: 9 }], updatedAt: ago(12 * 60_000) }), NOW)).toBe('Diagram · updated 12 min ago')
    expect(updatedWords(ago(5_000), NOW)).toBe('Updated just now')
  })

  it('says when a deleted artefact goes', () => {
    const at = ago(60_000)
    expect(deletedWords({ deletedAt: at, goneAt: new Date(Date.parse(at) + 30 * 86_400_000).toISOString() }, NOW)).toBe('Deleted today · gone in 30 days')
  })

  it('groups by Today, This week and Older, and steps in the order first shown', () => {
    const groups = groupByRecency([
      artefact({ id: 'a', updatedAt: ago(1000) }), artefact({ id: 'b', updatedAt: ago(3 * 86_400_000) }), artefact({ id: 'c', updatedAt: ago(30 * 86_400_000) }),
    ], NOW)
    expect(groups.map(g => [g.label, g.rows.map(r => r.id)])).toEqual([['Today', ['a']], ['This week', ['b']], ['Older', ['c']]])
    expect(inShownOrder([artefact({ id: 'x', firstShownAt: ago(10) }), artefact({ id: 'y', firstShownAt: ago(1000) })]).map(a => a.id)).toEqual(['y', 'x'])
  })

  it("makes the frame's answer from the record: a page by its entry, a version from its last publish", () => {
    const view = artefact()
    const answer = frameAnswerOf(view, { state: 'ready', link: 'https://files.example/t/a.b.c/index.html', base: 'https://files.example/t/a.b.c', path: 'index.html', expiresAt: 1 })
    expect(answer).toMatchObject({ state: 'ready', previewLink: 'https://files.example/t/a.b.c/index.html', facts: { name: 'index.html', kind: 'page', size: 1200 } })
    const republished = frameAnswerOf({ ...view, updatedAt: ago(1) }, { state: 'ready', link: 'x', base: null, path: 'index.html', expiresAt: 1 })
    expect(republished.state === 'ready' && answer.state === 'ready' && republished.facts.version !== answer.facts.version).toBe(true)
    // One of its files, opened from Files (n), is drawn as that file: an HTML file of a page as code.
    const css = frameAnswerOf(view, { state: 'ready', link: 'y', base: 'b', path: 'style.css', expiresAt: 1 })
    expect(css.state === 'ready' && css.facts.kind).toBe('code')
    const other = frameAnswerOf(artefact({ kind: 'other', entry: 'data.bin', files: [{ path: 'data.bin', size: 5 }] }), { state: 'ready', link: 'z', base: null, path: 'data.bin', expiresAt: 1 })
    expect(other.state === 'ready' && other.facts.kind).toBe('none')
    const bare = frameAnswerOf(view, { state: 'no-files-address', link: 'https://h/t/a.b.c', base: null, path: 'index.html', expiresAt: 1 })
    expect(bare).toMatchObject({ state: 'no-files-address', downloadLink: 'https://h/t/a.b.c', facts: { kind: 'page' } })
    expect(fileBadgeWords('style.css')).toBe('File · CSS')
    expect(fileBadgeWords('notes.md')).toBe('File · Markdown')
  })
})
