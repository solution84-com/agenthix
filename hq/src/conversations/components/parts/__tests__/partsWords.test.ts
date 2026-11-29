import { describe, expect, it } from 'vitest'
import type { ConversationPartView } from '@agenthix/core'
import {
  lostLine, isPlaceAnswerLine, placeMark, privateAnswerWords, readersLine, sendRef, shareWarning, sharedFromWords, sharedText, toLabel,
} from '../partsWords'
import { uploadPlace } from '../uploadPlace'

const payments: Extract<ConversationPartView, { kind: 'place' }> = { kind: 'place', channelId: 'ch-1', place: 'project:p2', name: 'Payments', people: ['sam'] }
const others = [
  { kind: 'person' as const, id: 'mia', name: 'Mia' },
  { kind: 'agent' as const, id: 'k', name: 'Kernel' },
  { kind: 'agent' as const, id: 's', name: 'Scout' },
]
const names = (id: string) => (id === 'sam' ? 'you' : id === 'mia' ? 'Mia' : 'A teammate')

describe('the words of the parts @SC-2280', () => {
  it('marks a block with its place and who reads it', () => {
    expect(placeMark(payments, 'sam', names, ['Kernel'])).toBe('Payments only · you and Kernel')
    expect(placeMark({ ...payments, people: ['sam', 'mia'] }, 'sam', names, [])).toBe('Payments only · you and Mia')
  })

  it('says who a message goes to and exactly who can read it', () => {
    expect(toLabel({ kind: 'main' })).toBe('To: everyone')
    expect(toLabel(payments)).toBe('To: Payments only')
    expect(toLabel({ kind: 'private', channelId: null })).toBe('To: only you')
    expect(readersLine({ kind: 'main' }, others)).toBe('You, Mia, Kernel and Scout can read it')
    expect(readersLine(payments, others, ['Kernel'])).toBe('You and Kernel can read it · not Mia')
    expect(readersLine({ kind: 'private', channelId: 'x' }, others)).toBe('Only you can read it')
  })

  it('sends the main conversation with no part named, and a channel or Only you by reference', () => {
    expect(sendRef({ kind: 'main' })).toBeUndefined()
    expect(sendRef(payments)).toEqual({ kind: 'place', channelId: 'ch-1' })
    expect(sendRef({ kind: 'private', channelId: null })).toEqual({ kind: 'private' })
  })

  it('adds a file in the place of the part it goes to', () => {
    expect(uploadPlace({ kind: 'main' }, 'sam')).toBeNull()
    expect(uploadPlace(payments, 'sam')).toBe('project:p2')
    expect(uploadPlace({ kind: 'private', channelId: 'x' }, 'sam')).toBe('person:sam')
  })

  it('reads the place from the line hq writes in place of an answer, and nothing else', () => {
    expect(isPlaceAnswerLine('Kernel answered in Payments. Only people who can access Payments see it.')).toBe(true)
    expect(isPlaceAnswerLine('Kernel answered in Payments. Only people who can access Lab see it.')).toBe(false)
    expect(isPlaceAnswerLine('Kernel was added to Storefront.')).toBe(false)
    expect(privateAnswerWords('Kernel answered privately.', 'Mia')).toBe('Kernel answered Mia privately.')
  })

  it('labels a share and shows the words shared', () => {
    expect(sharedFromWords({ kind: 'project', name: 'Payments' }, false)).toBe('shared from Payments')
    expect(sharedFromWords({ kind: 'memory' }, true)).toBe('shared from memory')
    expect(sharedText('Shared from memory: Refunds. Keep them apart.', { kind: 'memory' })).toBe('Refunds. Keep them apart.')
    expect(shareWarning({ kind: 'project', name: 'Payments' }, ['Mia', 'Scout']))
      .toBe("Everyone in this conversation will see it, including Mia and Scout, who can't access Payments, and anyone who joins later. Shared under your name.")
    expect(lostLine('Payments')).toContain('You no longer have access to Payments')
  })
})
