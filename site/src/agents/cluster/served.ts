/**
 * The Site's folders that its other machines are served (core's cluster/files.ts): those of every container of
 * this process's projects there, and nothing else. Worked out each time from the containers the cluster has, so a Site that starts again serves what still
 * runs. A removed container's machine can neither read nor write its folders once `serveWhatRuns` has returned, unless
 * another container there uses them too.
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { HOME_LABEL, parseServed, SERVED_DONE, SERVED_LIST, servedList, type ServedFolder } from '@agenthix/core'
import type { ClusterApi } from './api'
import { AGENT, POD_LABEL, type Pod } from './containers'
import type { ClusterSite } from './place'
import { machinesNow } from './siteMachines'

/** On an agent's pod: the folders of the Site's it uses, as JSON. */
export const FOLDERS_ANNOTATION = 'agenthix.io/folders'

const LOOK_MS = 100
const WITHIN_MS = 15_000

type Place = Pick<ClusterSite, 'machine' | 'root'>
let turn: Promise<unknown> = Promise.resolve()

/** One at a time, each from what the cluster has as its turn comes. */
export function serveWhatRuns(api: ClusterApi, site: Place, withinMs = WITHIN_MS): Promise<void> {
  const next = turn.catch(() => {}).then(() => serveNow(api, site, withinMs))
  turn = next
  return next
}

async function serveNow(api: ClusterApi, { machine: home, root }: Place, withinMs: number): Promise<void> {
  const machines = await machinesNow(api)
  const { items } = await api.call<{ items: Pod[] }>('GET', `/api/v1/pods?labelSelector=${POD_LABEL}%3D${AGENT},${HOME_LABEL}%3D${home}`)
  const wanted = new Map<string, ServedFolder>()
  for (const { metadata: { annotations }, spec: { nodeName }, status } of items) {
    if (!nodeName || nodeName === home || status?.phase === 'Succeeded' || status?.phase === 'Failed') continue
    const to = machines.get(nodeName)
    if (!to) continue
    for (const folder of JSON.parse(annotations?.[FOLDERS_ANNOTATION] ?? '[]') as string[]) wanted.set(`${folder} ${to}`, { folder, to })
  }
  const text = servedList([...wanted].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, served]) => served))
  // The files server passes over a whole list that names one it may not serve.
  if (!parseServed(text)) throw new Error('A container on another machine uses a folder that may not be served')
  const file = path.join(root, SERVED_LIST)
  if (text !== await fs.readFile(file, 'utf8').catch(() => '')) {
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(`${file}.new`, text)
    await fs.rename(`${file}.new`, file)
  }
  // A Site of one machine has no files server to wait for.
  if (machines.size < 2) return
  const list = createHash('sha256').update(text).digest('hex')
  const until = Date.now() + withinMs
  while (!(await isDone(root, list))) {
    if (Date.now() > until) throw new Error("The Site's files server did not serve its folders in time")
    await new Promise(r => setTimeout(r, LOOK_MS))
  }
}

async function isDone(root: string, list: string): Promise<boolean> {
  try {
    return (JSON.parse(await fs.readFile(path.join(root, SERVED_DONE), 'utf8')) as { list?: unknown }).list === list
  } catch {
    return false
  }
}
