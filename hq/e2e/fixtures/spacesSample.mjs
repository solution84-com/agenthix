// The spaces spec's sample organisation, Fernhill (docs/work spaces spec, spaces-screens.md): for the spaces
// end-to-end specs (spaces.spec.ts and spacesChanges.spec.ts), each of which loads it in its beforeAll, and for walks and reviews of the space screens on
// a development hq:
//
//   node e2e/fixtures/spacesSample.mjs        (from hq/, with hq and its site running)
//
// - Spaces: Shop (Alex its admin), Finance (Sam and Priya its admins), Leadership (Robin its admin).
// - Robin is an organisation admin. Dana is in Shop and in one Finance project, Launch costing. Jo joined today and is
//   in General only.
// - Each space has projects at all three levels; Finance has one ongoing (Finance operations), one with dates and
//   private, which Robin is not in (2027 audit), and one closed by Sam (Old budget). Dana and Sam have a personal
//   project beside Personal. Finance's three named projects are the spec's own (Finance operations private and
//   ongoing, 2027 audit private from February to May, Launch costing open to the space).
//
// People, spaces and their members are written as setup and invitations write them; every project is made, joined
// and closed through hq's own operations by the person the spec names, since making a project also provisions its
// files on the site. It can be run again: it makes only what is missing. It refuses to run against anything but a
// development or test database on this machine.
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { SERVICE_PORTS } from '@agenthix/core'

const require = createRequire(import.meta.url)
const hqRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** Every sample account's password: development and test databases only (`assertSampleDatabase`). */
export const SAMPLE_PASSWORD = 'Fernhill!2026'

/** The people, by the name the spec gives them. Usernames carry `fernhill-` so they never meet a real account. */
export const PEOPLE = {
  robin: { username: 'fernhill-robin', name: 'Robin', role: 'ADMIN' },
  sam: { username: 'fernhill-sam', name: 'Sam', role: 'MEMBER' },
  priya: { username: 'fernhill-priya', name: 'Priya', role: 'MEMBER' },
  dana: { username: 'fernhill-dana', name: 'Dana', role: 'MEMBER' },
  jo: { username: 'fernhill-jo', name: 'Jo', role: 'MEMBER' },
  alex: { username: 'fernhill-alex', name: 'Alex', role: 'MEMBER' },
}

/** The team spaces: admins in the order they are listed ("Ask Sam or Priya"), then members. */
export const SPACES = {
  shop: { key: 'shop', name: 'Shop', description: 'The online shop: orders, stock and customers.', admins: ['alex'], members: ['dana'] },
  finance: { key: 'finance', name: 'Finance', description: 'Money in and out.', admins: ['sam', 'priya'], members: [] },
  leadership: { key: 'leadership', name: 'Leadership', description: 'Where the organisation is going.', admins: ['robin'], members: ['sam'] },
}

/**
 * The projects, each made by `by` (a space admin, or the owner of a personal one). `people` are added after, with
 * their project role; `closedBy` closes it.
 */
export const PROJECTS = {
  ops: { space: 'finance', by: 'sam', name: 'Finance operations', key: 'FOPS', accessLevel: 'PRIVATE', people: { priya: 'ADMIN' } },
  audit: { space: 'finance', by: 'sam', name: '2027 audit', key: 'FAUDIT', accessLevel: 'PRIVATE', startsOn: '2027-02-01', finishesOn: '2027-05-31' },
  costing: { space: 'finance', by: 'sam', name: 'Launch costing', key: 'FCOST', accessLevel: 'SPACE', people: { dana: 'MEMBER' } },
  expenses: { space: 'finance', by: 'priya', name: 'Expense policy', key: 'FEXP', accessLevel: 'OPEN' },
  oldBudget: { space: 'finance', by: 'sam', name: 'Old budget', key: 'FOLD', accessLevel: 'OPEN', closedBy: 'sam' },
  shopOps: { space: 'shop', by: 'alex', name: 'Shop operations', key: 'FSHOP', accessLevel: 'SPACE', people: { dana: 'MEMBER' } },
  sale: { space: 'shop', by: 'alex', name: 'Spring sale', key: 'FSALE', accessLevel: 'OPEN', startsOn: '2027-03-01', finishesOn: '2027-04-30' },
  supplier: { space: 'shop', by: 'alex', name: 'Supplier terms', key: 'FSUPP', accessLevel: 'PRIVATE' },
  boardPack: { space: 'leadership', by: 'robin', name: 'Board pack', key: 'FBOARD', accessLevel: 'PRIVATE' },
  hiring: { space: 'leadership', by: 'robin', name: 'Hiring plan', key: 'FHIRE', accessLevel: 'SPACE', people: { sam: 'MEMBER' } },
  handbook: { space: 'leadership', by: 'robin', name: 'Company handbook', key: 'FHAND', accessLevel: 'OPEN' },
  talk: { personal: true, by: 'dana', name: 'Conference talk', key: 'FTALK' },
  tax: { personal: true, by: 'sam', name: 'Tax return', key: 'FTAX' },
}

