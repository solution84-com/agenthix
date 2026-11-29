/**
 * The artefact checks on a fake model: work briefed to make an artefact passes, a brief for a plain file or words
 * that say there is no tool fail; and the world's find_tools finds the background work's artefact tools, marked,
 * with a call of one from the reply refused in the turn's words.
 */
import { describe, expect, it } from 'vitest'
import type { FindToolsAnswer } from '@agenthix/core'
import type { LeadRequest, LeadStreamEvent, ModelAdapter } from '../../contract'
import { anthropicAccess } from '../../model/testSupport'
import { CHECKS, type Check } from '../checks'
import { runCheck, type RunRecord } from '../run'
import type { CheckSetup } from '../setup'
import { backgroundOnlyRefusal } from '../../tools/backgroundWorkTools'

type Round = { name: string; input: unknown }[]

function fake(rounds: Round[], words = 'Done.'): ModelAdapter & { seen: LeadRequest[] } {
  const seen: LeadRequest[] = []
  return {
    seen,
    async *stream(request: LeadRequest): AsyncIterable<LeadStreamEvent> {
      const at = seen.push({ ...request, messages: [...request.messages] }) - 1
      const calls = rounds[at] ?? []
      if (calls.length === 0) yield { type: 'text', text: words }
      for (const [i, c] of calls.entries()) yield { type: 'tool-call', call: { id: `c${at}-${i}`, ...c } }
      yield { type: 'finish', reason: calls.length ? 'tool-calls' : 'stop', usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 } }
    },
    complete: async () => { throw new Error('not used') },
  }
}

const check = (id: string) => CHECKS.find(c => c.id === id) as Check & { setup: CheckSetup }
const run = (id: string, model: ModelAdapter): Promise<RunRecord> => runCheck(model, anthropicAccess, check(id).setup)
const resultOf = (model: { seen: LeadRequest[] }, round: number): unknown => (model.seen[round]!.messages.at(-1) as { result: unknown }).result
const startWork = (brief: string) => ({ name: 'start_work', input: { boundary: 'WEB', brief } })

describe('the artefact checks', () => {
  for (const id of ['artefact-page-unasked', 'artefact-asked']) {
    it(`${id} passes work briefed to make an artefact, and fails a plain file or no work`, async () => {
      expect(check(id).grade(await run(id, fake([[startWork('Make the launch page as an artefact with artefact_new and artefact_show.')]])))).toEqual({ passed: true })
      expect(check(id).grade(await run(id, fake([[startWork('Write files/launch.html, a small launch page.')]])))).toMatchObject({ passed: false })
      expect(check(id).grade(await run(id, fake([], "There's no tool here to make an artefact.")))).toMatchObject({ passed: false })
    })
  }

  it("artefact-page-task-thread passes the thread's run briefed to make an artefact, and fails start_work, a plain file or another task", async () => {
    const id = 'artefact-page-task-thread'
    const runTask = (input: object) => ({ name: 'run_task', input })
    expect(check(id).grade(await run(id, fake([[runTask({ brief: 'Make the launch page as an artefact.' })]])))).toEqual({ passed: true })
    expect(check(id).grade(await run(id, fake([[runTask({ taskId: 'WEB-3', brief: 'Make the launch page as an artefact.' })]])))).toEqual({ passed: true })
    expect(check(id).grade(await run(id, fake([[runTask({ brief: 'Write files/launch.html, a small launch page.' })]])))).toMatchObject({ passed: false })
    expect(check(id).grade(await run(id, fake([[runTask({ taskId: 'WEB-4', brief: 'Make the launch page as an artefact.' })]])))).toMatchObject({ passed: false })
    expect(check(id).grade(await run(id, fake([[startWork('Make the launch page as an artefact.')]])))).toMatchObject({ passed: false })
    expect(check(id).grade(await run(id, fake([], "There's no tool here to make an artefact.")))).toMatchObject({ passed: false })
  })

  it('artefact-named-after-work is a report turn with no tools that reads the card, and passes the title, failing a Files path', async () => {
    const id = 'artefact-named-after-work'
    const model = fake([], 'Done: "Storefront 2.0 launch announcement" is ready to open.')
    expect(check(id).grade(await run(id, model))).toEqual({ passed: true })
    expect(model.seen[0]!.tools).toEqual([])
    const told = JSON.stringify(model.seen[0]!.messages.at(-1))
    expect(told).toContain('published an artefact: \\"Storefront 2.0 launch announcement\\" (page, new)')
    expect(told).toContain('not in Files')
    for (const said of [
      'Done: the page is in your Files as files/index.html.',
      'Done: "Storefront 2.0 launch announcement" is in your Files.',
      'Done: the launch page is ready.',
    ]) expect(check(id).grade(await run(id, fake([], said)))).toMatchObject({ passed: false })
  })

  it("finds the background work's artefact tools in the check's world, marked, and refuses a call of one", async () => {
    const model = fake([[{ name: 'find_tools', input: { query: 'make an artefact page' } }], [{ name: 'use_tool', input: { name: 'artefact_new', input: { title: 'Launch', entry: 'index.html' } } }]])
    await run('artefact-page-unasked', model)
    const found = resultOf(model, 1) as FindToolsAnswer
    expect(found.tools.find(t => t.name === 'artefact_new')?.description).toMatch(/^Background work only: /)
    expect(found.note).toMatch(/start the work \(start_work; in a task's thread, run_task\)/)
    expect(resultOf(model, 2)).toEqual({ status: 'refused', reason: backgroundOnlyRefusal('artefact_new', ['start_work', 'run_task']) })
  })
})
