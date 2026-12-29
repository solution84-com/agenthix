import { useState, type ReactNode } from 'react'
import { Button, EmptyState, FormField, Input, useAttention } from '@agenthix/ui/primitives'
import { HowThisWorks, Notice, PageHeading, Problem } from '../../components'
import { api } from '../../api/client'
import { useSessionDetails } from '../../auth/useSessionDetails'
import { navigate } from '../../router'
import type { TopicId } from '../help/topicIds'
import { codeLifetime, connectCommand, timeLeft, type JoinPhase, type OpenedJoin } from './joinWords'
import { CodePanel, MachineCheck, Steps, WaitingRow } from './JoinParts'
import { useJoin } from './useJoin'

type Of<P extends JoinPhase['phase']> = Extract<JoinPhase, { phase: P }>

/** What differs between a machine that brings a new site and one that joins a site there is. */
export type JoinFlowWords = {
  title: string
  help: { topic: TopicId; section?: string }
  /** What has to happen, in order, once the machine is confirmed. */
  steps?: string[]
  /** Beside the code: what the machine needs. */
  needs?: ReactNode
  afterConfirming: (machine: string) => ReactNode
  /** The site is new, so the fleet admin gives it its name. */
  names?: boolean
  working: string
  notAdded: string
  done: (p: Of<'done'>) => string
  doneBody: (address: string | null) => ReactNode
  /** Where *Cancel* goes back to. */
  back: string
}

/** A one-time code, the machine that uses it, the fleet admin's confirmation, and what follows, until it ends. */
export function JoinFlow({ opened, again, pollMs, words }: { opened: { join: OpenedJoin; at: Date }; again: () => void; pollMs?: number; words: JoinFlowWords }) {
  const { join, at } = opened
  const address = useSessionDetails()?.hq?.address ?? null
  const { phase, busy, error, nudge, confirm, refuse } = useJoin(join.joinId, pollMs, words.steps)
  const [cancelling, setCancelling] = useState(false)
  /** Null until it is typed: the machine's name is offered. */
  const [typedName, setTypedName] = useState<string | null>(null)
  const attention = useAttention()
  const cancel = () => {
    setCancelling(true)
    api<void>(`/joins/${join.joinId}`, { method: 'DELETE' })
      .then(() => navigate(words.back))
      .catch(() => {
        setCancelling(false)
        attention.show({ title: 'The code was not cancelled', text: 'The code could not be cancelled, so it still works until it runs out.', retry: cancel })
      })
  }
  const nameField = (offered: string) => words.names ? (
    <FormField label="The site's name" htmlFor="site-name" hint="People see it in HQ as where work runs. You can change it later. The machine keeps its own name.">
      <Input id="site-name" value={typedName ?? offered} maxLength={64} autoComplete="off" spellCheck={false} onChange={e => setTypedName(e.target.value)} />
    </FormField>
  ) : null
  const confirmAs = (offered: string) => () => confirm(words.names ? (typedName ?? offered).trim() || offered : undefined)
  const p = phase ?? { phase: 'waiting' as const, left: timeLeft(join.expiresAt, new Date()) }

  if (p.phase === 'arrived') {
    return (
      <>
        <PageHeading title={words.title} lede="Step 2 of 2 — a machine used the code. Check it is the one you meant." meta={nudge} />
        {error && <Notice kind="alert" title={error.title} retry={error.retry}>{error.text}</Notice>}
        <div className="max-w-2xl">
          <MachineCheck machine={p.machine} warnings={p.warnings} confirmLabel={`Confirm ${p.machine.name}`} busy={busy} onConfirm={confirmAs(p.machine.name)} onRefuse={refuse}>
            {nameField(p.machine.name)}
          </MachineCheck>
          <p className="mt-4 text-small text-text-muted">
            {words.afterConfirming(p.machine.name)}
          </p>
        </div>
      </>
    )
  }
  if (p.phase === 'working' || p.phase === 'done' || p.phase === 'failed') {
    return (
      <>
        <PageHeading title={words.title} lede={p.phase === 'done' ? words.done(p) : p.phase === 'failed' ? undefined : words.working} meta={nudge} />
        {error && <Notice kind="alert" title={error.title} retry={error.retry}>{error.text}</Notice>}
        {p.phase === 'failed' && (
          <Problem title={words.notAdded} action={p.canRetry && !busy ? { label: 'Try again', onClick: confirmAs(p.siteName) } : undefined}>{p.problem}</Problem>
        )}
        {p.phase === 'failed' && p.canRetry && words.names && <div className="mb-3 max-w-2xl">{nameField(p.siteName)}</div>}
        {p.phase === 'done' && p.note && <Notice kind="nudge" place="meta">{p.note}</Notice>}
        <div className="max-w-2xl"><Steps steps={p.steps} /></div>
        {p.phase === 'done' && words.doneBody(address)}
      </>
    )
  }
  const ended = p.phase === 'expired' || p.phase === 'refused'
  return (
    <>
      <PageHeading title={words.title} help={<HowThisWorks {...words.help} />} lede={ended ? undefined : 'Step 1 of 2 — give this code to the machine admin of the new machine.'} meta={nudge} />
      {p.phase === 'expired' && (
        <EmptyState variant="inline" title="The code ran out" hint="No machine was added with it. Make a new code and give it to the machine admin."
          action={<Button variant="primary" onClick={again}>Make a new code</Button>} />
      )}
      {p.phase === 'refused' && (
        <EmptyState variant="inline" title="Refused" hint="The machine was turned away and the code no longer works. Nothing was added."
          action={<Button variant="primary" onClick={again}>Make a new code</Button>} />
      )}
      {!ended && (
        <div className="flex max-w-2xl flex-col gap-4">
          {error && <Notice kind="alert" title={error.title} retry={error.retry}>{error.text}</Notice>}
          <CodePanel code={join.code} lifetime={codeLifetime(join.expiresAt, at)} command={connectCommand(address, join.code)} />
          {words.needs && <p className="text-small text-text-secondary">{words.needs}</p>}
          <WaitingRow left={p.phase === 'waiting' ? p.left : ''} />
          <div><Button variant="secondary" disabled={cancelling} onClick={cancel}>Cancel</Button></div>
          {attention.dialog}
        </div>
      )}
    </>
  )
}
