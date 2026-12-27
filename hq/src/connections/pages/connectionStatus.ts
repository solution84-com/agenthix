import type { ConnectionView } from '../../shared/connections'

export type ConnectionStatus = 'active' | 'expired' | 'revoked'

export function connectionStatus(c: ConnectionView, now: number): ConnectionStatus {
  if (c.revokedAt) return 'revoked'
  return new Date(c.expiresAt).getTime() <= now ? 'expired' : 'active'
}

export const connectionDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
