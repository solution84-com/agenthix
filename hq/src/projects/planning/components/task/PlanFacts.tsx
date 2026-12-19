import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { X } from 'lucide-react'
import { useAction, useQuery, addTaskBlocker, getTaskBlockers, removeTaskBlocker, updateTaskPlan } from 'wasp/client/operations'
import type { TaskMilestonePointer, TaskPointer } from '@agenthix/core'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { FOCUS_RING, Tooltip } from '@agenthix/ui/primitives'
import { TaskFact } from '@agenthix/ui/tasks'
import type { TaskChange } from '../../../components/TaskFactsPanel'
import type { TaskBlockers } from '../../blockers'
import { milestoneHref, taskHref } from '../links'
import { outOfSightWords } from '../marks'
import { OPERATIONAL_WORK } from '../../roadmapWords'
import { planDay } from '../planDay'
import { useAskFirst } from '../useAskFirst'
import { MilestonePicker } from '../pickers/MilestonePicker'
import { TaskPicker } from '../pickers/TaskPicker'

const LINK = `rounded text-link hover:underline ${FOCUS_RING}`
const Under = ({ children }: { children: ReactNode }) => <p className="mt-1.5">{children}</p>

/** Why taking away what they can't open is asked about first. */
const NOT_YOURS_TO_PUT_BACK = "You couldn't put it back: you can't open it."

interface FactProps {
  task: { id: string; project: { id: string; name: string } }
  why?: string
  change: TaskChange
}

/**
 * What a task is for: one it can't be opened from here is said by its name and date alone (access.md A14). Who may not
 * change it reads it as text, still a link where it opens, and nothing where it has none (tasks.md T5a); so too below.
 */
export function ParentFact({ task, why, change, parent }: FactProps & { parent: TaskPointer | null }) {
  const plan = useAction(updateTaskPlan)
  const { ask, dialog } = useAskFirst()
  const set = (parentId: string | null) => change('The parent', () => plan({ taskId: task.id, parentId }))
  const clear = () => (parent?.id ? set(null) : ask({ title: `Take it out of ${parent?.name}?`, description: NOT_YOURS_TO_PUT_BACK, confirmLabel: 'Take it out', onConfirm: () => set(null) }))
  if (why) {
    if (!parent) return null
    return (
      <TaskFact label="Parent">
        {parent.key ? <Link to={taskHref(parent.key)} className={LINK}>{parent.key} {parent.name}</Link> : parent.name}
        {!parent.key && parent.date && <Under><span className="text-text-secondary">{planDay(parent.date)}</span></Under>}
      </TaskFact>
    )
  }
  return (
    <TaskFact label="Parent">
      <TaskPicker
        label="Parent" as="parent" taskId={task.id} project={task.project} none="None" why={why}
        value={parent ? [parent.key, parent.name].filter(Boolean).join(' ') : null} without={parent?.id ? [parent.id] : []}
        onPick={t => set(t.id)} clear={parent ? { words: 'None', onClear: clear } : undefined}
      />
      {dialog}
      {parent?.key ? <Under><Link to={taskHref(parent.key)} className={LINK}>Open {parent.key}</Link></Under>
        : parent?.date && <Under><span className="text-text-secondary">{planDay(parent.date)}</span></Under>}
    </TaskFact>
  )
}

