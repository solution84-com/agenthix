/**
 * A session's metadata changed one key at a time, in the database, so two writers at once never drop each other's keys
 * (a read, a change and a write of the whole object would: conversations/memory/heldMemoryMark.ts relies on its mark
 * surviving). Each is one statement: a jsonb merge, or a key taken out.
 */
import { prisma } from 'wasp/server'

type Db = Pick<typeof prisma, '$executeRaw'>

/** Sets these keys on the session's metadata, keeping every other. A value must be JSON. */
export async function mergeSessionMetadata(sessionId: string, keys: Record<string, unknown>, db: Db = prisma): Promise<void> {
  await db.$executeRaw`UPDATE "AgentSession" SET metadata = COALESCE(metadata, '{}'::jsonb) || ${JSON.stringify(keys)}::jsonb WHERE id = ${sessionId}`
}

/** Takes one key off the session's metadata, keeping every other. */
export async function dropSessionMetadataKey(sessionId: string, key: string, db: Db = prisma): Promise<void> {
  await db.$executeRaw`UPDATE "AgentSession" SET metadata = COALESCE(metadata, '{}'::jsonb) - ${key}::text WHERE id = ${sessionId}`
}
