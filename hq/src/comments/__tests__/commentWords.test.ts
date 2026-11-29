import { describe, expect, it } from 'vitest'
import type { CommentSendView, CommentView } from '@agenthix/core'
import {
  commentTargetOf, fileStateWords, numbersOf, openTabWords, partName, replyChoices, seenByWords, sendLines, viewerTargetOfComment,
} from '../commentWords'

const comment = (id: string, at: string, over: Partial<CommentView> = {}): CommentView => ({
  id, file: { artefact: '20261124T091502114Z-a1b2c3d4', path: 'index.html' }, sourcePlace: null, by: 'u1', at,
  part: { kind: 'lines', lines: [1, 1], text: 'x' }, fromPage: false, fileFingerprint: null, fileVersion: null, versions: null,
  says: 'words', state: 'open', resolved: null, missingSince: null, fileState: 'same', editedAt: null, toReview: false,
  mayChange: false, mayPost: true, replies: [], sends: [], ...over,
})

const send = (conversation: CommentSendView['conversation']): CommentSendView => ({ conversation, messageId: null, by: 'u1', at: '2026-11-25T10:00:00Z', asReply: false })

describe('the comments screens\' words @SC-2262', () => {
  it('says who sees them', () => {
    expect(seenByWords({ kind: 'place', place: 'project:p1', name: 'Storefront' })).toBe('Seen by everyone in Storefront')
    expect(seenByWords({ kind: 'conversation', conversationId: 'c1', title: 'Launch plan', channelPlace: null, channelName: null })).toBe('Seen by the members of Launch plan')
    expect(seenByWords({ kind: 'conversation', conversationId: 'c1', title: 'Launch plan', channelPlace: 'project:p2', channelName: 'Payments' })).toBe("Seen by the members of Launch plan's Payments channel")
  })

  it('numbers comments by when they were made, across Open and Resolved', () => {
    const numbers = numbersOf([comment('b', '2026-11-25T10:02:00Z'), comment('c', '2026-11-25T10:03:00Z')], [comment('a', '2026-11-25T10:01:00Z', { state: 'resolved' })])
    expect([...numbers]).toEqual([['a', 1], ['b', 2], ['c', 3]])
  })

  it('names a part by its quote, or by what it is', () => {
    expect(partName({ kind: 'block', lines: [3, 3], text: '| Starter | One shop | £9 |' })).toBe('Starter · One shop · £9')
    expect(partName({ kind: 'block', lines: [1, 1], text: '## Delivery' })).toBe('Delivery')
    expect(partName({ kind: 'area', area: [0, 0, 1, 1] })).toBe('The whole picture')
  })

  // "An area" on a comment and its chip said nothing about which area.
  it('names an area by where its box is', () => {
    expect(partName({ kind: 'area', area: [0.7, 0.05, 0.25, 0.2] })).toBe('Area, top right')
    expect(partName({ kind: 'area', area: [0.05, 0.7, 0.2, 0.25] })).toBe('Area, bottom left')
    expect(partName({ kind: 'area', area: [0.4, 0.4, 0.2, 0.2] })).toBe('Area, in the middle')
    expect(partName({ kind: 'area', area: [0.4, 0.05, 0.2, 0.2] })).toBe('Area, top')
    expect(partName({ kind: 'area', area: [0.05, 0.4, 0.2, 0.2] })).toBe('Area, left')
    expect(partName({ kind: 'area', area: [0.7, 0.4, 0.25, 0.2], page: 3 })).toBe('Area, right, page 3')
    expect(partName({ kind: 'area', area: [0, 0, 1, 1], page: 2 })).toBe('The whole of page 2')
  })

  // The owner, 28 Nov: an agent's reply is already there to review, and accepting it resolves the comment.
  it('counts the open comments on the Open tab, with no "to review"', () => {
    expect(openTabWords(3)).toBe('Open · 3')
    expect(openTabWords(1)).toBe('Open · 1')
  })

  it('names a conversation only to its readers, and each once', () => {
    const lp = { id: 'c1', title: 'Launch plan', channelPlace: null }
    expect(sendLines([send(lp), send(null), send(lp)])).toEqual(['sent to Launch plan', 'sent to a conversation'])
  })

  it('offers a reply only to conversations the reader can read, the latest first', () => {
    const a = { id: 'c1', title: 'Launch plan', channelPlace: null }
    const b = { id: 'c2', title: 'Pricing', channelPlace: null }
    expect(replyChoices(comment('x', 'a', { sends: [send(a), send(null), send(b)] }))).toEqual([{ id: 'c2', title: 'Pricing' }, { id: 'c1', title: 'Launch plan' }])
    expect(replyChoices(comment('x', 'a'))).toEqual([])
  })

  // The owner, 28 Nov: an agent moves a comment's pin when it changes the part, so the one state left is Unpinned, when
  // what it pointed at was removed; no Part changed, no File changed.
  it('says Unpinned, the one state, only for an open comment, with why on hover', () => {
    const headline = { kind: 'element' as const, element: 'h1', text: 'Storefront 2.0 launches 1 December 2026' }
    expect(fileStateWords({ state: 'open', fileState: 'missing', part: headline }, false))
      .toEqual({ tag: 'Unpinned', why: 'The file this pointed at was moved or deleted, so it has no pin.' })
    expect(fileStateWords({ state: 'open', fileState: 'changed', part: headline }, true))
      .toEqual({ tag: 'Unpinned', why: 'What this pointed at was removed, so it has no pin.' })
    expect(fileStateWords({ state: 'open', fileState: 'changed', part: { kind: 'area', area: [0.1, 0.1, 0.2, 0.2] } }, true))
      .toEqual({ tag: 'Unpinned', why: 'What this pointed at was removed, so it has no pin.' })
    expect(fileStateWords({ state: 'open', fileState: 'changed', part: { kind: 'area', area: [0, 0, 1, 1], page: 2 } }, false)).toBeNull()
    expect(fileStateWords({ state: 'open', fileState: 'same', part: { kind: 'area', area: [0, 0, 1, 1] } }, false)).toBeNull()
    expect(fileStateWords({ state: 'open', fileState: 'changed', part: { kind: 'lines', lines: [1, 1], text: 'x' } }, false)).toBeNull()
    expect(fileStateWords({ state: 'resolved', fileState: 'changed' }, true)).toBeNull()
    // An agent's reply said its change removed the part: Unpinned at once, before the view has looked.
    expect(fileStateWords({ state: 'open', fileState: 'changed', removed: true, part: headline }, false))
      .toEqual({ tag: 'Unpinned', why: 'What this pointed at was removed, so it has no pin.' })
    expect(fileStateWords({ state: 'resolved', fileState: 'changed', removed: true }, false)).toBeNull()
  })

  it('names what is open as a comment target, and nothing for what takes no comments', () => {
    const loc = { ownerType: 'project' as const, ownerId: 'p1' }
    expect(commentTargetOf({ kind: 'file', ref: { space: 'place', loc, path: 'files/pricing.md' }, placePath: null, from: { kind: 'page' } }))
      .toEqual({ loc: { ownerType: 'project', ownerId: 'p1', workspaceId: null, taskId: null }, path: 'files/pricing.md' })
    expect(commentTargetOf({ kind: 'file', ref: { space: 'place', loc, path: 'a.md', commit: 'a'.repeat(40) }, placePath: null, from: { kind: 'page' } })).toBeNull()
    expect(commentTargetOf({ kind: 'file', ref: { space: 'knowledge', owner: { ownerType: 'org', ownerId: 'o' } as never, path: 'a.md' }, placePath: null, from: { kind: 'page' } })).toBeNull()
    expect(commentTargetOf({ kind: 'attachment', conversationId: 'c1', id: 'a1', name: 'x.png', from: { kind: 'page' } })).toEqual({ attachment: 'a1' })
    expect(commentTargetOf({ kind: 'artefact', id: 'art', from: { kind: 'page' } }, 'index.html')).toEqual({ artefact: 'art', path: 'index.html' })
    expect(commentTargetOf({ kind: 'artefact', id: 'art', from: { kind: 'page' } })).toBeNull()
  })

  it('opens a comment\'s file in Comments mode at that comment', () => {
    const from = { kind: 'conversation' as const, conversationId: 'c1' }
    expect(viewerTargetOfComment(comment('20261125T100000000Z-0000000a', 'a'), from)).toEqual({ kind: 'artefact', id: '20261124T091502114Z-a1b2c3d4', file: 'index.html', from, comment: '20261125T100000000Z-0000000a' })
  })
})
