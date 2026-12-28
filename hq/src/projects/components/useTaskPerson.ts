import { useState } from 'react'
import { useQuery, useAction, getTaskOnBehalfOf, setTaskOnBehalfOf } from 'wasp/client/operations'
import { keepFocus } from '../../shared/keepFocus'
import { useAttention } from '../../shared/components/AttentionDialog'
import { pressFailureWords, tryAgain } from '../../shared/failureWords'
import { retryUnlessDenied } from '../place/retryUnlessDenied'

/** Who a task is done on behalf of (adr-0089), and choosing who it is for: the one press its *For* and its Now share. */
export function useTaskPerson(taskId: string, onChanged?: () => void, enabled = true) {
  const { data, refetch } = useQuery(getTaskOnBehalfOf, { taskId }, { retry: retryUnlessDenied, enabled })
  const setOnBehalfOf = useAction(setTaskOnBehalfOf)
  const attention = useAttention()
  const [busy, setBusy] = useState(false)
  const choose = async (userId: string, seen = data?.onBehalfOf.userId) => {
    keepFocus()
    setBusy(true)
    try {
      await setOnBehalfOf({ taskId, userId, seen })
    } catch (err) {
      attention.show({ title: 'The owner was not changed', text: pressFailureWords(err, 'HQ did not change its owner. Nothing was changed.'), ...tryAgain(err, () => void choose(userId, seen)) })
      // Somebody else's change: the page says who has it now, and the next choice is made knowing that.
      void refetch()
      return
    } finally {
      setBusy(false)
    }
    void refetch()
    onChanged?.()
  }
  return { data, name: data?.onBehalfOf.username ?? 'a removed person', choose, busy, dialog: attention.dialog }
}

/** What a task held for its person says of them: that they can work here again, or that they can't. */
export const heldForPersonWords = (name: string, mayWork: boolean): string =>
  (mayWork ? `${name} can work here again` : `${name} can no longer work in this project`)
