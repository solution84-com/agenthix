/** Working with you against the real test database: whose texts move, when their dates do, and who is refused. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { createUserWithRole } from '../../test/factories'
import type { CallerContext } from '../../server/controlplane/types'
import type { ConnectionGroup } from '../../shared/connections'
import { getWorkingWithYou, saveWorkingWithYou } from '../operations'
import { WORKING_WITH_YOU_TOOL_OPERATIONS as tools } from '../toolOps'

const through = (userId: string): CallerContext => ({
  kind: 'connection',
  connection: { connectionId: 'c1', name: 'Codex', userId, role: 'MEMBER', groups: new Set<ConnectionGroup>(['change_tasks']), projectIds: null },
})

describe('Working with you @SC-2671', () => {
  it('is one text for the page and for the person’s own agent, and a date moves only with its words', async () => {
    const [avery, blake] = await Promise.all([createUserWithRole('MEMBER'), createUserWithRole('MEMBER')])
    const saved = await saveWorkingWithYou({ aroundWhen: '9 to 5' }, { user: { id: avery!.id } })
    expect(saved).toMatchObject({ aroundWhen: '9 to 5', howToWork: null })
    const after = await tools.write_working_with_you(through(avery!.id), { aroundWhen: ' 9 to 5 ', howToWork: 'Briefly' })
    expect(after.aroundWhenChangedAt).toBe(saved.aroundWhenChangedAt)
    expect(after.told).toContain('Briefly')
    expect(await getWorkingWithYou(undefined, { user: { id: avery!.id } })).toEqual(after)
    expect(await tools.read_working_with_you(through(blake!.id))).toMatchObject({ aroundWhen: null, told: null })
    expect(await saveWorkingWithYou({ aroundWhen: '' }, { user: { id: avery!.id } })).toMatchObject({ aroundWhen: null, howToWork: 'Briefly' })
  })

  it('is never written over words the writer has not seen', async () => {
    const avery = await createUserWithRole('MEMBER')
    const me = { user: { id: avery!.id } }
    await saveWorkingWithYou({ aroundWhen: '9 to 5', from: { aroundWhen: '' } }, me)
    await tools.write_working_with_you(through(avery!.id), { aroundWhen: 'Away until May' })
    await expect(saveWorkingWithYou({ aroundWhen: '9 to 6', from: { aroundWhen: '9 to 5' } }, me)).rejects.toMatchObject({ statusCode: 409 })
    expect((await getWorkingWithYou(undefined, me)).aroundWhen).toBe('Away until May')
    const again = { aroundWhen: '9 to 6', from: { aroundWhen: 'Away until May' } }
    expect(await saveWorkingWithYou(again, me)).toMatchObject({ aroundWhen: '9 to 6' })
    // Tried again because its answer was lost: it is saved, not somebody else's change.
    expect(await saveWorkingWithYou(again, me)).toMatchObject({ aroundWhen: '9 to 6' })
  })

  it('refuses a text that is too long and keeps both as they were', async () => {
    const avery = await createUserWithRole('MEMBER')
    await saveWorkingWithYou({ aroundWhen: '9 to 5' }, { user: { id: avery!.id } })
    await expect(saveWorkingWithYou({ aroundWhen: 'Never', howToWork: 'x'.repeat(601) }, { user: { id: avery!.id } })).rejects.toMatchObject({ statusCode: 400 })
    expect((await getWorkingWithYou(undefined, { user: { id: avery!.id } })).aroundWhen).toBe('9 to 5')
  })
})
