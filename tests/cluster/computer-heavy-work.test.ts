/**
 * What a Computer is for: building HQ and running its browser tests on one of the larger size, as an agent told to would.
 * And that a machine carries on through many of them started one after another. Neither runs unless asked for, since they
 * need a machine of 24 GB or more and about an hour:
 *
 *   COMPUTER_BUILDS=1 COMPUTER_STARTS=10 npx vitest run --reporter=default computer-heavy-work
 *
 * COMPUTER_SPEED=1 only measures a Computer beside its machine. COMPUTER_ONLY_BUILD=1 leaves the browser tests out,
 * COMPUTER_AGAIN=1 builds a second copy after the first, and
 * COMPUTER_WATCH=<folder> keeps what both were busy with meanwhile.
 * COMPUTER_SPECS chooses the browser tests (`--spec chatStreaming.spec.ts …`); without it all of them run.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { COMPUTER_SIZE, COMPUTER_SIZES, computerNamespace } from '@agenthix/core'
import type { Computers } from '../../site/src/computers/computers'
import { first, kubectl, memoryOf, must, run, until } from './harness'
import { consoleOf, OF, siteWithComputers } from './harness/computersSite'
import type { StandIn } from './harness/standInSite'

const STARTS = Number(process.env.COMPUTER_STARTS ?? 0)
const BUILDS = Boolean(process.env.COMPUTER_BUILDS)
const MEASURES = BUILDS || Boolean(process.env.COMPUTER_SPEED)
/** For a try of this file on a smaller machine: the Computer's memory in GB. */
const GB = Number(process.env.COMPUTER_GB ?? 0)
/** Each is let in once, by its own id, as hq does it. */
const BUILDER = 'builder'
const STARTED = Array.from({ length: STARTS }, (_, i) => `started-${i + 1}`)

let computers: Computers
let door: StandIn
let leave: (() => Promise<void>) | undefined

const sized = (size: typeof COMPUTER_SIZE) => GB ? { ...size, memoryBytes: Math.min(GB * 1024 ** 3, size.memoryBytes), memoryKeptFree: 0.02, diskFreePercent: 5 } : size
const script = (name: string) => fs.readFileSync(path.join(import.meta.dirname, 'stand-in', name), 'utf8')
const bootOf = () => must(run(first, 'cat /proc/sys/kernel/random/boot_id'), 'The machine did not answer').trim()

async function started(id: string, size: typeof COMPUTER_SIZE) {
  const from = Date.now()
  const { all, unasked } = memoryOf(first)
  expect(await computers.start(id, `ticket-${id}`, OF, sized(size)), `room for it: ${unasked} of ${all} MiB not asked for yet`).toEqual({ machine: first.name })
  await until('its system to come up', 600, () => /Cloned shop[\s\S]*Computer is ready|Computer is ready[\s\S]*Cloned shop/.test(consoleOf(id))).catch((err: Error) => {
    throw new Error(`${err.message}\n${consoleOf(id).slice(-4000)}`)
  })
  return Math.round((Date.now() - from) / 1000)
}
async function ended(id: string) {
  await computers.end(id)
  await until('it to go', 180, () => !kubectl(['get', 'ns', computerNamespace(id), '-o', 'name']).ok)
}

