import { useAction, approveManifest, rejectManifest } from 'wasp/client/operations'
import { ManifestApprovalBubble, type PendingManifestData } from '@agenthix/ui/sessions'
import { MarkdownMessage } from '../../shared/components/MarkdownMessage'
import { pressFailureWords } from '../../shared/failureWords'

export interface WaitingSession {
  id: string
  agentName: string
  runCount: number
}

/**
 * What a refused or failed answer says in its dialog: hq's reason, and that nothing changed, since the request still
 * waits (collaboration, someone else's run: *Approve refused*).
 */
export function answerRefusedWords(error: unknown, fallback: string): string {
  return `${pressFailureWords(error, fallback).replace(/\.?$/, '.')} Nothing was changed.`
}

/** An answer whose failure throws the words its dialog says. */
function sayingWhy<A>(run: (args: A) => Promise<unknown>, fallback: string): (args: A) => Promise<unknown> {
  return async (args) => {
    try {
      return await run(args)
    } catch (e) {
      throw new Error(answerRefusedWords(e, fallback))
    }
  }
}

/**
 * The request waiting for an okay, in a task's Now (T0): the request card, Approve or Deny, for the next run only.
 * The header has no second Approve. On someone else's run anyone who may work in the project answers it; the line
 * under it says its person was notified.
 */
export function TaskWaiting({ session, pending, onSettled, readOnly = false, runPerson = null }: {
  session: WaitingSession | null
  pending: PendingManifestData | null
  onOpenSession?: () => void
  onSettled: () => void
  /** The person only reads here (a project Viewer): the request is shown as waiting, with nothing to answer it. */
  readOnly?: boolean
  /** The run's person by name, when it is not the viewer: they were notified of the request. */
  runPerson?: string | null
}) {
  const approveFn = useAction(approveManifest)
  const rejectFn = useAction(rejectManifest)
  const agentName = session?.agentName ?? 'The agent'
  if (readOnly) {
    return (
      <p className="rounded-xl border border-border bg-card px-4 py-3 text-small text-text-muted">
        {agentName} is waiting for someone who works in this project to answer its request.
      </p>
    )
  }
  if (!pending) {
    return (
      <p className="rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-small text-text-secondary">
        {agentName} is waiting for your okay. Its request is loading…
      </p>
    )
  }
  return (
    <div>
      <ManifestApprovalBubble
        agentName={agentName}
        data={pending}
        actions={{
          approveManifest: sayingWhy(approveFn as (a: { runId: string; sessionId: string }) => Promise<unknown>, 'It was not approved.'),
          rejectManifest: sayingWhy(rejectFn as (a: { runId: string; reason: string; sessionId: string }) => Promise<unknown>, 'It was not denied.'),
        }}
        onSettled={onSettled}
        renderMarkdown={p => <MarkdownMessage content={p.content} className={p.className} />}
      />
      {runPerson && <p className="text-micro text-text-muted" data-testid="run-person-notified">{runPerson} was notified</p>}
    </div>
  )
}
