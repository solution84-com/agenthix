import { useMemo } from 'react'
import { useQuery, getPlaceEnvironments } from 'wasp/client/operations'
import type { PlaceTool } from '../../places/placeTypes'
import type { EnvironmentView } from '../views'
import { SECRETS_REFRESH_MS, SecretsTool } from './SecretsTool'
import type { SecretsPlace } from './secretsTypes'

const sum = (all: EnvironmentView[] | undefined, of: (e: EnvironmentView) => number) => (all ?? []).reduce((n, e) => n + of(e), 0)

/**
 * The Vault entry of a place's panel (secrets spec part 5, U1), beside Members and Settings: the number of secrets and
 * variables of all its environments, or *N overdue* / *N to rotate* in the needs tone, for the administrators only.
 * Undefined while there is no place.
 */
export function useSecretsTool(place: SecretsPlace | undefined): PlaceTool | undefined {
  const { data } = useQuery(getPlaceEnvironments, place ? { place } : undefined, { enabled: !!place, refetchInterval: SECRETS_REFRESH_MS })
  const overdue = data?.mayChange ? sum(data.environments, e => e.overdue) : 0
  const soon = data?.mayChange ? sum(data.environments, e => e.dueSoon) : 0
  const total = data ? sum(data.environments, e => e.secrets + e.variables) : undefined
  const type = place?.type
  const id = place?.id
  return useMemo(() => {
    if (!type || !id) return undefined
    const here: SecretsPlace = { type, id }
    return {
      id: 'secrets',
      label: 'Vault',
      count: overdue > 0 ? `${overdue} overdue` : soon > 0 ? `${soon} to rotate` : total === undefined ? undefined : String(total),
      tone: overdue + soon > 0 ? 'needs' as const : undefined,
      render: () => <SecretsTool place={here} />,
    }
  }, [type, id, overdue, soon, total])
}
