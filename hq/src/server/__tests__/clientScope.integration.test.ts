/**
 * Older clients read open to the space as private (spaces spec S28; SR11), through one operation the mobile app calls
 * (`getProjects`), behind hq's real middleware and against the real test DB: a client stating 1.9 is given `PRIVATE`,
 * hq's own web pages, which state no version, are given `SPACE`, and so is a client on 1.10.
 */
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MiddlewareConfig } from 'wasp/server/middleware'
import { prisma } from '../../test/db'
import { createProject, createTeamSpace, createUserWithRole, ensureExecutionSite, joinSpaceAs } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<any>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma, config: { allowedCORSOrigins: [] } }
})

const { middlewareConfig } = await import('../middleware')
const { getProjects } = await import('../../projects/queries')

let server: http.Server
let url: string
/** The person the stand-in route answers as: Wasp's auth middleware is not part of the global map. */
let caller: { id: string }

beforeAll(async () => {
  const pass: express.RequestHandler = (_req, _res, next) => next()
  const configured = middlewareConfig(new Map([['helmet', pass], ['cors', pass], ['logger', pass], ['express.json', express.json()]]) as MiddlewareConfig)
  const app = express()
  app.use(...configured.values())
  app.post('/operations/get-projects', async (_req, res, next) => {
    try {
      res.json(await getProjects(undefined, { user: caller, entities: { Project: prisma.project } } as any))
    } catch (err) {
      next(err)
    }
  })
  server = http.createServer(app)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => new Promise<void>(resolve => server.close(() => resolve())))

beforeEach(async () => {
  await ensureExecutionSite()
})

async function levelSeen(projectId: string, headers: Record<string, string>): Promise<string> {
  const res = await fetch(`${url}/operations/get-projects`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}' })
  expect(res.status).toBe(200)
  const listed = (await res.json()) as Array<{ id: string; accessLevel: string }>
  return listed.find(p => p.id === projectId)!.accessLevel
}

describe('older clients treat open to the space as private (S28) @SR11', () => {
  it('a client on 1.9 is given PRIVATE; hq\'s web client and a client on 1.10 are given SPACE', async () => {
    const space = await createTeamSpace({ name: 'Finance', key: `finance-${Math.random().toString(36).slice(2, 8)}` })
    const member = await createUserWithRole('MEMBER')
    await joinSpaceAs(space.id, member.id)
    const project = await createProject({ name: 'Launch costing', accessLevel: 'SPACE', spaceId: space.id })
    const open = await createProject({ name: 'Handbook', accessLevel: 'OPEN', spaceId: space.id })
    caller = member

    expect(await levelSeen(project.id, { 'X-Client-Protocol-Version': '1.9' })).toBe('PRIVATE')
    expect(await levelSeen(project.id, {})).toBe('SPACE')
    expect(await levelSeen(project.id, { 'X-Client-Protocol-Version': '1.10' })).toBe('SPACE')
    expect(await levelSeen(open.id, { 'X-Client-Protocol-Version': '1.9' })).toBe('OPEN')
  })
})
