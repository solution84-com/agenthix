import type { ProjectRole } from '@agenthix/core'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { FolderKanban, X } from 'lucide-react'
import type { ProjectAccessLevel } from '@agenthix/core'
import { FilterSelect, FOCUS_RING } from '@agenthix/ui/primitives'
import { useQuery, getPins } from 'wasp/client/operations'
import { pinnedProjectIds, splitPinned, type PinRef } from '../../shared/components/sidebar/projectChoices'
import { EmptyState } from '../../shared/components/ui/EmptyState'
import type { ProjectCardLine } from '../projectCardQueries'
import { CARD_GRID, PinnedProjects } from './PinnedProjects'
import { ListControls } from './ListControls'
import { byLatestActivity, noMatchLine } from './projectList'
import { groupBySpace, groupHref, groupTitle, type GroupSpace } from './projectGroups'
import { ClosedFold } from './ClosedFold'
import { useProjectCard } from './useProjectCard'

type Named = { id: string; name: string }

/** The fields of `getProjects` rows that the Projects screen reads. */
export interface ProjectRow {
  id: string
  key: string
  name: string
  description: string | null
  productId: string | null
  programId: string | null
  executionSiteId: string | null
  /** Set on a personal project: the person's own, in the list under *Your personal projects*. */
  personalOwnerId: string | null
  /** The person's Personal project, behind Your space: listed in the Your space group as Your space › Projects lists it. */
  personalSpace?: boolean
  accessLevel?: ProjectAccessLevel
  startsOn?: string | Date | null
  finishesOn?: string | Date | null
  isMember: boolean
  myRole: ProjectRole | null
  updatedAt?: string | Date
  /** Set while it is closed: folded under Closed (spaces screens N22). */
  closedAt?: string | Date | null
}

/**
 * The Projects page: a card for each project the person can see, filtered by product and programme. Their pinned
 * projects lead; then, grouped by space (spaces screens N22), Your space, the spaces they work in and the spaces
 * where they may only join, each with theirs by latest activity, then those they may join, each with *Join*, and its
 * closed projects folded away. Until the spaces are read the cards are not grouped: theirs, then *Other projects
 * you can join*.
 */
