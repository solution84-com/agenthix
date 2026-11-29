import type { Prisma } from '@prisma/client'

/**
 * The conversations that are these people's alone, as leaving the organisation, being erased or leaving a project
 * find them (adr-0209): those in which they are the only people with a member row, whoever opened them, and those they
 * opened that have no person's row at all (from before member rows). A conversation with any other person's member row
 * is never closed or deleted by their going: they leave it instead (membership.ts), which is why that runs first.
 * Agents' rows do not count: an agent is not a reader.
 */
export function onlyTheirs(personIds: readonly string[]): Prisma.ConversationWhereInput {
  const ids = [...personIds]
  return {
    OR: [{ openedById: { in: ids } }, { members: { some: { personId: { in: ids } } } }],
    members: { none: { personId: { notIn: ids } } },
  }
}
