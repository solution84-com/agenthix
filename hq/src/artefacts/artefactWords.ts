/**
 * What the artefact screens say (artefacts spec sections 5 to 7 and *Screens*), and how an artefact's open answer
 * becomes the file frame's: pure, so each wording is tested once.
 */
import {
  ARTEFACT_KIND_WORDS, chooseFileKind, fileVersion, type ArtefactKind, type FileFacts, type FileOpenAnswer,
} from '@agenthix/core'
import type { ArtefactView } from './rows'
import type { ArtefactOpenAnswer } from './tickets'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** "just now", "12 min ago", "2 h ago", "yesterday", "3 Nov": how long ago something changed. */
export function agoWords(iso: string | null, now: Date = new Date()): string {
  if (!iso) return ''
  const at = new Date(iso)
  const ms = now.getTime() - at.getTime()
  if (ms < MINUTE) return 'just now'
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} min ago`
  if (sameDay(at, now) || ms < 12 * HOUR) return `${Math.floor(ms / HOUR)} h ago`
  if (sameDay(at, new Date(now.getTime() - DAY))) return 'yesterday'
  return at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(at.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) })
}

export const kindWords = (kind: ArtefactKind): string => ARTEFACT_KIND_WORDS[kind]

/** The card's and a list row's line: "Page · 3 files · updated just now". */
export function cardLine(view: Pick<ArtefactView, 'kind' | 'files' | 'updatedAt'>, now: Date = new Date()): string {
  const parts = [kindWords(view.kind)]
  if (view.files.length > 1) parts.push(`${view.files.length} files`)
  const ago = agoWords(view.updatedAt, now)
  if (ago) parts.push(`updated ${ago}`)
  return parts.join(' · ')
}

/** "Updated just now": the view's bar. */
export function updatedWords(iso: string | null, now: Date = new Date()): string {
  const ago = agoWords(iso, now)
  return ago ? `Updated ${ago}` : ''
}

/** Recently deleted's row: "Deleted today · gone in 30 days". */
export function deletedWords(view: Pick<ArtefactView, 'deletedAt' | 'goneAt'>, now: Date = new Date()): string {
  if (!view.deletedAt || !view.goneAt) return 'Deleted'
  const at = new Date(view.deletedAt)
  const when = sameDay(at, now) ? 'today' : sameDay(at, new Date(now.getTime() - DAY)) ? 'yesterday'
    : `on ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
  const days = Math.max(0, Math.ceil((new Date(view.goneAt).getTime() - now.getTime()) / DAY))
  return `Deleted ${when} · gone in ${days === 1 ? '1 day' : `${days} days`}`
}

export const REMOVED_WORDS = "Removed under the organisation's retention policy"
export const MISSING_WORDS = "This artefact's files are missing"

export type Recency = 'Today' | 'This week' | 'Older'

/** The project's Artefacts tool and Your artefacts group by when each was last updated. */
export function recencyOf(iso: string | null, now: Date = new Date()): Recency {
  if (!iso) return 'Older'
  const at = new Date(iso)
  if (sameDay(at, now)) return 'Today'
  return now.getTime() - at.getTime() < 7 * DAY ? 'This week' : 'Older'
}

export function groupByRecency<T extends { updatedAt: string | null }>(rows: readonly T[], now: Date = new Date()): { label: Recency; rows: T[] }[] {
  const groups: { label: Recency; rows: T[] }[] = [{ label: 'Today', rows: [] }, { label: 'This week', rows: [] }, { label: 'Older', rows: [] }]
  for (const row of rows) groups.find(g => g.label === recencyOf(row.updatedAt, now))!.rows.push(row)
  return groups.filter(g => g.rows.length > 0)
}

/** Stepping (‹ 1 of 3 ›) follows the order artefacts were first shown, so the numbers never jump. */
export function inShownOrder<T extends { firstShownAt: string | null; id: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => (a.firstShownAt ?? '').localeCompare(b.firstShownAt ?? '') || a.id.localeCompare(b.id))
}

const nameOf = (path: string) => path.split('/').pop() ?? path

/** What the frame knows of the artefact's file at `path`: the entry's kind by core's one function, the entry's own rules applying only to the entry. */
export function frameFactsOf(view: Pick<ArtefactView, 'kind' | 'entry' | 'files' | 'updatedAt'>, path: string): FileFacts {
  const entry = path === view.entry
  const size = view.files.find(f => f.path === path)?.size ?? 0
  const choice = entry && view.kind === 'other' ? { kind: 'none' as const, contentType: 'application/octet-stream' } : chooseFileKind(path, true, { entry })
  return {
    name: nameOf(path), size, version: fileVersion(size, view.updatedAt ?? 0), contentType: choice.contentType, kind: choice.kind,
    ...('language' in choice && choice.language ? { language: choice.language } : {}),
  }
}

/**
 * The file frame's answer for an artefact's answer: the facts from the record, and a version from its last publish, so a
 * publish draws it afresh and nothing else does. A one-file "Other" has no renderer and is offered as a download. An
 * installation with no files address answers `no-files-address` for a kind drawn on that address: the frame says so
 * and offers the download, never blaming the relay.
 */
export function frameAnswerOf(
  view: Pick<ArtefactView, 'kind' | 'entry' | 'files' | 'updatedAt'>, answer: Extract<ArtefactOpenAnswer, { state: 'ready' | 'no-files-address' }>,
): FileOpenAnswer {
  const facts = frameFactsOf(view, answer.path)
  if (answer.state === 'no-files-address') return { state: 'no-files-address', facts, downloadLink: answer.link, expiresAt: answer.expiresAt }
  return { state: 'ready', facts, previewLink: answer.link, downloadLink: answer.link, expiresAt: answer.expiresAt }
}

/** A file of the artefact named by its kind: "File · CSS". */
export function fileBadgeWords(path: string): string {
  const ext = nameOf(path).split('.').pop()?.toLowerCase() ?? ''
  const choice = chooseFileKind(path, true)
  if (choice.kind === 'markdown') return 'File · Markdown'
  return `File · ${ext ? ext.toUpperCase() : 'Text'}`
}
