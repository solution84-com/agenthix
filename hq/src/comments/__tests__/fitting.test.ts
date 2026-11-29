/**
 * Where a message carrying comments goes (comments spec sections 6 and 8; security rules 4 and 5): into a part all of
 * whose readers can see every comment, or the comment's place's channel, never wider; a reply fitted again when sent.
 *
 * Launch plan: Sam and Mia. Both access Storefront; only Sam accesses Payments.
 */
import { describe, expect, it } from 'vitest'
import type { CommentWhere } from '../access'
import { fitReply, fitSend, NOT_HERE_PLACE, NOT_HERE_PLACES, NOT_HERE_RECORD, NOT_POSTABLE, NOT_SENT_HERE, type FitDeps } from '../fitting'
import { accessOf, ART, placeFile, readersOf, type World } from './fixtures'

const MAIN = { channelId: null, place: null }

function deps(w: World, open: Record<string, string> = {}): FitDeps {
  const a = accessOf(w)
  return { ...readersOf(w), location: a.location, part: a.part, async channelOf(_c, place) { return open[place] ?? null } }
}

const world = (over: Partial<World> = {}): World => ({
  places: { sam: ['project:store', 'project:pay', 'project:ads'], mia: ['project:store'] },
  parts: {
    'launch|': { sam: true, mia: true },
    'launch|ch-pay': { sam: true },
    'launch|@project:pay': { sam: true },
    'launch|@project:ads': { sam: true },
    'launch|@project:store': { sam: true, mia: true },
  },
  ...over,
})

const onFile = (project: string): CommentWhere => ({ file: placeFile(project), conversationId: null, channelId: null })
const onArtefact = (conversationId: string, channelId: string | null): CommentWhere => ({ file: { artefact: ART, path: 'index.html' }, conversationId, channelId })

describe('Send to chat (rule 4) @SC-2257', () => {
  it('goes where asked when every reader there can see the file', async () => {
    expect(await fitSend([onFile('store')], 'launch', MAIN, 'sam', deps(world()))).toEqual({ target: MAIN })
  })

  it('from the main conversation, goes into the place\'s channel when not everyone can see the file, opened with the message', async () => {
    expect(await fitSend([onFile('pay')], 'launch', MAIN, 'sam', deps(world()))).toEqual({ target: { channelId: null, place: 'project:pay' } })
    expect(await fitSend([onFile('pay')], 'launch', MAIN, 'sam', deps(world(), { 'project:pay': 'ch-pay' })))
      .toEqual({ target: { channelId: 'ch-pay', place: 'project:pay' } })
  })

  it('carries a comment everyone can see with it into that channel', async () => {
    expect(await fitSend([onFile('store'), onFile('pay')], 'launch', MAIN, 'sam', deps(world(), { 'project:pay': 'ch-pay' })))
      .toEqual({ target: { channelId: 'ch-pay', place: 'project:pay' } })
  })

  it('never moves a message asked for a channel: it fits there or is refused', async () => {
    const w = world({ parts: { ...world().parts, 'launch|ch-store': { sam: true, mia: true } } })
    expect(await fitSend([onFile('pay')], 'launch', { channelId: 'ch-store', place: 'project:store' }, 'sam', deps(w))).toEqual({ refused: NOT_HERE_PLACE })
    expect(await fitSend([onFile('pay')], 'launch', { channelId: 'ch-pay', place: 'project:pay' }, 'sam', deps(w))).toEqual({ target: { channelId: 'ch-pay', place: 'project:pay' } })
  })

  it('refuses comments of two places not everyone can see, whole', async () => {
    expect(await fitSend([onFile('pay'), onFile('ads')], 'launch', MAIN, 'sam', deps(world()))).toEqual({ refused: NOT_HERE_PLACES })
  })

  it('refuses another conversation\'s artefact, and a main-conversation artefact\'s comment going into a channel', async () => {
    expect(await fitSend([onArtefact('other', null)], 'launch', MAIN, 'sam', deps(world()))).toEqual({ refused: NOT_HERE_RECORD })
    expect(await fitSend([onArtefact('launch', null), onFile('pay')], 'launch', MAIN, 'sam', deps(world()))).toEqual({ refused: NOT_HERE_RECORD })
  })

  it('refuses a channel the sender would not read', async () => {
    const w = world({ places: { ...world().places, leo: ['project:pay'] }, parts: { ...world().parts, 'launch|': { sam: true, mia: true, leo: true } } })
    expect(await fitSend([onFile('pay')], 'launch', MAIN, 'leo', deps(w))).toEqual({ refused: NOT_HERE_PLACE })
  })

  it('in a task\'s thread, which has no channels, refuses what the main part cannot take', async () => {
    const w = world({ parts: { 'launch|': { sam: true, mia: true } } })
    expect(await fitSend([onFile('pay')], 'launch', MAIN, 'sam', deps(w))).toEqual({ refused: NOT_HERE_PLACE })
  })
})

