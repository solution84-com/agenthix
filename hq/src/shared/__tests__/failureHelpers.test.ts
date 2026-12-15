/** The shared helpers that word a failed press say what happened, never a request's address or a status line. */
import { describe, expect, it } from 'vitest'
import { pressFailureAnd, tryAgain } from '../failureWords'
import { refusalText } from '../refusal'
import { messageOf } from '../../assets/components/messageOf'
import { messageOf as actMessageOf } from '../../assets/pages/place/useAct'
import { reasonOf } from '../../projects/place/people/peopleErrors'
import { refusalOf } from '../../workspaceView/livePreviewWords'
import { errorMessage } from '../../diagnostics/pages/diagnosticsWords'

const noAnswer = Object.assign(new Error('Request failed due to a network error: POST http://localhost/operations/x'), { name: 'NetworkError' })
const crash = Object.assign(new Error('Request failed with status code 500 Internal Server Error: POST http://hq/operations/x'), { statusCode: 500 })
const refused = Object.assign(new Error('Only an admin may do that.'), { statusCode: 403, data: { message: 'Only an admin may do that.' } })

const helpers: [string, (e: unknown) => string][] = [
  ['refusalText', e => refusalText(e)],
  ['messageOf', e => messageOf(e)],
  ['useAct messageOf', e => actMessageOf(e)],
  ['reasonOf', e => reasonOf(e, 'Nothing was changed.')],
  ['refusalOf', e => refusalOf(e, 'It did not start.')],
  ['errorMessage', e => errorMessage(e)],
]

describe.each(helpers)('%s @SC-2152', (_, words) => {
  it('no answer: "HQ did not answer."', () => expect(words(noAnswer)).toBe('HQ did not answer.'))
  it('a 5xx without words of HQ’s own: "Something went wrong in HQ."', () => expect(words(crash)).toBe('Something went wrong in HQ.'))
  it('a final answer: HQ’s words', () => expect(words(refused)).toBe('Only an admin may do that.'))
})

describe('a failure and what it left as it was, in whole sentences', () => {
  const said = (message: string) => Object.assign(new Error(message), { statusCode: 404, data: { message } })

  it('ends HQ’s words with a full stop, and says what follows once', () => {
    expect(pressFailureAnd(said('Task not found'), '')).toBe('Task not found. Nothing was changed.')
    expect(pressFailureAnd(said('It has been released. Nothing was changed.'), '')).toBe('It has been released. Nothing was changed.')
    expect(pressFailureAnd(said('Is it there?'), '')).toBe('Is it there? Nothing was changed.')
    expect(pressFailureAnd(said('Task not found'), '', 'What you wrote is still in the box.')).toBe('Task not found. What you wrote is still in the box.')
    expect(pressFailureAnd(noAnswer, 'It failed')).toBe('HQ did not answer. Nothing was changed.')
  })

  it('offers Try again only where it can help', () => {
    const retry = () => undefined
    expect(tryAgain(noAnswer, retry)).toEqual({ retry })
    expect(tryAgain(crash, retry)).toEqual({ retry })
    expect(tryAgain(refused, retry)).toEqual({})
  })
})
