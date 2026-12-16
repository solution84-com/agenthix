import type { PlaceFact } from '../../places/placeTypes'
import { ChatAgentsFact } from '../../chat/ChatAgentsFact'
import { SiteScheduleFact } from '../../sites/scheduled/SiteScheduleFact'
import { accessWords } from '../screen/accessWords'
import { whenLine } from '../screen/projectDays'


type FactsSite = { id: string; label: string; warning?: string | null } | null

/** The project's site, and under it the warning when its machine is nearly out of disk or memory. */
function SiteFact({ site, projectKey }: { site: FactsSite; projectKey: string }) {
  if (!site) return <>None</>
  return (
    <>
      {site.label}<SiteScheduleFact projectKey={projectKey} />
      {site.warning && <span role="status" className="mt-0.5 block text-small text-warning">{site.warning}</span>}
    </>
  )
}

const productsFact = (products: ReadonlyArray<{ name: string }>): PlaceFact =>
  ({ label: products.length > 1 ? 'Products' : 'Product', value: products.length > 0 ? products.map(p => p.name).join(', ') : 'None' })

/** A project's facts: a personal project's say it is only its person's; a shared one's who leads it and how it is set up. */
export function projectFacts(project: {
  key: string
  personalOwnerId: string | null
  accessLevel: 'OPEN' | 'PRIVATE' | 'SPACE'
  lead: { username: string } | null
  executionSite: FactsSite
  product: { name: string } | null
  /** All it works on, in order; where it is not read, the first alone. */
  products?: Array<{ name: string }>
  personalSpace?: boolean
  startsOn?: Date | string | null
  finishesOn?: Date | string | null
  closedAt?: Date | string | null
}, defaultAgent: string | undefined, spaceName?: string | null): PlaceFact[] {
  const site = { label: 'Site', value: <SiteFact site={project.executionSite} projectKey={project.key} /> }
  // Its space and dates (spaces screens N20); Your space is itself the space, and has no dates.
  const space = spaceName ? [{ label: 'Space', value: spaceName }] : []
  // A closed project says so where its dates go, never "Ongoing".
  const dates = { label: 'Dates', value: whenLine(project) }
  if (project.personalOwnerId) {
    return [
      { label: 'Who sees it', value: 'Only you' },
      ...(project.personalSpace ? [] : [...space, dates]),
      { label: 'Agents', value: <ChatAgentsFact /> },
      site,
    ]
  }
  return [
    ...space,
    dates,
    { label: 'Lead', value: project.lead?.username ?? 'None' },
    site,
    { label: 'Default agent', value: defaultAgent ?? 'None' },
    productsFact(project.products ?? (project.product ? [project.product] : [])),
    { label: 'Who can see its tasks', value: accessWords(project.accessLevel, spaceName).name },
  ]
}
