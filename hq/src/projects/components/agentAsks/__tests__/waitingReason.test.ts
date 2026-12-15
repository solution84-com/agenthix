import { describe, expect, it } from 'vitest'
import { LOST_ACCESS_REASON, REWORDED_REASON, rewordedReason, WAITING_FOR_ANSWER_REASON as SERVER } from '../../../../agents/taskExecutionReasons'
import { WAITING_FOR_ANSWER_REASON as SCREEN } from '../agentAskWords'
import { LOST_ACCESS_REASON_START, plainReason, taskStateWords, UNREAD_REASON_START, WAITING_FOR_ANSWER_REASON as WORDS } from '@agenthix/ui/tasks'

describe('the reason a task waits for an answer', () => {
  it('is the one hq writes, on the asks and in the task’s state words', () => {
    expect(SCREEN).toBe(SERVER)
    expect(WORDS).toBe(SERVER)
  })
})

it('a start held until a member reads the task begins as the words that say who, and the screens know it by that', () => {
  expect(REWORDED_REASON.startsWith(UNREAD_REASON_START)).toBe(true)
  expect(rewordedReason('Mia')).toBe(`${UNREAD_REASON_START}Mia changed what it says`)
})

it('a task held because its person lost the work waits for an admin: no screen says it failed, or offers to run it again', () => {
  expect(LOST_ACCESS_REASON.startsWith(LOST_ACCESS_REASON_START)).toBe(true)
  expect(taskStateWords({ runState: 'RUN_BLOCKED', runStateReason: LOST_ACCESS_REASON, done: false })).toMatchObject({ kind: 'waiting', text: 'Waiting · an admin says who it is for', nextStep: null })
  expect(plainReason(LOST_ACCESS_REASON)).toBe('Waiting — an admin says who it is for')
})
