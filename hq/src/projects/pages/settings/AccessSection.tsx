import { useState } from 'react'
import { useAction, useQuery, getProjectAccessPreview, setProjectAccessLevel } from 'wasp/client/operations'
import { Button, Modal } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { Part, ReadOnlyValue } from './Part'
import { usePartSave } from './usePartSave'
import { WHO_SEES_ITS_TASKS, accessChangeWords, accessWords, type AccessLevel } from '../../screen/accessWords'
import { AccessChoices } from '../../screen/AccessChoices'
import type { SettingsProject } from './types'

/** Says how many people start or stop seeing its tasks, before the choice is made: the press waits until they are counted. */
function ConfirmAccess({ project, to, spaceName, busy, onConfirm, onCancel }: {
  project: SettingsProject; to: AccessLevel; spaceName?: string | null; busy: boolean; onConfirm: () => void; onCancel: () => void
}) {
  const query = useQuery(getProjectAccessPreview, { projectId: project.id, accessLevel: to })
  const read = useBackgroundRead(query, { what: 'How many people this changes' })
  const words = accessChangeWords(project.accessLevel, to, spaceName, query.data)
  return (
    <Modal open onClose={onCancel} title={words.title}>
      {query.data ? <div className="space-y-2 text-body text-text-primary">{words.says.map(line => <p key={line}>{line}</p>)}</div>
        : read.failedWithoutData ? read.nudge : <p role="status" className="text-body text-text-muted">Counting who this changes…</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button disabled={busy || !query.data} onClick={onConfirm}>{words.confirm}</Button>
      </div>
    </Modal>
  )
}

/**
 * Who can see its tasks: only its people, its space, or the organisation (adr-0232), its admins' to change, as the same
 * cards New project offers. A change asks first, saying how many people it reaches; Cancel leaves the choice as it was.
 */
export function AccessSection({ project, canEdit, spaceName }: { project: SettingsProject; canEdit: boolean; spaceName?: string | null }) {
  const setLevel = useAction(setProjectAccessLevel)
  const save = usePartSave()
  const [asking, setAsking] = useState<AccessLevel | null>(null)
  const level = project.accessLevel
  const words = accessWords(level, spaceName)
  const confirm = async (to: AccessLevel) => {
    await save.save(() => setLevel({ projectId: project.id, accessLevel: to }), 'Who can see its tasks could not be changed')
    setAsking(null)
  }

  return (
    <Part label={WHO_SEES_ITS_TASKS} htmlFor="set-access" save={save} hint={canEdit ? undefined : words.says}>
      {canEdit ? (
        <AccessChoices
          name="set-access" legendHidden value={level} spaceName={spaceName} disabled={save.state === 'saving'}
          onChange={choice => { if (choice !== level) setAsking(choice) }}
        />
      ) : (
        <ReadOnlyValue id="set-access">{words.name}</ReadOnlyValue>
      )}
      {asking && (
        <ConfirmAccess project={project} to={asking} spaceName={spaceName} busy={save.state === 'saving'} onConfirm={() => void confirm(asking)} onCancel={() => setAsking(null)} />
      )}
    </Part>
  )
}
