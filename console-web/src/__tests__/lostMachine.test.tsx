import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { HourlyFigures } from '@agenthix/core'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetCsrfToken } from '../api/csrf'
import { quietReadPolicy } from '../api/quietRead'
import { exportWarning, siteBackupWords } from '../pages/backups/words'
import { hourlyWords, keptElsewhere } from '../pages/backups/hourly'
import type { LostView } from '../pages/site/LostMachine'
import { SitePage } from '../pages/site/SitePage'
import { fakeServer, type Request, type Route } from './fakeServer'
import { figures, host } from './shellFixtures'

const NOW = new Date(2026, 11, 24, 10, 50)
const at = (hour: number, minute = 0) => new Date(2026, 11, 24, hour, minute).toISOString()
const FP = host('box-1').fingerprint
const first = (hourly?: Partial<HourlyFigures>) => {
  const f = figures()
  return host('box-1', { siteName: 'Home', figures: { ...f, backups: { ...f.backups, lastNightlyAt: at(2), lastNightlyOk: true, locationSet: false, hourly: { keyMade: true, machines: [{ machine: 'agenthix-1', at: at(10), keptOn: 'agenthix-2' }, { machine: 'agenthix-2', at: at(9), keptOn: 'agenthix-1' }], ...hourly } } } })
}
const box2 = (online = false) => host('box-2', { siteName: '', siteRegistered: false, memberOf: FP, node: 'agenthix-2', online })
const lost = (over: Partial<LostView> = {}): LostView => ({
  answers: false, since: at(10, 42), to: 'box-3',
  projects: [{ id: 'p1', name: 'Storefront', backupAt: at(10), restoring: false }, { id: 'p2', name: 'Payments', backupAt: at(9), restoring: false }, { id: 'p3', name: null, backupAt: null, restoring: false }], ...over,
})

beforeEach(() => { sessionStorage.setItem('csrfToken', 'tok'); quietReadPolicy.retries = 0 })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); forgetCsrfToken(); sessionStorage.clear(); quietReadPolicy.retries = undefined })

const open = (view: Route | ((r: Request) => Route), more = {}, online = false) => {
  const machine = box2(online)
  const requests = fakeServer({
    [`GET /hosts/${FP}`]: { status: 200, body: { host: first(), members: [machine], first: null } },
    [`GET /hosts/${machine.fingerprint}/lost`]: view, ...more,
  })
  render(<SitePage fingerprint={FP} />)
  return requests
}
const panel = () => screen.findByRole('region', { name: 'box-2 is lost' })

