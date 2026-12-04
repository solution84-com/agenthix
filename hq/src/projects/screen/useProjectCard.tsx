import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ProjectCard, type ProjectCardAction } from '@agenthix/ui/projects'
import { useAction, joinProject } from 'wasp/client/operations'
import type { ProjectAccessLevel } from '@agenthix/core'
import { PinButton } from '../../pins/components/PinButton'
import { useAttention } from '../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../shared/failureWords'
import { ACCESS_WORDS } from '../../spaces/components/spaceWords'
import { whenLine } from './projectDays'
import type { ProjectCardLine } from '../projectCardQueries'
import { cardCounts, PIN_SAYS } from './projectList'

/** What a project card is drawn from, on the Projects screen and on a space's Projects alike. */
export type CardProject = {
  id: string
  key: string
  name: string
  /** Undefined while it is not known: the card then says nothing of it rather than *No description*. */
  description?: string | null
  isMember: boolean
  /** False when hq says they may not join it; absent, a project they are not in offers Join. */
  joinable?: boolean
  personalOwnerId?: string | null
  personalSpace?: boolean
  accessLevel?: ProjectAccessLevel
  startsOn?: Date | string | null
  finishesOn?: Date | string | null
  closedAt?: Date | string | null
}

/**
 * A card's facts line (spaces screens N13): its dates (or *Ongoing*; *Closed <day>* once closed), who can find it,
 * and whether you're in it.
 */
export function projectCardFacts(p: CardProject): string[] {
  return [
    whenLine(p),
    ...(p.accessLevel ? [ACCESS_WORDS[p.personalOwnerId ? 'PRIVATE' : p.accessLevel]] : []),
    ...(p.isMember ? ["You're a member"] : []),
  ]
}

/**
 * The one project card hq draws in a list of projects (DESIGN-SYSTEM.md, Layer 2): `@agenthix/ui`'s `ProjectCard` with
 * its facts, its state line, *Only you* on a personal project, the pin for one you're in, and *Join* for one you may
 * join, whose failure is said in the attention dialog. `action` adds a press of the caller's (an org admin's Move).
 */
export function useProjectCard(lineOf: ReadonlyMap<string, ProjectCardLine>): {
  card: (project: CardProject, more?: { action?: ProjectCardAction; testId?: string }) => ReactNode
  dialog: ReactNode
} {
  const [joiningId, setJoiningId] = useState<string | null>(null)
  const join = useAction(joinProject)
  const attention = useAttention()

  const joinIt = async (project: CardProject) => {
    setJoiningId(project.id)
    try {
      await join({ projectId: project.id })
    } catch (err) {
      attention.show({ title: `You did not join ${project.name}`, text: pressFailureWords(err, 'HQ did not add you.'), retry: () => void joinIt(project) })
    } finally {
      setJoiningId(null)
    }
  }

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
          notJoined: !project.isMember,
          onJoin: project.joinable === false || project.closedAt ? undefined : () => void joinIt(project),
          joining: joiningId === project.id,
          action: more.action,
        }}
      />
    </div>
  )
  return { card, dialog: attention.dialog }
}
