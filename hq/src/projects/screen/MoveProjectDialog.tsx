import { useState } from 'react'
import { useAction, useQuery, getSpaces, getProjectMovePreview, moveProject } from 'wasp/client/operations'
import { Button, FormField, Modal, NativeSelect } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { useAttention } from '../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../shared/failureWords'
import type { ProjectMovePreview, MoveAudience } from '../moveProjectPreview'

type SpaceRow = { id: string; name: string; kind: 'TEAM' | 'PERSON' }

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`

/** How many start or stop seeing its tasks, and who, where the server names them (spaces spec S21, access.md A6a). */
export function audienceLine(audience: MoveAudience, space: string, gains: boolean): string {
  const names = audience.people?.length ? `: ${audience.people.map(p => p.name).join(', ')}` : ''
  if (audience.count === 0) return gains ? `Nobody new in ${space} will see its tasks.` : `Nobody in ${space} stops seeing them.`
  return gains ? `${people(audience.count)} in ${space} will see its tasks and can comment${names}.` : `${people(audience.count)} in ${space} will stop seeing it${names}.`
}

/** The preview's lines, in the order S21 lists them. */
export function previewLines(p: ProjectMovePreview): string[] {
  const sight = p.openToTheSpace
    ? [audienceLine(p.gain, p.to.name, true), audienceLine(p.lose, p.from.name, false)]
    : ['Nobody starts or stops seeing it: who sees its tasks does not depend on its space.']
  return [
    ...sight,
    `Unchanged: its ${p.unchanged.join(', ')}.`,
    `Its admins are told it moved.`,
  ]
}

/**
 * *Move to another space…* (spaces spec S20–S23, screens N20): an org admin's act. The other team spaces to choose
 * from, then the preview of what changes, then the move. A press that fails keeps the dialog open and says why.
 */
export function MoveProjectDialog({ open, onClose, project, fromSpaceId }: {
  open: boolean
  onClose: () => void
  project: { id: string; name: string }
  fromSpaceId: string | null
}) {
  if (!open) return null
  return <MoveForm onClose={onClose} project={project} fromSpaceId={fromSpaceId} />
}

function MoveForm({ onClose, project, fromSpaceId }: { onClose: () => void; project: { id: string; name: string }; fromSpaceId: string | null }) {
  const spacesQuery = useQuery(getSpaces)
  const spacesRead = useBackgroundRead(spacesQuery, { what: 'The spaces' })
  const targets = ((spacesQuery.data ?? []) as SpaceRow[]).filter(s => s.kind === 'TEAM' && s.id !== fromSpaceId)
  const [toSpaceId, setToSpaceId] = useState('')
  const previewQuery = useQuery(getProjectMovePreview, { projectId: project.id, toSpaceId }, { enabled: !!toSpaceId })
  const previewRead = useBackgroundRead(previewQuery, { what: 'What the move changes' })
  const preview = toSpaceId ? (previewQuery.data as ProjectMovePreview | undefined) : undefined
  const move = useAction(moveProject)
  const attention = useAttention()
  const [busy, setBusy] = useState(false)

  const confirm = async () => {
    if (!preview) return
    setBusy(true)
    try {
      await move({ projectId: project.id, toSpaceId: preview.to.id })
      onClose()
    } catch (err) {
      attention.show({ title: `${project.name} was not moved`, text: pressFailureWords(err, 'HQ did not move it. Nothing was changed.'), retry: () => void confirm() })
    } finally {
      setBusy(false)
    }
  }

  return (
    // Bounded: on a short window the preview scrolls and Move stays in view under it.
    <Modal open onClose={onClose} title={`Move ${project.name} to another space`} bounded footer={(
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="button" disabled={!preview || busy} onClick={() => void confirm()}>
          {busy ? 'Moving…' : preview ? `Move to ${preview.to.name}` : 'Move'}
        </Button>
      </div>
    )}>
      <div className="space-y-4">
        {spacesRead.failedWithoutData ? spacesRead.nudge : !spacesQuery.data ? (
          <p className="text-small text-text-muted">Loading…</p>
        ) : targets.length === 0 ? (
          <p className="text-body text-text-secondary">There is no other team space to move it to. An organisation admin makes one on All spaces.</p>
        ) : (
          <FormField label="Move to" htmlFor="move-project-to">
            <NativeSelect id="move-project-to" value={toSpaceId} onChange={e => setToSpaceId(e.target.value)}>
              <option value="">Choose a space…</option>
              {targets.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </NativeSelect>
          </FormField>
        )}
        {toSpaceId && (
          <section aria-label="What changes" className="space-y-1.5 text-body text-text-secondary">
            {preview ? previewLines(preview).map(line => <p key={line}>{line}</p>)
              : previewRead.failedWithoutData ? previewRead.nudge
                : <p className="text-small text-text-muted">Working out what changes…</p>}
          </section>
        )}
      </div>
      {attention.dialog}
    </Modal>
  )
}
