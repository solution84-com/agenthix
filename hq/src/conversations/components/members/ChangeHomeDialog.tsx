import { useState } from 'react'
import { Check, User } from 'lucide-react'
import { changeConversationHome, getHomeChoices, useQuery } from 'wasp/client/operations'
import type { ConversationHomeTarget, HomeChoices } from '@agenthix/core'
import { Button, FOCUS_RING_INSET, Modal, PlaceAvatar, ROW_ITEM } from '@agenthix/ui/primitives'
import { ShowAttention, useBackgroundRead } from '@agenthix/ui/attention'
import { actionErrorText } from '../../hooks/threadState'
import { homeWords } from './headerWords'

type Choice = { key: string; to: ConversationHomeTarget | null; name: string; line: string | null; current: boolean }

/** The rows the dialog offers: the current home first, then the projects the admin works in, then their own space. */
export function homeRows(choices: HomeChoices): Choice[] {
  const rows: Choice[] = [{ key: 'current', to: null, name: homeWords(choices.current), line: 'Current home', current: true }]
  for (const p of choices.projects) rows.push({ key: p.projectId, to: { kind: 'project', projectId: p.projectId }, name: p.name, line: null, current: false })
  if (choices.ownSpace) rows.push({ key: 'space', to: { kind: 'space' }, name: 'Your space', line: 'Only you', current: false })
  return rows
}

/**
 * Change home (the unit's collaboration spec, section 3), from ⋯ or from the Add dialog's offer: an admin moves the
 * conversation to a project they work in or to their own space. Nothing moves; only where work runs by default, who
 * pays for talk and where its artefacts are listed. A full-height sheet on a phone.
 */
export function ChangeHomeDialog({ conversationId, onClose }: { conversationId: string; onClose: () => void }) {
  const query = useQuery(getHomeChoices, { conversationId })
  const read = useBackgroundRead(query, { what: 'Where it can move' })
  const [picked, setPicked] = useState<string>('current')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const choices = query.data
  const rows = choices ? homeRows(choices) : []
  const target = rows.find(r => r.key === picked)?.to ?? null
  const save = async () => {
    if (!target) return
    setBusy(true)
    setProblem(null)
    try {
      await changeConversationHome({ conversationId, to: target })
      onClose()
    } catch (err) {
      setProblem(actionErrorText(err, 'Could not change the home'))
      setBusy(false)
    }
  }
  return (
    <Modal open onClose={onClose} title="Change home" closeLabel="Close" maxWidth="max-w-md" fullScreenBelow="sm">
      <div className="space-y-4" data-testid="change-home">
        <p className="text-small text-text-secondary">
          The home decides where agents work by default, who pays for talk, and where this conversation’s artefacts are
          listed. It never decides who may join.
        </p>
        {read.failedWithoutData && read.nudge}
        {!choices && !read.failedWithoutData && <p className="text-small text-text-muted">Loading…</p>}
        {choices && !choices.mayChange && <p className="text-small text-text-secondary">Only an admin of this conversation can change its home.</p>}
        {choices?.mayChange && (
          <div role="radiogroup" aria-label="Home" className="space-y-0.5">
            {rows.map(r => (
              <button
                key={r.key} type="button" role="radio" aria-checked={picked === r.key} onClick={() => setPicked(r.key)}
                className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left max-sm:py-2.5 ${ROW_ITEM} ${FOCUS_RING_INSET} ${picked === r.key ? 'bg-selected' : ''}`}
              >
                {r.to?.kind === 'space' || (r.current && choices.current.kind === 'space')
                  ? <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface-2 text-text-secondary"><User size={13} /></span>
                  : <PlaceAvatar kind="project" name={r.name} id={r.to?.kind === 'project' ? r.to.projectId : choices.current.kind === 'project' ? choices.current.projectId : r.key} size="sm" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-small font-medium text-text-primary">{r.name}</span>
                  {r.line && <span className="block text-micro text-text-muted">{r.line}</span>}
                </span>
                {picked === r.key && <Check size={14} aria-hidden className="shrink-0 text-text-primary" />}
              </button>
            ))}
          </div>
        )}
        <p className="text-micro text-text-muted">Nothing moves: past work keeps the project it was done in. Only projects you may work in are offered.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="button" disabled={busy || !target} onClick={() => void save()}>Change home</Button>
        </div>
      </div>
      <ShowAttention kind="alert" text={problem} title="The home was not changed" onClose={() => setProblem(null)} />
    </Modal>
  )
}
