/**
 * What a way-in card shows to one viewer (collaboration, section 3, *An agent asked for work in a project it isn't
 * in*), pure: the card is hq's (`WayIn` on a NOTICE), what the viewer may press is theirs (`WayInFacts`). Client-safe.
 */
import type { WayIn, WayInFacts } from '@agenthix/core'

/** The card a NOTICE carries, when it is a way in. */
export function wayInOf(body: unknown): WayIn | null {
  const w = (body as { wayIn?: unknown } | null)?.wayIn as Partial<WayIn> | undefined
  if (!w || typeof w !== 'object') return null
  if (typeof w.agentName !== 'string' || typeof w.projectName !== 'string' || typeof w.state !== 'string' || !Array.isArray(w.bringIn)) return null
  return w as WayIn
}

export type WayInButton =
  | { kind: 'bring_in'; agentId: string; name: string; label: string }
  | { kind: 'add'; label: string }
  | { kind: 'ask'; label: string }

export type WayInView = {
  buttons: WayInButton[]
  /** "Waiting for a Storefront admin": the request is with the project's admins. */
  waiting: string | null
  /** Why this viewer has nothing to press, when the card is still open; settled cards say it in hq's own lines. */
  reason: string | null
}

/**
 * The buttons, in the board's order: *Bring Ledger in* first (the agent already there), then *Add to Storefront* or
 * *Ask a Storefront admin*. No facts yet (or none to be had): no buttons, so nothing is offered that the viewer may not
 * press.
 */
export function wayInView(w: WayIn, facts: WayInFacts | null): WayInView {
  const open = w.state === 'offered' || w.state === 'asked'
  const buttons: WayInButton[] = []
  if (facts?.mayBringIn) {
    for (const c of w.bringIn) {
      if (!(w.broughtIn ?? []).includes(c.agentId)) buttons.push({ kind: 'bring_in', agentId: c.agentId, name: c.name, label: `Bring ${c.name} in` })
    }
  }
  if (open && facts?.mayAdd) buttons.push({ kind: 'add', label: `Add to ${w.projectName}` })
  else if (w.state === 'offered' && facts?.mayAsk) buttons.push({ kind: 'ask', label: `Ask a ${w.projectName} admin` })
  const waiting = w.state === 'asked' ? `Waiting for a ${w.projectName} admin` : null
  const reason = facts && w.state === 'offered' && !facts.mayAdd && !facts.mayAsk ? facts.reason : null
  return { buttons, waiting, reason }
}

/** What the failed press did not do, for its line. */
export function failedTitle(b: WayInButton, w: WayIn): string {
  if (b.kind === 'bring_in') return `${b.name} was not brought in`
  if (b.kind === 'add') return `${w.agentName} was not added to ${w.projectName}`
  return `No ${w.projectName} admin was asked`
}
