/**
 * Who can see a project's tasks without being added to it (adr-0232), its three choices, as New project and Settings
 * offer them, and what is said before the choice is changed. None of them gives the work: that is being added.
 */
export type AccessLevel = 'PRIVATE' | 'SPACE' | 'OPEN'

/** From the narrowest. */
export const ACCESS_ORDER: readonly AccessLevel[] = ['PRIVATE', 'SPACE', 'OPEN']

export const WHO_SEES_ITS_TASKS = 'Who can see its tasks'
/** Under the three choices: what none of them opens. */
export const THE_WORK_IS_ITS_MEMBERS = 'Its conversations, files and runs are only for its Members and Admins.'

type Words = { name: string; says: string }

const THEY_SEE = 'They see its tasks and can comment.'
const WORDS: Record<AccessLevel, (space: string) => Words> = {
  PRIVATE: () => ({ name: 'Only its people', says: 'Nobody else sees the project.' }),
  SPACE: space => ({ name: `Everyone in ${space}`, says: THEY_SEE }),
  OPEN: () => ({ name: 'Everyone in the organisation', says: THEY_SEE }),
}
/** Where the people a choice reaches are. */
const WHERE: Record<AccessLevel, (space: string) => string> = { PRIVATE: () => 'its people', SPACE: space => space, OPEN: () => 'the organisation' }
const ITS_SPACE = 'its space'

/** The choice's name and what it means, with its space named where there is one. */
export function accessWords(level: AccessLevel, spaceName?: string | null): Words {
  return WORDS[level](spaceName ?? ITS_SPACE)
}

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`
const its = (tasks: number) => (tasks === 0 ? 'its tasks' : tasks === 1 ? 'its one task' : `its ${tasks} tasks`)

export type AccessChange = { title: string; says: string[]; confirm: string }

/** What a wider or a narrower choice does, before it is made (access.md A6a); `counts` once they are read. */
export function accessChangeWords(from: AccessLevel, to: AccessLevel, spaceName: string | null | undefined, counts: { gain: number; lose: number; tasks: number } | undefined): AccessChange {
  const where = WHERE[to](spaceName ?? ITS_SPACE)
  if (ACCESS_ORDER.indexOf(to) > ACCESS_ORDER.indexOf(from)) {
    return {
      title: `Show its tasks to everyone in ${where}?`, confirm: 'Show its tasks',
      says: counts ? [
        counts.gain === 0 ? `Nobody new sees them today. Whoever comes to ${where} will.`
          : `${counts.gain} more ${counts.gain === 1 ? 'person' : 'people'} will see ${its(counts.tasks)}, their comments and its milestones, and can comment.`,
        'Its conversations, files and runs stay with its Members and Admins.',
      ] : [],
    }
  }
  return {
    title: `Keep its tasks to ${where}?`, confirm: `Only ${where}`,
    says: counts ? [
      counts.lose === 0 ? 'Nobody stops seeing it today.' : `${people(counts.lose)} will stop seeing it. Their comments stay.`,
      ...(counts.lose === 0 ? [] : ['To keep someone, add them in Members first.']),
    ] : [],
  }
}
