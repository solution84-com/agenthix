import { database } from './conversationRecords'

/**
 * General's id, read from the running hq's database: the team space a spec's `create-project` names (spaces spec
 * S26a), since every organisation project is made in a space. Setup, and `seed-e2e-users.mjs`, make it.
 */
export async function generalSpaceId(): Promise<string> {
  const db = database() as unknown as { space: { findUnique(args: object): Promise<{ id: string } | null> } }
  const general = await db.space.findUnique({ where: { key: 'general' }, select: { id: true } })
  if (!general) throw new Error('generalSpaceId: hq has no General space (run fixtures/seed-e2e-users.mjs, or set hq up)')
  return general.id
}