export function ProjectCardsView({ projects, products, programs, lineOf, isLoading, failure, spaceOf }: {
  projects: ProjectRow[]
  products: Named[]
  programs: Named[]
  lineOf: Map<string, ProjectCardLine>
  isLoading: boolean
  /** The list could not be read and nothing is held: said in place of the cards, never "No projects yet". */
  failure?: ReactNode
  /** Each project's space, once read; without it the cards are drawn ungrouped. */
  spaceOf?: ReadonlyMap<string, GroupSpace>
}) {
  const [productId, setProductId] = useState('')
  const [programId, setProgramId] = useState('')
  const [search, setSearch] = useState('')
  const { data: pinData } = useQuery(getPins)
  const projectCard = useProjectCard(lineOf)
  const pins = (pinData ?? []) as PinRef[]

  const shown = projects.filter(p => {
    if (productId && p.productId !== productId) return false
    if (programId && p.programId !== programId) return false
    if (search.trim() && !`${p.name} ${p.description ?? ''}`.toLowerCase().includes(search.trim().toLowerCase())) return false
    return true
  })
  const ordered = byLatestActivity(shown, lineOf)
  const { pinned, rest } = splitPinned(ordered.filter(p => p.isMember && !p.closedAt), pinnedProjectIds(pins))
  const pinnedIds = new Set(pinned.map(p => p.id))
  const personal = rest.filter(p => p.personalOwnerId)
  const organisation = rest.filter(p => !p.personalOwnerId)
  const joinable = ordered.filter(p => !p.isMember && !p.closedAt)
  const closed = ordered.filter(p => p.closedAt)
  const groups = spaceOf ? groupBySpace(ordered.filter(p => !pinnedIds.has(p.id)), spaceOf) : null

  const card = (project: ProjectRow) => projectCard.card(project)
  const product = products.find(p => p.id === productId)
  const program = programs.find(p => p.id === programId)

  return (
    <>
      <ListControls search={search} onSearch={setSearch} searchLabel="Search projects">
        {products.length > 0 && (
          <FilterSelect label="Product" value={productId} onChange={setProductId}>
            <option value="">All products</option>
            {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </FilterSelect>
        )}
        {programs.length > 0 && (
          <FilterSelect label="Programme" value={programId} onChange={setProgramId}>
            <option value="">All programmes</option>
            {programs.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </FilterSelect>
        )}
        {product && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-chip px-2.5 py-1 text-micro font-medium text-text-primary">
            {product.name}
            <button type="button" aria-label={`Clear ${product.name}`} onClick={() => setProductId('')} className="hover:text-text-primary"><X size={10} /></button>
          </span>
        )}
        {program && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-success/25 bg-success/15 px-2.5 py-1 text-micro font-medium text-success">
            {program.name}
            <button type="button" aria-label={`Clear ${program.name}`} onClick={() => setProgramId('')} className="hover:text-text-primary"><X size={10} /></button>
          </span>
        )}
      </ListControls>

      {failure ? (
        failure
      ) : isLoading ? (
        <div className="text-body text-text-muted">Loading…</div>
      ) : projects.length === 0 ? (
        <EmptyState icon={FolderKanban} title="No projects yet" hint="New project makes the first one." />
      ) : !shown.length ? (
        <div className="text-body text-text-muted">{noMatchLine(search, [product?.name, program?.name])}</div>
      ) : (
        <div className="space-y-6">
          {pinned.length > 0 && <PinnedProjects projects={pinned} pins={pins} card={card} />}
          {groups ? groups.map(g => {
            const href = groupHref(g.space)
            const title = groupTitle(g.space)
            const headingId = `space-group-${g.space?.id ?? 'none'}`
            return (
              <section key={g.space?.id ?? 'none'} aria-labelledby={headingId} className="space-y-2">
                <h2 id={headingId} className="text-body font-medium text-text-primary">
                  {href ? <Link to={href} className={`rounded hover:underline ${FOCUS_RING}`}>{title}</Link> : title}
                </h2>
                {g.space?.kind === 'PERSON' && <p className="-mt-1 text-small text-text-muted">Only you see these.</p>}
                {g.mine.length > 0 && <div className={CARD_GRID}>{g.mine.map(card)}</div>}
                {g.joinable.length > 0 && (
                  <>
                    <h3 className="text-small text-text-secondary">You can join · {g.joinable.length}</h3>
                    <div className={CARD_GRID}>{g.joinable.map(card)}</div>
                  </>
                )}
                {g.closed.length > 0 && <ClosedFold count={g.closed.length}><div className={CARD_GRID}>{g.closed.map(card)}</div></ClosedFold>}
              </section>
            )
          }) : (
            <>
              {personal.length > 0 && (
                <section aria-labelledby="personal-projects-heading">
                  <h2 id="personal-projects-heading" className="text-body font-medium text-text-primary">Your personal projects</h2>
                  <p className="mb-2 text-small text-text-muted">Only you see these.</p>
                  <div className={CARD_GRID}>{personal.map(card)}</div>
                </section>
              )}
              {organisation.length > 0 && (
                <section aria-label="Projects">
                  {(personal.length > 0 || pinned.length > 0) && <h2 className="mb-2 text-body font-medium text-text-primary">Your projects</h2>}
                  <div className={CARD_GRID}>{organisation.map(card)}</div>
                </section>
              )}
              {joinable.length > 0 && (
                <section aria-labelledby="joinable-projects-heading">
                  <h2 id="joinable-projects-heading" className="mb-2 text-body font-medium text-text-primary">Other projects you can join · {joinable.length}</h2>
                  <div className={CARD_GRID}>{joinable.map(card)}</div>
                </section>
              )}
              {closed.length > 0 && <ClosedFold count={closed.length}><div className={CARD_GRID}>{closed.map(card)}</div></ClosedFold>}
            </>
          )}
        </div>
      )}
      {projectCard.dialog}
    </>
  )
}
