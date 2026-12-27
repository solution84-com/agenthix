import { useAuth } from 'wasp/client/auth'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import { agentReportWords, connectedAgentName, reportedAtText, useReportNow, type ConnectedAgent } from '@agenthix/ui/tasks'

/**
 * What a task's connected agent last said of its work (Home and Questions spec, R2 to R4). Agenthix can't stop or talk to it: its own
 * session opens from here when it gave an address.
 */
export function ConnectedAgentNow({ agent }: { agent: ConnectedAgent }) {
  const { data: me } = useAuth()
  const now = useReportNow(agent.report)
  const { report } = agent
  if (!report) return null
  const name = connectedAgentName(agent)
  const { state, words } = agentReportWords(report, now)
  const needs = state === 'NEEDS_YOU'
  const quiet = report.state === 'RUNNING' && state === null
  const where = report.where ? `Where: ${report.where}` : null
  return (
    <section aria-label="Its agent now" className={`space-y-2 rounded-xl border px-4 py-3 ${needs ? 'border-warning/30 bg-warning/5' : 'border-border bg-card'}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-body font-medium text-text-primary">
          {needs ? `${name}, needs ${me?.id === agent.userId ? 'you' : agent.name}` : `${name} · ${state === 'RUNNING' ? 'running' : words.charAt(0).toLowerCase() + words.slice(1)}`}
        </p>
        {report.link && report.state !== 'STOPPED' && (
          <a href={report.link} target="_blank" rel="noopener noreferrer" className={`ml-auto rounded text-small text-link hover:underline ${FOCUS_RING}`}>Open its session</a>
        )}
      </div>
      {quiet && <p className="text-small text-text-secondary">It said it was running. Agenthix can’t tell whether it still is.</p>}
      {state !== null && <p className="text-small text-text-muted">{[where, `Last reported ${reportedAtText(report.at, now)}`].filter(Boolean).join(' · ')}</p>}
      {quiet && where && <p className="text-small text-text-muted">{where}</p>}
    </section>
  )
}
