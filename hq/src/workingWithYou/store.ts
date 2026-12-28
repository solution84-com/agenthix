/** Reads and writes the person's two texts, on their settings. A text's date moves only when its words do. */
import { HttpError, prisma } from 'wasp/server'
import { normalizeTimezone } from '@agenthix/core'
import { personById } from '../server/identity/people'
import { parseText, toldToAgents, type WrittenFrom } from './words'

const SELECT = { aroundWhen: true, aroundWhenChangedAt: true, howToWork: true, howToWorkChangedAt: true, timezone: true } as const

export type WorkingWithYouView = {
  aroundWhen: string | null
  aroundWhenChangedAt: string | null
  howToWork: string | null
  howToWorkChangedAt: string | null
  /** The exact words agents get; null when there are none. */
  told: string | null
}

export async function readWorkingWithYou(userId: string): Promise<WorkingWithYouView> {
  const [row, person] = await Promise.all([prisma.userSettings.findUnique({ where: { userId }, select: SELECT }), personById(userId)])
  const texts = {
    aroundWhen: row?.aroundWhen ?? null, aroundWhenChangedAt: row?.aroundWhenChangedAt ?? null,
    howToWork: row?.howToWork ?? null, howToWorkChangedAt: row?.howToWorkChangedAt ?? null,
  }
  return {
    aroundWhen: texts.aroundWhen, howToWork: texts.howToWork,
    aroundWhenChangedAt: row?.aroundWhenChangedAt?.toISOString() ?? null,
    howToWorkChangedAt: row?.howToWorkChangedAt?.toISOString() ?? null,
    told: toldToAgents(person.name, texts, normalizeTimezone(row?.timezone)),
  }
}

/** The words for an agent, or null: for a prompt, a reply and a question's answer. */
export const wordsAbout = async (userId: string): Promise<string | null> => (await readWorkingWithYou(userId)).told

export const CHANGED_MEANWHILE = 'It was changed somewhere else while you were writing. Nothing was changed.'

/**
 * `from`: the words a text was written from; if it says something else by now, nothing is written. One that already says
 * what is being saved was saved before, by a try whose answer never came back.
 */
export async function writeWorkingWithYou(userId: string, given: { aroundWhen?: unknown; howToWork?: unknown }, from: WrittenFrom = {}): Promise<WorkingWithYouView> {
  const aroundWhen = parseText(given.aroundWhen, 'When you are around')
  const howToWork = parseText(given.howToWork, 'How to work with you')
  for (const text of [aroundWhen, howToWork]) if (text !== null && typeof text === 'object') throw new HttpError(400, `${text.refusal}. Nothing was changed.`)
  const now = await prisma.userSettings.findUnique({ where: { userId }, select: SELECT })
  for (const text of ['aroundWhen', 'howToWork'] as const) {
    const asked = { aroundWhen, howToWork }[text]
    if (from[text] !== undefined && (from[text] || null) !== (now?.[text] ?? null) && asked !== (now?.[text] ?? null)) throw new HttpError(409, CHANGED_MEANWHILE)
  }
  const at = new Date()
  const data = {
    ...(aroundWhen !== undefined && aroundWhen !== (now?.aroundWhen ?? null) ? { aroundWhen: aroundWhen as string | null, aroundWhenChangedAt: at } : {}),
    ...(howToWork !== undefined && howToWork !== (now?.howToWork ?? null) ? { howToWork: howToWork as string | null, howToWorkChangedAt: at } : {}),
  }
  if (Object.keys(data).length > 0) {
    // Written only over the words just read, so of two saves at once the later one is told.
    const { count } = await prisma.userSettings.updateMany({ where: { userId, aroundWhen: now?.aroundWhen ?? null, howToWork: now?.howToWork ?? null }, data })
    if (count === 0 && now) throw new HttpError(409, CHANGED_MEANWHILE)
    if (count === 0) await prisma.userSettings.create({ data: { userId, role: 'MEMBER', config: {}, ...data } })
  }
  return readWorkingWithYou(userId)
}
