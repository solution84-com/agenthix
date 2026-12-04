/**
 * SR8 (spaces spec S26): the upgrade keeps every row. hq's migrations up to the one before spaces are applied to a
 * schema of their own in the test database, rows are put in it as an installation from before spaces has them, and
 * the spaces migration runs on top, as an upgrade does. Then: the projects, members and tasks counted before are all
 * there; every personal project is in its owner's space and every other in General; no access level changed; no
 * project member row was added; and General's people are the organisation's, its admins as its admins.
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import pg from 'pg'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import '../../test/db'

const MIGRATIONS = path.resolve(__dirname, '../../../migrations')
const SPACES = '20261203120000_spaces'
const SCHEMA = `sr8_${process.pid}_${Date.now().toString(36)}`

const sqlOf = (name: string) => readFileSync(path.join(MIGRATIONS, name, 'migration.sql'), 'utf8')
const before = readdirSync(MIGRATIONS).filter(n => /^\d{14}_/.test(n) && n < SPACES).sort()

let db: pg.Client
const rows = async <T extends Record<string, unknown>>(sql: string): Promise<T[]> => (await db.query(sql)).rows as T[]
const count = async (table: string) => Number((await rows<{ n: string }>(`SELECT count(*) AS n FROM "${table}"`))[0]!.n)

// An installation from before spaces: an admin, a member, a deactivated member, a person erased with nothing left,
// each person's "My tasks" and a side project of the member's; projects open and private, with members and tasks.
const SEED = `
INSERT INTO "User" ("id", "displayName") VALUES ('admin', 'Admin'), ('member', 'Member');
INSERT INTO "User" ("id", "displayName", "deactivatedAt") VALUES ('gone', 'Gone', now());
INSERT INTO "User" ("id", "erasedAt") VALUES ('erased', now());
INSERT INTO "UserSettings" ("id", "userId", "role", "updatedAt") VALUES
  ('s-admin', 'admin', 'ADMIN', now()), ('s-member', 'member', 'MEMBER', now()), ('s-gone', 'gone', 'MEMBER', now());
INSERT INTO "Project" ("id", "name", "key", "accessLevel", "personalOwnerId", "personalSpace", "updatedAt") VALUES
  ('my-admin', 'My tasks', 'MYAAA', 'PRIVATE', 'admin', true, now()),
  ('my-member', 'My tasks', 'MYBBB', 'PRIVATE', 'member', true, now()),
  ('my-gone', 'My tasks', 'MYCCC', 'PRIVATE', 'gone', true, now()),
  ('side', 'Tax return', 'TAX', 'PRIVATE', 'member', false, now()),
  ('open', 'Website', 'WEB', 'OPEN', NULL, false, now()),
  ('private', 'Audit', 'AUD', 'PRIVATE', NULL, false, now());
INSERT INTO "ProjectMember" ("projectId", "userId", "role") VALUES
  ('my-admin', 'admin', 'ADMIN'), ('my-member', 'member', 'ADMIN'), ('my-gone', 'gone', 'ADMIN'), ('side', 'member', 'ADMIN'),
  ('open', 'admin', 'ADMIN'), ('open', 'member', 'MEMBER'), ('private', 'member', 'ADMIN');
INSERT INTO "Task" ("id", "title", "projectId", "number", "onBehalfOfUserId", "updatedAt") VALUES
  ('t1', 'One', 'open', 1, 'admin', now()), ('t2', 'Two', 'private', 1, 'member', now()), ('t3', 'Three', 'side', 1, 'member', now());
`

let counted: Record<string, number>
let accessBefore: Array<{ id: string; accessLevel: string }>

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? '')
  url.search = ''
  db = new pg.Client({ connectionString: url.toString() })
  await db.connect()
  await db.query(`CREATE SCHEMA "${SCHEMA}"`)
  await db.query(`SET search_path TO "${SCHEMA}"`)
  for (const name of before) await db.query(sqlOf(name))
  await db.query(SEED)
  counted = { Project: await count('Project'), ProjectMember: await count('ProjectMember'), Task: await count('Task'), User: await count('User') }
  accessBefore = await rows(`SELECT "id", "accessLevel"::text AS "accessLevel" FROM "Project" ORDER BY "id"`)
  await db.query(sqlOf(SPACES))
}, 60_000)

afterAll(async () => {
  await db?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`)
  await db?.end()
})

describe('the spaces upgrade keeps every row (SR8) @SC-2310', () => {
  it('starts from the migrations before it', () => {
    expect(before.length).toBeGreaterThan(0)
  })

  it('counts the same projects, project members, tasks and people after it as before', async () => {
    expect({ Project: await count('Project'), ProjectMember: await count('ProjectMember'), Task: await count('Task'), User: await count('User') })
      .toEqual(counted)
  })

  it('adds no project member row and changes no access level', async () => {
    expect(await count('ProjectMember')).toBe(counted.ProjectMember)
    expect(await rows(`SELECT "id", "accessLevel"::text AS "accessLevel" FROM "Project" ORDER BY "id"`)).toEqual(accessBefore)
  })

  it("puts every personal project in its owner's own space", async () => {
    const personal = await rows<{ id: string; owner: string; kind: string; spaceOwner: string | null }>(`
      SELECT p."id", p."personalOwnerId" AS owner, s."kind"::text AS kind, s."personOwnerId" AS "spaceOwner"
      FROM "Project" p JOIN "Space" s ON s."id" = p."spaceId" WHERE p."personalOwnerId" IS NOT NULL ORDER BY p."id"`)
    expect(personal.map(p => p.id)).toEqual(['my-admin', 'my-gone', 'my-member', 'side'])
    for (const p of personal) expect(p).toMatchObject({ kind: 'PERSON', spaceOwner: p.owner })
  })

  it('puts every other project in General', async () => {
    const others = await rows<{ id: string; key: string; kind: string }>(`
      SELECT p."id", s."key", s."kind"::text AS kind FROM "Project" p JOIN "Space" s ON s."id" = p."spaceId"
      WHERE p."personalOwnerId" IS NULL ORDER BY p."id"`)
    expect(others).toEqual([{ id: 'open', key: 'general', kind: 'TEAM' }, { id: 'private', key: 'general', kind: 'TEAM' }])
  })

  it('leaves no project without a space', async () => {
    expect(await count('Project')).toBe(Number((await rows<{ n: string }>(`SELECT count(*) AS n FROM "Project" WHERE "spaceId" IS NOT NULL`))[0]!.n))
  })

  it('makes a person space for everyone with an account, deactivated included, and none for someone erased with nothing left @SC-2297', async () => {
    const owners = (await rows<{ personOwnerId: string }>(`SELECT "personOwnerId" FROM "Space" WHERE "kind" = 'PERSON' ORDER BY "personOwnerId"`))
      .map(r => r.personOwnerId)
    expect(owners).toEqual(['admin', 'gone', 'member'])
  })

  it('renames each person\'s My tasks to Personal, and nothing else', async () => {
    const names = await rows<{ id: string; name: string }>(`SELECT "id", "name" FROM "Project" ORDER BY "id"`)
    expect(names).toEqual([
      { id: 'my-admin', name: 'Personal' }, { id: 'my-gone', name: 'Personal' }, { id: 'my-member', name: 'Personal' },
      { id: 'open', name: 'Website' }, { id: 'private', name: 'Audit' }, { id: 'side', name: 'Tax return' },
    ])
  })

  it("seeds General with the org admins as its admins and every other active person as a member, and no one else", async () => {
    const people = await rows<{ userId: string; role: string }>(`
      SELECT m."userId", m."role"::text AS role FROM "SpaceMember" m JOIN "Space" s ON s."id" = m."spaceId"
      WHERE s."key" = 'general' ORDER BY m."userId"`)
    expect(people).toEqual([{ userId: 'admin', role: 'ADMIN' }, { userId: 'member', role: 'MEMBER' }])
    expect(await count('SpaceMember')).toBe(2)
  })
})
