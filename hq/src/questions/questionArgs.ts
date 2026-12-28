/** What a question may hold: pure, so the tool and its tests share one rule. */
export type QuestionOption = { id: string; label: string; detail?: string }

export type AskArgs = {
  projectId?: string
  taskId?: string
  question?: string
  why?: string
  options?: { label: string; detail?: string }[]
  /** They may choose more than one. */
  several?: boolean
  /** Counted from 1. */
  recommended?: number[]
  estimateMinutes?: number
  neededBy?: string
  holdsUpWork?: boolean
  heldUpMinutes?: number
  askedAt?: string
  forPerson?: string
}

export type ParsedQuestion = {
  title: string; why: string; options: QuestionOption[]; several: boolean; recommendedIds: string[]; estimateMinutes: number | null
  neededBy: Date | null; holdsUpWork: boolean; heldUpMinutes: number | null; askedAt: string | null
}

export const TITLE_MAX = 300
export const WHY_MAX = 4_000
/** How many settled questions a project's list starts with and adds each time, and the most it is given. */
export const SETTLED_PAGE = 50
export const SETTLED_MAX = 1_000
/** Why an agent withdrew a question: one line. */
export const REASON_MAX = 300
export const ANSWER_MAX = 4_000
export const OPTIONS_MAX = 6

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Only a web address opens from the card: any other scheme could run something or reach the person's own files. */
export function webAddress(value: string): string | null {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null
  } catch {
    return null
  }
}

export function parseQuestion(args: AskArgs): ParsedQuestion | { refusal: string } {
  const title = args.question?.trim() ?? ''
  const why = args.why?.trim() ?? ''
  if (!title) return { refusal: 'question is empty: say what you need the person to decide' }
  if (!why) return { refusal: 'why is empty: say why it matters, or what waits for the answer' }
  if (title.length > TITLE_MAX) return { refusal: `question is longer than ${TITLE_MAX} characters: put the rest in why` }
  if (why.length > WHY_MAX) return { refusal: `why is longer than ${WHY_MAX} characters` }
  const given = args.options ?? []
  if (given.length === 1) return { refusal: 'One option is no choice: give two or more, or none for an answer in their own words' }
  if (given.length > OPTIONS_MAX) return { refusal: `At most ${OPTIONS_MAX} options` }
  const options = given.map((o, i) => ({ id: String(i + 1), label: o.label.trim(), ...(o.detail?.trim() ? { detail: o.detail.trim() } : {}) }))
  if (options.some(o => !o.label)) return { refusal: 'An option has no label' }
  const several = args.several ?? false
  if (several && options.length === 0) return { refusal: 'several is for a question with options: give them, or leave it out' }
  const recommended = args.recommended ?? []
  if (options.length > 0 && recommended.length === 0) return { refusal: 'Say which option you recommend (recommended, counted from 1)' }
  if (recommended.some(n => !options[n - 1])) return { refusal: 'recommended names no option: count from 1' }
  const recommendedIds = options.filter((_, i) => recommended.includes(i + 1)).map(o => o.id)
  if (!several && recommendedIds.length > 1) return { refusal: 'Recommend one option, or say that they may choose more than one (several)' }
  let neededBy: Date | null = null
  if (args.neededBy !== undefined) {
    neededBy = DAY.test(args.neededBy) ? new Date(`${args.neededBy}T00:00:00Z`) : null
    if (!neededBy || Number.isNaN(neededBy.getTime()) || neededBy.toISOString().slice(0, 10) !== args.neededBy) return { refusal: 'neededBy is a day, as 2027-01-31' }
  }
  // The number alone says it: the person sees how much work waits, never only that some does.
  const heldUpMinutes = args.heldUpMinutes ?? null
  const holdsUpWork = args.holdsUpWork ?? heldUpMinutes !== null
  if (holdsUpWork && heldUpMinutes === null) return { refusal: 'Say about how many minutes of work wait for the answer (heldUpMinutes; a rough estimate will do), or that none does (holdsUpWork: false)' }
  if (!holdsUpWork && heldUpMinutes !== null) return { refusal: 'heldUpMinutes says that work waits for the answer and holdsUpWork says that none does: give one or the other' }
  const askedAt = args.askedAt === undefined ? null : webAddress(args.askedAt)
  if (args.askedAt !== undefined && !askedAt) return { refusal: 'askedAt is a web address, starting with https://' }
  return {
    title, why, options, several, recommendedIds,
    estimateMinutes: args.estimateMinutes ?? null, neededBy, holdsUpWork, heldUpMinutes, askedAt,
  }
}

/** The options chosen, in the order asked. */
export type Answer = { optionIds: string[]; text: string | null }

/** An option, or some of them where the question lets them choose several, with a note if they like; or their own words. */
export function parseAnswer(given: { optionIds?: unknown; text?: unknown }, q: { options: readonly QuestionOption[]; several: boolean }): Answer | { refusal: string } {
  const text = typeof given.text === 'string' && given.text.trim() ? given.text.trim() : null
  const chosen: unknown[] = Array.isArray(given.optionIds) ? given.optionIds : []
  if (chosen.some(id => !q.options.some(o => o.id === id))) return { refusal: 'That is not one of its options' }
  const optionIds = q.options.filter(o => chosen.includes(o.id)).map(o => o.id)
  if (!q.several && optionIds.length > 1) return { refusal: 'This question takes one option: give one, and the rest in the words of the answer' }
  if (optionIds.length === 0 && text === null) return { refusal: 'Choose an option or write an answer' }
  if (text !== null && text.length > ANSWER_MAX) return { refusal: `An answer is at most ${ANSWER_MAX} characters` }
  return { optionIds, text }
}

/** The words of the options chosen, in the order asked. */
export const labelsOf = (options: readonly QuestionOption[], ids: readonly string[]): string[] => options.filter(o => ids.includes(o.id)).map(o => o.label)
