import { useEffect, useState } from 'react'
import { Plug } from 'lucide-react'
import { isReportQuiet, REPORT_QUIET_MS, type AgentReport, type ExecutionState } from '@agenthix/core'
import { PersonAvatar } from '../people/PersonAvatar'
import { RunAvatar } from './RunAvatar'
import { whenText } from './taskRunLines'

/** An agent outside Agenthix that does a task through a person's connection: `via`, its name, and whose it is. */
export type ConnectedAgent = {
  userId: string; name: string; via: string
  /** What it last said of its work, if anything. */
  report?: AgentReport
}

/** "Claude Code, for Avery". */
export const connectedAgentName = (a: ConnectedAgent): string => `${a.via}, for ${a.name}`

/** "at 14:05", or "on 6 Nov, 14:05". */
export const reportedAtText = (at: string, now: Date) => {
  const text = whenText(at, now)
  return /^\d/.test(text) && text.includes(',') ? `on ${text}` : `at ${text}`
}

/** What it last said, in a run's own words where they are true of it: the state its ring shows, and the rest in words. */
export function agentReportWords(report: AgentReport, now: Date): { state: ExecutionState | null; words: string } {
  if (report.state === 'STOPPED') return { state: null, words: `Stopped ${reportedAtText(report.at, now)}` }
  if (isReportQuiet(report, now)) return { state: null, words: `Last heard from ${reportedAtText(report.at, now)}` }
  return { state: report.state, words: report.where ?? '' }
}

/** The time a report is read at, which moves on by itself when a running one has been quiet for too long. */
export function useReportNow(report: AgentReport | undefined): Date {
  const [now, setNow] = useState(() => new Date())
  const at = report?.state === 'RUNNING' ? Date.parse(report.at) : null
  useEffect(() => {
    setNow(new Date())
    const left = at === null ? 0 : at + REPORT_QUIET_MS - Date.now()
    if (left <= 0) return
    const timer = setTimeout(() => setNow(new Date()), left)
    return () => clearTimeout(timer)
  }, [at])
  return now
}

/** Its person's initial, marked with a plug and ringed with what it last said, with who it is on hover and to a screen reader. */
export function ConnectedAgentAvatar({ agent, size = 'sm' }: { agent: ConnectedAgent; size?: 'sm' | 'md' }) {
  const now = useReportNow(agent.report)
  const said = agent.report && agentReportWords(agent.report, now)
  return (
    <RunAvatar name={connectedAgentName(agent)} state={said?.state} detail={said?.words} size={size}>
      <PersonAvatar person={agent} src={null} size={size} />
      <span aria-hidden data-testid="via-connection" className="absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-border-strong bg-surface-1 text-text-primary">
        <Plug size={9} />
      </span>
    </RunAvatar>
  )
}
