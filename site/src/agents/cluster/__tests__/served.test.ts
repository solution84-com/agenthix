import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { parseServed, SERVED_DONE, SERVED_LIST } from '@agenthix/core'
import type { ClusterApi } from '../api'
import { FOLDERS_ANNOTATION, serveWhatRuns } from '../served'

let root: string
let server: ReturnType<typeof setInterval> | undefined
const listed = () => parseServed(fs.readFileSync(path.join(root, SERVED_LIST), 'utf8'))!.map(s => `${s.folder} ${s.to}`)
/** The files server's part: it says which list it has served. */
const answers = () => {
  server = setInterval(() => {
    try {
      const list = createHash('sha256').update(fs.readFileSync(path.join(root, SERVED_LIST))).digest('hex')
      fs.writeFileSync(path.join(root, SERVED_DONE), JSON.stringify({ format: 1, list }))
    } catch { /* no list yet */ }
  }, 10)
}
type Runs = { on?: string; folders?: string[]; phase?: string }
let pods: Runs[]
let machines: string[]
const api = { call: (_: string, url: string) => Promise.resolve({ items: url.includes('nodes')
  ? machines.map((name, i) => ({ metadata: { name }, spec: { podCIDR: `10.42.${i}.0/24` } }))
  : pods.map(({ on, folders, phase = 'Running' }) => ({ metadata: { annotations: { [FOLDERS_ANNOTATION]: JSON.stringify(folders ?? ['projects/p1/container']) } }, spec: { nodeName: on }, status: { phase } })) }) } as unknown as ClusterApi
const serve = (withinMs?: number) => serveWhatRuns(api, { machine: 'one', root }, withinMs)
const PLACE = 'projects/p1/container'

beforeEach(() => { pods = []; machines = ['one', 'two', 'three']; root = fs.mkdtempSync(path.join(os.tmpdir(), 'served-')) })
afterEach(() => { clearInterval(server); fs.rmSync(root, { recursive: true, force: true }) })

it('serves what containers on other machines use, each folder to its machine, and stops once none does', async () => {
  answers()
  pods = [{ on: 'one' }, { on: 'two' }, { on: 'two', folders: [PLACE, 'homes/users/u1/p1'] }, { on: 'three' }, {}, { on: 'three', folders: ['homes/users/u2/p1'], phase: 'Failed' }]
  await serve()
  expect(listed()).toEqual(['homes/users/u1/p1 10.42.1.0', `${PLACE} 10.42.1.0`, `${PLACE} 10.42.2.0`])
  pods = [{ on: 'one' }, { on: 'two' }]
  await serve()
  expect(listed()).toEqual([`${PLACE} 10.42.1.0`])
  pods = []
  await serve()
  expect(listed()).toEqual([])
})

it('serves nothing new when a container names a folder that no machine may be served', async () => {
  answers()
  pods = [{ on: 'two' }]
  await serve()
  pods = [{ on: 'two' }, { on: 'two', folders: ['secrets'] }]
  await expect(serve()).rejects.toThrow(/may not be served/)
  expect(listed()).toEqual([`${PLACE} 10.42.1.0`])
})

it('fails when the files server does not answer, and waits for none on a Site of one machine', async () => {
  pods = [{ on: 'two' }]
  await expect(serve(50)).rejects.toThrow(/in time/)
  machines = ['one']
  await serve(50)
  expect(listed()).toEqual([])
})
