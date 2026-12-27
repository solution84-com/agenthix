import type { ReactNode } from 'react'
import type { RenderAgentAvatar } from '../agents/ProjectAgentParts'
import type { ProjectPreviewData, RenderPersonAvatar } from './types'

/** Where a member changes what a card says is missing; a link is drawn only for the one given. */
export interface ProjectOverviewActions {
  chooseLead?: () => void
  addPeople?: () => void
  assignAgent?: () => void
  addDescription?: () => void
  openMembers?: () => void
  /** Your space's or a personal project's roster: the Agents section. */
  openAgents?: () => void
}

export interface ProjectOverviewViewProps {
  preview: ProjectPreviewData
  /** The project's pin, right of its title: where the project shown is pinned from. */
  titlePin?: ReactNode
  renderPersonAvatar: RenderPersonAvatar
  renderAgentAvatar: RenderAgentAvatar
  profileOf?: (userId: string, children: ReactNode) => ReactNode
  agentProfileOf?: (agentId: string, children: ReactNode) => ReactNode
  /** What an agent is doing now, in words; left out where the reader doesn't see the work. */
  agentDoing?: (agentId: string) => string
  /** How the project is going, drawn by the host on the left. */
  body: ReactNode
  actions?: ProjectOverviewActions
  /** Your space or a personal project: only its person is in it, so there is no Lead and no People card. */
  personal?: boolean
  /** Your space's personal projects, each a link to it: drawn as a card of its own when given. */
  personalProjects?: ReactNode
  /** One quiet line under the description: its space and its dates. */
  facts?: string[]
}

const LINK = 'text-small text-link hover:underline'
const CARD_TITLE = 'text-micro font-medium uppercase tracking-wide text-text-muted'

function Card({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border-subtle bg-surface-1 p-3" aria-label={title}>
      <h3 className={`flex items-center gap-2 ${CARD_TITLE}`}>
        {title}{count !== undefined && <span className="text-text-secondary">{count}</span>}
      </h3>
      <div className="mt-2 space-y-2">{children}</div>
    </section>
  )
}

function Missing({ text, link, onClick }: { text: string; link?: string; onClick?: () => void }) {
  return (
    <p className="text-small text-text-muted">
      {text}
      {link && onClick && <> · <button type="button" className={LINK} onClick={onClick}>{link}</button></>}
    </p>
  )
}

const MAX_STACK = 5
const MAX_NAMES = 3

function namesText(names: string[]): string {
  const shown = names.slice(0, MAX_NAMES)
  const more = names.length - shown.length
  if (more <= 0) return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown.join('')
  return `${shown.join(', ')} and ${more} more`
}

function LeadCard({ p }: { p: ProjectOverviewViewProps }) {
  const lead = p.preview.project.lead
  const profile = p.profileOf ?? ((_id: string, children: ReactNode) => children)
  return (
    <Card title="Lead">
      {lead ? (
        <div className="flex items-center gap-2">
          <span className="shrink-0">{profile(lead.userId, <span>{p.renderPersonAvatar(lead, 'md')}</span>)}</span>
          <span className="min-w-0 truncate text-body text-text-primary">{lead.name}</span>
          <span className="text-small text-text-muted">Runs the project</span>
        </div>
      ) : (
        <Missing text="No lead yet" link="Choose one" onClick={p.actions?.chooseLead} />
      )}
    </Card>
  )
}

function PeopleCard({ p }: { p: ProjectOverviewViewProps }) {
  const people = p.preview.people
  const profile = p.profileOf ?? ((_id: string, children: ReactNode) => children)
  return (
    <Card title="People" count={people.length}>
      {people.length === 0 ? (
        <Missing text="No one is in this project yet" link="Add people" onClick={p.actions?.addPeople} />
      ) : (
        <>
          <div className="flex items-center">
            {people.slice(0, MAX_STACK).map((person, i) => (
              <span key={person.userId} className={`shrink-0 rounded-full ring-2 ring-surface-1 ${i > 0 ? '-ml-2' : ''}`}>
                {profile(person.userId, <span>{p.renderPersonAvatar(person, 'md')}</span>)}
              </span>
            ))}
            {people.length > MAX_STACK && <span className="ml-2 text-small text-text-muted">+{people.length - MAX_STACK}</span>}
          </div>
          <p className="text-small text-text-secondary">
            {namesText(people.map(person => person.name))}
            {p.actions?.openMembers && <> · <button type="button" className={LINK} onClick={p.actions.openMembers}>Members</button></>}
          </p>
          {people.length === 1 && p.actions?.addPeople && <Missing text="Only you so far" link="Add people" onClick={p.actions.addPeople} />}
        </>
      )}
    </Card>
  )
}

function AgentsCard({ p }: { p: ProjectOverviewViewProps }) {
  const { agents, project } = p.preview
  const profile = p.agentProfileOf ?? ((_id: string, children: ReactNode) => children)
  return (
    <Card title="Agents" count={agents.length}>
      {agents.length === 0 ? (
        <Missing text="No agent here yet" link="Assign an agent" onClick={p.actions?.assignAgent} />
      ) : (
        agents.map(agent => (
          <div key={agent.id} className="flex items-center gap-2">
            <span className="shrink-0">{profile(agent.id, <span>{p.renderAgentAvatar(agent, 'md')}</span>)}</span>
            <div className="min-w-0">
              <div className="truncate text-body text-text-primary">{agent.name}</div>
              <div className="truncate text-small text-text-muted">
                {[agent.id === project.defaultAgentId ? 'Default agent' : null, agent.role].filter(Boolean).join(' · ')}
              </div>
              {p.agentDoing && <div className="text-small text-text-secondary wrap-anywhere">{p.agentDoing(agent.id)}</div>}
            </div>
          </div>
        ))
      )}
      {agents.length > 0 && p.actions?.openAgents && (
        <button type="button" className={LINK} onClick={p.actions.openAgents}>Open the roster</button>
      )}
    </Card>
  )
}

/**
 * One page for every project: its name, its pin, its description and one line of facts; how it is going on the left
 * (`body`), and the lead, the people and the agents on the right. Your space and a personal project leave out the lead
 * and the people, since only their person is in them.
 */
export function ProjectOverviewView(p: ProjectOverviewViewProps) {
  const { project } = p.preview
  return (
    <div className="w-full px-4 py-5 lg:px-6" data-testid="project-overview">
      <div className="flex min-w-0 items-center gap-1">
        <h1 className="min-w-0 break-words text-h2 font-medium text-text-primary">{project.name}</h1>
        {p.titlePin}
      </div>
      {project.description ? (
        <p className="mt-0.5 break-words text-body text-text-secondary">{project.description}</p>
      ) : p.actions?.addDescription && (
        <button type="button" className={`mt-0.5 ${LINK}`} onClick={p.actions.addDescription}>＋ Add a description</button>
      )}
      {!!p.facts?.length && <p className="mt-1 text-small text-text-muted">{p.facts.join(' · ')}</p>}

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {p.body}
        <div className="space-y-3">
          {!p.personal && <LeadCard p={p} />}
          {!p.personal && <PeopleCard p={p} />}
          <AgentsCard p={p} />
          {p.personalProjects && <Card title="Personal projects">{p.personalProjects}</Card>}
        </div>
      </div>
    </div>
  )
}
