import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ProjectCard, type ProjectCardAction } from '@agenthix/ui/projects'
import type { ProjectAccessLevel, ProjectRole } from '@agenthix/core'
import { PinButton } from '../../pins/components/PinButton'
import { ACCESS_WORDS } from '../../spaces/components/spaceWords'
import { whenLine } from './projectDays'
import type { ProjectCardLine } from '../projectCardQueries'
import { cardCounts, PIN_SAYS } from './projectList'

/** What a project card is drawn from, on the Projects screen and on a space's Projects alike. */
export type CardProject = {
  id: string
  key: string
  name: string
  /** Undefined while it is not known: the card then says nothing of it. */
  description?: string | null
  isMember: boolean
  /** The reader's role; none where they were not added, or it is their own. */
  myRole?: ProjectRole | null
  personalOwnerId?: string | null
  personalSpace?: boolean
  accessLevel?: ProjectAccessLevel
  startsOn?: Date | string | null
  finishesOn?: Date | string | null
  closedAt?: Date | string | null
}

const YOU_ARE: Record<ProjectRole, string> = { ADMIN: "You're an admin", MEMBER: "You're a member", PLANNER: "You're a Planner", VIEWER: "You're a Viewer" }

/**
 * A card's facts line (spaces screens N13): its dates (or *Ongoing*; *Closed <day>* once closed), who sees its tasks,
 * and what you are in it.
 */
export function projectCardFacts(p: CardProject): string[] {
  return [
    whenLine(p),
    ...(p.personalOwnerId ? ['Only you see it'] : p.accessLevel ? [ACCESS_WORDS[p.accessLevel]] : []),
    ...(p.isMember && !p.personalOwnerId ? [YOU_ARE[p.myRole ?? 'MEMBER']] : []),
  ]
}

/**
 * The one project card hq draws in a list of projects (DESIGN-SYSTEM.md, Layer 2): `@agenthix/ui`'s `ProjectCard` with
 * its facts, its state line, *Only you* on a personal project and the pin for one you're in. One you aren't in offers no
 * way in: its people are added (adr-0232). `action` adds a press of the caller's (an org admin's Move).
 */
export function useProjectCard(lineOf: ReadonlyMap<string, ProjectCardLine>): {
  card: (project: CardProject, more?: { action?: ProjectCardAction; testId?: string }) => ReactNode
} {
  const card = (project: CardProject, more: { action?: ProjectCardAction; testId?: string } = {}) => (
    <div key={project.id} className="relative h-full">
      {project.personalOwnerId && (
        <span className="pointer-events-none absolute right-12 top-3 z-10 rounded-full bg-chip px-2 py-0.5 text-micro text-text-secondary">Only you</span>
      )}
      {project.isMember && !project.personalSpace && <PinButton kind="PROJECT" itemId={project.id} says={PIN_SAYS} className="absolute right-2 top-2 z-10" />}
      <ProjectCard
        as={Link}
        to={`/projects/${project.key}`}
        {...(more.testId ? { 'data-testid': more.testId, 'data-name': project.name } : {})}
        project={{
          id: project.id,
          name: project.name,
          description: project.description,
          counts: cardCounts(lineOf.get(project.id), project.isMember),
          facts: projectCardFacts(project),
          action: more.action,
        }}
      />
    </div>
  )
  return { card }
}
