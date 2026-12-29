import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DockerRunner } from '../docker'
import { withNetworksFree } from '../remadeNetworks'

let dir: string
let file: string
let ran: string[]
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'networks-'))
  file = path.join(dir, 'compose.json')
  ran = []
  write({ link: { name: 'agenthix-hq-link', driver_opts: { trusted: 'cni0' } }, internal: { name: 'agenthix-hq-internal' } })
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

const write = (networks: object) => fs.writeFileSync(file, JSON.stringify({ networks }))
const docker = (options: string | null): DockerRunner => async args => {
  ran.push(args.join(' '))
  const ok = (stdout: string) => ({ code: 0, stdout, stderr: '' })
  if (args[1] === 'inspect') return options === null ? { code: 1, stdout: '', stderr: 'no such network' } : ok(options)
  return ok(args[0] === 'ps' ? 'agenthix-hq-web\tagenthix-hq\nagenthix-console\tagenthix-console\n' : '')
}
const up = async () => { ran.push('up') }
const changes = () => ran.filter(r => r === 'up' || /connect/.test(r))

describe('a network that must be made again', () => {
  it("has the Fleet Console off it while its project comes up, and back on after, and leaves the project's own to compose", async () => {
    await withNetworksFree(docker('{}'), 'agenthix-hq', file, up)
    expect(changes()).toEqual([
      'network disconnect --force agenthix-hq-link agenthix-console', 'up', 'network connect agenthix-hq-link agenthix-console',
    ])
  })

  it('puts it back on when the project does not come up', async () => {
    await expect(withNetworksFree(docker('null'), 'agenthix-hq', file, async () => { throw new Error('no') })).rejects.toThrow('no')
    expect(changes().at(-1)).toBe('network connect agenthix-hq-link agenthix-console')
  })

  it('touches nothing where the network is as it should be, or is not there yet', async () => {
    await withNetworksFree(docker('{"trusted":"cni0"}'), 'agenthix-hq', file, up)
    await withNetworksFree(docker(null), 'agenthix-hq', file, up)
    expect(changes()).toEqual(['up', 'up'])
  })

  it('asks Docker nothing for a project that sets no options', async () => {
    write({ internal: { name: 'agenthix-hq-internal' } })
    await withNetworksFree(docker('{}'), 'agenthix-hq', file, up)
    expect(ran).toEqual(['up'])
  })
})
