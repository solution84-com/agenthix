import { describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ demo: false, findMany: vi.fn(), peopleByIds: vi.fn() }))
vi.mock('wasp/server', () => ({ prisma: { user: { findMany: h.findMany } }, HttpError: class extends Error {} }))
vi.mock('../../server/identity/people', () => ({ peopleByIds: h.peopleByIds }))
vi.mock('../../demo/visitors', () => ({ hideOtherVisitors: (id: string) => (h.demo ? { hidden: id } : {}) }))

import type { CommentView } from '@agenthix/core'
import { nameDeps, withNames, type NameDeps } from '../names'
import { placeFile } from './fixtures'

const view = (over: Partial<CommentView> = {}): CommentView => ({
  id: 'c1', file: placeFile('store'), sourcePlace: 'project:store', by: 'sam', at: '2026-11-25T10:48:00Z',
  part: { kind: 'lines', lines: [1, 1], text: 'x' }, fromPage: false, fileFingerprint: null, fileVersion: null, versions: null,
  says: 'Why?', state: 'resolved', resolved: { by: 'mia', at: '2026-11-25T11:00:00Z' }, missingSince: null, fileState: 'same',
  editedAt: null, toReview: false, mayChange: false, mayPost: false,
  replies: [
    { id: 'r1', by: { kind: 'agent', id: 'kernel' }, at: '2026-11-25T10:50:00Z', says: null, movedFrom: null, mayChange: false, editedAt: null },
    { id: 'r2', by: { kind: 'agent', id: 'gone' }, at: '2026-11-25T10:51:00Z', says: 'x', movedFrom: null, mayChange: false, editedAt: null },
  ],
  sends: [{ conversation: null, messageId: null, by: 'ana', at: '2026-11-25T10:49:00Z', asReply: false }],
  ...over,
})

describe("a comment's names, from hq at each read @SC-2253", () => {
  it('names the author, who resolved it, each reply and each sender, reading each kind once for every view', async () => {
    const deps: NameDeps = {
      people: vi.fn(async (ids: string[]) => new Map(ids.map(id => [id, { name: id === 'sam' ? 'Former member' : id.toUpperCase(), avatarUrl: id === 'mia' ? '/p/mia.png' : null }]))),
      agents: vi.fn(async () => new Map([['kernel', { name: 'Kernel', avatarUrl: '/a/kernel.png' }]])),
    }
    const [a, b] = await withNames([view(), view({ id: 'c2', by: 'kim', resolved: null, replies: [], sends: [] })], 'sam', deps)
    expect(a.names).toEqual({
      'person:sam': { name: 'Former member', avatarUrl: null },
      'person:mia': { name: 'MIA', avatarUrl: '/p/mia.png' },
      'person:ana': { name: 'ANA', avatarUrl: null },
      'agent:kernel': { name: 'Kernel', avatarUrl: '/a/kernel.png' },
    })
    // An agent hq no longer has is left out: the screen reads "An agent".
    expect(a.names?.['agent:gone']).toBeUndefined()
    expect(b.names).toEqual({ 'person:kim': { name: 'KIM', avatarUrl: null } })
    expect(deps.people).toHaveBeenCalledTimes(1)
    expect((deps.people as ReturnType<typeof vi.fn>).mock.calls[0][0].sort()).toEqual(['ana', 'kim', 'mia', 'sam'])
    expect((deps.people as ReturnType<typeof vi.fn>).mock.calls[0][1]).toBe('sam')
    expect(deps.agents).toHaveBeenCalledWith(['kernel', 'gone'])
  })

  it('on the public demo names no other visitor, as the lists of people do not', async () => {
    h.demo = true
    h.findMany.mockResolvedValue([{ id: 'mia' }])
    h.peopleByIds.mockImplementation(async (ids: string[]) => new Map(ids.map(id => [id, { name: id, avatarUrl: null }])))
    const shown = await nameDeps.people(['mia', 'visitor'], 'me')
    expect([...shown.keys()]).toEqual(['mia'])
    expect(h.findMany).toHaveBeenCalledWith({ where: { AND: [{ id: { in: ['mia', 'visitor'] } }, { hidden: 'me' }] }, select: { id: true } })
    h.demo = false
    h.findMany.mockClear()
    expect([...(await nameDeps.people(['mia', 'visitor'], 'me')).keys()]).toEqual(['mia', 'visitor'])
    expect(h.findMany).not.toHaveBeenCalled()
  })
})
