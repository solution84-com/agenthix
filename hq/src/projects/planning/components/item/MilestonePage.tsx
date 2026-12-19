import { useState } from 'react'
import { deleteMilestone, releaseMilestone, reopenMilestone, takeOffMilestone, updateMilestone, useAction } from 'wasp/client/operations'
import { toast } from '@agenthix/ui/attention'
import { Button, ConfirmDialog, COPY_FAILED_WORDS, copyText, DateField } from '@agenthix/ui/primitives'
import { OverflowMenu, TaskFact, TaskInTool, type OverflowItem } from '@agenthix/ui/tasks'
import { useAttention } from '../../../../shared/components/AttentionDialog'
import { pressFailureAnd, tryAgain } from '../../../../shared/failureWords'
import { usePhoneActions } from '../../../../shared/layouts/phoneActions'
import { useTaskRights } from '../../../../shared/hooks/useTaskRights'
import { LockedLine, RoleLine } from '../../../components/RoleLine'
import { planDay } from '../planDay'
import { TaskDescriptionField, TaskTitleField } from '../../../components/TaskTextFields'
import { usePlacesFor } from '../../../pages/NewTaskInMenu'
import type { PlanCard } from '../../planCards'
import type { MilestonePage as Milestone } from '../../milestoneReads'
import { dayWords, nothingWords, releasedDay } from '../../roadmapWords'
import { milestoneHref } from '../links'
import { MilestoneOutOfSight } from '../task/OutOfSight'
import { Progress } from '../task/Progress'
import { QuickAdd } from '../task/QuickAdd'
import { useAskFirst } from '../useAskFirst'
import { MilestoneActivity } from './MilestoneActivity'
import { useMilestoneDescriptionEdit } from './useMilestoneDescriptionEdit'
import { MilestoneTasks } from './MilestoneTasks'
import { useGrouping } from './useGrouping'

const tasks = (n: number) => (n === 1 ? '1 task' : `${n} tasks`)

/** What Release asks (RD11): what is in it isn't changed by it. */
export function releaseWords({ done, total }: { done: number; total: number }): string {
  return total === 0 ? 'Nothing is in it.' : `${done} of ${tasks(total)} ${total === 1 ? 'is' : 'are'} done. ${total === 1 ? 'It stays as it is' : 'They stay as they are'}.`
}
/** What Delete takes with it (records.md RM13). */
export function deleteWords(total: number): string {
  const stays = total === 0 ? 'Nothing is in it.' : `${tasks(total)} ${total === 1 ? 'is' : 'are'} in it. ${total === 1 ? 'It stays in its project' : 'They stay in their projects'}, without this milestone.`
  return `${stays} This can't be undone.`
}

/**
 * A milestone's page (RD10), shaped as a task's: its name and description in place, how far it is, what is in it, with the
 * same box to add to it, and its Activity; its date and what can be done with it at the side, and on a phone in the top bar's ⋯.
 */
