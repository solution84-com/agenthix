/**
 * What is in a task's comment box and not posted yet, by the task: kept here so another part of hq can put words in it
 * for the person to read, change and post as their own (tasks.md T18: *Save to the task*, *Share as a comment*). Nothing
 * here posts anything. It lasts as long as the page is open.
 */
import { useCallback, useSyncExternalStore } from 'react'

const drafts = new Map<string, string>()
const listeners = new Set<() => void>()

function setDraft(taskId: string, text: string): void {
  if (text) drafts.set(taskId, text)
  else drafts.delete(taskId)
  for (const tell of listeners) tell()
}

/** Puts words in the task's comment box, after whatever the person has written there. */
export function offerComment(taskId: string, text: string): void {
  const before = drafts.get(taskId)?.trimEnd()
  setDraft(taskId, before ? `${before}\n\n${text.trim()}` : text.trim())
}

const subscribe = (tell: () => void) => {
  listeners.add(tell)
  return () => { listeners.delete(tell) }
}

export function useCommentDraft(taskId: string): [string, (text: string) => void] {
  const draft = useSyncExternalStore(subscribe, () => drafts.get(taskId) ?? '')
  return [draft, useCallback((text: string) => setDraft(taskId, text), [taskId])]
}
