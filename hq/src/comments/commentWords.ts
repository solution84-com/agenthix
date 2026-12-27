/**
 * What the comments screens say (the unit's comments spec, section 6 and *Screens*; the references 03 to 05), from
 * what hq answers. Pure, so each rule is tested on its own.
 */
import {
  describePart, quoteOfPart, type CommentConversationRef, type CommentPart, type CommentSendView, type CommentsSeenBy,
  type CommentSendWhere, type CommentTarget, type CommentView,
} from '@agenthix/core'
import type { ViewerTarget } from '../storage/pages/viewer/viewerAddress'

/** "Seen by everyone in Storefront", "Seen by the members of Launch plan", "…of Launch plan's Payments channel". */
export function seenByWords(seenBy: CommentsSeenBy | null): string {
  if (!seenBy) return 'Seen by everyone who sees this file'
  if (seenBy.kind === 'place') return seenBy.name === 'Your space' ? 'Seen by you alone, in Your space' : `Seen by everyone in ${seenBy.name}`
  return seenBy.channelName
    ? `Seen by the members of ${seenBy.title}'s ${seenBy.channelName} channel`
    : `Seen by the members of ${seenBy.title}`
}

/** Under the Add form: who reads what is posted, at once. */
export function postedWords(seenBy: CommentsSeenBy | null): string {
  if (seenBy?.kind === 'conversation') return `Posted at once. Everyone who can read ${seenBy.title} can read it.`
  return 'Posted at once. Everyone who sees this file can read it.'
}

const firstLine = (text: string) => text.split('\n').find(l => l.trim() !== '')?.trim() ?? ''

/**
 * An area's name from where its box is ("An area" says nothing): "Area, top right", "Area, in
 * the middle", "The whole picture" for a press that picked all of it; a PDF's adds its page.
 */
export function areaName(area: readonly [number, number, number, number], page?: number): string {
  const [l, t, w, h] = area
  const onPage = page ? `, page ${page}` : ''
  if (l <= 0.001 && t <= 0.001 && w >= 0.999 && h >= 0.999) return page ? `The whole of page ${page}` : 'The whole picture'
  const third = (v: number) => (v < 1 / 3 ? 0 : v > 2 / 3 ? 2 : 1)
  const across = ['left', '', 'right'][third(l + w / 2)]
  const down = ['top', '', 'bottom'][third(t + h / 2)]
  const where = [down, across].filter(Boolean).join(' ')
  return `Area, ${where || 'in the middle'}${onPage}`
}

