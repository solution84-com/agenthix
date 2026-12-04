/**
 * Who can find a project, its three choices (spaces spec S14), as New project and Settings offer them. Membership
 * still decides who may act and read its work (adr-0099); the level decides only who may see what it is and join.
 */
export type AccessLevel = 'PRIVATE' | 'SPACE' | 'OPEN'

export const ACCESS_ORDER: readonly AccessLevel[] = ['PRIVATE', 'SPACE', 'OPEN']

type Words = { name: string; short: string; says: string }

const WORDS: Record<AccessLevel, (space: string | null | undefined) => Words> = {
  PRIVATE: () => ({ name: 'Private', short: 'only its members', says: 'Only the people on its member list can see it, start a run in it, or write anything it owns.' }),
  SPACE: space => ({
    name: `Open to ${space ?? 'its space'}`,
    short: `${space ? `${space}'s` : "its space's"} members`,
    says: `${space ? `${space}'s members` : "Its space's members"} can see what it is and join it in one step. Nobody else sees it.`,
  }),
  OPEN: () => ({ name: 'Open to the organisation', short: 'anyone in the organisation', says: 'Anyone in the organisation can see what it is and join it in one step.' }),
}

/** The choice's name and what it means, with its space named where there is one. */
export function accessWords(level: AccessLevel, spaceName?: string | null): Words {
  return WORDS[level](spaceName)
}
