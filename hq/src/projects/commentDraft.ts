/**
 * What is written on a task's comments and not posted yet, by box: kept here so another part of hq can put words in the
 * comment box for the person to read, change and post as their own (tasks.md T18: *Save to the task*, *Share as a
 * comment*), and so no box loses its words when it leaves the screen. Nothing here posts anything. It lasts as long as
 * the page is open, for the person who wrote it: someone signing in after them in the same tab finds none of it.
 */
import { useCallback, useSyncExternalStore } from 'react'

/** The boxes on a task: its new topic's, a topic's reply and a comment's edit. */
export const replyDraft = (taskId: string, topicId: string) => `${taskId}:reply:${topicId}`
export const editDraft = (taskId: string, commentId: string) => `${taskId}:edit:${commentId}`

const drafts = new Map<string, string>()
const listeners = new Set<() => void>()
let version = 0

const mine = () => `${typeof localStorage === 'undefined' ? '' : localStorage.getItem('wasp:sessionId') ?? ''}|`

export function setCommentDraft(box: string, text: string): void {
  if (text) drafts.set(mine() + box, text)
  else drafts.delete(mine() + box)
  version++
  for (const tell of listeners) tell()
}

export const draftIn = (box: string): string => drafts.get(mine() + box) ?? ''

/** Puts words in the task's comment box, after whatever the person has written there. */
export function offerComment(taskId: string, text: string): void {
  const before = draftIn(taskId).trimEnd()
  setCommentDraft(taskId, before ? `${before}\n\n${text.trim()}` : text.trim())
}

const subscribe = (tell: () => void) => {
  listeners.add(tell)
  return () => { listeners.delete(tell) }
}

export function useCommentDraft(box: string): [string, (text: string) => void] {
  const draft = useSyncExternalStore(subscribe, () => draftIn(box))
  return [draft, useCallback((text: string) => setCommentDraft(box, text), [box])]
}

/** Every box on the task with words in it. `topicId`: the topic a reply is for. */
export function useTaskDrafts(taskId: string): { box: string; kind: 'comment' | 'reply' | 'edit'; topicId: string | null; text: string }[] {
  useSyncExternalStore(subscribe, () => version)
  const here = mine()
  return [...drafts].filter(([key]) => key === here + taskId || key.startsWith(`${here}${taskId}:`)).map(([key, text]) => {
    const [, kind, id] = key.slice(here.length).split(':')
    return { box: key.slice(here.length), kind: kind === 'reply' || kind === 'edit' ? kind : 'comment', topicId: kind === 'reply' ? id : null, text }
  })
}
