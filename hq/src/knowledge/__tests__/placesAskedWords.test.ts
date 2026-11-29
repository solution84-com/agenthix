/**
 * What a turn is told of a place out of its knowledge reach (adr-0207): there is no suggest_place, so the words say
 * what a person does instead (asks for work there, which is started for them).
 */
import { describe, expect, it } from 'vitest'
import { MESSAGES, PLACES_ASKED_FOR } from '../messages'
import { mergeSearch } from '../searchFormat'

const nothing = () => mergeSearch({ mode: 'content', outcomes: [], offset: 0, limit: 10, platformNotice: '', inConversation: true })

describe('a place out of reach, with places asked for', () => {
  it('names no suggest_place, and says to start the work there for the person', () => {
    for (const words of [MESSAGES.searchNotInConversation('pay', ['org', 'shop']), MESSAGES.pageNotInConversation('pay', ['org', 'shop']), nothing()]) {
      expect(words).not.toContain('suggest_place')
      expect(words).toContain('start_work')
    }
    expect(MESSAGES.searchNotInConversation('pay', ['org'])).toContain(PLACES_ASKED_FOR)
  })
})
