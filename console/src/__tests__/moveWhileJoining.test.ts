/** A site moves only from one machine, so a move and a machine's joining of it never go on together, whichever was first. */
import { describe, expect, it } from 'vitest'
import { normalizeJoinCode } from '@agenthix/core'
import { FakeHost, until } from './fakes'
import { api, inSite, join, online, pinned, s, useSite } from './siteOfMachines'

useSite()

const move = (body: object = {}, from = s.first.fingerprint) => api(`/api/hosts/${from}/move`, 'POST', body)
const confirm = (id: string) => api(`/api/joins/${id}/confirm`, 'POST', {})
const state = (id: string) => s.h.ctx.joins.get(id)?.state
const ended = (id: string) => until(() => ['done', 'failed'].includes(state(id) ?? ''))

/** Its first step is held on its way until this is called. */
function heldCheck(): { reached: () => boolean; go: () => void } {
  let go: (() => void) | null = null
  s.held = a => (a.request.op === 'cluster.check' ? new Promise<void>((r) => { go = r }) : null)
  return { reached: () => !!go, go: () => { s.held = () => null; go!() } }
}

/** A machine that used the code to add it to the site, or the code of a move, and waits to be confirmed. */
async function answered(name: 'box-2' | 'box-3', opened: { json: Record<string, unknown> }): Promise<string> {
  const id = opened.json.joinId as string
  s.h.link.emit('joinRequest', await s.others[name].joinRequest(id, normalizeJoinCode(opened.json.code as string)!, name))
  await until(() => state(id) === 'confirming')
  return id
}
const codeToAdd = () => api('/api/joins', 'POST', { addTo: s.first.fingerprint })

async function secondSite(): Promise<FakeHost> {
  const lab = await FakeHost.create()
  await s.h.ctx.hosts.pin({
    fingerprint: lab.fingerprint, hostId: 'h-lab', identity: lab.keys.identity, machineName: 'lab-1',
    siteName: 'Lab', executionSiteId: 'es-lab', connectedAt: new Date().toISOString(), connectedBy: 'u-sam',
  })
  online(lab, 'h-lab')
  return lab
}

describe('a move while a machine is let into the site @SC-2618', () => {
  it('is refused, for HQ too, until that has ended', async () => {
    const check = heldCheck()
    const joining = join('box-2')
    await until(check.reached)
    const message = expect.stringMatching(/^Another machine, box-2, is being let into Home now\..* Nothing was changed\.$/)
    expect(await move()).toMatchObject({ status: 409, json: { message } })
    s.h.ctx.hosts.markHqMachine(s.first.fingerprint)
    expect(await api('/api/hq/move', 'POST', {})).toMatchObject({ status: 409, json: { message } })
    expect(s.h.ctx.moves.list()).toEqual([])
    check.go()
    await joining
    expect(await api('/api/hq/move', 'POST', {})).toMatchObject({ status: 409, json: { message: expect.stringMatching(/runs on several machines/) } })
  })

  it('does not go to that machine, which is not shown as free for it', async () => {
    const lab = await secondSite()
    const check = heldCheck()
    const joining = join('box-2')
    await until(check.reached)
    expect(await move({ to: s.others['box-2'].fingerprint }, lab.fingerprint)).toMatchObject({ status: 409, json: { message: expect.stringMatching(/^box-2 is being let into a site now/) } })
    const shown = async () => ((await api(`/api/hosts/${s.others['box-2'].fingerprint}`)).json.host as { joining: boolean }).joining
    expect(await shown()).toBe(true)
    check.go()
    await joining
    expect(await shown()).toBe(false)
    expect(s.h.ctx.moves.list()).toEqual([])
  })

  it('ends when it was asked for just before, and its new machine comes', async () => {
    const adding = await answered('box-2', await codeToAdd())
    // The move is not known yet while hq is asked for its code.
    let opened: (() => void) | null = null
    s.h.link.handle('join.open', () => new Promise((r) => { opened = () => r({ joinId: 'j-move' }) }) as never)
    const asked = move()
    await until(() => !!opened)
    expect((await confirm(adding)).status).toBe(200)
    online(s.others['box-2'], 'h-1')
    opened!()
    const code = await asked
    expect(code.status).toBe(201)
    await ended(adding)
    s.h.link.handle('join.accept', () => ({ hostId: 'h-3' }))
    expect((await confirm(await answered('box-3', code))).status).toBe(200)
    online(s.others['box-3'], 'h-3')
    await until(() => s.h.ctx.moves.list()[0]?.state === 'failed')
    expect(s.h.ctx.moves.list()[0]?.problem).toMatch(/runs on several machines/)
    expect(s.h.link.callsOf('transfer.open')).toEqual([])
    expect(inSite()).toEqual(['box-2'])
  })
})

describe('a machine let into a site that moves @SC-2618', () => {
  it('is refused when its code was made before the move, and works once the move is over', async () => {
    const id = await answered('box-2', await codeToAdd())
    const started = await move()
    expect(started.status).toBe(201)
    expect(await confirm(id)).toMatchObject({ status: 409, json: { message: expect.stringMatching(/^This site is moving to another machine\./) } })
    expect([state(id), pinned('box-2'), s.heard]).toEqual(['confirming', null, []])
    await api(`/api/moves/${started.json.moveId}`, 'DELETE')
    expect((await confirm(id)).status).toBe(200)
    online(s.others['box-2'], 'h-2')
    await ended(id)
    expect(inSite()).toEqual(['box-2'])
  })

  it('is refused when the move began while hq was asked to accept the machine', async () => {
    const id = await answered('box-2', await codeToAdd())
    let accept: (() => void) | null = null
    s.h.link.handle('join.accept', () => new Promise((r) => { accept = () => r({ hostId: 'h-1' }) }) as never)
    const confirmed = confirm(id)
    await until(() => !!accept)
    expect((await move()).status).toBe(201)
    accept!()
    await confirmed
    online(s.others['box-2'], 'h-1')
    await ended(id)
    expect(s.h.ctx.joins.get(id)).toMatchObject({ state: 'failed', problem: expect.stringMatching(/^This site is moving/) })
    expect([s.heard, pinned('box-2')?.memberOf]).toEqual([[], undefined])
  })

  it('is not tried again while the site moves, nor while the machine is to receive another', async () => {
    const lab = await secondSite()
    s.no = { 'cluster.admit': 'Not now.' }
    await join('box-2', 'failed')
    await until(() => !pinned('box-2')?.memberOf && !pinned('box-2')?.leftBehind)
    s.no = {}
    s.heard = []
    const started = await move()
    expect(await confirm('j-1')).toMatchObject({ status: 409, json: { message: expect.stringMatching(/^This site is moving/) } })
    await api(`/api/moves/${started.json.moveId}`, 'DELETE')
    expect((await move({ to: s.others['box-2'].fingerprint }, lab.fingerprint)).status).toBe(201)
    expect(await confirm('j-1')).toMatchObject({ status: 409, json: { message: expect.stringMatching(/^box-2 takes part in a move/) } })
    expect(s.heard).toEqual([])
  })
})