function envFile(path) {
  const out = {}
  if (!existsSync(path)) return out
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim()
    const eq = line.indexOf('=')
    if (!line || line.startsWith('#') || eq === -1) continue
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim().replace(/^"|"$/g, '')
  }
  return out
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

/**
 * Refuses anything but a database on this machine that is a test database (`…_test`, as the regression's and the
 * integration suite's are) or the development one (`agenthix` on the development database port). An installation's
 * database is also named `agenthix`, but is reached by its container's name on a private network, never at the
 * development port on this machine. The name is the one the server says it is connected to, not the URL's.
 */
export async function assertSampleDatabase(db, url) {
  let address
  try { address = new URL(url) } catch { throw new Error('spacesSample: refusing to run: the database address is not a URL.') }
  if (!LOOPBACK.has(address.hostname)) throw new Error(`spacesSample: refusing to run: the database is on ${address.hostname}, not this machine.`)
  const [{ name }] = await db.$queryRaw`SELECT current_database() AS name`
  const dev = name === 'agenthix' && Number(address.port) === SERVICE_PORTS.hq.database
  if (!name.endsWith('_test') && !dev) {
    throw new Error(`spacesSample: refusing to run: "${name}" is neither a test database nor the development one.`)
  }
}

let opened = null

/** hq's database, checked once, from DATABASE_URL, else hq/.env.server. */
export async function sampleDatabase() {
  if (opened) return opened
  const url = process.env.DATABASE_URL ?? envFile(resolve(hqRoot, '.env.server')).DATABASE_URL
  if (!url) throw new Error('spacesSample: no DATABASE_URL for hq (checked the environment and hq/.env.server).')
  const { PrismaClient } = require('@prisma/client')
  const db = new PrismaClient({ datasources: { db: { url } } })
  await assertSampleDatabase(db, url)
  opened = db
  return db
}

const serverUrl = () => process.env.E2E_SERVER_URL ?? `http://localhost:${SERVICE_PORTS.hq.server}`

/** A person signed in to the running hq: their id, and hq's operations called as them. */
export async function signedIn(username, password = SAMPLE_PASSWORD) {
  const login = await fetch(`${serverUrl()}/auth/username/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }),
  })
  if (!login.ok) throw new Error(`spacesSample: ${username} cannot sign in to hq at ${serverUrl()} (${login.status})`)
  const { sessionId } = await login.json()
  return async function operation(name, args) {
    const res = await fetch(`${serverUrl()}/operations/${name}`, {
      method: 'POST', headers: { Authorization: `Bearer ${sessionId}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ json: args }),
    })
    if (!res.ok) throw new Error(`spacesSample: ${name} as ${username}: ${res.status} ${await res.text()}`)
    return (await res.json()).json
  }
}

/**
 * A person, as setup and an invitation make one: the account with its role, their own space, and General as a member.
 * Kept as it is when it exists, apart from its name and role.
 */
export async function makePerson({ username, name, role }, password = SAMPLE_PASSWORD) {
  const db = await sampleDatabase()
  const found = await db.authIdentity.findUnique({
    where: { providerName_providerUserId: { providerName: 'username', providerUserId: username } }, select: { auth: { select: { userId: true } } },
  })
  let userId = found?.auth.userId
  if (!userId) {
    const { hashPassword } = await import(pathToFileURL(resolve(hqRoot, '.wasp/out/sdk/wasp/dist/auth/password.js')).href)
    const providerData = JSON.stringify({ hashedPassword: await hashPassword(password) })
    const user = await db.user.create({
      data: { displayName: name, auth: { create: { identities: { create: { providerName: 'username', providerUserId: username, providerData } } } } },
    })
    userId = user.id
  } else {
    await db.user.update({ where: { id: userId }, data: { displayName: name } })
  }
  await db.userSettings.upsert({ where: { userId }, create: { userId, role, config: {} }, update: { role } })
  await db.space.upsert({
    where: { personOwnerId: userId }, create: { name: 'Your space', key: `person-${userId}`, kind: 'PERSON', personOwnerId: userId }, update: {},
  })
  const general = await db.space.upsert({
    where: { key: 'general' }, create: { name: 'General', key: 'general', kind: 'TEAM' }, update: {}, select: { id: true },
  })
  await db.spaceMember.upsert({ where: { spaceId_userId: { spaceId: general.id, userId } }, create: { spaceId: general.id, userId, role: 'MEMBER' }, update: {} })
  return userId
}