/** `operational`: whether it is, so it has no milestone. `from`: whose milestone it takes, or from whom it is operational, when it has neither of its own; its key only where it can be opened. */
export function MilestoneFact({ task, why, change, milestone, operational, from }: FactProps & { milestone: TaskMilestonePointer | null; operational: boolean; from: { key: string | null } | null }) {
  const plan = useAction(updateTaskPlan)
  const { ask, dialog } = useAskFirst()
  const set = (milestoneId: string | null) => change('The milestone', () => plan({ taskId: task.id, milestoneId }))
  const held = milestone?.name ?? (operational ? OPERATIONAL_WORK : null)
  const clear = () => (milestone?.id || operational ? set(null) : ask({ title: `Take it off ${milestone?.name}?`, description: NOT_YOURS_TO_PUT_BACK, confirmLabel: 'Take it off', onConfirm: () => set(null) }))
  // A released one lets none go (RD11): it is shown as for who may not change it, and its page says why (tasks.md T5b).
  if (why || milestone?.released) {
    if (!held) return null
    return (
      <TaskFact label="Milestone">
        {milestone?.key ? <Link to={milestoneHref(milestone.key)} className={LINK}>{held}</Link> : held}
        {from && <Under><span className="text-text-secondary">From {from.key ?? 'a task above it'}</span></Under>}
        {milestone && !milestone.key && milestone.date && <Under><span className="text-text-secondary">{planDay(milestone.date)}</span></Under>}
      </TaskFact>
    )
  }
  return (
    <TaskFact label="Milestone">
      <MilestonePicker
        project={task.project} why={why} value={from ? null : held} none={held ?? 'None'}
        onPick={m => set(m.id)} clear={held && !from ? { words: 'None of its own', onClear: clear } : undefined}
        onOperational={operational && !from ? undefined : () => change('The milestone', () => plan({ taskId: task.id, operational: true }))}
      />
      {dialog}
      {held && from && <Under><span className="text-text-secondary">From {from.key ?? 'a task above it'}</span></Under>}
      {milestone?.key ? <Under><Link to={milestoneHref(milestone.key)} className={LINK}>Open {milestone.key}</Link></Under>
        : milestone?.date && <Under><span className="text-text-secondary">{planDay(milestone.date)}</span></Under>}
    </TaskFact>
  )
}

function TakeOff({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Tooltip label={label} side="left">
      <button
        type="button" aria-label={label} onClick={onPress}
        className={`relative mt-0.5 shrink-0 rounded text-text-muted hover:text-text-primary max-sm:after:absolute max-sm:after:-inset-3.5 ${FOCUS_RING}`}
      >
        <X size={14} aria-hidden />
      </button>
    </Tooltip>
  )
}

/** What a task waits on: each with ×, those out of sight as a number, and one more from the search. */
export function BlockedByFact({ task, why, change }: FactProps) {
  const query = useQuery(getTaskBlockers, { taskId: task.id })
  const read = useBackgroundRead(query, { what: 'What it waits on' })
  const add = useAction(addTaskBlocker), remove = useAction(removeTaskBlocker)
  const { blockers = [], unseen = 0 }: Partial<TaskBlockers> = query.data ?? {}
  const set = (work: () => Promise<unknown>) => change('What it waits on', work)
  const { ask, dialog } = useAskFirst()
  // A search under way stays though they may no longer plan: hq says why when they choose.
  const [searching, setSearching] = useState(false)
  const any = blockers.length > 0 || unseen > 0
  // Who may not change it reads what it waits on, and nothing where it waits on nothing (tasks.md T5a).
  if (why && !any && !read.failedWithoutData && !searching) return null
  const askUnseen = () => ask({
    title: `No longer wait on what you can't see?`, description: `It waits on ${outOfSightWords(unseen)}. You couldn't add ${unseen === 1 ? 'it' : 'them'} back.`, confirmLabel: 'Remove',
    onConfirm: () => set(() => remove({ taskId: task.id, outOfSight: true })),
  })
  return (
    <TaskFact label="Blocked by">
      {read.failedWithoutData ? read.nudge : (
        <div className="space-y-1.5">
          {dialog}
          {any && (
            <ul className="space-y-1 max-sm:space-y-3">
              {blockers.map(b => (
                <li key={b.id} className="flex items-start gap-1">
                  <span className="min-w-0 flex-1"><Link to={taskHref(b.key)} className={`${LINK} ${b.state === 'DONE' ? 'line-through' : ''}`}>{b.key} {b.title}</Link></span>
                  {!why && <TakeOff label={`Not blocked by ${b.key}`} onPress={() => set(() => remove({ taskId: task.id, blockedById: b.id }))} />}
                </li>
              ))}
              {unseen > 0 && (
                <li className="flex items-start gap-1 text-text-secondary">
                  <span className="min-w-0 flex-1">{outOfSightWords(unseen)}</span>
                  {!why && <TakeOff label={`Not blocked by ${unseen === 1 ? 'the one' : 'those'} you can't see`} onPress={askUnseen} />}
                </li>
              )}
            </ul>
          )}
          {(!why || searching) && (
            <TaskPicker
              label="Blocked by" as="blocker" taskId={task.id} value={null} none={any ? 'Add another…' : 'Nothing'} why={why}
              without={blockers.map(b => b.id)} onOpen={setSearching} onPick={t => set(() => add({ taskId: task.id, blockedById: t.id }))}
            />
          )}
        </div>
      )}
    </TaskFact>
  )
}
