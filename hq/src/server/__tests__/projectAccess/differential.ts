/**
 * What an operation answered one person, with what names that person taken out, so two people's answers to the same call
 * can be compared. Times made while answering are taken out too.
 */
import { prisma } from '../../../test/db'
import { PEOPLE, type ProjectWorld, type Who } from './world'

export type Answer = { refused: string } | { answered: string }

const entities = new Proxy({}, { get: (_t, name) => (prisma as unknown as Record<string, unknown>)[String(name)[0]!.toLowerCase() + String(name).slice(1)] })

function plain(value: unknown): string {
  const seen = new WeakSet<object>()
  return JSON.stringify(value, (_k, v: unknown) => {
    if (typeof v === 'bigint') return String(v)
    if (v instanceof Map) return [...v]
    if (v instanceof Set) return [...v]
    if (v !== null && typeof v === 'object') { if (seen.has(v)) return '(again)'; seen.add(v) }
    return v
  }) ?? 'undefined'
}

const withoutTheAsker = (text: string, w: ProjectWorld, who: Who) =>
  text.replaceAll(w.people[who].id, '<me>').replace(/"token":"[^"]+"/g, '"token":"<made>"').replace(/"key":"MY[A-Z]{3}"/g, '"key":"<their own>"').replace(/"seq":\d{13}/g, '"seq":<time>').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>')

export async function answerOf(call: (context: unknown) => unknown, w: ProjectWorld, who: Who): Promise<Answer> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: w.people[who].id } })
  try {
    return { answered: withoutTheAsker(plain(await call({ user, entities })), w, who) }
  } catch (err) {
    const e = err as { statusCode?: number; code?: unknown; message?: string }
    return { refused: withoutTheAsker(`${e.statusCode ?? e.code ?? 'error'} ${(e.message ?? String(err)).split('\n').slice(-1)[0]}`, w, who) }
  }
}

export type Answers = Record<Who, Answer>
export { PEOPLE }
