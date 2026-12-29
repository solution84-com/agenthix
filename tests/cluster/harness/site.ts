/** A stand-in for the Site's own parts: one pod with a port agents may call and one they may not. */
import { RESTRICTED_NAMESPACE_LABELS } from '@agenthix/core'
import type { SiteEndpoints } from '../../../site/src/agents/cluster/place'

export const OPEN_PORT = 8080
export const CLOSED_PORT = 9090

export const siteEndpoints = (namespace: string): SiteEndpoints =>
  ({ namespace, labels: { app: 'site' }, ports: [OPEN_PORT] })

export const namespaceOf = (name: string) =>
  ({ apiVersion: 'v1', kind: 'Namespace', metadata: { name, labels: RESTRICTED_NAMESPACE_LABELS } })