export function MilestonePage({ milestone: m, refreshMs, onDeleted }: { milestone: Milestone; refreshMs: number; onDeleted: () => void }) {
  const attention = useAttention()
  const [asking, setAsking] = useState<'release' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)
  const update = useAction(updateMilestone), release = useAction(releaseMilestone), reopen = useAction(reopenMilestone)
  const remove = useAction(deleteMilestone), takeOff = useAction(takeOffMilestone)
  const released = m.releasedAt !== null
  const may = m.mayPlan && !released
  const rights = useTaskRights(m.project.id)
  const { ask, dialog: askFirst } = useAskFirst()
  // Whoever sees it may add tasks of the projects they plan in, whether or not they plan this one; not their own private ones (RD10b).
  const plansSomewhere = usePlacesFor(m.project.id).length > 0
  const [fresh, setFresh] = useState<string>()
  // What someone is adding stays though it may take no more by now: hq says why when they press, and the name is theirs.
  const [holding, setHolding] = useState(false)
  const adds = (plansSomewhere && !released && !m.closed) || holding

  const doing = async (failed: string, work: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    try {
      await work()
      setAsking(null)
    } catch (e) {
      attention.show({ title: failed, text: pressFailureAnd(e, 'That did not work.'), ...tryAgain(e, () => void doing(failed, work)) })
    } finally {
      setBusy(false)
    }
  }
  const id = { milestoneId: m.id }
  const all = [...m.tasks.cards, ...m.tasks.ungrouped]
  const grouping = useGrouping({ ...m.tasks, of: m.project.id, closed: released, onFailure: text => attention.show({ text }) })
  const mayTakeOff = new Set(all.filter(t => t.mayTakeOff).map(t => t.id))
  const actionOf = (t: PlanCard) => {
    if (!mayTakeOff.has(t.id)) return undefined
    const remove = () => void doing(`${t.key} wasn’t removed`, () => takeOff({ ...id, taskId: t.id }))
    // As for a subtask: someone who couldn't put it back is asked first.
    return { label: `Remove from ${m.key}`, onSelect: () => (t.mayPlan ? remove() : ask({
      title: `Remove ${t.key} from ${m.name}?`, confirmLabel: 'Remove', onConfirm: remove,
      description: `It stays as it is in ${t.project.name}. Only someone who plans there can put it back.`,
    })) }
  }
  const askRelease = () => setAsking('release')
  const doReopen = () => void doing(`${m.name} wasn’t reopened`, () => reopen(id))
  const copyLink = () => void copyText(`${window.location.origin}${milestoneHref(m.key)}`).then((ok) => { if (ok) toast('Link copied'); else attention.show({ text: COPY_FAILED_WORDS }) })
  const menu: OverflowItem[] = [
    { label: 'Copy link', onSelect: copyLink },
    // Released, it is reopened before anything else; the line says so (tasks.md T5b).
    ...(m.mayPlan && !released ? [{ label: 'Delete…', danger: true, separatorBefore: true, onSelect: () => setAsking('delete') }] : []),
  ]
  const described = useMilestoneDescriptionEdit(m.id)
  const main = !m.mayPlan ? null : released ? { label: 'Reopen', onSelect: doReopen } : { label: 'Release', onSelect: askRelease }
  usePhoneActions([
    ...(main ? [main] : []), ...menu.map(({ label, onSelect, danger }) => ({ label, onSelect: () => void onSelect(), danger })),
  ])
  return (
    <>
      <TaskInTool
        // One long word breaks where the page ends, the field and its words alike.
        title={<div className="min-w-0 wrap-anywhere"><TaskTitleField value={m.name} what="name" readOnly={!may} onSave={async (name) => { await update({ ...id, name }) }} /></div>}
        description={<TaskDescriptionField value={m.description ?? ''} readOnly={!may} edited={described.edited} onSave={async (description) => { await update({ ...id, description: description || null }); described.readAgain() }} />}
        now={<>
          <Progress of="task" count={m.total} outOfSight={m.unseen > 0 && <MilestoneOutOfSight milestone={m} count={m.unseen} released={released} />} />
          <MilestoneTasks tasks={m.tasks} ungroupedTasks={m.ungroupedTasks} actionOf={actionOf} marked={fresh} ticks={grouping.ticks} bar={grouping.bar}>
            {(all.length === 0 || adds) && (
              <div className="space-y-2.5">
                {all.length === 0 && <p className="text-body text-text-muted">{nothingWords(m)}</p>}
                {adds && <QuickAdd key={m.id} to={{ kind: 'milestone', milestone: m }} onHolds={setHolding} onMade={setFresh} />}
              </div>
            )}
          </MilestoneTasks>
        </>}
        tabs={<MilestoneActivity milestoneId={m.id} projectId={m.project.id} refreshMs={refreshMs} />}
        actions={(
          <div className="flex items-center justify-end gap-2">
            {main && <Button variant={released ? 'secondary' : 'primary'} className="flex-1 justify-center" disabled={busy} onClick={main.onSelect}>{main.label}</Button>}
            <OverflowMenu items={menu} />
          </div>
        )}
        detailsSummary={released ? `Released ${releasedDay(m.releasedAt!)}` : dayWords(m.date)}
        // Said once, instead of on each field (tasks.md T5a): that it is released, else what their role lets them do here.
        detailsNote={released ? <LockedLine lead={`${m.name} is released:`}>reopen it to change it.</LockedLine>
          : !m.mayPlan && rights.known && <RoleLine project={m.project} comments={!rights.whyNotComment} />}
        details={(
          <section aria-label="When" className="space-y-3 [&:not(:has(>:not(h3)))]:hidden">
            <h3 className="text-small font-medium text-text-primary">When</h3>
            {may ? (
              <TaskFact label="Date">
                <DateField
                  aria-label="Date" emptyText="None" value={m.date ? new Date(m.date).toISOString().slice(0, 10) : ''}
                  onChange={(e) => { const date = e.target.value || null; void doing('The date wasn’t changed', () => update({ ...id, date })) }}
                />
              </TaskFact>
            ) : m.date && <TaskFact label="Date">{planDay(m.date)}</TaskFact>}
            {released && <TaskFact label="Released">{releasedDay(m.releasedAt!)}{m.releasedBy && ` by ${m.releasedBy.name}`}</TaskFact>}
          </section>
        )}
      />
      <ConfirmDialog
        open={asking === 'release'} title={`Release ${m.name}?`} description={releaseWords(m.total)} confirmLabel="Release" busy={busy}
        onCancel={() => setAsking(null)} onConfirm={() => void doing(`${m.name} wasn’t released`, () => release(id))}
      />
      <ConfirmDialog
        open={asking === 'delete'} destructive title={`Delete ${m.name}?`} description={deleteWords(m.total.total)} confirmLabel="Delete milestone" busy={busy}
        onCancel={() => setAsking(null)} onConfirm={() => void doing(`${m.name} wasn’t deleted`, async () => { await remove(id); onDeleted() })}
      />
      {grouping.dialog}
      {askFirst}
      {attention.dialog}
    </>
  )
}
