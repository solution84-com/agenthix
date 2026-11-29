/**
 * When agents answer (the unit's collaboration spec, section 7), as a decision with no database:
 *
 * - **A mention goes straight to the agent named**, and the lead stays out. Several mentions, several agents, in the
 *   order they were written.
 * - **Where only one person reads the part** the turn answers in, every message goes to the conversation's agent, as
 *   today.
 * - With *Agents answer only when mentioned* on, nothing else is answered.
 * - **Otherwise the lead decides** on the light model (lead.ts): none, one or several of the conversation's agents, or
 *   one line asking whether it should.
 *
 * A conversation of people only has no agent, and nothing answers.
 */

export type AnsweringAgent = { id: string; name: string; handle: string; role: string | null }

export type AnswerFacts = {
  /** The agents in the conversation, the conversation's own agent first. */
  agents: readonly AnsweringAgent[]
  /** The agents the messages mention that are in the conversation, in the order first written. */
  mentioned: readonly string[]
  /** How many people read the part the turn answers in. */
  readers: number
  onlyWhenMentioned: boolean
}

export type AnswerPlan =
  | { kind: 'agents'; ids: string[] }
  | { kind: 'none' }
  /** The lead decides, on the light model. */
  | { kind: 'lead' }

export function planAnswer(facts: AnswerFacts): AnswerPlan {
  if (facts.agents.length === 0) return { kind: 'none' }
  if (facts.mentioned.length > 0) return { kind: 'agents', ids: [...facts.mentioned] }
  if (facts.readers <= 1) return { kind: 'agents', ids: [facts.agents[0]!.id] }
  if (facts.onlyWhenMentioned) return { kind: 'none' }
  return { kind: 'lead' }
}

/** What the lead may say: who answers (none is an empty list), or one line asking. */
export type LeadVerdict = { kind: 'agents'; ids: string[] } | { kind: 'ask'; line: string }

/** The longest line the lead may ask in. */
export const ASK_MAX_CHARS = 200

/**
 * The light model's answer read strictly: a JSON object with `answer`, the handles of the agents that answer (each an
 * agent of this conversation, at most once), or `ask`, one short line. Anything else is null, and the caller falls back.
 */
export function readLeadVerdict(text: string, agents: readonly AnsweringAgent[]): LeadVerdict | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  let parsed: unknown
  try { parsed = JSON.parse(text.slice(start, end + 1)) } catch { return null }
  if (!parsed || typeof parsed !== 'object') return null
  const { answer, ask } = parsed as { answer?: unknown; ask?: unknown }
  if (ask !== undefined && answer !== undefined) return null
  if (typeof ask === 'string') {
    const line = ask.trim()
    if (line === '' || line.length > ASK_MAX_CHARS || /[\r\n]/.test(line)) return null
    return { kind: 'ask', line }
  }
  if (!Array.isArray(answer)) return null
  const byHandle = new Map(agents.map(a => [a.handle.toLowerCase(), a.id]))
  const ids: string[] = []
  for (const handle of answer) {
    const id = typeof handle === 'string' ? byHandle.get(handle.replace(/^@/, '').toLowerCase()) : undefined
    if (!id) return null
    if (!ids.includes(id)) ids.push(id)
  }
  return { kind: 'agents', ids }
}
