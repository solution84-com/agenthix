import { describe, expect, it } from 'vitest'
import { WAITING_FOR_ANSWER_REASON as SERVER } from '../../../../agents/taskExecutionReasons'
import { WAITING_FOR_ANSWER_REASON as SCREEN } from '../agentAskWords'
import { WAITING_FOR_ANSWER_REASON as WORDS } from '@agenthix/ui/tasks'

describe('the reason a task waits for an answer', () => {
  it('is the one hq writes, on the asks and in the task’s state words', () => {
    expect(SCREEN).toBe(SERVER)
    expect(WORDS).toBe(SERVER)
  })
})
