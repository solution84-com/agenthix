/** The projects a roadmap may be narrowed to: pure, over `getProjects`. Who plans in one is `taskRights`'s to say. */
import type { ProjectRole } from '@agenthix/core'

export interface ListedProject {
  id: string
  key: string
  name: string
  isMember: boolean
  myRole: ProjectRole | null
  personalSpace?: boolean
  closedAt?: string | Date | null
}

export const projectLabel = (p: Pick<ListedProject, 'name' | 'personalSpace'>) => (p.personalSpace ? 'Your space' : p.name)

const last = (is: unknown) => Number(!!is)

/** Your space, then the projects they are in, then those only open to them; closed ones last; each A to Z. */
export function inRoadmapOrder<P extends ListedProject>(projects: readonly P[]): P[] {
  return [...projects].sort((a, b) => last(a.closedAt) - last(b.closedAt) || last(!a.personalSpace) - last(!b.personalSpace)
    || last(!a.isMember) - last(!b.isMember) || a.name.localeCompare(b.name))
}
