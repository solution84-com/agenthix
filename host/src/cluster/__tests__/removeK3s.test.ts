/** The script that takes K3s off a machine, run for real on a folder that stands in for the machine's own. */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { removeK3s } from '../installCluster'
import type { Machine } from '../machine'

let root: string
const at = (...parts: string[]) => path.join(root, ...parts)
const machine = {
  script: async (text: string, args: readonly string[] = []) => {
    if (text.includes('uname -m')) return `processor=x86_64\nk3s=${fs.existsSync(at('etc/rancher/k3s/agenthix-installation')) ? 'ours' : 'other'}\n`
    const here = text.replace(/\/(usr\/local\/bin|etc\/|var\/lib)/g, `${root}/$1`)
    if (/(^|[\s"'=>])\/(?!dev\/null)/m.test(here.replaceAll(root, 'ROOT'))) throw new Error('The script names a path outside the stand-in folder.')
    try {
      return execFileSync('sh', ['-ec', here, 'agenthix', ...args], { encoding: 'utf8', stdio: 'pipe' })
    } catch (err) {
      throw new Error((err as { stderr: string }).stderr.trim(), { cause: err })
    }
  },
} as unknown as Machine

/** As K3s's own: it says each command, takes itself away however it ends, and removes its settings before the program. */
const uninstaller = (works: boolean) => {
  fs.writeFileSync(at('usr/local/bin/k3s-agent-uninstall.sh'), `#!/bin/sh\nset -x\ntrap 'rm -f "$0"' EXIT\nrm -rf ${at('etc/rancher/k3s')}\n${works ? `rm -f ${at('usr/local/bin/k3s')} ${at('etc/systemd/system/k3s-agent.service')}` : 'echo "the unit is busy" >&2; exit 1'}\n`, { mode: 0o755 })
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'remove-k3s-'))
  for (const dir of ['usr/local/bin', 'etc/systemd/system', 'etc/rancher/k3s', 'var/lib']) fs.mkdirSync(at(dir), { recursive: true })
  for (const file of ['usr/local/bin/k3s', 'etc/systemd/system/k3s-agent.service', 'etc/rancher/k3s/agenthix-installation']) fs.writeFileSync(at(file), '')
})
afterEach(() => fs.rmSync(root, { recursive: true, force: true }))

describe('taking K3s off a machine @SC-2624', () => {
  it('leaves nothing of it', async () => {
    uninstaller(true)
    expect(await removeK3s(machine, 'agenthix')).toBe(true)
    expect(fs.readdirSync(at('usr/local/bin'))).toEqual([])
    expect(fs.existsSync(at('etc/rancher/k3s/agenthix-installation'))).toBe(false)
  })

  it('takes away the program alone, which an install that was cut short leaves', async () => {
    fs.rmSync(at('etc/systemd/system/k3s-agent.service'))
    expect(await removeK3s(machine, 'agenthix')).toBe(true)
    expect(fs.readdirSync(at('usr/local/bin'))).toEqual([])
  })

  it('says so when what removes it is missing', async () => {
    await expect(removeK3s(machine, 'agenthix')).rejects.toThrow('its own uninstall script is missing')
  })

  it('says so when it is still there, and works when it is asked again', async () => {
    uninstaller(false)
    await expect(removeK3s(machine, 'agenthix')).rejects.toThrow(/^K3s could not be removed from this machine: the unit is busy$/)
    // Still known as this installation's, and still with what removes it.
    expect(fs.readFileSync(at('etc/rancher/k3s/agenthix-installation'), 'utf8')).toBe('agenthix')
    expect(fs.readdirSync(at('usr/local/bin')).sort()).toEqual(['k3s', 'k3s-agent-uninstall.sh'])
    uninstaller(true)
    expect(await removeK3s(machine, 'agenthix')).toBe(true)
  })
})
