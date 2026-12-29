/** A stand-in Site that starts Computers from their real image, with its own account and rules, on the first machine. */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { computerNamespace, COMPUTERS_LABEL, type ComputerOf } from '@agenthix/core'
import { markDisk } from '../../../host/src/cluster/diskMark'
import { siteAccountName } from '../../../host/src/cluster/siteAccount'
import { siteRules } from '../../../host/src/cluster/siteRules'
import { copyTo } from '../../../scripts/cluster/machines.mjs'
import { testImage } from '../../../scripts/images/tag.mjs'
import type { ClusterSite } from '../../../site/src/agents/cluster/place'
import { Computers } from '../../../site/src/computers/computers'
import { removeSiteRules, without } from './guards'
import { loadAgentImage } from './hostImage'
import { apply, first, hostOf, kubectl, machines, must, removeNamespaces, run } from './index'
import { siteEndpoints } from './site'
import { siteApi } from './siteApi'
import { standInDoor } from './standInSite'

/** Built by `scripts/images/start-test-all.sh computer`. */
const IMAGE = process.env.COMPUTER_IMAGE ?? testImage('computer')
export const REF = `docker.io/${IMAGE}`

const load = () => {
  const id = execFileSync('docker', ['image', 'inspect', '-f', '{{.Id}}', IMAGE]).toString().trim()
  if (run(first, `cat /opt/k3s/computer-image`).out.trim() === id) return
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cluster-computer-'))
  try {
    execFileSync('docker', ['save', '-o', path.join(dir, 'image.tar'), IMAGE])
    copyTo(first.name, path.join(dir, 'image.tar'), '/opt/k3s/computer.tar')
    must(run(first, `k3s ctr -n k8s.io images import /opt/k3s/computer.tar && rm /opt/k3s/computer.tar && echo ${id} > /opt/k3s/computer-image`), 'No image')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** Whose each Computer is. */
export const OF: ComputerOf = { projectId: 'p1', projectName: 'Storefront', forUserId: 'u1', environment: null }

/** What a Computer has said on its console. */
export const consoleOf = (id: string) => kubectl(['-n', computerNamespace(id), 'logs', '-l', 'kubevirt.io=virt-launcher', '-c', 'guest-console-log', '--tail=200']).out

/** `ids`: the Computers the test starts. `address`: of the Site's door, in the cluster. */
export async function siteWithComputers({ site, root, address, ids }: { site: string; root: string; address: string; ids: string[] }) {
  load()
  const { api, close } = await siteApi(site)
  // A Computer's own place in the queue stays: it can't start without one.
  apply((siteRules({ root, account: siteAccountName(site) }) as { kind: string }[]).filter(r => r.kind === 'PriorityClass' || !without('site-rules')))
  loadAgentImage()
  const door = await standInDoor({ namespace: site, root, address })
  await markDisk(hostOf(first), first.name, '/', true)
  for (const m of machines.filter(m => m !== first)) kubectl(['label', 'node', m.name, `${COMPUTERS_LABEL}=ending`, '--overwrite'])
  const computers = new Computers(api, { endpoints: siteEndpoints(site), machines: machines.map(m => m.address), called: { name: 'site', address } } as ClusterSite, () => REF)
  const leave = async () => {
    for (const id of ids) await computers.end(id).catch(() => {})
    close()
    for (const m of machines) kubectl(['label', 'node', m.name, `${COMPUTERS_LABEL}=on`, '--overwrite'])
    removeNamespaces(site, ...ids.map(computerNamespace))
    removeSiteRules()
    kubectl(['delete', 'clusterrolebinding,clusterrole', 'agenthix-site', '--ignore-not-found'])
  }
  return { api, computers, door, leave }
}