describe("a site's machine that stopped answering @SC-2613", () => {
  it('has its projects listed, each with its last backup, and where they would go', async () => {
    open({ status: 200, body: lost() })
    const its = within(await panel())
    expect(its.getByText(/It's home to 3 projects/)).toBeTruthy()
    expect(its.getAllByRole('row').slice(1).map(r => r.textContent)).toEqual([
      expect.stringMatching(/^Storefront.*10:00Restore$/), expect.stringMatching(/^Payments.*09:00Restore$/), expect.stringMatching(/did not name \(p3\)None: it can only come back.*Give up its files…$/),
    ])
    expect(its.getByText('box-3')).toBeTruthy()
    expect(its.getByText(/1 project can't be: no backup/)).toBeTruthy()
  })

  it('says where an earlier backup is, and that one out of reach cannot be used @SC-2681', async () => {
    open({ status: 200, body: lost({ projects: [
      { id: 'p1', name: 'Storefront', backupAt: at(8), from: 'box-1', restoring: false },
      { id: 'p2', name: 'Payments', backupAt: null, outOfReach: { at: at(7), on: 'box-2' }, restoring: false },
    ] }) })
    const its = within(await panel())
    expect(its.getAllByRole('row').slice(1).map(r => r.textContent)).toEqual([
      expect.stringMatching(/08:00Taken on box-1, before the project moved hereRestore$/), expect.stringMatching(/One of .*07:00 is on box-2, which isn't answeringGive up its files…$/),
    ])
    fireEvent.click(its.getByRole('button', { name: 'Give up the files of Payments' }))
    expect((await screen.findByRole('dialog')).textContent).toMatch(/Its only backup, of .*07:00, is on box-2/)
  })

  it('says before an older backup is used that a newer one is out of reach @SC-2681', async () => {
    open({ status: 200, body: lost({ projects: [
      { id: 'p1', name: 'Storefront', backupAt: at(7), outOfReach: { at: at(8), on: 'box-3' }, restoring: false },
      { id: 'p2', name: 'Payments', backupAt: at(8), restoring: false },
    ] }) })
    const its = within(await panel())
    expect(its.getAllByRole('row')[1]!.textContent).toMatch(/07:00A newer one, of .*08:00, is on box-3, which isn't answeringRestore$/)
    fireEvent.click(its.getByRole('button', { name: 'Restore Payments' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.queryByText(/newer backup/)).toBeNull()
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(its.getByRole('button', { name: 'Restore Storefront' }))
    expect((await screen.findByRole('dialog')).textContent).toMatch(/from an older backup\?/)
    expect((await screen.findByRole('dialog')).textContent).toMatch(/after the backup that is used is lost.*It has a newer backup, of .*08:00, on box-3, which isn't answering\. The one of .*07:00 would be used, and more work lost/)
  })

  it('has those with a backup restored once confirmed, and shows how far it is', async () => {
    const requests = open({ status: 200, body: lost() }, {
      [`POST /hosts/${box2().fingerprint}/restore-projects`]: { status: 200, body: lost({ projects: lost().projects.map(p => ({ ...p, restoring: p.id !== 'p3' })) }) },
    })
    fireEvent.click(within(await panel()).getByRole('button', { name: 'Restore 2 projects' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/Work done after the last backup is lost/)).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: 'Restore 2 projects' }))
    await waitFor(() => expect(screen.getAllByText('Restoring…')).toHaveLength(2))
    expect(requests.find(r => r.method === 'POST')?.body).toEqual({ projects: ['p1', 'p2'] })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('has one restored on its own, and says why when that fails', async () => {
    const why = 'That machine is answering again.'
    const requests = open({ status: 200, body: lost() }, { [`POST /hosts/${box2().fingerprint}/restore-projects`]: { status: 409, body: { error: 'conflict', message: why } } })
    fireEvent.click(within(await panel()).getByRole('button', { name: 'Restore Payments' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restore 1 project' }))
    expect(await screen.findByText(why)).toBeTruthy()
    expect(requests.find(r => r.method === 'POST')?.body).toEqual({ projects: ['p2'] })
  })

  it('says that it is not known whether they were restored when no answer came', async () => {
    open({ status: 200, body: lost() }, { [`POST /hosts/${box2().fingerprint}/restore-projects`]: { status: 504, body: { error: 'no_answer', message: 'box-1 did not answer in time.' } } })
    fireEvent.click(within(await panel()).getByRole('button', { name: 'Restore Payments' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restore 1 project' }))
    expect(await screen.findByText('It is not known whether the projects were restored')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('is looked at once at a time, while a look is not answered', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    try {
      const requests = open({ status: 200, body: lost() })
      const answers = globalThis.fetch
      vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => (url.endsWith('/lost') ? (requests.push({ method: 'GET', path: url, headers: {}, body: undefined }), new Promise(() => {})) : answers(url, init))))
      await act(() => vi.advanceTimersByTimeAsync(60_000))
      expect(requests.filter(r => r.path.endsWith('/lost')).length).toBe(1)
    } finally { vi.useRealTimers() }
  })

  it('has the files of one that was never backed up given up, once yes is typed @SC-2681', async () => {
    const requests = open({ status: 200, body: lost() }, { [`POST /hosts/${box2().fingerprint}/give-up-project`]: { status: 200, body: lost({ projects: lost().projects.slice(0, 2) }) } })
    const its = within(await panel())
    expect(its.getAllByRole('button', { name: /^Give up the files/ })).toHaveLength(1)
    fireEvent.click(its.getByRole('button', { name: /^Give up the files/ }))
    const dialog = within(await screen.findByRole('dialog'))
    const press = () => fireEvent.click(dialog.getByRole('button', { name: 'Give up its files' }))
    press()
    expect(requests.some(r => r.method === 'POST')).toBe(false)
    fireEvent.change(dialog.getByLabelText('Type yes to go on'), { target: { value: 'yes' } })
    press()
    await waitFor(() => expect(its.queryByRole('button', { name: /^Give up the files/ })).toBeNull())
    expect(requests.find(r => r.method === 'POST')?.body).toEqual({ project: 'p3', confirm: 'yes' })
  })

  it('can be waited for instead', async () => {
    open({ status: 200, body: lost() })
    fireEvent.click(within(await panel()).getByRole('button', { name: 'Wait for box-2' }))
    expect(screen.queryByText('Storefront')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show its projects' }))
    expect(screen.getByText('Storefront')).toBeTruthy()
  })

  it('offers nothing where no machine has the space, and says why a project was not restored', async () => {
    open({ status: 200, body: lost({ to: null, projects: [{ id: 'p1', name: 'Storefront', backupAt: at(10), restoring: false, problem: 'the disk is full' }] }) })
    const its = within(await panel())
    expect(its.getByText(/None of the site's other machines has the space/)).toBeTruthy()
    expect(its.getByText('Not restored: the disk is full')).toBeTruthy()
    expect(its.queryByRole('button', { name: /^Restore/ })).toBeNull()
  })

  it('is not shown while the machine answers its site, or answers the Fleet Console', async () => {
    const requests = open({ status: 200, body: lost({ answers: true }) })
    await waitFor(() => expect(requests.some(r => r.path.endsWith('/lost'))).toBe(true))
    expect(screen.queryByRole('region', { name: 'box-2 is lost' })).toBeNull()
    cleanup()
    const others = open({ status: 200, body: lost() }, {}, true)
    await screen.findByRole('region', { name: 'Machines' })
    expect(others.some(r => r.path.endsWith('/lost'))).toBe(false)
  })
})

describe('the hourly backups of a site of several machines @SC-2614', () => {
  it('say the oldest of the last ones, the next, and that each is on another machine', () => {
    const words = hourlyWords(first(), [box2()], NOW)!
    expect(words).toMatchObject({ last: 'today 09:00 · all 2 machines', next: 'today 11:00', pill: null, problems: [], noKey: null })
    expect(keptElsewhere(first())).toBe(true)
    expect(exportWarning(first(), NOW)).toBeNull()
    expect(siteBackupWords(first(), NOW).pill.label).toBe('Copied every hour')
  })

  it('say which machine has none yet, and why one was not taken', () => {
    const words = hourlyWords(first({ machines: [{ machine: 'agenthix-1', at: at(10), keptOn: 'agenthix-2' }, { machine: 'agenthix-2', at: null, keptOn: null, problem: 'its files cannot be reached' }] }), [box2()], NOW)!
    expect(words.last).toBe('today 10:00 · 1 of 2 machines have none yet')
    expect(words.problems).toEqual(['The last one of box-2 did not complete: its files cannot be reached.'])
  })

  it('warn while nobody has the key to the first machine\'s own', () => {
    expect(hourlyWords(first({ keyMade: false }), [], NOW)!.noKey).toMatch(/^If box-1 is lost, nobody can open/)
    expect(keptElsewhere(first({ keyMade: false }))).toBe(false)
  })
})
