import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { artefactContentId, makeArtefactId, type ArtefactKind } from '@agenthix/core'
// The store's own module, not its index: the index also brings the sweep, which needs Wasp's server.
import { writeConversationFile } from '../../src/storage/conversationStore/files'
import { encryptSecret } from '../../src/server/crypto/secretCrypto'

/**
 * A conversation and its artefacts made present for the end-to-end specs, with no model and no site (artefacts spec
 * section 3): the conversation's row and one message of the e2e administrator's, sealed as hq seals them, and each
 * artefact's record with its files written into hq's conversation store through hq's own store function, sealed under
 * the item's key. That is exactly what a publish leaves behind (`publish.ts`), minus the site's working copy.
 *
 * It writes into the running hq's database and its storage, so it must run on hq's machine with hq's settings: hq's
 * `DATABASE_URL`, `SECRETS_MASTER_KEY` and storage folder, each from the environment, else from `hq/.env.server`, the
 * storage folder else `hq/storage` (hq's own fallback, and where `scripts/dev/relay.sh` reads). `E2E_HQ_STORAGE_ROOT`
 * names another storage folder, for an hq started elsewhere. A record written here sends no event, so a screen open
 * before it is read again (a reload) to show it.
 */
const here = path.dirname(fileURLToPath(import.meta.url))
const hqRoot = path.resolve(here, '../..')
const require = createRequire(import.meta.url)

function envFile(file: string): Record<string, string> {
  if (!existsSync(file)) return {}
  const out: Record<string, string> = {}
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim()
    const eq = line.indexOf('=')
    if (!line || line.startsWith('#') || eq === -1) continue
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim().replace(/^"|"$/g, '')
  }
  return out
}

/** The few calls made here, typed by hand: the generated client's types follow the schema of whoever built it. */
type Db = {
  authIdentity: { findUnique(args: object): Promise<{ auth: { userId: string } } | null> }
  agent: { findFirst(args?: object): Promise<{ id: string } | null> }
  conversation: { create(args: object): Promise<{ id: string }> }
  conversationMessage: { create(args: object): Promise<unknown> }
  conversationArtefact: { create(args: object): Promise<{ id: string }> }
  project: { findUnique(args: object): Promise<{ id: string; name: string } | null> }
  $disconnect(): Promise<void>
}

let db: Db | null = null

/** hq's settings put in this process once, as the running hq has them, before anything is sealed or written. */
export function database(): Db {
  if (db) return db
  const fromFile = envFile(path.join(hqRoot, '.env.server'))
  process.env.SECRETS_MASTER_KEY ??= fromFile.SECRETS_MASTER_KEY
  process.env.HQ_STORAGE_ROOT = process.env.E2E_HQ_STORAGE_ROOT ?? process.env.HQ_STORAGE_ROOT ?? fromFile.HQ_STORAGE_ROOT ?? path.join(hqRoot, 'storage')
  const url = process.env.DATABASE_URL ?? fromFile.DATABASE_URL
  if (!url) throw new Error('conversationRecords: no DATABASE_URL for hq (checked the environment and hq/.env.server)')
  if (!process.env.SECRETS_MASTER_KEY) throw new Error('conversationRecords: no SECRETS_MASTER_KEY for hq (checked the environment and hq/.env.server)')
  const { PrismaClient } = require('@prisma/client') as { PrismaClient: new (options: object) => Db }
  db = new PrismaClient({ datasources: { db: { url } } })
  return db
}

export async function closeRecords(): Promise<void> {
  await db?.$disconnect()
  db = null
}

const hex8 = () => randomBytes(4).toString('hex')

/** The e2e administrator's id and an agent to lead the conversation (any: no turn is run). */
async function admin(): Promise<{ userId: string; agentId: string | null }> {
  const p = database()
  const identity = await p.authIdentity.findUnique({
    where: { providerName_providerUserId: { providerName: 'username', providerUserId: 'e2e-admin' } }, include: { auth: true },
  })
  if (!identity) throw new Error('conversationRecords: the e2e administrator is not seeded (run fixtures/seed-e2e-users.mjs)')
  const agent = await p.agent.findFirst()
  return { userId: identity.auth.userId, agentId: agent?.id ?? null }
}

