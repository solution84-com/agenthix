/**
 * Which of the three project places a project is drawn as: a shared project; a personal project, only its person's;
 * or Your space, the personal project behind Chat, which works in the person's own storage (`placeStorageOf`).
 */
export type ProjectPlaceKind = 'shared' | 'personal' | 'space'

export function projectPlaceKind(project: { personalOwnerId: string | null; personalSpace?: boolean }): ProjectPlaceKind {
  if (!project.personalOwnerId) return 'shared'
  return project.personalSpace ? 'space' : 'personal'
}

/** What someone who has a project's tasks and not its work has of its menu (adr-0231): the tasks' side of it. */
export const TASKS_SECTIONS: ReadonlySet<string> = new Set(['overview', 'roadmap', 'tasks', 'boards', 'sprints'])

/**
 * Your space's and a personal project's sections after Overview and Conversations: a shared project's, in the same
 * order, less those that concern a team or other people (Sprints, Workroom, Members, GitHub), with the
 * Agents roster where a shared project has Members.
 */
export const PERSONAL_SECTION_ORDER = [
  'status', 'roadmap', 'tasks', 'boards', 'events', 'runs', 'computers', 'routines', 'automation', 'workflows', 'skills', 'files', 'artefacts', 'knowledge', 'workspaces', 'agents', 'secrets', 'settings',
]
