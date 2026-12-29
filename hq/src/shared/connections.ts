/**
 * A connection's permission groups (adr-0090, agents own schedule spec §10).
 * Each is on or off, and each only narrows what the connection's person may do.
 * Client-safe: the connections page lists them, and the control plane places
 * every tool in one of them (`server/controlplane/connectionGroups.ts`).
 */
export const CONNECTION_GROUPS = ['read', 'change_tasks', 'start_work', 'read_pages', 'write_pages', 'manage'] as const
export type ConnectionGroup = (typeof CONNECTION_GROUPS)[number]

export const CONNECTION_GROUP_INFO: Record<ConnectionGroup, { label: string; covers: string; defaultOn: boolean }> = {
  read: { label: 'Read', covers: 'Projects, boards, tasks, comments and the roadmap', defaultOn: true },
  change_tasks: { label: 'Change tasks', covers: 'Create, edit, move, comment on and delete tasks and milestones, run sprints, ask you questions, say how its work on a task goes, read and add events, and read and change what agents are told under Working with you', defaultOn: false },
  start_work: { label: 'Start work', covers: 'Run a task, set a schedule or a routine. The work runs on your behalf', defaultOn: false },
  read_pages: { label: 'Read pages', covers: "Search and read Knowledge, the organisation's included, and read projects' artefacts and status updates", defaultOn: false },
  write_pages: { label: 'Write pages', covers: "Write a project's Knowledge, artefacts and status update, and never delete them. Turns on Read pages", defaultOn: false },
  manage: {
    label: 'Manage',
    covers: "Change the organisation's name, vision and mission, create projects, spaces, boards, agents and teams, and change or delete products and task types, only where your role already allows it",
    defaultOn: false,
  },
}

/** The groups after a box is pressed: writing pages needs reading them, so one brings the other on, or off with it. */
export function changeGroup(on: ReadonlySet<ConnectionGroup>, pressed: ConnectionGroup): Set<ConnectionGroup> {
  const next = new Set(on)
  if (!next.delete(pressed)) next.add(pressed)
  if (pressed === 'write_pages' && next.has('write_pages')) next.add('read_pages')
  if (pressed === 'read_pages' && !next.has('read_pages')) next.delete('write_pages')
  return next
}

export function isConnectionGroup(value: unknown): value is ConnectionGroup {
  return typeof value === 'string' && (CONNECTION_GROUPS as readonly string[]).includes(value)
}

/** How long a connection lasts from creation or renewal, in days. */
export const CONNECTION_EXPIRY_DAYS = [7, 30, 90, 180, 365] as const
export const DEFAULT_CONNECTION_EXPIRY_DAYS = 90

/** A connection as its person sees it in their settings — never its token or hash. */
export type ConnectionView = {
  id: string
  name: string
  tokenPrefix: string
  groups: ConnectionGroup[]
  /** null: every project its person can reach. */
  projects: { id: string; name: string }[] | null
  expiresAt: string
  lastUsedAt: string | null
  revokedAt: string | null
  createdAt: string
}

export type ConnectionsOverview = {
  connections: ConnectionView[]
  /** The address a tool connects to, ending in /mcp. */
  mcpUrl: string
}
