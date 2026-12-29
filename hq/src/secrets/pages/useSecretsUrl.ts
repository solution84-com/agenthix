import { useCallback } from 'react'
import { useSearchParams } from 'react-router'
import { DEFAULT_ENVIRONMENT } from '@agenthix/core'

export type SecretsTab = 'secrets' | 'variables'

/** Which tab and which environment the section shows, kept in the address (`&stab=variables&env=Production`) so a link opens it. */
export function useSecretsUrl() {
  const [params, setParams] = useSearchParams()
  const tab: SecretsTab = params.get('stab') === 'variables' ? 'variables' : 'secrets'
  const setTab = useCallback((next: SecretsTab) => setParams((prev) => {
    const q = new URLSearchParams(prev)
    if (next === 'secrets') q.delete('stab'); else q.set('stab', next)
    return q
  }), [setParams])
  const environment = params.get('env') || DEFAULT_ENVIRONMENT
  const setEnvironment = useCallback((next: string) => setParams((prev) => {
    const q = new URLSearchParams(prev)
    if (next === DEFAULT_ENVIRONMENT) q.delete('env'); else q.set('env', next)
    return q
  }), [setParams])
  return { tab, setTab, environment, setEnvironment }
}
