import { Link } from 'react-router'
import { useQuery, getProductBySlug } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { RoadmapCard } from '../../projects/planning/components/roadmap/RoadmapCard'
import { milestonePageHref } from '../../projects/planning/components/links'
import { OPERATIONAL_WORK, sectionMeta } from '../../projects/planning/roadmapWords'
import type { PlanCard } from '../../projects/planning/planCards'
import type { ProductPage } from '../productReads'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const LINK = `rounded text-link hover:underline ${FOCUS_RING}`

/** The counts a viewer may see, as one line: "4 child products · 2 projects · 7 tasks". */
export function productCounts(p: Pick<ProductPage, 'children' | 'projects' | 'tasks'>): string {
  return [plural(p.children.length, 'child product'), plural(p.projects.length, 'project'), plural(p.tasks, 'task')].join(' · ')
}

function Cards({ cards }: { cards: PlanCard[] }) {
  return (
    <ul className="flex flex-wrap gap-3">
      {cards.map(c => <li key={c.id} className="max-sm:w-full"><RoadmapCard card={{ ...c, ownMilestone: true }} /></li>)}
    </ul>
  )
}

/**
 * A product's page: its parent and counts, the projects working on it (each with its space), its plan by milestone as
 * the roadmap reads it given the product, and its child products with their cards counted. What the viewer may not see
 * is neither shown nor counted: the read leaves it out (security rules 1 and 4).
 */
export function ProductPageBody({ slug }: { slug: string }) {
  const query = useQuery(getProductBySlug, { slug })
  const read = useBackgroundRead(query, { what: 'The product' })
  const p = query.data
  if (read.failedWithoutData) return read.nudge
  if (!p) return <div aria-busy className="mt-4 h-40 animate-pulse rounded-xl bg-surface-2" />
  const nothingPlanned = p.plan.length === 0 && p.noMilestone.length === 0 && p.operational.length === 0
  return (
    <div className="mt-1 space-y-8">
      <div className="space-y-1">
        {p.description && <p className="text-body text-text-secondary">{p.description}</p>}
        <p className="text-small text-text-muted">
          {p.parent ? <>Under <Link to={`/products/${p.parent.slug}`} className={LINK}>{p.parent.name}</Link> · </> : null}
          {productCounts(p)}{p.status === 'sunset' ? ' · Retired' : ''}
        </p>
        {read.nudge}
      </div>

      <section aria-labelledby="product-projects">
        <h3 id="product-projects" className="mb-2 text-body font-medium text-text-primary">Projects working on it</h3>
        {p.projects.length === 0
          ? <p className="text-small text-text-muted">No project works on {p.name} yet. A project's admins add it in the project's Settings.</p>
          : (
            <ul className="divide-y divide-border-subtle rounded-xl border border-border bg-card">
              {p.projects.map(pr => (
                <li key={pr.id} className="flex items-baseline gap-2 px-3 py-2">
                  <Link to={`/projects/${pr.key}`} className={`truncate text-body text-text-primary hover:underline ${FOCUS_RING}`}>{pr.name}</Link>
                  <span className="shrink-0 text-small text-text-muted">{pr.key}{pr.space ? ` · ${pr.space.name}` : ''}</span>
                </li>
              ))}
            </ul>
          )}
      </section>

      <section aria-labelledby="product-plan">
        <h3 id="product-plan" className="mb-2 text-body font-medium text-text-primary">Plan</h3>
        {nothingPlanned && <p className="text-small text-text-muted">No epic or initiative names {p.name} or a product under it.</p>}
        <div className="space-y-5">
          {p.plan.map(s => {
            const href = milestonePageHref(s.milestone)
            return (
              <div key={s.milestone.id ?? s.milestone.address ?? s.milestone.name} className="space-y-2">
                <h4 className="text-body text-text-primary">
                  {href ? <Link to={href} className={`rounded font-medium hover:underline ${FOCUS_RING}`}>{s.milestone.name}</Link> : <span className="font-medium">{s.milestone.name}</span>}
                  <span className="ml-2 text-small text-text-muted">{sectionMeta(s.milestone, true)}</span>
                </h4>
                <Cards cards={s.cards} />
              </div>
            )
          })}
          {p.operational.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-body font-medium text-text-primary">{OPERATIONAL_WORK}</h4>
              <Cards cards={p.operational} />
            </div>
          )}
          {p.noMilestone.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-body font-medium text-text-primary">No milestone</h4>
              <Cards cards={p.noMilestone} />
            </div>
          )}
        </div>
      </section>

      {p.children.length > 0 && (
        <section aria-labelledby="product-children">
          <h3 id="product-children" className="mb-2 text-body font-medium text-text-primary">Child products</h3>
          <ul className="divide-y divide-border-subtle rounded-xl border border-border bg-card">
            {p.children.map(c => (
              <li key={c.id} className="flex items-baseline gap-2 px-3 py-2">
                <Link to={`/products/${c.slug}`} className={`truncate text-body text-text-primary hover:underline ${FOCUS_RING}`}>{c.name}</Link>
                <span className="shrink-0 text-small text-text-muted">
                  {plural(c.cards, 'epic or initiative', 'epics and initiatives')} · {plural(c.tasks, 'task')}{c.status === 'sunset' ? ' · Retired' : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
