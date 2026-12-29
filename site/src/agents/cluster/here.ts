/** The cluster this site runs in, when it runs in one: what the host service said of it on the site's pod. */
import fs from 'node:fs'
import { CLUSTER_ENV, homePodLabels, SERVICE_PORTS, SITE_POD_LABELS } from '@agenthix/core'
import { getSiteRoot } from '../agentDiskPaths'
import type { ClusterSite } from './place'
import { ACCOUNT_FOLDER, clusterApi, ownCluster, type ClusterApi } from './api'

export type Here = { api: ClusterApi; site: ClusterSite }

const required = (name: string): string => {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`${name} is not set, which a site in a cluster needs.`)
  return value
}

let here: Here | undefined

export const inCluster = (): boolean => !!process.env[CLUSTER_ENV.machine]

/** Null where Docker runs this site's containers. */
export function hereInCluster(): Here | null {
  if (!inCluster()) return null
  return here ??= {
    api: clusterApi(ownCluster()),
    site: {
      machine: required(CLUSTER_ENV.machine),
      machines: required(CLUSTER_ENV.machines).split(',').map(a => a.trim()).filter(Boolean),
      root: getSiteRoot(),
      endpoints: {
        namespace: fs.readFileSync(`${ACCOUNT_FOLDER}/namespace`, 'utf8').trim(),
        labels: process.env[CLUSTER_ENV.siteLink] ? homePodLabels(required(CLUSTER_ENV.machine)) : SITE_POD_LABELS, ports: [Number(process.env.PORT) || SERVICE_PORTS.site.server],
      },
      called: { name: required('SITE_CONTAINER_NAME'), address: required(CLUSTER_ENV.siteAddress) },
    },
  }
}

export function setHereForTests(value: Here | undefined): void {
  here = value
}
