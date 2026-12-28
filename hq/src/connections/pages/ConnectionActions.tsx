import { useRef, useState } from 'react'
import { renewConnection, revokeConnection } from 'wasp/client/operations'
import { ShowAttention } from '@agenthix/ui/attention'
import { Button, ConfirmDialog } from '@agenthix/ui/primitives'
import { DEFAULT_CONNECTION_EXPIRY_DAYS, type ConnectionView } from '../../shared/connections'
import { pressFailureWords, tryAgain } from '../../shared/failureWords'

/**
 * Renew and Revoke, on a connection's row and on its page. A button isn't turned off while it works: turned off, it would
 * drop the keyboard's place, and a message closed afterwards would have nowhere to give it back to. `onRevoked` takes
 * the keyboard somewhere that stays, since both buttons go.
 */
export function ConnectionActions({ connection: c, onRevoked }: { connection: ConnectionView; onRevoked: () => void }) {
  const busy = useRef(false)
  const [failed, setFailed] = useState<{ what: 'revoked' | 'renewed'; words: string; retry?: () => void } | null>(null)
  const [asking, setAsking] = useState(false)

  async function act(fn: () => Promise<unknown>, what: 'revoked' | 'renewed', done?: () => void) {
    if (busy.current) return
    busy.current = true
    setFailed(null)
    try {
      await fn()
      done?.()
    } catch (err) {
      setFailed({ what, words: pressFailureWords(err, 'Something went wrong'), ...tryAgain(err, () => void act(fn, what, done)) })
    } finally {
      busy.current = false
    }
  }

  const revoke = () => { setAsking(false); void act(() => revokeConnection({ id: c.id }), 'revoked', onRevoked) }
  const renew = () => void act(() => renewConnection({ id: c.id }), 'renewed')

  return (
    <>
      <Button variant="secondary" size="sm" onClick={renew}>Renew for {DEFAULT_CONNECTION_EXPIRY_DAYS} days</Button>
      <Button variant="danger" size="sm" onClick={() => setAsking(true)}>Revoke</Button>
      <ConfirmDialog
        open={asking}
        title={`Revoke ${c.name}?`}
        description="Anything using it stops working at once. A revoked connection stays in the list, and cannot be turned back on."
        confirmLabel={`Revoke ${c.name}`}
        destructive
        onConfirm={revoke}
        onCancel={() => setAsking(false)}
      />
      <ShowAttention kind="alert" text={failed?.words} title={`The connection was not ${failed?.what}`} retry={failed?.retry} onClose={() => setFailed(null)} />
    </>
  )
}
