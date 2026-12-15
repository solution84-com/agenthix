import { useState, type ReactNode } from 'react'
import { roleWorks } from '@agenthix/core'
import { ConfirmDialog } from '@agenthix/ui/primitives'
import { useAttention } from '../../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../../shared/failureWords'
import type { ProjectRole } from '../../memberList'
import { ROLE_WORD } from './memberWords'

export type RoleChange = {
  /** Who: "Grower", or a team's people, "Studio's people". */
  who: string
  kind: 'you' | 'person' | 'team'
  /** The role that applies now, and the one that would. */
  from: ProjectRole
  to: ProjectRole
  save: () => Promise<unknown>
}

/** What a change that takes the work away does, said before it is made. */
export function losesTheWorkWords(c: Pick<RoleChange, 'who' | 'kind' | 'to'>): { title: string; says: string; confirm: string } {
  const role = ROLE_WORD[c.to]
  const keep = c.to === 'PLANNER' ? 'plan its tasks' : 'see its tasks'
  if (c.kind === 'you') {
    return {
      title: `Make yourself a ${role}?`, confirm: `Become a ${role}`,
      says: `You still ${keep}, and lose its conversations, files and runs at once. Open tasks of yours with an agent or a run wait for someone else. Only another of its admins can give the work back.`,
    }
  }
  if (c.kind === 'team') {
    return {
      title: `Make ${c.who} ${role}s?`, confirm: `Make them ${role}s`,
      says: `Those with no higher role here of their own still ${keep}, and lose its conversations, files and runs at once. Open tasks of theirs with an agent or a run wait for someone else.`,
    }
  }
  return {
    title: `Make ${c.who} a ${role}?`, confirm: `Make a ${role}`,
    says: `They still ${keep}, and lose its conversations, files and runs at once. Open tasks of theirs with an agent or a run wait for someone else.`,
  }
}

/**
 * Changing a role from a row or a page: made at once, but for one that takes the work away, which asks first, since
 * what ends with it doesn't come back with the role. A change that failed says why, with Try again.
 */
export function useRoleChange(): { change: (c: RoleChange) => void; saving: boolean; dialogs: ReactNode } {
  const attention = useAttention()
  const [asking, setAsking] = useState<RoleChange | null>(null)
  const [saving, setSaving] = useState(false)
  const save = async (c: RoleChange) => {
    setSaving(true)
    try {
      await c.save()
    } catch (err) {
      attention.show({ title: 'The role was not changed', text: pressFailureWords(err, 'HQ did not change the role. Nothing was changed.'), retry: () => void save(c) })
    } finally {
      setSaving(false)
      setAsking(null)
    }
  }
  const change = (c: RoleChange) => { if (roleWorks(c.from) && !roleWorks(c.to)) setAsking(c); else void save(c) }
  const words = asking && losesTheWorkWords(asking)
  const dialogs = (
    <>
      <ConfirmDialog
        open={asking !== null} title={words?.title ?? ''} description={words?.says} confirmLabel={words?.confirm ?? ''} busy={saving}
        onConfirm={() => asking && void save(asking)} onCancel={() => setAsking(null)}
      />
      {attention.dialog}
    </>
  )
  return { change, saving, dialogs }
}
