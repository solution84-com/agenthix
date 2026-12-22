/** What an address with nothing behind it says: one set of words for each kind of record, whatever the reason. */
export interface NotFoundWords {
  title: string
  why: string
  /** The way on, the page's one filled button. */
  way: { label: string; href: string }
}

export const NO_PAGE: NotFoundWords = {
  title: 'There is no page here',
  why: 'The address may be old or mistyped.',
  way: { label: 'Go to Home', href: '/' },
}

/** `under`: where records of the kind are listed, the breadcrumb's step before "Not found". */
interface Kind { noun: string; accessTo?: string; under: { label: string; href: string }; way: string }

const PROPOSALS = { label: 'Waiting for review', href: '/library/proposals' }
const LIBRARY = { label: 'Library', href: '/library' }

const KINDS = {
  task: { noun: 'task', accessTo: 'its project', under: { label: 'Tasks', href: '/tasks' }, way: 'Go to your tasks' },
  project: { noun: 'project', under: { label: 'Projects', href: '/projects' }, way: 'Go to Projects' },
  board: { noun: 'board', accessTo: 'its project', under: { label: 'Boards', href: '/boards' }, way: 'Go to Boards' },
  sprint: { noun: 'sprint', accessTo: 'its project', under: { label: 'Projects', href: '/projects' }, way: 'Go to Projects' },
  taskType: { noun: 'task type', accessTo: 'its project', under: { label: 'Projects', href: '/projects' }, way: 'Go to Projects' },
  milestone: { noun: 'milestone', accessTo: 'its project', under: { label: 'Roadmap', href: '/roadmap' }, way: 'Go to the roadmap' },
  space: { noun: 'space', under: { label: 'Spaces', href: '/spaces' }, way: 'Go to all spaces' },
  agent: { noun: 'agent', under: { label: 'Agents', href: '/agents' }, way: 'Go to Agents' },
  team: { noun: 'team', under: { label: 'Teams', href: '/org/teams' }, way: 'Go to Teams' },
  person: { noun: 'person', under: { label: 'People', href: '/admin/people' }, way: 'Go to People' },
  product: { noun: 'product', under: { label: 'Products', href: '/products' }, way: 'Go to Products' },
  program: { noun: 'program', under: { label: 'Programs', href: '/programs' }, way: 'Go to Programs' },
  site: { noun: 'site', under: { label: 'Where work runs', href: '/admin/where-work-runs' }, way: 'Go to Where work runs' },
  workspace: { noun: 'workspace', accessTo: 'its project', under: { label: 'Workspaces', href: '/workspaces' }, way: 'Go to Workspaces' },
  workflow: { noun: 'workflow', accessTo: 'its project', under: { label: 'Projects', href: '/projects' }, way: 'Go to Projects' },
  workflowRun: { noun: 'run', accessTo: 'its project', under: { label: 'Projects', href: '/projects' }, way: 'Go to Projects' },
  workflowVersion: { noun: 'version', accessTo: 'its project', under: { label: 'Projects', href: '/projects' }, way: 'Go to Projects' },
  routine: { noun: 'routine', accessTo: 'its project', under: { label: 'Routines', href: '/routines' }, way: 'Go to Routines' },
  run: { noun: 'run', under: { label: 'Runs', href: '/runs' }, way: 'Go to your runs' },
  session: { noun: 'session', under: { label: 'Runs', href: '/runs' }, way: 'Go to your runs' },
  libraryItem: { noun: 'Library item', under: LIBRARY, way: 'Go to the Library' },
  skill: { noun: 'skill', under: LIBRARY, way: 'Go to the Library' },
  proposal: { noun: 'proposal', under: PROPOSALS, way: 'Go to the proposals waiting' },
  taskTemplateProposal: { noun: 'proposal', under: LIBRARY, way: 'Go to the Library' },
  template: { noun: 'template', under: LIBRARY, way: 'Go to the Library' },
} satisfies Record<string, Kind>

export type RecordKind = keyof typeof KINDS

/** Where the kind is listed, for the breadcrumb. */
export const listedUnder = (kind: RecordKind): { label: string; href: string } => KINDS[kind].under

/** A key, a handle or a short name from the address. Anything else is not repeated: the address is anyone's to write. */
const NAMEABLE = /^@?[\w-]{1,40}$/

/**
 * A record that is not at this address, or not this person's to see: the same words for both, so nothing says which.
 * `name` is what the address calls it, for a kind people know by its key.
 */
export function noRecord(kind: RecordKind, name?: string): NotFoundWords {
  const { noun, accessTo, under, way }: Kind = KINDS[kind]
  return {
    title: name && NAMEABLE.test(name) ? `There is no ${noun} ${name} here` : `There is no such ${noun} here`,
    why: `It may have been deleted, or you may not have access to ${accessTo ?? 'it'}.`,
    way: { label: way, href: under.href },
  }
}

const statusOf = (error: unknown) => (error as { statusCode?: number } | null | undefined)?.statusCode

/**
 * Whether a read's answer is that nothing is at this address for this person: not there, not theirs to see, or no address
 * of the kind. A read that failed is not one, and keeps saying that it failed.
 */
export function saysNotFound(error: unknown): boolean {
  const status = statusOf(error)
  return status === 404 || status === 403 || status === 400
}

/** As `saysNotFound`, in the Library, which everyone in the organisation sees: a refusal there says who may do it, so it is read. */
export const notInLibrary = (error: unknown): boolean => statusOf(error) === 404
