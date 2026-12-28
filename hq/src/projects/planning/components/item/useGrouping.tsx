import { useState, type ReactNode } from 'react'
import { updateTaskPlan, useAction } from 'wasp/client/operations'
import { toast } from '@agenthix/ui/attention'
import { Button, FOCUS_RING } from '@agenthix/ui/primitives'
import { sameSide } from '../../../newTask/privateTasks'
import { usePlacesFor } from '../../../pages/NewTaskInMenu'
import { taskRights } from '../../../../shared/hooks/useTaskRights'
import { SetParentDialog } from '../../../pages/SetParentDialog'
import { placedWords, useTicked } from '../../../pages/useTicked'
import type { MilestoneTask } from '../../milestoneReads'
import type { PlanCard } from '../../planCards'
import { isOwn } from '../../roadmapProjects'
import { useRoadmapProjects } from '../../useRoadmapProjects'
import type { Ticks } from '../task/TaskRows'

/**
 * Grouping ungrouped tasks, a milestone's (roadmap.md RD10d) or those with none (RD4a): those of projects the person plans in are
 * ticked, and *Set parent…* puts them under one task, the epics and initiatives beside them, `cards`, offered first. What is
 * private and what others read stay apart (access.md A15), so on a shared milestone a private task left there has no box, and
 * the other way alike; with no milestone, the first one ticked says which of the two may be ticked with it.
 * `of`: the milestone's project; none where they have none. `closed`: nothing may be ticked.
 */
export function useGrouping({ ungrouped, cards, of, closed = false, onFailure }: {
  ungrouped: readonly Pick<MilestoneTask, 'id' | 'key' | 'mayPlan' | 'project' | 'parent'>[]
  cards: readonly PlanCard[]
  of?: string
  closed?: boolean
  onFailure: (text: string) => void
}): { ticks?: Ticks; bar: ReactNode; dialog: ReactNode } {
  const places = usePlacesFor(of)
  const { projects = [] } = useRoadmapProjects()
  const { selected, toggle, clear, each } = useTicked(ungrouped, onFailure)
  const plan = useAction(updateTaskPlan)
  const [choosing, setChoosing] = useState(false)
  const ownIds = new Set(projects.filter(isOwn).map(p => p.id))
  const beside = of ?? ungrouped.find(t => selected.has(t.id))?.project.id
  const plansIn = new Set(of !== undefined ? places.map(p => p.id)
    : projects.filter(p => !taskRights(p).whyNotPlan && (beside === undefined || sameSide({ own: isOwn(p) }, { own: ownIds.has(beside) }))).map(p => p.id))
  const may = new Set(closed ? [] : ungrouped.filter(t => t.mayPlan && plansIn.has(t.project.id)).map(t => t.id))
  const ticked = ungrouped.filter(t => selected.has(t.id) && may.has(t.id))
  if (may.size === 0) return { bar: null, dialog: null }

  // A closed project takes nothing new under its tasks.
  const own = beside !== undefined && ownIds.has(beside)
  const takes = new Set(projects.filter(p => !p.closedAt && sameSide({ own: isOwn(p) }, { own })).map(p => p.id))
  const put = async (parentId: string | null) => {
    setChoosing(false)
    const { done: moved } = await each(placedWords(parentId), id => plan({ taskId: id, parentId }))
    // Under one of those above they leave the list, which says it; under any other they may stay.
    if (moved > 0 && !cards.some(c => c.id === parentId)) toast(parentId ? 'Parent set' : 'Parent removed')
  }
  return {
    ticks: { may, on: new Set(ticked.map(t => t.id)), toggle },
    bar: ticked.length > 0 && (
      <div role="toolbar" aria-label={`${ticked.length} selected`} className="flex items-center gap-3 border-t border-border-subtle bg-selected px-4 py-2">
        <b className="text-small font-medium text-text-primary">{ticked.length} selected</b>
        <Button onClick={() => setChoosing(true)}>Set parent…</Button>
        <button type="button" onClick={clear} className={`ml-auto rounded text-small text-link hover:underline max-sm:min-h-11 ${FOCUS_RING}`}>Clear</button>
      </div>
    ),
    dialog: choosing && ticked.length > 0 && (
      <SetParentDialog tasks={ticked} near={cards.filter(c => takes.has(c.project.id))} onPick={parentId => void put(parentId)} onClose={() => setChoosing(false)} />
    ),
  }
}
