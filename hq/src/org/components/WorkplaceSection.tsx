import { useQuery, getWorkplacePeople, getOrgAgents, getTeams, getProducts, getPrograms, listKnowledgePages, getLibraryAssets, getSpaces } from 'wasp/client/operations'
import { AuthedPersonAvatar } from '../../people/AuthedPersonAvatar'
import { AuthedAgentAvatar } from '../../shared/components/AuthedAgentAvatar'
import { addWays } from '../../library/components/LibraryAddMenu'
import { needsYou } from '../../library/assetList/words'
import { ALL_SPACES_HREF } from '../../shared/components/sidebar/spaceNav'
import { BigNumber, CardGrid, CardLine, FaceStack, OrgCard, OrgGroupHeading } from './orgCardParts'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const weekday = (at: Date | string) => new Date(at).toLocaleDateString(undefined, { weekday: 'short' })
const LIST = 3

function PeopleCard({ isAdmin }: { isAdmin: boolean }) {
  const { data } = useQuery(getWorkplacePeople)
  const waiting = data?.waitingInvitations
  return (
    <OrgCard title="People" to={isAdmin ? '/admin/people' : undefined}>
      <BigNumber value={data?.count ?? '–'} label={data?.count === 1 ? 'person' : 'people'} />
      {data && (
        <FaceStack more={data.count - data.faces.length}>
          {data.faces.map(p => <AuthedPersonAvatar key={p.userId} person={p} size="sm" />)}
        </FaceStack>
      )}
      {waiting && waiting.count > 0 && (
        <CardLine tone="attention" left={`${plural(waiting.count, 'invitation')} waiting`} right={waiting.latestAt ? `sent ${weekday(waiting.latestAt)}` : undefined} />
      )}
    </OrgCard>
  )
}

function AgentsCard() {
  const { data } = useQuery(getOrgAgents)
  const agents = data?.agents ?? []
  const needs = agents.filter(a => a.now.state === 'needsYou').length
  const running = agents.filter(a => a.now.state === 'running').length
  return (
    <OrgCard title="Agents" to={data?.canManage ? '/admin/agents' : '/agents'}>
      <BigNumber value={data ? agents.length : '–'} label={agents.length === 1 ? 'agent' : 'agents'} />
      {data && (
        <CardLine
          tone={needs > 0 ? 'attention' : undefined}
          left={[needs > 0 ? `${needs} need${needs === 1 ? 's' : ''} you` : null, running > 0 ? `${running} running` : null].filter(Boolean).join(' · ') || 'Nothing running'}
        />
      )}
      <FaceStack more={Math.max(0, agents.length - 5)}>
        {agents.slice(0, 5).map(a => <AuthedAgentAvatar key={a.agent.id} name={a.agent.name} avatarUrl={a.agent.avatarUrl} size="sm" />)}
      </FaceStack>
    </OrgCard>
  )
}

function AllSpacesCard() {
  const { data } = useQuery(getSpaces)
  const teams = data?.filter(s => s.kind === 'TEAM').length
  return (
    <OrgCard title="All spaces" to={ALL_SPACES_HREF}>
      <BigNumber value={teams ?? '–'} label={teams === 1 ? 'space' : 'spaces'} />
      <CardLine left="Where the organisation's projects are grouped" />
    </OrgCard>
  )
}

/** The Library's Needs you count is for someone who can add or make there, as on the Library page itself. */
function LibraryCard() {
  const { data } = useQuery(getLibraryAssets)
  const needs = data && addWays(data).length > 0 ? data.rows.filter(needsYou).length : 0
  return (
    <OrgCard title="Library" to="/library">
      <BigNumber value={data?.rows.length ?? '–'} label={data?.rows.length === 1 ? 'item' : 'items'} />
      <CardLine tone={needs > 0 ? 'attention' : undefined} left={needs > 0 ? `${needs} need${needs === 1 ? 's' : ''} you` : 'Skills and templates installed for agents'} />
    </OrgCard>
  )
}

function TeamsCard() {
  const { data: teams } = useQuery(getTeams)
  return (
    <OrgCard title="Teams" to="/org/teams">
      <BigNumber value={teams?.length ?? '–'} label={teams?.length === 1 ? 'team' : 'teams'} />
      {(teams ?? []).slice(0, LIST).map(t => (
        <CardLine key={t.id} left={t.name} right={`${plural(t.people.length, 'person', 'people')} · ${plural(t.agents.length, 'agent')}`} />
      ))}
      {teams && teams.length === 0 && <CardLine left="A group of people and agents with a purpose" />}
    </OrgCard>
  )
}

function KnowledgeCard() {
  const { data } = useQuery(listKnowledgePages, { owner: { ownerType: 'org' } })
  const count = data?.pages.length
  return (
    <OrgCard title="Knowledge" to="/org/knowledge">
      <BigNumber value={count ?? '–'} label={count === 1 ? 'page' : 'pages'} />
      <CardLine left="How the whole organisation works, for every member and agent" />
    </OrgCard>
  )
}

function ProductsCard() {
  const { data: products } = useQuery(getProducts)
  const rows = (products ?? []) as Array<{ id: string; name: string; _count: { projects: number } }>
  return (
    <OrgCard title="Products" to="/products">
      <BigNumber value={products ? rows.length : '–'} label={rows.length === 1 ? 'product' : 'products'} />
      {rows.slice(0, LIST).map(p => <CardLine key={p.id} left={p.name} right={plural(p._count.projects, 'project')} />)}
      {products && rows.length === 0 && <CardLine left="What the organisation makes" />}
    </OrgCard>
  )
}

function ProgramsCard() {
  const { data: programs } = useQuery(getPrograms)
  const rows = (programs ?? []) as Array<{ id: string; name: string; status: string; _count: { projects: number } }>
  const active = rows.filter(p => p.status === 'active')
  return (
    <OrgCard title="Programmes" to="/programs">
      <BigNumber value={programs ? active.length : '–'} label="active" />
      {active.slice(0, LIST).map(p => <CardLine key={p.id} left={p.name} right={plural(p._count.projects, 'project')} />)}
      {programs && active.length === 0 && <CardLine left={rows.length === 0 ? 'A goal several projects work towards' : `${plural(rows.length, 'programme')}, none active`} />}
    </OrgCard>
  )
}

/** The workplace (every screen reviewed spec §3, Organisation), for everyone: a card for each part, with its count and what matters in it now. */
export function WorkplaceSection({ isAdmin }: { isAdmin: boolean }) {
  return (
    <section aria-label="The workplace">
      <OrgGroupHeading title="The workplace" />
      <CardGrid>
        <PeopleCard isAdmin={isAdmin} />
        <AllSpacesCard />
        <AgentsCard />
        <TeamsCard />
        <KnowledgeCard />
        <ProductsCard />
        <ProgramsCard />
        <LibraryCard />
      </CardGrid>
    </section>
  )
}