describe('a reply from the thread, fitted again when sent (rule 5; plan 6.10)', () => {
  const at = (s: number) => new Date(Date.UTC(2026, 10, 26, 9, 0, s))

  it('goes to the part the comment was sent in while it still fits', async () => {
    const sends = [{ conversationId: 'launch', channelId: null, at: at(1) }]
    expect(await fitReply(onFile('store'), sends, [], 'launch', null, 'sam', deps(world()))).toEqual({ target: MAIN })
  })

  it('goes into the comment\'s place\'s channel when that part\'s readers can no longer all see it', async () => {
    // Sent to the main conversation while both accessed Payments; Mia has lost it since.
    const sends = [{ conversationId: 'launch', channelId: null, at: at(1) }]
    expect(await fitReply(onFile('pay'), sends, [], 'launch', null, 'sam', deps(world(), { 'project:pay': 'ch-pay' })))
      .toEqual({ target: { channelId: 'ch-pay', place: 'project:pay' } })
    expect(await fitReply(onFile('pay'), sends, [], 'launch', null, 'sam', deps(world())))
      .toEqual({ target: { channelId: null, place: 'project:pay' } })
  })

  it('goes to the latest part it was sent in that the sender may post in', async () => {
    const sends = [{ conversationId: 'launch', channelId: null, at: at(1) }, { conversationId: 'launch', channelId: 'ch-pay', at: at(2) }]
    expect(await fitReply(onFile('store'), sends, [], 'launch', null, 'sam', deps(world()))).toEqual({ target: { channelId: 'ch-pay', place: null } })
    expect(await fitReply(onFile('store'), sends, [], 'launch', null, 'mia', deps(world()))).toEqual({ target: MAIN })
  })

  it('refuses a comment never sent here, a part asked for it was not sent in, and parts the sender cannot post in', async () => {
    const sends = [{ conversationId: 'launch', channelId: 'ch-pay', at: at(1) }]
    expect(await fitReply(onFile('store'), [], [], 'launch', null, 'sam', deps(world()))).toEqual({ refused: NOT_SENT_HERE })
    expect(await fitReply(onFile('store'), [{ conversationId: 'other', channelId: null, at: at(1) }], [], 'launch', null, 'sam', deps(world()))).toEqual({ refused: NOT_SENT_HERE })
    // Never wider: a reply to a comment sent in a channel is not taken into the main conversation.
    expect(await fitReply(onFile('store'), sends, [], 'launch', MAIN, 'sam', deps(world()))).toEqual({ refused: NOT_SENT_HERE })
    expect(await fitReply(onFile('store'), sends, [], 'launch', null, 'mia', deps(world()))).toEqual({ refused: NOT_POSTABLE })
  })

  it('refuses, rather than moves, an artefact\'s comment whose part no longer fits', async () => {
    const sends = [{ conversationId: 'launch', channelId: null, at: at(1) }]
    expect(await fitReply(onArtefact('launch', 'ch-pay'), sends, [], 'launch', null, 'sam', deps(world()))).toEqual({ refused: NOT_HERE_RECORD })
  })

  it('refuses when the channel it would go to is one the sender does not read', async () => {
    const w = world({ places: { ...world().places, mia: ['project:store', 'project:ads'] }, parts: { ...world().parts, 'launch|': { sam: true, mia: true, leo: true } } })
    // Mia sees the ads file, but Leo in the main conversation does not; Mia is not among the Ads channel's readers here.
    expect(await fitReply(onFile('ads'), [{ conversationId: 'launch', channelId: null, at: at(1) }], [], 'launch', null, 'mia', deps(w))).toEqual({ refused: NOT_HERE_PLACE })
  })

  it('takes further comments with the reply only where they fit too', async () => {
    const sends = [{ conversationId: 'launch', channelId: null, at: at(1) }]
    expect(await fitReply(onFile('pay'), sends, [onArtefact('launch', null)], 'launch', null, 'sam', deps(world()))).toEqual({ refused: NOT_HERE_RECORD })
  })
})
