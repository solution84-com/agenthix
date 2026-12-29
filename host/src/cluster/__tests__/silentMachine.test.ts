import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Kubectl } from '../kubectl'
import { Machine } from '../machine'
import { SiteProject } from '../siteProject'

let dir: string
let file: string
let asked: string[]
let secondReady: boolean
const site = () => {
  const pod = (name: string, namespace: string, nodeName: string) => ({ metadata: { name, namespace }, spec: { nodeName } })
  const pods = [pod('site-home-2-x', 'agenthix-site', 'agenthix-2'), pod('run-a', 'runs-1', 'agenthix-2'), pod('run-b', 'runs-1', 'agenthix-1'), pod('other', 'someones', 'agenthix-2')]
  const nodes = ['agenthix-1', 'agenthix-2'].map(name => ({ metadata: { name }, status: { conditions: [{ type: 'Ready', status: name === 'agenthix-1' || secondReady ? 'True' : 'Unknown' }] } }))
  const run = (args: readonly string[]) => {
    asked.push(args.join(' '))
    const items = args.includes('nodes') ? nodes : args.includes('pods') ? pods.filter(p => args.includes('-A') || args.includes(p.metadata.namespace)) : args.includes('namespaces') ? [{ metadata: { name: 'runs-1' } }] : []
    return Promise.resolve({ code: 0, stdout: args.includes('json') ? JSON.stringify({ items }) : 'deployment.apps/x', stderr: '' })
  }
  return new SiteProject(new Kubectl(new Machine(run, () => { throw new Error('not streamed') }, 'host')), file, () => Promise.resolve('/figures'))
}
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-silent-'))
  file = path.join(dir, 'compose.json')
  fs.writeFileSync(file, JSON.stringify({ name: 'agenthix-site', 'x-cluster': { root: '/srv/site/data', machine: 'agenthix-1' }, services: {} }))
  asked = []
  secondReady = false
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))
const forced = () => asked.filter(a => a.includes('--force')).map(a => /-n (\S+) delete pod (\S+)/.exec(a)!.slice(1).join('/'))

describe("stopping the Site while one of its machines is off @SC-2627", () => {
  it('waits for no process there, before it waits for the others', async () => {
    await site().stop(file)
    expect(forced()).toEqual(['agenthix-site/site-home-2-x'])
    expect(asked.findIndex(a => a.includes('--force'))).toBeLessThan(asked.findIndex(a => a.includes('wait --for=delete')))
  })

  it("lets go of its runs there too, and of nobody else's", async () => {
    await site().removeAgents()
    expect(forced()).toEqual(['runs-1/run-a'])
    expect(asked.at(-2)).toMatch(/delete namespace runs-1 --ignore-not-found --timeout/)
  })

  it('waits for each while all of them answer', async () => {
    secondReady = true
    await site().stop(file)
    await site().removeAgents()
    expect(forced()).toEqual([])
  })
})
