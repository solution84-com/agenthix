/** The two short texts a person writes for agents, and the exact words agents are given them in (Y2, Y3). Pure. */
export const TEXT_MAX = 600

export type WorkingWithYou = {
  aroundWhen: string | null
  aroundWhenChangedAt: Date | null
  howToWork: string | null
  howToWorkChangedAt: Date | null
}

/** "Mon 21 Dec 2026, 09:10", on their own clock: an agent reads from it how old the words are. */
function changed(at: Date | null, timezone: string | null): string {
  if (!at) return ''
  const when = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: timezone ?? 'UTC',
  }).formatToParts(at)
  const part = (type: Intl.DateTimeFormatPartTypes) => when.find(p => p.type === type)?.value ?? ''
  return `, changed ${part('weekday')} ${part('day')} ${part('month')} ${part('year')}, ${part('hour')}:${part('minute')}${timezone ? '' : ' UTC'}`
}

/** What agents are told, shown word for word on the person's own page; null when they have written neither. */
export function toldToAgents(name: string, texts: WorkingWithYou, timezone: string | null): string | null {
  const parts = [
    ...(texts.aroundWhen ? [`When ${name} is around${changed(texts.aroundWhenChangedAt, timezone)}:\n${texts.aroundWhen}`] : []),
    ...(texts.howToWork ? [`How to work with ${name}${changed(texts.howToWorkChangedAt, timezone)}:\n${texts.howToWork}`] : []),
  ]
  return parts.length === 0 ? null : parts.join('\n\n')
}

/** Which of the two a write is about, and the words it was written from. */
export type WrittenFrom = { aroundWhen?: string | null; howToWork?: string | null }

/** Undefined leaves a text as it is; empty clears it. */
export function parseText(given: unknown, what: string): string | null | undefined | { refusal: string } {
  if (given === undefined) return undefined
  if (given === null) return null
  if (typeof given !== 'string') return { refusal: `${what} is text` }
  const text = given.trim()
  if (text.length > TEXT_MAX) return { refusal: `${what} is longer than ${TEXT_MAX} characters` }
  return text || null
}