/** A part's name in a row and a chip: its quote's first words, or what it is ("Lines 41–42", "Area, top right"). */
export function partName(part: CommentPart, max = 48): string {
  if (part.kind === 'area') return areaName(part.area, part.page)
  const quote = quoteOfPart(part)
  const line = quote ? firstLine(quote).replace(/^[#>*\-+|\s]+/, '').replace(/[|\s]+$/, '').replace(/\|/g, '·').trim() : ''
  if (line) return line.length > max ? `${line.slice(0, max - 1)}…` : line
  const words = describePart(part)
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** The quote shown under the part's name on the Add form and for a changed part, if it has text. */
export function partQuote(part: CommentPart): string | null {
  const quote = quoteOfPart(part)
  return quote && quote.trim() ? quote : null
}

/**
 * Each comment's number, the same in Open and Resolved and on its pin: counted by when it was made, across both
 * lists, so a comment keeps its number when another is resolved.
 */
export function numbersOf(open: readonly CommentView[], resolved: readonly CommentView[]): Map<string, number> {
  const all = [...open, ...resolved].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
  return new Map(all.map((c, i) => [c.id, i + 1]))
}

/** "Open · 3": an agent's reply is already there to review, so no count of those (the owner, 28 Nov). */
export function openTabWords(count: number): string {
  return `Open · ${count}`
}

export const conversationName = (ref: CommentConversationRef) => (ref ? ref.title || 'Untitled conversation' : 'a conversation')

/** One line per conversation it went to, once each: "sent to Launch plan", "sent to a conversation". */
export function sendLines(sends: readonly CommentSendView[]): string[] {
  const seen = new Set<string>()
  const lines: string[] = []
  for (const s of sends) {
    const key = s.conversation ? s.conversation.id : '?'
    if (seen.has(key)) continue
    seen.add(key)
    lines.push(`sent to ${conversationName(s.conversation)}`)
  }
  return lines
}

/** The conversations a person's reply can go to: those it was sent to that they can read, the latest first. */
export function replyChoices(comment: Pick<CommentView, 'sends'>): { id: string; title: string }[] {
  const out: { id: string; title: string }[] = []
  for (const s of [...comment.sends].reverse()) {
    if (s.conversation && !out.some(o => o.id === s.conversation!.id)) out.push({ id: s.conversation.id, title: conversationName(s.conversation) })
  }
  return out
}

/** The one word for a comment with no pin, on its row, its chip and its pin's card. */
export const UNPINNED = 'Unpinned'
export const FILE_GONE_WHY = 'The file this pointed at was moved or deleted, so it has no pin.'
export const PART_GONE_WHY = 'What this pointed at was removed, so it has no pin.'

/**
 * What a comment's row says about its part when it has no pin, or nothing: one state, *Unpinned*, with why for hover.
 * An agent that changes a part moves the comment to it, and a page keeps a reworded element's pin, so a part with no
 * place is one that was removed (the owner, 28 Nov); one an agent's reply said was removed (`removed`) reads so at once,
 * without waiting for the view to look. An area keeps its place when the file changes, and says nothing.
 */
export function fileStateWords(comment: Pick<CommentView, 'state' | 'fileState' | 'removed'> & { part?: CommentView['part'] }, lost: boolean): { tag: string; why: string } | null {
  if (comment.state !== 'open') return null
  if (comment.fileState === 'missing') return { tag: UNPINNED, why: FILE_GONE_WHY }
  if (!lost && !comment.removed) return null
  // The row adds "It was: …" with the part's earlier text.
  return { tag: UNPINNED, why: PART_GONE_WHY }
}

/** "Resolved by Mia · 10:58 · cleared in 30 days". */
export function resolvedWords(by: string, at: string): string {
  return `Resolved by ${by} · ${timeWords(at)} · cleared in 30 days`
}

export function timeWords(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === now.toDateString() ? time : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${time}`
}

/** What a comment is on, for what the view has open; null for what takes no comments (a commit's file, a knowledge page). */
export function commentTargetOf(target: ViewerTarget, artefactEntry?: string): CommentTarget | null {
  if (target.kind === 'attachment') return { attachment: target.id }
  if (target.kind === 'artefact') {
    const path = target.file ?? artefactEntry
    return path ? { artefact: target.id, path } : null
  }
  if (target.kind === 'placeArtefact') return null
  const ref = target.ref
  if (ref.space !== 'place' || ref.commit) return null
  const { ownerType, ownerId, workspaceId, taskId } = ref.loc
  return { loc: { ownerType, ownerId, workspaceId: workspaceId ?? null, taskId: taskId ?? null }, path: ref.path }
}

/** The viewer's target that opens a comment's file in Comments mode at that comment. */
export function viewerTargetOfComment(comment: Pick<CommentView, 'id' | 'file'>, from: ViewerTarget['from'], conversationId?: string): ViewerTarget | null {
  const file = comment.file
  if ('attachment' in file) {
    return conversationId ? { kind: 'attachment', conversationId, id: file.attachment, name: 'Attachment', from, comment: comment.id } : null
  }
  if ('artefact' in file) return { kind: 'artefact', id: file.artefact, file: file.path, from, comment: comment.id }
  const loc = { ownerType: file.loc.ownerType, ownerId: file.loc.ownerId, ...(file.loc.workspaceId ? { workspaceId: file.loc.workspaceId } : {}), ...(file.loc.taskId ? { taskId: file.loc.taskId } : {}) }
  return { kind: 'file', ref: { space: 'place', loc, path: file.path }, placePath: null, from, comment: comment.id }
}

/**
 * Where a message carrying comments goes, as the box says before Send (comments spec section 6): nothing for the main
 * conversation; "Goes with a message in the Payments channel"; for a file in the person's own space, only them.
 */
export function sendWhereWords(where: CommentSendWhere | undefined): { goes: string | null; refused: string | null } {
  if (!where || where.kind === 'main') return { goes: null, refused: null }
  if (where.kind === 'refused') return { goes: null, refused: where.why }
  if (where.kind === 'private') return { goes: 'Goes with a message only you see', refused: null }
  return { goes: `Goes with a message in the ${where.name} channel`, refused: null }
}

/** The reply box's "goes to Launch plan", with the channel a reply fitted again goes into. */
export function replyGoesWords(title: string, where: CommentSendWhere | undefined): string {
  if (where?.kind === 'place') return `goes to ${title}, in the ${where.name} channel`
  if (where?.kind === 'private') return `goes to ${title}, only to you`
  return `goes to ${title}`
}
