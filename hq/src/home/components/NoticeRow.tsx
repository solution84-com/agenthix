import { useState } from 'react'
import { useNavigate } from 'react-router'
import { dismissNotification, useAction } from 'wasp/client/operations'
import { AGENT_JOIN_REQUEST_TYPE, type NotificationItem } from '../../notifications/notificationKinds'
import { AskRow, RowButton } from '../../projects/work/components/NeedItem'
import { useAttention } from '../../shared/components/AttentionDialog'
import { keepFocus } from '../../shared/keepFocus'
import { AgentJoinRequestActions } from '../../shared/components/NotificationPanel/AgentJoinRequestActions'
import { joinRequestDetail } from '../../shared/components/NotificationPanel/joinRequestWords'
import { pressFailureAnd, tryAgain } from '../../shared/failureWords'

/** A notice that stops work, as a row of Questions or Issues (N6): what it says, the way to settle it, and Dismiss where its kind allows. */
export function NoticeRow({ n, onChanged }: { n: NotificationItem; onChanged: () => void }) {
  const navigate = useNavigate()
  const put = useAction(dismissNotification)
  const attention = useAttention()
  const [busy, setBusy] = useState(false)
  const title = n.task?.title ?? n.title
  const dismiss = () => {
    keepFocus()
    setBusy(true)
    put({ id: n.id }).then(onChanged, err => attention.show({ title: 'It was not dismissed', text: pressFailureAnd(err), ...tryAgain(err, dismiss) })).finally(() => setBusy(false))
  }
  const why = n.type === AGENT_JOIN_REQUEST_TYPE ? joinRequestDetail(n) : n.command ? <>Wants to run <code className="font-mono text-text-primary">{n.command}</code> {n.detail}</> : n.detail
  return (
    <>
      <AskRow href={null} title={title} why={why}>
        {n.type === AGENT_JOIN_REQUEST_TYPE ? <AgentJoinRequestActions notificationId={n.id} addLabel={n.actionLabel} />
          : n.actionUrl && <RowButton label={n.actionLabel ?? 'Open'} title={title} onClick={() => navigate(n.actionUrl!)} />}
        {n.dismissible && n.type !== AGENT_JOIN_REQUEST_TYPE && <RowButton label="Dismiss" title={title} busy={busy} onClick={dismiss} />}
      </AskRow>
      {attention.dialog}
    </>
  )
}
