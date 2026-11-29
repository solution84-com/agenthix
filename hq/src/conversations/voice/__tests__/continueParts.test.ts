/**
 * Words spoken on (`continue`) act only on the main conversation (collaboration safeguards, section 8; security rule
 * 24): the browser names the turn they follow, and a turn this voice did not speak that is a channel's (a conversation
 * of one person may still have channels), another conversation's, or not the holder's, is neither stopped nor joined.
 * The words are a spoken message of their own, in the main conversation.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  inferenceTurn: { findFirst: vi.fn() },
  conversationMessage: { findFirst: vi.fn(async () => null) },
  userSettings: { findUnique: vi.fn(async () => null) },
}))
vi.mock('wasp/server', () => ({ prisma: db }))
const partOfTurn = vi.hoisted(() => vi.fn())
vi.mock('../../store/routing', () => ({ partOfTurn }))
vi.mock('../../coordinator/admission', () => ({ admitMessage: vi.fn(async () => ({})) }))
vi.mock('../../coordinator/events', () => ({ conversationEvents: { message: vi.fn(), messageUpdated: vi.fn() } }))
vi.mock('../../coordinator/scheduler', () => ({ scheduleConversation: vi.fn(), stopRunningTurn: vi.fn() }))
vi.mock('../../store/messages', () => ({
  joinSpokenWords: vi.fn(async () => null), joinWaitingWords: vi.fn(async () => null),
  readEncouragement: vi.fn(async () => null), updateMessage: vi.fn(),
}))
const session = vi.hoisted(() => ({
  holderId: 'leo', trailedOff: false, wentOnAfter: null, wentOnAfterHold: false,
  activity: vi.fn(), spoke: vi.fn(() => false), wasHeld: vi.fn(() => false), joinedMessage: vi.fn(() => undefined), joined: vi.fn(),
}))
vi.mock('../service', () => ({ heldBySpeaker: vi.fn(async () => session), cancelReply: vi.fn(async () => undefined) }))

import { admitMessage } from '../../coordinator/admission'
import { joinSpokenWords } from '../../store/messages'
import { cancelReply } from '../service'
import { continueVoice } from '../continue'

beforeEach(() => { vi.clearAllMocks(); session.spoke.mockReturnValue(false) })

const admitted = () => expect(admitMessage).toHaveBeenCalledWith(expect.objectContaining({ conversationId: 'c1', text: 'and Lab too', spoken: true }), 'leo')

describe('words spoken on, naming a turn voice did not speak', () => {
  it('a channel\'s turn of the holder\'s own: not stopped, not joined; the words go to the main conversation', async () => {
    db.inferenceTurn.findFirst.mockResolvedValueOnce({ actingUserId: 'leo' })
    partOfTurn.mockResolvedValueOnce('ch-own')
    await continueVoice('s1', 'leo', 'c1', 't-channel', 'and Lab too')
    expect(cancelReply).not.toHaveBeenCalled()
    expect(joinSpokenWords).not.toHaveBeenCalled()
    admitted()
  })

  it('a turn not the holder\'s in the main conversation: not stopped, not joined', async () => {
    db.inferenceTurn.findFirst.mockResolvedValueOnce({ actingUserId: 'mia' })
    await continueVoice('s1', 'leo', 'c1', 't-mia', 'and Lab too')
    expect(cancelReply).not.toHaveBeenCalled()
    expect(joinSpokenWords).not.toHaveBeenCalled()
    admitted()
  })

  it('a turn of another conversation: not stopped, not joined', async () => {
    db.inferenceTurn.findFirst.mockResolvedValueOnce(null)
    await continueVoice('s1', 'leo', 'c1', 't-elsewhere', 'and Lab too')
    expect(cancelReply).not.toHaveBeenCalled()
    admitted()
  })

  it('the holder\'s own turn in the main conversation: cut, and the words join its message, as before', async () => {
    db.inferenceTurn.findFirst.mockResolvedValueOnce({ actingUserId: 'leo' })
    partOfTurn.mockResolvedValueOnce(null)
    await continueVoice('s1', 'leo', 'c1', 't-main', 'and Lab too')
    expect(cancelReply).toHaveBeenCalledWith(session, 'c1', 't-main', -1, true)
    expect(joinSpokenWords).toHaveBeenCalledWith('c1', 'leo', 't-main', 'and Lab too', expect.any(Number))
  })

  it('a turn this voice spoke: cut without asking the database', async () => {
    session.spoke.mockReturnValue(true)
    await continueVoice('s1', 'leo', 'c1', 't-spoken', 'and Lab too')
    expect(db.inferenceTurn.findFirst).not.toHaveBeenCalled()
    expect(cancelReply).toHaveBeenCalled()
  })
})
