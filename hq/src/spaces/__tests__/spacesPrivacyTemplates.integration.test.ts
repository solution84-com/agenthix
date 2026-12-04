/**
 * A task template and the projects that took it (spaces spec S13, SR2): removing it names only the projects the
 * remover can see, and a proposal made from a project names that project only when it is open to the organisation.
 * Listing and counting them is in the proof's table (`spacesProofEntries.ts`).
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))

import { prisma } from '../../test/db'
import { proofWorld, addHiddenProject, SENTINEL } from './spacesProofWorld'
import { removeAsset } from '../../assets/lifecycle/holders'
import { personActor } from '../../assets/policyActors'
import { proposeFromProject } from '../../library/taskTemplates/templatePublish'
import { createTaskType } from '../../projects/taskTypeService'

describe('a task template names only the projects a viewer can see among those that took it (S13) @SC-2300', () => {
  it('removing it names Expense handbook to an org admin outside the private project, and the private one only to one in it', async () => {
    const w = await proofWorld()
    await addHiddenProject(w)
    const ask = async (userId: string) => removeAsset(prisma, await personActor(userId, prisma), { assetId: w.template.assetId }, new Date())

    const robin = await ask(w.people.robin.id)
    expect(robin).toMatchObject({ removed: false, confirm: expect.stringContaining('Expense handbook') })
    expect(JSON.stringify(robin)).not.toContain(SENTINEL)
    expect(JSON.stringify(await ask(w.people.olive.id))).toContain(SENTINEL)
  })
})

describe('a template proposed from a project names it only when it is open to the organisation (S13) @SC-2300', () => {
  it('says the project for one open to everyone, and "a project" for one open to its space or private', async () => {
    const w = await proofWorld()
    const auditor = w.people.auditor.id
    const describedFrom = async (projectId: string, name: string) => {
      const type = await createTaskType({ projectId, name: `${name} type` })
      const { proposalId } = await proposeFromProject(auditor, { projectId, name, description: '', typeIds: [type.id], fieldIds: [] })
      return (await prisma.proposal.findUniqueOrThrow({ where: { id: proposalId } })).description
    }
    expect(await describedFrom(w.projects.handbook.id, 'from-handbook')).toBe('Task types and fields from Expense handbook.')
    expect(await describedFrom(w.projects.launch.id, 'from-launch')).toBe('Task types and fields from a project.')
    expect(await describedFrom(w.projects.supplier.id, 'from-supplier')).toBe('Task types and fields from a project.')
  })
})
