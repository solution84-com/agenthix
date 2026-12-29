import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetCsrfToken } from '../api/csrf'
import { AddMachinePage } from '../pages/add/AddMachinePage'
import { FleetView } from '../pages/dashboard/FleetView'
import { needsYou } from '../pages/dashboard/dashboardWords'
import { overviewOf } from '../pages/dashboard/overview'
import { describeHost, describeSite } from '../pages/dashboard/words'
import { leavingWords } from '../pages/site/MachineLeaving'
import { SitePage } from '../pages/site/SitePage'
import { menuSites } from '../shell/menu'
import { fakeServer } from './fakeServer'
import { figures, fleet, host } from './shellFixtures'

const NOW = new Date()
const GB = 1000 ** 3
const GIB = 1024 ** 3
const machine = (name: string, arch: string, kvm: boolean, over = {}, installs: Parameters<typeof figures>[0] = []) => {
  const f = figures(installs)
  return {
    ...f, machine: { ...f.machine, name, system: `Linux 6.12.1 (${arch})`, hardwareVirtualisation: kvm, ...over },
    resources: { cpuLoad: 1.2, cpus: 4, memory: { usedBytes: 9 * GIB, totalBytes: 24 * GIB }, disk: { freeBytes: 180 * GB, totalBytes: 500 * GB } },
  }
}
const first = host('box-1', { siteName: 'Home', figures: machine('box-1', 'x64', true, { takesMachines: true }, figures().installs) })
const FP = first.fingerprint
const box2 = host('box-2', { siteName: '', siteRegistered: false, memberOf: FP, membershipId: 'member-2', figures: machine('box-2', 'x64', false) })
const HOME = { siteName: 'Home', machineName: 'box-1' }
const unwell = { ...box2, figures: machine('box-2', 'x64', false, { problem: "This machine's address was 192.168.1.21, and is now 192.168.1.30." }) }
const other = host('lab-01')

beforeEach(() => { sessionStorage.setItem('csrfToken', 'tok') })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); forgetCsrfToken(); sessionStorage.clear(); window.history.replaceState(null, '', '/') })

const site = (members = [box2]) => ({ [`GET /hosts/${FP}`]: { status: 200, body: { host: first, members, first: null } } })
const kept = (body: object = { count: 0, names: [] }) => ({ [`GET /hosts/${box2.fingerprint}/projects-kept`]: { status: 200, body } })
const page2 = { ...kept(), [`GET /hosts/${box2.fingerprint}`]: { status: 200, body: { host: box2, members: [], first: { fingerprint: FP, siteName: 'Home' } } } }

