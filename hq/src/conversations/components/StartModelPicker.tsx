import { AUTOMATIC_MODEL } from '@agenthix/core'
import { useQuery, getModelChoices } from 'wasp/client/operations'
import { ModelPicker } from '../../shared/components/models/ModelPicker'
import { automaticRow } from './conversationDefault'

/**
 * The model's quiet button before a conversation's first message: *Automatic* until the person picks one, which then
 * becomes their own pick in it. `picked` null is *Automatic*, and choosing it again reports null.
 */
export function StartModelPicker({ home, projectId, picked, onPick, disabled }: {
  home: 'PERSON' | 'PROJECT'
  projectId?: string
  picked: string | null
  onPick: (model: string | null) => void
  disabled?: boolean
}) {
  const { data: choices } = useQuery(getModelChoices, { home, projectId })
  return (
    <ModelPicker quiet choices={choices} value={picked ?? AUTOMATIC_MODEL} defaultRow={automaticRow()}
      onChange={m => onPick(m === AUTOMATIC_MODEL ? null : m)} disabled={disabled} above ariaLabel="Model" />
  )
}