/** The e2e administrator's user id, whose own space a spec writes files into. */
export async function adminUserId(): Promise<string> {
  return (await admin()).userId
}

/** A seeded project by its key (seed-e2e-knowledge.mjs): its id, for a record's source place, and its name. */
export async function projectByKey(key: string): Promise<{ id: string; name: string }> {
  const project = await database().project.findUnique({ where: { key }, select: { id: true, name: true } })
  if (!project) throw new Error(`conversationRecords: no project ${key} (run fixtures/seed-e2e-knowledge.mjs)`)
  return project
}

export type SeededConversation = { id: string; userId: string; text: string }

/** A conversation in the e2e administrator's own space, with one message of theirs (`text`), opened at `/chat?c=<id>`. */
export async function seedConversation(title: string): Promise<SeededConversation> {
  const p = database()
  const { userId, agentId } = await admin()
  const text = `${title}: the first message.`
  const c = await p.conversation.create({ data: { home: 'PERSON', openedById: userId, agentId, title, lastSeq: 1, members: { create: { personId: userId, role: 'ADMIN', addedById: userId } } } })
  await p.conversationMessage.create({
    data: { conversationId: c.id, seq: 1, role: 'PERSON', authorId: userId, kind: 'TEXT', body: encryptSecret(JSON.stringify({ text })) },
  })
  return { id: c.id, userId, text }
}

export type ArtefactSeed = {
  title: string
  kind: ArtefactKind
  /** The file the view opens first; one not among `files` makes a record whose files are missing. */
  entry: string
  files: Record<string, string>
  /** The places its content came from (R3); the administrator's own space when not given. */
  sourcePlaces?: string[]
  /** The message its card follows; 1, the seeded message, when not given. */
  shownAfterSeq?: number
}

/** An artefact published in the conversation: its files in hq's store under a new content id, then its record. */
export async function seedArtefact(conversationId: string, seed: ArtefactSeed): Promise<string> {
  const p = database()
  const { userId, agentId } = await admin()
  const id = makeArtefactId(new Date(), hex8())
  const contentId = artefactContentId(id, hex8())
  const files = []
  for (const [filePath, content] of Object.entries(seed.files).sort(([a], [b]) => a.localeCompare(b))) {
    const bytes = Buffer.from(content, 'utf8')
    await writeConversationFile({ conversationId, kind: 'artefact', itemId: contentId }, filePath, bytes)
    files.push({ path: filePath, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })
  }
  const now = new Date()
  await p.conversationArtefact.create({
    data: {
      id, conversationId, sourcePlaces: seed.sourcePlaces ?? [`person:${userId}`], title: seed.title, kind: seed.kind,
      entry: seed.entry, madeByAgentId: agentId, madeInPlace: `person:${userId}`, madeForUserId: userId, contentId, files,
      shownAfterSeq: seed.shownAfterSeq ?? 1, firstShownAt: now, publishedAt: now,
    },
  })
  return id
}

/** The address of an artefact's own view over `page`, as the viewer writes it (`viewerAddress.ts`, `?open=`). */
export function artefactAddress(artefactId: string, page = '/chat'): string {
  const target = JSON.stringify({ kind: 'artefact', id: artefactId, from: { kind: 'page' } })
  return `${page}?open=${Buffer.from(target, 'utf8').toString('base64url')}`
}

/** A page of two files: its own inline script and its own `app.js` each mark the page, and a link leaves it. */
export function pageFiles(marker: string): Record<string, string> {
  return {
    'index.html': [
      '<!doctype html><html><head><meta charset="utf-8"><title>E2E page</title></head><body>',
      `<h1>${marker}</h1>`,
      '<p id="inline">Waiting</p><p id="own-file">Waiting</p>',
      '<a id="away" href="https://example.com/leaving?from=e2e">Somewhere else</a>',
      "<script>document.getElementById('inline').textContent = 'The inline script ran'</script>",
      '<script src="app.js"></script>',
      '</body></html>',
    ].join('\n'),
    'app.js': "document.getElementById('own-file').textContent = 'Its own app.js ran'\n",
  }
}