/** A team space with its admins and members (as New space and People write them); their roles are set every run. */
async function makeSpace(db, space, ids) {
  const made = await db.space.upsert({
    where: { key: space.key },
    create: { key: space.key, name: space.name, description: space.description, kind: 'TEAM' },
    update: {},
    select: { id: true, kind: true },
  })
  if (made.kind !== 'TEAM') throw new Error(`spacesSample: the space "${space.key}" is not a team space`)
  // One at a time, admins first, so they are listed in this order.
  for (const [who, role] of [...space.admins.map(p => [p, 'ADMIN']), ...space.members.map(p => [p, 'MEMBER'])]) {
    await db.spaceMember.upsert({
      where: { spaceId_userId: { spaceId: made.id, userId: ids[who] } },
      create: { spaceId: made.id, userId: ids[who], role }, update: { role },
    })
  }
  return made.id
}

/** A project, made through hq as `by`, then its people and its closing; what exists already is left. */
async function makeProject(db, p, spaceIds, ids, as) {
  let project = await db.project.findUnique({ where: { key: p.key }, select: { id: true, spaceId: true, closedAt: true, personalOwnerId: true } })
  const dates = { ...(p.startsOn ? { startsOn: p.startsOn } : {}), ...(p.finishesOn ? { finishesOn: p.finishesOn } : {}) }
  if (!project) {
    const made = p.personal
      ? await as[p.by]('create-personal-project', { name: p.name, key: p.key, ...dates })
      : await as[p.by]('create-project', { name: p.name, key: p.key, spaceId: spaceIds[p.space], accessLevel: p.accessLevel, ...dates })
    project = await db.project.findUniqueOrThrow({ where: { id: made.id }, select: { id: true, spaceId: true, closedAt: true, personalOwnerId: true } })
  } else if (p.personal ? project.personalOwnerId !== ids[p.by] : project.spaceId !== spaceIds[p.space]) {
    throw new Error(`spacesSample: a project with the key ${p.key} is already somewhere else; remove it or change the sample's key.`)
  }
  for (const [who, role] of Object.entries(p.people ?? {})) {
    const member = await db.projectMember.findUnique({ where: { projectId_userId: { projectId: project.id, userId: ids[who] } } })
    if (!member) await as[p.by]('add-project-member', { projectId: project.id, userId: ids[who], role })
  }
  if (p.closedBy && !project.closedAt) await as[p.closedBy]('close-project', { projectId: project.id })
  return project.id
}

/**
 * Loads the sample: what is missing is made, what exists is kept. Returns each person's id and each project's. Every
 * worker of every spec that uses it loads it, so a load holds a lock in hq's database until it is done: two at once
 * would each find a person or a project missing and both make it.
 */
export async function seedSpacesSample() {
  const db = await sampleDatabase()
  // The lock is the transaction's, so it is released however the load ends; the load itself writes outside it.
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('agenthix-e2e-spaces-sample'))`
    return loadSample(db)
  }, { timeout: 300_000 })
}

async function loadSample(db) {
  const ids = {}
  for (const [who, person] of Object.entries(PEOPLE)) ids[who] = await makePerson(person)
  const spaceIds = {}
  for (const [name, space] of Object.entries(SPACES)) spaceIds[name] = await makeSpace(db, space, ids)
  const as = {}
  for (const [who, person] of Object.entries(PEOPLE)) as[who] = await signedIn(person.username)
  // Each person's Personal, as their first visit makes it.
  for (const who of Object.keys(PEOPLE)) await as[who]('get-my-personal-project', undefined)
  const projectIds = {}
  for (const [name, p] of Object.entries(PROJECTS)) projectIds[name] = await makeProject(db, p, spaceIds, ids, as)
  return { people: ids, spaces: spaceIds, projects: projectIds }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await seedSpacesSample()
    console.log(`Fernhill is loaded. Sign in as ${Object.values(PEOPLE).map(p => p.username).join(', ')}; each password is ${SAMPLE_PASSWORD}.`)
    console.log('E2E_SPACES_SAMPLE=1')
  } catch (err) {
    console.error(err instanceof Error ? err.message : err)
    process.exitCode = 1
  } finally {
    await opened?.$disconnect()
  }
}
