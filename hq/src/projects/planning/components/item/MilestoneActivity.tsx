import { useEffect, useState } from 'react'
import { getMilestoneActivity, useQuery } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { TaskActivityList } from '@agenthix/ui/tasks'
import { useAttention } from '../../../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../../../shared/failureWords'
import { milestoneActivityLines } from '../../milestoneActivityWords'
import type { MilestoneActivityRow } from '../../milestoneActivityRead'
import { useLivePlan } from '../useLivePlan'

type Earlier = { after: string; rows: MilestoneActivityRow[]; more: boolean }

/** Everything that happened to a milestone, newest first, a page at a time. */
export function MilestoneActivity({ milestoneId, projectId, refreshMs }: { milestoneId: string; projectId: string; refreshMs: number }) {
  const query = useQuery(getMilestoneActivity, { milestoneId }, { refetchInterval: refreshMs })
  const read = useBackgroundRead(query, { what: 'The activity', pollMs: refreshMs })
  useLivePlan([projectId], () => { void query.refetch() })
  const attention = useAttention()
  const [earlier, setEarlier] = useState<Earlier | null>(null)
  const [busy, setBusy] = useState(false)
  const first = query.data
  const firstEnd = first?.rows.at(-1)?.id
  // Something new moves where the first page ends: what was read after its old end would leave a gap or repeat itself.
  useEffect(() => { setEarlier(now => (now && now.after !== firstEnd ? null : now)) }, [firstEnd])
  const held = earlier?.after === firstEnd ? earlier : null
  const rows = [...(first?.rows ?? []), ...(held?.rows ?? [])]
  const more = held ? held.more : !!first?.more
  const showEarlier = async (): Promise<void> => {
    const before = rows.at(-1)?.id
    if (!before || !firstEnd) return
    setBusy(true)
    try {
      const page = await getMilestoneActivity({ milestoneId, before })
      setEarlier({ after: firstEnd, rows: [...(held?.rows ?? []), ...page.rows], more: page.more })
    } catch (e) {
      attention.show({ title: 'Earlier activity could not be read', text: pressFailureWords(e, 'HQ did not answer.'), retry: () => void showEarlier() })
    } finally {
      setBusy(false)
    }
  }
  return (
    <section aria-label="Activity" className="space-y-3">
      <h2 className="text-body font-medium text-text-primary">Activity</h2>
      {read.nudge}
      {!read.failedWithoutData && (
        <TaskActivityList
          lines={milestoneActivityLines(rows)} loading={!first || busy} onMore={more ? () => void showEarlier() : undefined}
          emptyText="Nothing has happened yet." footnote="Newest first."
        />
      )}
      {attention.dialog}
    </section>
  )
}
