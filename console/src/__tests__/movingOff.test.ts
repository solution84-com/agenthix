import { beforeEach, describe, expect, it } from 'vitest'
import type { HostFigures } from '@agenthix/core'
import { until } from './fakes'
import { api, join, pinned, press, s, useSite } from './siteOfMachines'

/** What the Fleet Console says of the projects of a machine that leaves its site, and of those that can't be backed up. */
useSite()
const at = (name: 'box-2' | 'box-3') => `/api/hosts/${s.others[name].fingerprint}`
const host = async () => (await api(at('box-2'))).json.host as { leaving: { moving: unknown; its: unknown } | null; couldNotLeave: string | null }
const holdsAsked = () => s.heard.filter(a => a.request.op === 'cluster.holds').length
const holds = (...ids: string[]) => ({ projects: ids, plan: { fits: true, projects: ids.map((id, i) => ({ id, bytes: i + 5, to: 'agenthix-1' })) } })
const figures = (more: object) => ({ resources: { disk: { freeBytes: 6, totalBytes: 10 } }, ...more }) as unknown as HostFigures

beforeEach(async () => {
  s.h.link.handle('project.names', ({ projectIds }) => ({ projects: [{ id: 'm1', name: 'Shop' }, { id: 'm2', name: 'Blog' }].filter(p => projectIds.includes(p.id)) }))
  await join('box-2')
})

describe('the projects that move off a machine @SC-2616', () => {
  it('are told one by one: which moved, which moves now, and since when that one is locked @SC-2680', async () => {
    const locked = { at: '2026-12-26T14:02:00.000Z', for: 'copy' }
    Object.assign(s, { projects: 2, holds: holds('m1', 'm2') })
    await press('box-2', 'leave-site')
    expect((await host()).leaving?.its).toEqual([{ id: 'm1', name: 'Shop', bytes: 5, moved: false }, { id: 'm2', name: 'Blog', bytes: 6, moved: false }])
    const asked = holdsAsked()
    await new Promise(r => setTimeout(r, 80))
    expect(holdsAsked()).toBe(asked)
    Object.assign(s, { also: { moving: { project: 'm1', to: 'agenthix-1' } } })
    await until(() => pinned('box-2')?.leaving?.moving?.id === 'm1')
    Object.assign(s, { projects: 1, holds: holds('m2'), also: { moving: { project: 'm2', to: 'agenthix-1', locked } } })
    await until(() => pinned('box-2')?.leaving?.its?.[0]?.moved === true)
    expect((await host()).leaving).toMatchObject({
      moving: { id: 'm2', project: 'Blog', to: 'box-1', locked },
      its: [{ id: 'm1', name: 'Shop', bytes: 5, moved: true, to: 'box-1' }, { id: 'm2', name: 'Blog', moved: false }],
    })
  })

  it('are only counted while the site does not say which they are', async () => {
    Object.assign(s, { projects: 2, no: { 'cluster.holds': 'No.' } })
    await press('box-2', 'leave-site')
    expect((await host()).leaving).toMatchObject({ projects: 2, its: [] })
  })

  it('are said to be unlocked and where they were, when one of them could not be moved', async () => {
    Object.assign(s, { stuck: 'm1', also: { projects: ['m1'] } })
    await press('box-2', 'leave-site')
    expect((await host()).couldNotLeave).toBe('Shop is still on box-2, unlocked, and people can work in it. It could not be moved. The machine stays in the Site.')
  })

  it('come with the free space of the other machines when they do not fit there', async () => {
    await join('box-3')
    s.h.ctx.presence.setFigures(s.others['box-3'].fingerprint, figures({}), new Date())
    s.also = { projects: ['m1'], plan: { fits: false, projects: [{ id: 'm1', bytes: 5, to: null }] } }
    expect((await api(`${at('box-2')}/projects-kept`)).json).toMatchObject({ fits: false, others: [{ name: 'box-1', freeBytes: null }, { name: 'box-3', freeBytes: 6 }] })
  })
})

it('leaves a removal under way as it is while its site is locked, and carries on afterwards @SC-2616', async () => {
  s.projects = 1
  await press('box-2', 'leave-site')
  const lock = (its?: object) => s.h.ctx.presence.setFigures(s.first.fingerprint, figures(its ? { lock: its } : {}), new Date())
  lock({ target: 'site', why: 'upgrade', since: '2026-12-26T14:02:00.000Z', to: '0.3.1', backupAt: null })
  s.no = { 'cluster.remove': 'The site is locked.' }
  await until(() => pinned('box-2')?.leaving?.problem === 'The site is locked.')
  expect(await host()).toMatchObject({ leaving: { projects: 1 }, couldNotLeave: null })
  lock()
  Object.assign(s, { no: {}, projects: 0 })
  await until(() => !pinned('box-2')?.memberOf)
  expect(s.removed).toEqual(['box-2'])
})

it("gives a further machine's page what locks its site @SC-2616", async () => {
  const first = async () => (await api(at('box-2'))).json.first as { lock: unknown }
  expect((await first()).lock).toBeNull()
  const lock = { target: 'site', why: 'upgrade', since: '2026-12-26T14:02:00.000Z', to: '0.3.1', backupAt: null }
  s.h.ctx.presence.setFigures(s.first.fingerprint, figures({ lock }), new Date())
  expect((await first()).lock).toEqual(lock)
})

describe('the projects whose backups keep failing @SC-2616', () => {
  const failing = () => api(`/api/hosts/${s.first.fingerprint}/failing-backups`)
  const its = { since: '2026-12-26T14:00:00.000Z', lastGoodAt: null, why: 'exports/report.csv could not be read', file: 'exports/report.csv' }

  it('are named, without one that HQ does not know @SC-2680', async () => {
    s.unsaved = [{ project: 'm1', ...its }, { project: 'gone', ...its }]
    expect((await failing()).json).toEqual({ failing: [{ id: 'm1', name: 'Shop', ...its }] })
  })

  it('are not said to be none when HQ does not name them', async () => {
    s.unsaved = [{ project: 'm1', ...its }]
    s.h.link.handle('project.names', () => { throw new Error('away') })
    expect((await failing()).status).not.toBe(200)
  })
})
