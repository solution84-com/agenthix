import { encryptSecret } from '../../src/server/crypto/secretCrypto'
import { database, projectByKey, seedConversation } from './conversationRecords'

/**
 * Records for the specs of finding conversations by where they worked and of the way-in card, made present with no
 * model and no site: a conversation in the e2e administrator's own space that worked in a seeded project (a record
 * sourced from it), and, when asked, hq's way-in card for an agent not in that project, labelled with it as hq labels
 * it (`wayIn/card.ts`). Sealed as hq seals a message's body.
 */
export type WorkedIn = { conversationId: string; title: string; projectName: string }

type Writes = { conversationMessage: { create(args: object): Promise<unknown> }; conversation: { update(args: object): Promise<unknown> } }

export async function seedWorkedIn(projectKey: string, { wayIn = false } = {}): Promise<WorkedIn> {
  const project = await projectByKey(projectKey)
  const title = `Worked in ${project.name} ${Date.now()}`
  const c = await seedConversation(title)
  const db = database() as unknown as Writes
  const place = `project:${project.id}`
  const base = { conversationId: c.id, role: 'PLATFORM', kind: 'NOTICE', sourcePlaces: [place] }
  await db.conversationMessage.create({ data: { ...base, seq: 2, body: encryptSecret(JSON.stringify({ text: `Worked in ${project.name}.` })) } })
  let seq = 2
  if (wayIn) {
    const card = {
      text: `Scout can't access ${project.name}. Add Scout to ${project.name}?`,
      wayIn: {
        state: 'offered', agentId: 'e2e-no-such-agent', agentName: 'Scout', projectId: project.id, projectName: project.name,
        askerId: c.userId, bringIn: [],
      },
    }
    seq = 3
    await db.conversationMessage.create({ data: { ...base, seq, body: encryptSecret(JSON.stringify(card)) } })
  }
  await db.conversation.update({ where: { id: c.id }, data: { lastSeq: seq, lastMessageAt: new Date() } })
  return { conversationId: c.id, title, projectName: project.name }
}