describe('a site on several machines, across the Fleet Console @SC-2610', () => {
  it('is one site in the fleet and the menu, with its machines in its line', () => {
    render(<FleetView fleet={fleet([first, box2, other])} now={NOW} />)
    expect(screen.getAllByRole('article').map(a => a.getAttribute('aria-label'))).toEqual(['Home', 'lab-01'])
    expect(screen.getByText(/on box-1, box-2/)).toBeTruthy()
    expect(menuSites([first, box2, other], NOW).map(s => s.name)).toEqual(['Home', 'lab-01'])
    expect(overviewOf([first, box2, other], NOW).sites).toEqual({ total: 2, breakdown: '2 healthy' })
  })

  it('needs attention when any of its machines does, and says which', () => {
    expect(describeSite(first, [unwell], NOW)).toMatchObject({ label: 'Needs attention', sentence: expect.stringMatching(/^box-2: This machine's address was/) })
    expect(needsYou(fleet([first, unwell]), NOW).map(n => n.title)).toEqual(['box-2 — its machine needs attention'])
  })

  it('says when a machine could not be removed, and stays healthy while one leaves @SC-2612', () => {
    const stuck = { ...box2, couldNotLeave: "None of the Site's other machines has the space." }
    expect(describeSite(first, [stuck], NOW)).toMatchObject({ label: 'Needs attention', sentence: expect.stringMatching(/^box-2: It wasn't removed\. None of/) })
    expect(needsYou(fleet([first, stuck]), NOW).map(n => n.title)).toEqual(['box-2 — could not be removed'])
    const going = { ...box2, leaving: { projects: 1, runs: 0 } }
    expect(describeHost(going, NOW).label).toBe('Leaving')
    expect(describeSite(first, [going], NOW).label).toBe('Healthy')
  })

  it('keeps a machine in sight whose first machine is gone', () => {
    expect(menuSites([box2], NOW).map(s => s.name)).toEqual(['box-2'])
  })
})

describe("a site's page, with its machines", () => {
  it('has a row for each: its health, what it has left, and whether it can run Computers @SC-2610', async () => {
    fakeServer(site())
    render(<SitePage fingerprint={FP} />)
    const rows = within(await screen.findByRole('region', { name: 'Machines' })).getAllByRole('row').slice(1).map(r => r.textContent)
    expect(rows).toEqual([
      'box-1Linux · x86-64HealthyCPU 30% · memory 9 of 24 GB · disk 180 GB freeYes',
      'box-2Linux · x86-64HealthyCPU 30% · memory 9 of 24 GB · disk 180 GB freeNo: no hardware virtualisation',
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Add a machine to this site…' }))
    expect(window.location.pathname).toBe(`/sites/${FP}/add-machine`)
  })

  it('says why none of its machines can run Computers, and what would @SC-2610', async () => {
    const said = async (over: object, members: (typeof box2)[]) => {
      cleanup()
      fakeServer({ [`GET /hosts/${FP}`]: { status: 200, body: { host: { ...first, figures: machine('box-1', 'arm64', false, over, figures().installs) }, members, first: null } } })
      render(<SitePage fingerprint={FP} />)
      return (await screen.findByRole('region', { name: 'Machines' })).textContent
    }
    expect(await said({ takesMachines: true }, [])).toContain("This machine can't run Computers. It has no hardware virtualisation")
    expect(await said({ takesMachines: true }, [box2])).toContain("These machines can't run Computers. They have")
    expect(await said({ takesMachines: true }, [{ ...box2, figures: machine('box-2', 'x64', true) }])).not.toContain("can't run Computers")
    const mac = await said({ dockersOwn: true, hardwareVirtualisation: undefined }, [])
    expect(mac).toContain('No: this is a Mac')
    expect(mac).toContain("This Mac can't run Computers. Computers need a Linux machine")
    expect(mac).not.toContain('stays on one machine')
    expect(screen.getByRole('link', { name: 'add a Linux machine as a site of its own' }).getAttribute('href')).toBe('/fleet/add')
  })

  it('switches Computers off for a machine that can run them, and says when that failed @SC-2610', async () => {
    let off: string[] = []
    let fails = false
    const home = () => ({ ...first, figures: { ...first.figures!, machine: { ...first.figures!.machine, computers: { node: 'agenthix-1', off } } } })
    const requests = fakeServer({
      [`GET /hosts/${FP}`]: () => ({ status: 200, body: { host: home(), members: [{ ...box2, node: 'agenthix-2' }], first: null } }),
      [`POST /hosts/${FP}/computers`]: () => {
        if (fails) return { status: 504, body: { error: 'no_answer', message: 'box-1 did not answer in time.' } }
        off = ['agenthix-1']
        return { status: 200, body: { node: 'agenthix-1', on: false } }
      },
    })
    render(<SitePage fingerprint={FP} />)
    // The other machine can't run them, so it has nothing to switch.
    const toggle = await screen.findByRole('switch', { name: 'Computers on box-1' })
    expect(screen.getAllByRole('switch')).toHaveLength(1)
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(toggle)
    await waitFor(() => expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false'))
    expect(requests.find(r => r.path === `/hosts/${FP}/computers`)).toMatchObject({ body: { node: 'agenthix-1', on: false } })
    await waitFor(() => expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(false))
    fails = true
    fireEvent.click(screen.getByRole('switch'))
    expect(await screen.findByText('It is not known whether Computers are on for box-1')).toBeTruthy()
    expect(screen.getByText('box-1 did not answer in time. Try again to be sure.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.getByRole('switch', { hidden: true }).getAttribute('aria-checked')).toBe('false')
  })

  it.each([[[], 'false'], [['agenthix-1'], 'true']])('keeps Computers off a machine that is itself a virtual machine until they are switched on (%j), and says why @SC-2610', async (on, checked) => {
    const machineOf = first.figures!.machine
    const home = { ...first, figures: { ...first.figures!, machine: { ...machineOf, virtualMachine: true as const, computers: { node: 'agenthix-1', off: [], on } } } }
    fakeServer({ [`GET /hosts/${FP}`]: { status: 200, body: { host: home, members: [], first: null } } })
    render(<SitePage fingerprint={FP} />)
    expect((await screen.findByRole('switch', { name: 'Computers on box-1' })).getAttribute('aria-checked')).toBe(checked)
    expect(screen.getByText('Slow here: this machine is itself a virtual machine.')).toBeTruthy()
  })

  it('offers no other machine to a site that runs in Docker, and says why @SC-2611', async () => {
    fakeServer({ [`GET /hosts/${other.fingerprint}`]: { status: 200, body: { host: other } } })
    render(<SitePage fingerprint={other.fingerprint} />)
    expect(await screen.findByText(/This site stays on one machine/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Add a machine/ })).toBeNull()
  })

  it("on a further machine's page, says whose it is, and removes it once confirmed @SC-2612", async () => {
    const requests = fakeServer({ ...page2, [`POST /hosts/${box2.fingerprint}/leave-site`]: { status: 200, body: { left: true } } })
    render(<SitePage fingerprint={box2.fingerprint} />)
    expect((await screen.findByRole('link', { name: 'Home' })).getAttribute('href')).toBe(`/sites/${FP}`)
    expect(screen.getAllByRole('button').map(b => b.textContent)).toEqual(['Notify…', 'Remove from the site…'])
    fireEvent.click(screen.getByRole('button', { name: 'Remove from the site…' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove box-2' }))
    await waitFor(() => expect(window.location.pathname).toBe(`/sites/${FP}`))
    expect(requests.some(r => r.path === `/hosts/${box2.fingerprint}/leave-site`)).toBe(true)
  })

  it("says on a further machine's page what it is home to, and nothing while that is not known @SC-2612", async () => {
    fakeServer({ ...page2, ...kept({ count: 2, names: ['Shopfront', 'Website'], computers: [{ project: 'Shopfront', person: 'Ana' }] }) })
    render(<SitePage fingerprint={box2.fingerprint} />)
    expect(await screen.findByText(/It is home to 2 projects, and runs 1 Computer\./)).toBeTruthy()
    cleanup()
    fakeServer({ ...page2, [`GET /hosts/${box2.fingerprint}/projects-kept`]: { status: 409, body: { error: 'conflict', message: 'no' } } })
    render(<SitePage fingerprint={box2.fingerprint} />)
    expect(await screen.findByRole('link', { name: 'Home' })).toBeTruthy()
    expect(screen.queryByText(/It is home to/)).toBeNull()
  })

  it('names each older copy on a machine, where it is and where the project is in use @SC-2681', async () => {
    const older = [{ name: 'Shop', on: 'box-1', lastChanged: new Date(2026, 11, 24, 14, 40).toISOString(), folder: '/srv/data-homes/agenthix-2/older-copies/p1-1' }, { name: null, on: null, lastChanged: null, folder: '/srv/x' }]
    fakeServer({ ...page2, ...kept({ count: 0, names: [], older }) })
    render(<SitePage fingerprint={box2.fingerprint} />)
    const its = within(await screen.findByRole('region', { name: 'Older copies on box-2' }))
    expect(its.getByText('box-2 keeps an older copy of 2 projects.')).toBeTruthy()
    expect(its.getAllByRole('listitem').map(r => r.textContent)).toEqual([
      expect.stringMatching(/^ShopIn use: box-1Older copy here, last changed .*14:40: \/srv\/data-homes\/agenthix-2\/older-copies\/p1-1$/),
      "A project HQ did not nameIn use: another of the site's machinesOlder copy here: /srv/x",
    ])
  })

  it('counts the runs across its machines, and says a large disk in terabytes @SC-2610', async () => {
    const big = { ...box2, figures: { ...box2.figures!, resources: { ...box2.figures!.resources, disk: { freeBytes: 1200 * GB, totalBytes: 2000 * GB } } } }
    fakeServer({ [`GET /hosts/${FP}`]: { status: 200, body: { host: { ...first, agents: { running: 3, maxAtOnce: 12, reportedAt: NOW.toISOString() } }, members: [big], first: null } } })
    render(<SitePage fingerprint={FP} />)
    expect(await screen.findByText('3 of 12 at once, across 2 machines')).toBeTruthy()
    expect(screen.getByText(/disk 1\.2 TB free/)).toBeTruthy()
  })

  it("says what is wrong with a machine on its own page @SC-2612", async () => {
    fakeServer({ [`GET /hosts/${box2.fingerprint}`]: { status: 200, body: { host: unwell, members: [], first: { fingerprint: FP, siteName: 'Home' } } } })
    render(<SitePage fingerprint={box2.fingerprint} />)
    const health = await screen.findByRole('region', { name: 'Health' })
    expect(within(health).getByText(/is now 192\.168\.1\.30/)).toBeTruthy()
    expect(within(health).queryByText('Fine')).toBeNull()
  })

  it('names the projects that move first, and says how far it is while it leaves @SC-2612', async () => {
    let host = box2 as object
    fakeServer({
      ...kept({ count: 3, names: ['Shopfront', 'Website'] }),
      [`GET /hosts/${box2.fingerprint}`]: () => ({ status: 200, body: { host, members: [], first: { fingerprint: FP, siteName: 'Home' } } }),
      [`POST /hosts/${box2.fingerprint}/leave-site`]: () => {
        host = { ...box2, leaving: { projects: 3, runs: 1 } }
        return { status: 200, body: { leaving: { projects: 3, runs: 1 } } }
      },
      [`POST /hosts/${box2.fingerprint}/stay-in-site`]: () => { host = box2; return { status: 200, body: { stays: true } } },
    })
    render(<SitePage fingerprint={box2.fingerprint} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from the site…' }))
    expect(await screen.findByText(/^3 projects move/)).toBeTruthy()
    expect(within(screen.getByRole('dialog')).getAllByRole('listitem').map(l => l.textContent)).toEqual(['Shopfront', 'Website', 'and 1 more'])
    fireEvent.click(screen.getByRole('button', { name: 'Remove box-2' }))
    expect(await screen.findByText('It is leaving Home. 3 projects still to move to its other machines.')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Keep it in the site' }))
    expect(await screen.findByRole('button', { name: 'Remove from the site…' })).toBeTruthy()
  })

  it('says where each project goes, and is not removed when they have no room @SC-2612', async () => {
    fakeServer({ ...page2, ...kept({ count: 2, names: ['Shop'], fits: true, projects: [{ name: 'Shop', bytes: 12 * GB, to: 'box-1' }, { name: null, bytes: 10, to: 'box-3' }] }) })
    render(<SitePage fingerprint={box2.fingerprint} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from the site…' }))
    expect(await screen.findByText('Shop, 12 GB, moves to box-1')).toBeTruthy()
    expect(screen.getByText(/If this leaves the site with one machine, any copies of projects' files on it stay, with the site's encrypted backups, until you uninstall Agenthix there\.$/)).toBeTruthy()
    expect(screen.getByText('One that HQ did not name, 1 MB, moves to box-3')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Remove box-2' }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByText(/^Each project is locked while it moves, one after the other\. Agents at work get ten minutes to finish, then they are stopped\..*Tasks start again by themselves, and in a conversation people ask again\.$/)).toBeTruthy()
    cleanup()
    const others = [{ name: 'box-1', freeBytes: 6 * GB }, { name: 'box-3', freeBytes: 9 * GB }, { name: 'box-4', freeBytes: null }]
    fakeServer({ ...page2, ...kept({ count: 1, names: ['Shop'], fits: false, projects: [{ name: 'Shop', bytes: 12 * GB, to: null }], others }) })
    render(<SitePage fingerprint={box2.fingerprint} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from the site…' }))
    const refused = within(await screen.findByRole('dialog', { name: "box-2 can't be removed yet" }))
    expect(refused.getByText(/They need 12 GB for their files, and up to as much again for their backups/)).toBeTruthy()
    expect(refused.getByText(/^box-1 has 6 GB free and box-3 has 9 GB free\./)).toBeTruthy()
    expect(refused.getByText(/Nothing was locked or moved/)).toBeTruthy()
    expect(refused.getAllByRole('button').map(b => b.textContent)).toEqual(['Close'])
  })

  it('says what it waits for while it leaves @SC-2612', () => {
    const says = (leaving: object) => leavingWords({ leaving: { projects: 0, runs: 0, ...leaving } }, HOME, NOW)
    expect(says({ projects: 2, moving: { project: 'Shop', waitsFor: 'workflow' } })).toBe('It is leaving Home. 2 projects still to move to its other machines. Shop waits until a workflow on it ends.')
    expect(says({ projects: 1, moving: { project: 'Shop' } })).toMatch(/Shop is moving now\.$/)
    expect(says({ projects: 1, moving: { project: null, waitsFor: 'preview' } })).toMatch(/The next one waits until its live preview is stopped\.$/)
    expect(says({ oldCopies: 1 })).toBe('It is leaving Home. Its projects have moved. An old copy is still being removed from it.')
    expect(says({ backingUp: true })).toBe('It is leaving Home. Nothing is left on it. Home is backed up before it goes.')
  })

  it('can not be removed before what is on it was read @SC-2674', async () => {
    fakeServer({
      [`GET /hosts/${box2.fingerprint}`]: () => ({ status: 200, body: { host: box2, members: [], first: { fingerprint: FP, siteName: 'Home' } } }),
      [`GET /hosts/${box2.fingerprint}/projects-kept`]: () => ({ status: 403, body: { error: 'No.' } }),
    })
    render(<SitePage fingerprint={box2.fingerprint} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from the site…' }))
    expect((screen.getByRole('button', { name: 'Remove box-2' }) as HTMLButtonElement).disabled).toBe(true)
    await waitFor(() => expect(screen.queryByText('Reading what is on it…')).toBeNull())
    expect((screen.getByRole('button', { name: 'Remove box-2' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('names the Computers on it, and offers to lose their work only once it could not be saved @SC-2674', async () => {
    let host = box2 as object
    const c1 = { id: 'c1', project: 'Shopfront', person: 'Ana', why: 'app: the push was refused', silent: false }
    const requests = fakeServer({
      ...kept({ count: 0, names: [], computers: [{ project: 'Shopfront', person: 'Ana' }, { project: null, person: null }] }),
      [`GET /hosts/${box2.fingerprint}`]: () => ({ status: 200, body: { host, members: [], first: { fingerprint: FP, siteName: 'Home' } } }),
      [`POST /hosts/${box2.fingerprint}/leave-site`]: () => {
        const again = 'unsaved' in host
        host = again ? { ...box2, leaving: { projects: 0, runs: 0, computers: 1 } } : { ...box2, couldNotLeave: "A Computer on it couldn't save its work.", unsaved: [c1] }
        return { status: 200, body: again ? { leaving: {} } : { stays: true } }
      },
    })
    render(<SitePage fingerprint={box2.fingerprint} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from the site…' }))
    expect(await screen.findByText('2 Computers are on it:')).toBeTruthy()
    expect(within(screen.getByRole('dialog')).getAllByRole('listitem').map(l => l.textContent)).toEqual(['Shopfront, for Ana', 'One that HQ did not name'])
    expect(screen.getByText(/pushed to their projects first\. Anything else on them is lost\./)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Remove it anyway…' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remove box-2' }))
    expect(await screen.findByText("It wasn't removed from Home. A Computer on it couldn't save its work.")).toBeTruthy()
    expect(screen.getByRole('listitem').textContent).toBe('Shopfront, for Ana: app: the push was refused')
    fireEvent.click(screen.getByRole('button', { name: 'Remove it anyway…' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove box-2 and lose the work' }))
    expect(await screen.findByText('It is leaving Home. A Computer on it saves its work before it goes.')).toBeTruthy()
    expect(requests.filter(r => r.path.endsWith('/leave-site')).map(r => r.body)).toEqual([{ membershipId: 'member-2' }, { membershipId: 'member-2', loseComputers: [{ id: 'c1', silent: false }] }])
  })

  it('does not say that it was not removed when no answer came, and still says so once the page shows it leaving @SC-2674', async () => {
    let host: object = { ...box2, couldNotLeave: "A Computer on it couldn't save its work.", unsaved: [{ id: 'c1', project: 'Shopfront', person: 'Ana', why: 'app: the push was refused', silent: false }] }
    fakeServer({
      ...kept({ count: 0, names: [] }),
      [`GET /hosts/${box2.fingerprint}`]: () => ({ status: 200, body: { host, members: [], first: { fingerprint: FP, siteName: 'Home' } } }),
      [`POST /hosts/${box2.fingerprint}/leave-site`]: () => {
        host = { ...box2, leaving: { projects: 0, runs: 0, computers: 1 } }
        return { status: 504, body: { error: 'no_answer', message: 'box-1 did not answer in time.' } }
      },
    })
    render(<SitePage fingerprint={box2.fingerprint} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove it anyway…' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove box-2 and lose the work' }))
    expect(await screen.findByText('It is leaving Home. A Computer on it saves its work before it goes.')).toBeTruthy()
    expect(screen.getByText('It is not known whether box-2 was removed')).toBeTruthy()
    expect(screen.getByText(/^box-1 did not answer in time\. The removal may still finish by itself\. If it does, the work you chose to lose is lost/)).toBeTruthy()
    expect(screen.queryByText('box-2 was not removed')).toBeNull()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('promises no save for a machine that may have been turned off @SC-2674', async () => {
    const host = { ...box2, online: true, couldNotLeave: "A Computer on it couldn't save its work.", unsaved: [{ id: 'c1', project: 'Shopfront', person: 'Ana', why: "The machine isn't answering.", silent: true }] }
    fakeServer({ ...kept({ count: 0, names: [] }), [`GET /hosts/${box2.fingerprint}`]: () => ({ status: 200, body: { host, members: [], first: { fingerprint: FP, siteName: 'Home' } } }) })
    render(<SitePage fingerprint={box2.fingerprint} />)
    expect(await screen.findByText(/If it was turned off or restarted, the work is lost already\./)).toBeTruthy()
  })

  it('stays, with the reason, when it could not be emptied @SC-2612', async () => {
    const why = "None of the Site's other machines has the space."
    fakeServer({ ...page2, [`POST /hosts/${box2.fingerprint}/leave-site`]: { status: 409, body: { error: 'conflict', message: why } } })
    render(<SitePage fingerprint={box2.fingerprint} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from the site…' }))
    expect(await screen.findByText('No project needs to move.')).toBeTruthy()
    // Also then: an earlier try may have moved them, and what they left stays.
    expect(screen.getByText(/any copies of projects' files on it stay/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remove box-2' }))
    expect(await screen.findByText(why)).toBeTruthy()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByText('box-2 was not removed')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    expect(leavingWords({ couldNotLeave: why }, HOME, NOW)).toBe(`It wasn't removed from Home. ${why}`)
    expect(leavingWords({ leaving: { projects: 0, runs: 0, answered: false } }, HOME, NOW)).toBe('It is to leave Home, which has not said yet how far it is.')
    expect(leavingWords({ leaving: { projects: 0, runs: 1 } }, HOME, NOW)).toMatch(/Waiting for 1 run on it/)
  })
})

describe('a removal that the site does not answer @SC-2616 @SC-2612', () => {
  const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString()
  const left = { projects: 1, runs: 0, answered: true }

  it('is said to be not known after two minutes, and that it is asked again by itself', () => {
    expect(leavingWords({ leaving: { ...left, heardAt: ago(1) } }, HOME, NOW)).toMatch(/^It is leaving Home\. 1 project/)
    const words = leavingWords({ leaving: { ...left, heardAt: ago(3) } }, HOME, NOW)
    expect(words).toMatch(/^How far it is with leaving Home is not known\. Home has not answered since .+\. It is asked again by itself\. If that goes on, check that box-1 is running and connected to HQ\.$/)
    expect(leavingWords({ leaving: { ...left, heardAt: ago(0), problem: 'It went wrong.' } }, HOME, NOW)).toBe('How far it is with leaving Home is not known. The last time, it said: It went wrong. It is asked again by itself.')
    expect(leavingWords({ leaving: { ...left, neverJoined: true, heardAt: ago(0) } }, HOME, NOW)).toBe('It did not finish joining Home, and is taken out again.')
  })

  it('is not said to be unanswered when the site answered that something went wrong', () => {
    const words = leavingWords({ leaving: { ...left, heardAt: ago(30), problem: 'It went wrong.' } }, HOME, NOW)
    expect(words).toBe('How far it is with leaving Home is not known. The last time, it said: It went wrong. It is asked again by itself.')
  })

  it('has cleared nothing yet while the machine that is out still has what the site put on it', () => {
    const out = { ...box2, memberOf: null, siteRegistered: false, leftBehind: { problem: 'A Computer still runs on box-2.' } }
    expect(describeHost(out, NOW)).toMatchObject({ label: 'Not cleared', sentence: expect.stringMatching(/^It is out of its site, .* It said: A Computer still runs on box-2\. It is asked again/) })
    expect(needsYou(fleet([first, out]), NOW).map(n => n.title)).toEqual(['box-2 — still has what its last site put on it'])
    expect(needsYou(fleet([first, { ...out, leftBehind: { problem: null } }]), NOW)).toEqual([])
  })

  it('needs attention after ten minutes, on the Dashboard and on its site', () => {
    const at = (minutes: number) => ({ ...box2, leaving: { ...left, heardAt: ago(minutes) } })
    expect(describeHost(at(9), NOW).label).toBe('Leaving')
    expect(needsYou(fleet([first, at(11)]), NOW).map(n => n.title)).toEqual(['box-2 — not known whether it left its site'])
    expect(describeSite(first, [at(11)], NOW).label).toBe('Needs attention')
    const stays = { ...box2, staying: { heardAt: ago(11) } }
    expect(needsYou(fleet([first, stays]), NOW).map(n => n.title)).toEqual(['box-2 — not confirmed as staying in its site'])
  })

  const pageOf = (host: () => object, more: object) => fakeServer({
    ...kept(), [`GET /hosts/${box2.fingerprint}`]: () => ({ status: 200, body: { host: host(), members: [], first: { fingerprint: FP, ...HOME } } }), ...more,
  })

  it('says that it is to stay until the site has confirmed it, and offers to remove it still', async () => {
    let host: object = { ...box2, leaving: left }
    pageOf(() => host, { [`POST /hosts/${box2.fingerprint}/stay-in-site`]: () => { host = { ...box2, staying: { heardAt: new Date().toISOString() } }; return { status: 200, body: { staying: true } } } })
    render(<SitePage fingerprint={box2.fingerprint} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Keep it in the site' }))
    expect(await screen.findByText('It is to stay in Home, which has not confirmed that yet. It is asked again by itself.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Keep it in the site' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Remove from the site…' })).toBeTruthy()
  })

  it('says that the machine is out, when it went before it could be kept', async () => {
    let host: object = { ...box2, leaving: left }
    pageOf(() => host, { [`POST /hosts/${box2.fingerprint}/stay-in-site`]: () => { host = { ...box2, memberOf: null, membershipId: null }; return { status: 200, body: { out: true, left: true } } } })
    render(<SitePage fingerprint={box2.fingerprint} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Keep it in the site' }))
    expect(await screen.findByText('box-2 is out of Home already')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})

describe('Add a machine to a site @SC-2611', () => {
  const view = (over = {}) => ({
    joinId: 'j1', state: 'waiting', expiresAt: new Date(Date.now() + 3_600_000).toISOString(), machine: null, replaces: null, hqClaim: null, siteName: 'Home', problem: null, ...over,
  })
  const opens = { ...site([]), 'GET /session': { status: 200, body: { user: { id: 'u1', name: 'Sam' }, hq: { organisationName: 'Acme', address: 'https://hq.acme.example' } } }, 'POST /joins': { status: 201, body: { ...view(), code: 'K7QM-4XPD-93TB' } } }
  const start = async () => {
    render(<AddMachinePage fingerprint={FP} pollMs={5} />)
    expect(await screen.findByRole('heading', { name: 'Add a machine to Home', level: 1 })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  }

  it('says what the machine needs, and asks for a code for this site', async () => {
    const requests = fakeServer({ ...opens, 'GET /session': { status: 200, body: { user: { id: 'u1', name: 'Sam' }, hq: null } }, 'GET /joins/j1': { status: 200, body: view() } })
    await start()
    expect((await screen.findByLabelText('One-time code')).textContent).toBe('K7QM-4XPD-93TB')
    expect(screen.getByText(/kernel 6\.12 or later/)).toBeTruthy()
    // HQ's address was not read, so there is no whole command to copy.
    expect(screen.getByText(/<hq address>/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy the command' })).toHaveProperty('disabled', true)
    expect(requests.find(r => r.path === '/joins' && r.method === 'POST')?.body).toEqual({ addTo: FP, notify: true })
  })

  it('says why a machine was not added, and tries again', async () => {
    const box = { name: 'box-3', fingerprint: 'f'.repeat(64), fingerprintShort: '8F3A' }
    const requests = fakeServer({
      ...opens, 'GET /joins/j1': { status: 200, body: view({ state: 'failed', machine: box, problem: 'This machine runs Linux 6.8.' }) },
      'POST /joins/j1/confirm': { status: 200, body: view({ state: 'installing', machine: box }) },
    })
    await start()
    expect(await screen.findByText('This machine runs Linux 6.8.')).toBeTruthy()
    expect(screen.getByText('The machine was not added')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(requests.some(r => r.path === '/joins/j1/confirm')).toBe(true))
  })
})