describe.skipIf(!STARTS && !MEASURES)('heavy work on Computers', () => {
  beforeAll(async () => {
    ({ computers, door, leave } = await siteWithComputers({ site: 'heavy-site', root: '/var/lib/agenthix-heavy-test', address: '10.43.0.97', ids: [BUILDER, ...STARTED] }))
  }, 900_000)
  afterAll(() => leave?.(), 300_000)

  test.skipIf(!STARTS)(`${STARTS} started one after another, and the machine never stops @SC-2639`, async () => {
    const boot = bootOf()
    const took: number[] = []
    for (const id of STARTED) {
      took.push(await started(id, COMPUTER_SIZE))
      await ended(id)
      expect(bootOf(), `the machine stopped and came back: ${id}`).toBe(boot)
    }
    console.log(`seconds until each was ready: ${took.join(', ')}`)
  }, STARTS * 900_000 + 60_000)

  test.skipIf(!MEASURES)('its speed is measured, and HQ is installed, built and passes its browser tests @SC-2641', async () => {
    console.log(`ready after ${await started(BUILDER, COMPUTER_SIZES[12])} s`)
    const work = { name: 'hq-1', branch: 'agent/hq-1', from: {}, author: { name: 'Builder', email: 'builder@agents.invalid' } }
    const use = (tool: string, args: Record<string, unknown>) => {
      const answer = door.ask<{ text: string; refused: boolean }>({ do: 'use', id: BUILDER, work, tool, args })
      if (answer.refused) throw new Error(answer.text)
      return answer.text
    }
    for (const f of ['hq-on-linux.sh', 'speed.sh', 'build-speed.sh', 'watch-speed.sh']) use('computer_write', { path: f, content: script(f) })
    for (const f of ['speed.sh', 'build-speed.sh']) {
      console.log(`${f}, the machine itself:\n${must(run(first, 'bash -s -- /var/lib', script(f)), 'Not measured')}`)
      let there = use('computer_run', { command: `bash ${f}`, waitSeconds: 240 })
      for (const id = /its id is (\S+)\]/.exec(there)?.[1]; id && !/\[ended/.test(there);) there = use('computer_command', { id, waitSeconds: 240 })
      console.log(`${f}, the Computer:\n${there}`)
      console.log(`its memory on the machine:\n${run(first, 'for p in $(pgrep qemu-kvm); do grep -E "^(Rss|AnonHugePages|ShmemPmdMapped)" /proc/$p/smaps_rollup; done; cat /sys/kernel/mm/transparent_hugepage/enabled /sys/kernel/mm/transparent_hugepage/defrag; grep -E "MemFree|MemAvailable" /proc/meminfo').out}`)
    }
    if (!BUILDS) return ended(BUILDER)
    // Both sides are watched, so a slow build says what it waited for.
    const watched = '/var/lib/agenthix-heavy-watch.log'
    must(run(first, `cat > /run/watch-speed.sh; (setsid bash /run/watch-speed.sh > ${watched} 2>&1 & echo $! > /run/watch-speed.pid)`, script('watch-speed.sh')), 'Not watched')
    use('computer_run', { command: 'bash watch-speed.sh > ~/watch.log', waitSeconds: 0 })
    use('computer_run', { command: `${process.env.COMPUTER_AGAIN ? 'AGAIN=1 ' : ''}${process.env.COMPUTER_ONLY_BUILD ? 'ONLY_BUILD=1 ' : ''}SPECS='${process.env.COMPUTER_SPECS ?? ''}' bash hq-on-linux.sh`, waitSeconds: 0 })
    const said = () => use('computer_run', { command: 'cat ~/hq-try/said 2>/dev/null' })
    await until('HQ to be built and tested', 90 * 60, async () => {
      await new Promise(r => setTimeout(r, 15_000))
      return /^END$/m.test(said().replace(/^\d\d:\d\d:\d\d /gm, ''))
    }).catch((err: Error) => { throw new Error(`${err.message}\n${use('computer_run', { command: 'tail -60 ~/hq-try/log' })}`) })
    const all = said()
    console.log(all)
    if (/FAILED/.test(all)) console.log(use('computer_run', { command: 'tail -20 ~/hq-try/log; grep -E "✘|Error:|Timeout|passed|failed|flaky" ~/hq-try/out/playwright.log | sort | uniq -c | head -60' }))
    if (process.env.COMPUTER_WATCH) {
      fs.writeFileSync(path.join(process.env.COMPUTER_WATCH, 'computer-watch.log'), use('computer_run', { command: 'cut -c1-230 ~/watch.log' }))
      fs.writeFileSync(path.join(process.env.COMPUTER_WATCH, 'computer-build.log'), use('computer_run', { command: 'cut -c1-160 ~/hq-try/log | tail -400' }))
      fs.writeFileSync(path.join(process.env.COMPUTER_WATCH, 'machine-watch.log'), must(run(first, `cat ${watched}`), 'Not read'))
    }
    run(first, `kill $(cat /run/watch-speed.pid); rm -f ${watched}`)
    if (process.env.COMPUTER_ONLY_BUILD) { expect(all).not.toContain('FAILED'); return ended(BUILDER) }
    expect(all).toContain('"failed":0')
    expect(all).not.toContain('FAILED')
    await ended(BUILDER)
  }, 130 * 60_000)
})
