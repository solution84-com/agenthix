import { Link } from 'react-router'
import { FOCUS_RING_INSET, ROW_ITEM } from '@agenthix/ui/primitives'
import type { AgentListItem } from '@agenthix/core'
import { useQuery, getAgents, getPins } from 'wasp/client/operations'
import type { PinnedItem } from '../../../pins/pinTypes'
import { AuthedAgentAvatar } from '../AuthedAgentAvatar'
import { AgentPanel } from './AgentPanel'
import { PanelBody, PanelChrome, PanelFoot, PanelLoading } from './PanelChrome'
import { FOOT_LINK, FailedPanel, TitleHeader } from './panelParts'
import { useSlotPanel } from './SlotContext'

const TITLE = 'Agents'

/** The agents, the ones the person pinned ("keep in my list", P20) first in their order, then the others A–Z. */
export function agentGroups(agents: AgentListItem[], pins: PinnedItem[]): { yours: AgentListItem[]; others: AgentListItem[] } {
  const order = pins.filter((p) => p.kind === 'AGENT').map((p) => p.itemId)
  const yours = order.map((id) => agents.find((a) => a.id === id)).filter((a): a is AgentListItem => !!a)
  const others = agents.filter((a) => !order.includes(a.id)).sort((a, b) => a.name.localeCompare(b.name))
  return { yours, others }
}

function AllAgentsFoot() {
  return <PanelFoot><Link to="/agents" className={`ml-auto ${FOOT_LINK}`}>All agents →</Link></PanelFoot>
}

/**
 * Agents as the phone drawer's second layer (L17a): on an agent's page that agent's menu, which on a computer is its
 * panel; anywhere else the agents, read from the server on every open, with All agents at the foot.
 */
export function AgentsLayer() {
  const { pageNav } = useSlotPanel()
  const agents = useQuery(getAgents)
  const { data: pins } = useQuery(getPins)
  if (pageNav?.kind === 'agent') return <AgentPanel />
  if (agents.error && !agents.data) {
    return <FailedPanel title={TITLE} what="The agents" error={agents.error} retry={() => { void agents.refetch() }} foot={<AllAgentsFoot />} />
  }
  const all = (agents.data ?? []) as AgentListItem[]
  const { yours, others } = agentGroups(all, (pins ?? []) as PinnedItem[])
  const group = (heading: string, rows: AgentListItem[]) => rows.length > 0 && (
    <section aria-label={heading} className="py-1">
      <h3 className="px-2 pt-1 pb-0.5 text-micro font-medium uppercase tracking-wide text-text-muted">{heading}</h3>
      {rows.map((a) => (
        <Link key={a.id} to={`/agents/${encodeURIComponent(a.handle)}`} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${FOCUS_RING_INSET} ${ROW_ITEM}`}>
          <AuthedAgentAvatar name={a.name} avatarUrl={a.avatarUrl} size="sm" />
          <span className="min-w-0 flex-1 truncate text-body">{a.name}</span>
        </Link>
      ))}
    </section>
  )
  return (
    <PanelChrome label={`${TITLE} menu`}>
      <TitleHeader title={TITLE} />
      <PanelBody>
        {agents.data === undefined
          ? <PanelLoading />
          : all.length === 0
            ? <p data-testid="panel-empty" className="px-2 py-1.5 text-small text-text-muted">No agents yet.</p>
            : <>{group('Your agents', yours)}{group(yours.length ? 'Other agents' : 'All agents', others)}</>}
      </PanelBody>
      <AllAgentsFoot />
    </PanelChrome>
  )
}
