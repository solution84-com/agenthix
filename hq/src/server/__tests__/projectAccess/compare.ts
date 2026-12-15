/** One operation's answers to the four people, and what is wrong with them. */
import { handlerOf, type ServedOperation } from './everyOperation'
import { answerOf, type Answer, type Answers } from './differential'
import { ALSO, NOT_REACHED, OPEN_TO, ORGANISATION_ONLY } from './calls'
import { argsFor, freshWorld, PLAN, SECRET, type ProjectWorld, type Who } from './world'

const IDS = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g
/** A refusal's status, or the whole answer: the words of two refusals may differ, since a Viewer knows the project is there. */
const shape = (a: Answer) => ('refused' in a ? a.refused.split(' ')[0]! : `answered ${a.answered.replaceAll('<me>', '<id>').replace(IDS, '<id>')}`)
/** An answer in full, for telling whether a call reached the project at all: two refusals in other words came from two checks. */
const whole = (a: Answer) => ('refused' in a ? a.refused.replaceAll('<me>', '<id>').replace(IDS, '<id>') : shape(a))
const short = (a: Answer) => ('refused' in a ? `refused ${a.refused}` : `answered ${a.answered}`).slice(0, 160)

const toldThereIsNoTask = (a: Answer): boolean => 'refused' in a && a.refused.startsWith('not_found There is no task with the key or id')

const within = <T>(p: Promise<T>, name: string): Promise<T> => Promise.race([
  p, new Promise<T>((_resolve, reject) => { setTimeout(() => reject(new Error(`${name} did not answer in 10 seconds`)), 10_000).unref() }),
])

export async function callAs(op: ServedOperation, w: ProjectWorld, who: Who, more: Record<string, unknown> = {}): Promise<Answer> {
  const handler = await handlerOf(op)
  const args = { ...argsFor(w), ...ALSO[op.name]?.(w), ...more }
  return within(answerOf(context => handler(args, context), w, who), op.name)
}

/** Whether someone a call is open to gets other than an outsider does. */
export const isOpened = (answers: Answers, who: 'viewer' | 'planner'): boolean => shape(answers[who]) !== shape(answers.outsider)

/**
 * What is wrong with one call's four answers: `leaks` where a Viewer or a Planner gets other than an outsider does, or
 * gets nothing where the call is listed as open to them (`mustOpen`), or a Viewer is answered by what is only a Planner's; `wordsShared` where all of them may read the words; `unreached` where the admin gets what the outsider does.
 */
export function problemsIn(what: string, answers: Answers, open: 'viewer' | 'planner' | undefined, mustOpen = true, wordsShared = false): { leaks: string[]; reached: boolean; unreached: string[] } {
  const leaks: string[] = []
  for (const who of ['viewer', 'planner'] as const) {
    const opened = open === 'viewer' || (open === 'planner' && who === 'planner')
    if (opened) {
      if (mustOpen && !isOpened(answers, who)) leaks.push(`${what}: it is listed as open to a ${who}, and answers them as an outsider: ${short(answers[who])}`)
    } else if (open === 'planner') {
      // A Planner's to use, and a Viewer is told so: refused, in whatever words, and never answered.
      if (!('refused' in answers[who]) || [SECRET, PLAN].some(s => whole(answers[who]).includes(s))) leaks.push(`${what}: it is a Planner's, and a ${who} gets ${short(answers[who])}`)
    } else if (toldThereIsNoTask(answers.outsider) && 'refused' in answers[who] && ![SECRET, PLAN].some(s => whole(answers[who]).includes(s))) {
      // A tool that names a task: someone outside is told there is none (A3), and who sees it is refused what they asked.
    } else if (shape(answers[who]) !== shape(answers.outsider)) {
      leaks.push(`${what}: a ${who} gets ${short(answers[who])}\n    and someone outside ${short(answers.outsider)}`)
    } else if (!wordsShared && 'answered' in answers[who] && [SECRET, PLAN].some(s => (answers[who] as { answered: string }).answered.includes(s))) {
      leaks.push(`${what}: what is the project's reaches a ${who} and an outsider alike`)
    }
  }
  const { admin } = answers
  const reached = whole(admin) !== whole(answers.outsider) || ('refused' in admin && ORGANISATION_ONLY.test(admin.refused))
  return { leaks, reached, unreached: reached ? [] : [`${what}: its project's own admin gets what an outsider does, so this proves nothing: ${short(admin)}`] }
}

/** Everything wrong with an operation's answers, each a line naming it; none when it holds. */
export function problemsWith(op: ServedOperation, answers: Answers): string[] {
  const { leaks, reached, unreached } = problemsIn(`${op.name} (${op.module})`, answers, OPEN_TO[op.name]?.who)
  if (NOT_REACHED.has(op.name)) return reached ? [...leaks, `${op.name}: take it off NOT_REACHED; the call reaches the project now: ${short(answers.admin)}`] : leaks
  return [...leaks, ...unreached]
}

/** Calls it as each of the four, the admin last, in a new world after any call that may have changed the last one. */
export async function answersOf(op: ServedOperation, start: ProjectWorld): Promise<{ answers: Answers; world: ProjectWorld }> {
  let world = start
  const answers = {} as Answers
  for (const who of ['outsider', 'viewer', 'planner', 'admin'] as const) {
    answers[who] = await callAs(op, world, who)
    if (op.kind === 'action' && ('answered' in answers[who] || who === 'admin')) world = await freshWorld()
  }
  return { answers, world }
}
