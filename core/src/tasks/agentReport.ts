/**
 * What a connected agent last said of its work on a task (Home and Questions spec, R2, R3): Agenthix doesn't run it, so it is known only
 * by what it reports. A running one that has said nothing for a while is never shown as running on a guess.
 */
export const AGENT_REPORT_STATES = ['RUNNING', 'NEEDS_YOU', 'STOPPED'] as const
export type AgentReportState = (typeof AGENT_REPORT_STATES)[number]

export type AgentReport = {
  state: AgentReportState
  /** When it said so, as an ISO time. */
  at: string
  /** Where it runs, in its own words: "Avery's laptop". */
  where: string | null
  /** The web address of its session, if it gave one. */
  link: string | null
}

export const REPORT_QUIET_MS = 10 * 60_000

/** One that needs its person is waiting, and has nothing more to say: it stays so until it reports again. */
export function isReportQuiet(report: Pick<AgentReport, 'state' | 'at'>, now: Date): boolean {
  return report.state === 'RUNNING' && now.getTime() - Date.parse(report.at) >= REPORT_QUIET_MS
}
