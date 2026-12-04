import { useAction, setProjectAccessLevel } from 'wasp/client/operations'
import { Part, ReadOnlyValue } from './Part'
import { usePartSave } from './usePartSave'
import { accessWords } from '../../screen/accessWords'
import { AccessChoices } from '../../screen/AccessChoices'
import type { SettingsProject } from './types'

/**
 * Who can find it: private, open to its space, open to the organisation (spaces spec S14), its admins' to change, as
 * the same cards New project offers; each card says what its choice means.
 */
export function AccessSection({ project, canEdit, spaceName }: { project: SettingsProject; canEdit: boolean; spaceName?: string | null }) {
  const setLevel = useAction(setProjectAccessLevel)
  const save = usePartSave()
  const level = project.accessLevel
  const words = accessWords(level, spaceName)

  return (
    <Part label="Who can find it" htmlFor="set-access" save={save} hint={canEdit ? undefined : words.says}>
      {canEdit ? (
        <AccessChoices
          name="set-access" legendHidden value={level} spaceName={spaceName} disabled={save.state === 'saving'}
          onChange={choice => { if (choice !== level) void save.save(() => setLevel({ projectId: project.id, accessLevel: choice }), 'Who can find it could not be changed') }}
        />
      ) : (
        <ReadOnlyValue id="set-access">{words.name}: {words.short}</ReadOnlyValue>
      )}
    </Part>
  )
}
