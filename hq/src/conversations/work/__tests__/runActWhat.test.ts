/**
 * What the screens asked of someone else's run (collaboration, someone else's run): the recorded line says what was
 * approved only where every reader of the line may read the request, and the work bar's `mayStop` is Stop's own rule.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))

import { mayStopRefusal, requestPhraseForLine, VIEWER_STOPS_NOTHING, WORK_NOT_HERE, type ActedOnWork } from '../runActs'
import { WORK_IS_SOMEONE_ELSES } from '../../members/reading'

const request = { tools: [{ name: 'WebFetch', reason: 'https://example.com' }], bashPatterns: [{ pattern: 'npm install stripe-mock' }] }
const taskSession = { sessionType: 'task', taskId: 't1', primaryOwnerType: 'project', primaryOwnerId: 'p1' }

describe('what the recorded line says was approved', () => {
  it("is the request card's own phrase, for the task's own session, with the command counted and not quoted", () => {
    const what = requestPhraseForLine(taskSession, 't1', request)
    expect(what).toMatch(/ and run one command$/)
    expect(what).not.toContain('stripe-mock')
    expect(what).not.toContain('example.com')
  })

  it("is left out where the line's readers are not the request's: someone's own storage, another task, a chat", () => {
    expect(requestPhraseForLine({ ...taskSession, primaryOwnerType: 'user', primaryOwnerId: 'sam' }, 't1', request)).toBeUndefined()
    expect(requestPhraseForLine(taskSession, 't2', request)).toBeUndefined()
    expect(requestPhraseForLine({ ...taskSession, sessionType: 'chat' }, 't1', request)).toBeUndefined()
  })

  it('is left out when the request names nothing, rather than saying "go on"', () => {
    expect(requestPhraseForLine(taskSession, 't1', null)).toBeUndefined()
    expect(requestPhraseForLine(taskSession, 't1', { tools: [], bashPatterns: [] })).toBeUndefined()
  })
})

const work = (over: Partial<ActedOnWork> = {}): ActedOnWork => ({
  kind: 'WORKER', authorisedById: 'mia', sourcePlaces: ['project:shop'], channelId: null, boundaryType: 'project', boundaryId: 'shop', ...over,
})
const works = (who: string[]) => async (_projectId: string, userId: string) => who.includes(userId)

describe("the work bar's mayStop, by Stop's own rule", () => {
  it('lets a person stop their own work, and a member who may work in its project stop someone else’s worker', async () => {
    expect(await mayStopRefusal('PERSON', work({ authorisedById: 'sam' }), true, 'sam', works([]))).toBeNull()
    expect(await mayStopRefusal('PERSON', work(), true, 'sam', works(['sam']))).toBeNull()
  })

  it('refuses a Viewer of the project, a worker in someone’s own space, and anyone else’s tool or task', async () => {
    expect(await mayStopRefusal('PERSON', work(), true, 'sam', works([]))).toEqual({ status: 403, message: VIEWER_STOPS_NOTHING })
    expect(await mayStopRefusal('PERSON', work({ boundaryType: 'user', boundaryId: 'mia' }), true, 'sam', works(['sam'])))
      .toEqual({ status: 403, message: VIEWER_STOPS_NOTHING })
    expect(await mayStopRefusal('PERSON', work({ kind: 'TOOL' }), true, 'sam', works(['sam']))).toEqual({ status: 403, message: WORK_IS_SOMEONE_ELSES })
  })

  it('says nothing of work the viewer may not see', async () => {
    expect(await mayStopRefusal('PERSON', work(), false, 'sam', works(['sam']))).toEqual({ status: 404, message: WORK_NOT_HERE })
  })

  it("lets anyone who may speak in a task's conversation stop its run", async () => {
    expect(await mayStopRefusal('TASK', work({ kind: 'TASK', authorisedById: 'mia' }), true, 'sam', works([]))).toBeNull()
  })
})
