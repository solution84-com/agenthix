import { useState } from 'react'
import { useQuery, getMilestoneChoices } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import type { MilestoneChoice } from '../../milestoneReads'
import { OPERATIONAL_MEANS, OPERATIONAL_WORK } from '../../roadmapWords'
import { PickerField } from './PickerField'
import { planDay } from '../planDay'
import { willSee } from './usePicking'

export interface MilestonePickerProps {
  label?: string
  value: string | null
  none: string
  why?: string
  /** The project of the task it is for: what may be chosen depends on it, and another one's milestone says what that tells its people. */
  project: { id: string; name: string }
  onPick: (milestone: MilestoneChoice) => void
  clear?: { words: string; onClear: () => void }
  /** Choosing that it is operational instead; left out where it is already. */
  onOperational?: () => void
}

const OPERATIONAL_CHOICE = (
  <span className="min-w-0 flex-1">
    <span className="block truncate text-small font-medium text-text-primary">{OPERATIONAL_WORK}</span>
    <span className="mt-0.5 block text-micro font-normal text-text-muted">{OPERATIONAL_MEANS}</span>
  </span>
)

const matches = (m: MilestoneChoice, typed: string) => `${m.key} ${m.name} ${m.project.name}`.toLowerCase().includes(typed.trim().toLowerCase())

/** Choosing a milestone that isn't released, from any project whose tasks the person sees (tasks.md T4); next first. */
export function MilestonePicker({ label = 'Milestone', value, none, why, project, onPick, clear, onOperational }: MilestonePickerProps) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const query = useQuery(getMilestoneChoices, { projectId: project.id }, { enabled: open })
  const read = useBackgroundRead(query, { what: 'The milestones' })
  const found = query.data?.filter(m => matches(m, typed))
  const elsewhere = !!found?.some(m => m.project.id !== project.id)
  return (
    <PickerField
      label={label} value={value} none={none} why={why} searchLabel="Milestone" typed={typed} onTyped={setTyped} onOpen={setOpen}
      choices={found?.map(m => ({
        id: m.id,
        words: (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-small font-medium text-text-primary" title={m.name}>{m.name}</span>
            <span className="mt-0.5 block truncate text-micro font-normal text-text-muted">{m.date ? planDay(m.date) : 'No date'} · {m.key} · {m.project.name}</span>
          </span>
        ),
      }))}
      onPick={id => onPick(found!.find(m => m.id === id)!)} clear={clear} beside={onOperational && { name: OPERATIONAL_WORK, words: OPERATIONAL_CHOICE, onPick: onOperational }} failed={read.failedWithoutData ? read.nudge : undefined}
      empty={typed ? 'No milestone matches.' : 'There are no milestones it can go on yet.'} note={elsewhere ? willSee(project.name) : undefined}
    />
  )
}
