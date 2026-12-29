import { useCallback, useEffect, useRef, useState } from 'react'
import type { MachineLock } from '@agenthix/core'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { ApiError } from '../../api/client'
import { apiRead, backgroundQuery, becauseOf } from '../../api/quietRead'
import { REFRESH_MS } from '../dashboard/useFleet'
import type { FleetHost } from '../dashboard/types'

/** The site's other machines, on its first one's page; or, on another's, the site it is part of. */
export type Around = { members: FleetHost[]; first: { fingerprint: string; siteName: string; machineName?: string; lock?: MachineLock | null } | null }
const ALONE: Around = { members: [], first: null }

export type HostState =
  | { phase: 'loading' }
  | { phase: 'ready'; host: FleetHost; around: Around; readAt: Date }
  /** `host` is the last read that worked, if any; `missing` when the Fleet Console does not know the machine. */
  | { phase: 'failed'; message: string; error: unknown; missing: boolean; host: FleetHost | null; around: Around; readAt: Date | null }

/** One machine, read again every 15 seconds while its page is open, and when the window comes back to the front. */
export function useHost(fingerprint: string): HostState & { refresh: () => void } {
  const [state, setState] = useState<HostState>({ phase: 'loading' })
  const last = useRef<{ host: FleetHost; around: Around; readAt: Date } | null>(null)

  const refresh = useCallback(() => {
    apiRead<{ host: FleetHost } & Partial<Around>>(`/hosts/${fingerprint}`)
      .then(({ host, members, first }) => {
        last.current = { host, around: { members: members ?? [], first: first ?? null }, readAt: new Date() }
        setState({ phase: 'ready', ...last.current })
      })
      .catch((err: unknown) => {
        setState({
          phase: 'failed',
          message: err instanceof Error ? err.message : String(err),
          error: err,
          missing: err instanceof ApiError && err.status === 404,
          host: last.current?.host ?? null,
          around: last.current?.around ?? ALONE,
          readAt: last.current?.readAt ?? null,
        })
      })
  }, [fingerprint])

  useEffect(() => {
    last.current = null
    setState({ phase: 'loading' })
    refresh()
    const timer = window.setInterval(refresh, REFRESH_MS)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [refresh])

  return { ...state, refresh }
}

/** What a screen says of a machine's read, quietly (see `useFleetRead`); a machine the Fleet Console does not know is a final answer. */
export function useHostRead(state: HostState & { refresh: () => void }, what: string) {
  return useBackgroundRead(backgroundQuery({
    data: state.phase === 'loading' ? undefined : state.host,
    error: state.phase === 'failed' ? state.error : null,
    readAt: state.phase === 'loading' ? null : state.readAt,
    refetch: state.refresh,
  }), { what, pollMs: REFRESH_MS, because: becauseOf })
}
