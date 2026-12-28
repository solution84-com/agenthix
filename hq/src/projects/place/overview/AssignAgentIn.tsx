import { getAgents, getProject, useQuery } from 'wasp/client/operations'
import type { AgentFaceData } from '@agenthix/ui/people'
import { agentsForProjectPicker } from '../../pages/projectRoster'
import { AssignAgentButton } from './AssignAgentButton'

/** *Assign an agent* where the page isn't one project's own, as on Home: the agents are that task's project's. */
export function AssignAgentIn({ projectId, ...button }: { projectId: string; title: string; busy: boolean; onAssign: (agentId: string) => void }) {
  const reads = [useQuery(getAgents), useQuery(getProject, { projectId })] as const
  const [all, project] = reads
  const agents = all.data && project.data ? agentsForProjectPicker<AgentFaceData & { handle: string }>(all.data, project.data) : undefined
  const error = agents ? null : all.error ?? project.error
  return <AssignAgentButton {...button} agents={agents} failed={error ? { error, retry: () => { for (const r of reads) if (!r.data) void r.refetch() } } : undefined} />
}
