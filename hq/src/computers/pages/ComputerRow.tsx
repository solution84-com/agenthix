import { useState } from 'react'
import { useAction, keepComputer, releaseComputer, releaseComputerAnyway } from 'wasp/client/operations'
import { Button, ConfirmDialog, StatePill, type PillTone } from '@agenthix/ui/primitives'
import { durationText } from '@agenthix/ui/tasks'
import type { ShownComputer } from '../operations'
import { OpenPreview } from './OpenPreview'
import { usePress } from './usePress'
import { askedBy, environmentWords, releaseWords, usedBy, waitWords } from './computerWords'

function stateOf(c: ShownComputer, now: number): { tone: PillTone; words: string; line?: string } {
  const been = durationText(now - new Date(c.since).getTime())
  switch (c.state) {
    case 'WAITING':
      return { tone: 'neutral', words: 'Waiting', line: waitWords(c) }
    case 'STARTING':
      return { tone: 'neutral', words: 'Starting' }
    case 'ENDING':
      return c.problem
        ? { tone: 'danger', words: "Couldn't save your work", line: `${c.problem} It is kept, and tries again every two minutes.` }
        : { tone: 'neutral', words: 'Being released', line: 'Pushing what it holds first.' }
    default:
      return c.releasedAt ? { tone: 'warning', words: 'About to be released', line: releaseWords(c.releasedAt) } : { tone: 'healthy', words: `Running ${been}` }
  }
}

export function ComputerRow({ computer: c, number, now, mayWork, mayEndAnyway }: {
  computer: ShownComputer; number: number; now: number; mayWork: boolean; mayEndAnyway: boolean
}) {
  const keep = useAction(keepComputer)
  const release = useAction(releaseComputer)
  const anyway = useAction(releaseComputerAnyway)
  const { busy, press, failure } = usePress()
  const [asking, setAsking] = useState<'release' | 'anyway' | null>(null)
  const { tone, words, line } = stateOf(c, now)
  const name = `Computer ${number}`

  const confirmed = async () => {
    const which = asking === 'anyway' ? anyway : release
    setAsking(null)
    await press(`${name} was not released`, () => which({ id: c.id }))
  }

  return (
    <li className="rounded-xl border border-border bg-card px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-body font-medium text-text-primary">{name}</span>
        <StatePill tone={tone}>{words}</StatePill>
        <span className="text-small text-text-muted">Asked for by {askedBy(c)}</span>
        <span className="ml-auto flex flex-wrap gap-2">
          {mayWork && c.releasedAt && <Button variant="secondary" disabled={busy} onClick={() => void press(`${name} was not kept`, () => keep({ id: c.id }))}>Keep it</Button>}
          {mayWork && c.state === 'WAITING' && <Button variant="secondary" disabled={busy} onClick={() => void press(`${name} is still in line`, () => release({ id: c.id }))}>Leave the line</Button>}
          {mayWork && (c.state === 'RUNNING' || c.state === 'STARTING') && (
            <Button variant="secondary" disabled={busy} onClick={() => setAsking('release')}>{c.releasedAt ? 'Release now' : 'Release'}</Button>
          )}
          {mayEndAnyway && c.problem && <Button variant="danger" disabled={busy} onClick={() => setAsking('anyway')}>Release anyway</Button>}
        </span>
      </div>
      {c.users.length > 0 && <p className="mt-1 text-small text-text-secondary">In use by {usedBy(c.users)}.</p>}
      {(c.environment || c.state === 'RUNNING') && <p className="mt-1 text-small text-text-secondary">{environmentWords(c.environment)}</p>}
      {c.apps.map(a => <div key={a.id} className="mt-2"><OpenPreview app={a} /></div>)}
      {line && <p className="mt-1 text-small text-text-secondary">{line}</p>}
      {failure}
      <ConfirmDialog
        open={asking === 'release'} title={`Release ${name}?`} confirmLabel="Release" onCancel={() => setAsking(null)} onConfirm={() => void confirmed()}
        description="Everyone in this project shares it, and what runs in it stops. Work in the project's Git workspaces that is not pushed yet is pushed to its branch first. Anything else on it is lost."
      />
      <ConfirmDialog
        open={asking === 'anyway'} title={`Release ${name} without its work?`} confirmLabel="Release anyway" destructive onCancel={() => setAsking(null)} onConfirm={() => void confirmed()}
        description="What it could not push is lost for good."
      />
    </li>
  )
}
