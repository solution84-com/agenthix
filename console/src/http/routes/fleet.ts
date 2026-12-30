import { Router, type Request, type Response } from 'express'
import { formatFingerprint, isClusterNode, isComputerId, isMembershipId, parseProjectIds, parseSiteName, SITE_NAME_RULE, type HostActor, type SiteLoad } from '@agenthix/core'
import { disconnectHost } from '../../hosts/disconnect'
import { beingLetIn, membersOf } from '../../join/siteMachines'
import { NameTaken, renameSite } from '../../join/renameSite'
import { giveUpProject, lostProjects, machineOfNode, restoreProjects, type Lost } from '../../join/lostMachine'
import { keepMachine, removeMachine, whatIsOn } from '../../join/removeMachine'
import { setComputers } from '../../join/siteComputers'
import { listedAs, notifiesIfSilent, type PinnedHost } from '../../state/hosts'
import type { Leaving, MayLose } from '../../state/removal'
import { sessionOf } from '../guards'
import type { ConsoleContext } from '../app'
import { notDone } from '../notDone'

export function actorOf(res: Response): HostActor & { kind: 'fleetAdmin' } {
  const { user } = sessionOf(res)
  return { kind: 'fleetAdmin', userId: user.id, name: user.name }
}

const mayLoseIn = (v: unknown): MayLose[] => (Array.isArray(v) ? v : []).flatMap((c: { id?: unknown; silent?: unknown } | null) =>
  isComputerId(c?.id) && typeof c.silent === 'boolean' ? [{ id: c.id, silent: c.silent }] : [])

/** `heardAt`: when its site last said how far it is, or when it was asked to leave. */
const leavingView = ({ projects, runs, computers, since, answeredAt, problem, hqAway, neverJoined, moving, its, oldCopies, backingUp }: Leaving) => ({
  projects, runs, computers, answered: !!answeredAt, heardAt: answeredAt ?? since, problem: problem ?? null, hqAway: hqAway === true, neverJoined: neverJoined === true,
  moving: moving ?? null, its: its ?? [], oldCopies: oldCopies ?? 0, backingUp: backingUp === true,
})

/** What locks the site a machine is the first one of, for the pages of its other machines. */
const lockOf = (ctx: ConsoleContext, fingerprint: string) => {
  const { online, figures } = ctx.presence.of(fingerprint)
  return (online && figures?.lock) || null
}

export function fleetRoutes(ctx: ConsoleContext): Router {
  const r = Router()

  const moveOf = (fingerprint: string) => {
    const m = ctx.moves.of(fingerprint)
    if (!m) return null
    return { moveId: m.moveId, role: m.from === fingerprint ? 'sending' : 'receiving', siteName: m.siteName, state: m.state, at: m.at }
  }

  const endedMoveOf = (fingerprint: string) => {
    const m = ctx.moves.endedTo(fingerprint)
    return m ? { moveId: m.moveId, siteName: m.siteName, state: m.state } : null
  }

  /**
   * The runs of the site a machine carries, as hq last heard them: hq's default site on the machine this Fleet Console
   * knows carries hq, any other by the id hq gave it when it was registered.
   */
  const agentsOf = (h: PinnedHost, loads: SiteLoad[] | null) => {
    const load = loads?.find(l => (h.hqMachine === true && l.isDefault) || (h.executionSiteId !== null && l.executionSiteId === h.executionSiteId))
    return load ? { running: load.running, maxAtOnce: load.maxAtOnce, reportedAt: load.reportedAt, copiesBytes: load.copiesBytes ?? null } : null
  }

  const hostView = (h: PinnedHost, loads: SiteLoad[] | null) => {
    const p = ctx.presence.of(h.fingerprint)
    const member = beingLetIn.has(h.fingerprint) ? undefined : h.memberOf
    return {
      fingerprint: h.fingerprint,
      fingerprintShort: formatFingerprint(h.fingerprint),
      hostId: h.hostId,
      machineName: h.machineName,
      siteName: h.siteName,
      hqMachine: h.hqMachine === true,
      siteRegistered: h.executionSiteId !== null,
      // One of a site's further machines: the fingerprint of the site's first one.
      memberOf: member?.first ?? null,
      membershipId: member?.id ?? null,
      // It is being let into a site, so it is free for nothing else.
      joining: beingLetIn.has(h.fingerprint),
      node: member?.node ?? null,
      // Its projects are moving off it, and then it leaves its site; or why it did not when it was asked to.
      leaving: member && h.leaving ? leavingView(h.leaving) : null,
      // It is to stay after all, which its site has not confirmed yet.
      staying: h.staying ? { heardAt: h.staying.since, problem: h.staying.problem ?? null } : null,
      couldNotLeave: h.couldNotLeave ?? null,
      unsaved: h.unsaved ?? [],
      // It is out of its site, but what that put on it is still there, and why.
      leftBehind: !h.memberOf && h.leftBehind ? { problem: h.leftBehind.problem ?? null } : null,
      connectedAt: h.connectedAt,
      online: p.online,
      since: p.since,
      // Disconnected on the machine itself: not switched off, and waiting to be removed (spec §6).
      leftByItself: p.leftAt !== null,
      leftAt: p.leftAt,
      // Whether the fleet admins are told when it stops answering; always for hq's machine (hosts/silence.ts).
      notifyIfSilent: notifiesIfSilent(h),
      // It said it stops on purpose, and has not answered since.
      stoppedAt: ctx.silence.stoppedAt(h.fingerprint),
      figures: p.figures,
      figuresAt: p.figuresAt,
      agents: agentsOf(h, loads),
      scheduled: p.scheduled,
      // *Waiting to receive office*, or the site on it moving away (move/moves.ts).
      move: moveOf(h.fingerprint),
      // The last move to it ended without happening: it carries no site, and can take the next move.
      endedMove: endedMoveOf(h.fingerprint),
    }
  }

  r.get('/fleet', async (_req, res) => {
    // Figures missing or old are asked for now and shown at the next read; the answer is not waited for.
    ctx.figures.refreshStale(actorOf(res))
    const [hq, loads, hqRelay] = await Promise.all([ctx.hqFacts.hq(), ctx.hqFacts.siteLoads(), ctx.hqFacts.hqRelay()])
    res.json({
      console: {
        machineName: ctx.machineName,
        version: ctx.version,
        fingerprintShort: formatFingerprint(ctx.consoleFingerprint),
        hq: ctx.link.state,
      },
      // The organisation's name and HQ's address, for the words on the screen; null when hq has not said.
      hq,
      // hq's own relay, as it last reported; null when hq has none or does not say.
      hqRelay,
      hosts: ctx.hosts.list().map(h => hostView(h, loads)),
      // Disconnected here, and listed until a fleet admin removes them from the list (spec §6).
      disconnected: ctx.hosts.disconnected.list(),
    })
  })

  r.get('/hosts/:fingerprint', async (req, res) => {
    const host = ctx.hosts.byFingerprint(req.params.fingerprint)
    if (!host) {
      res.status(404).json({ error: 'not_found', message: 'That machine is not connected to this Fleet Console.' })
      return
    }
    const loads = await ctx.hqFacts.siteLoads()
    // The machines that joined its site, for the site's page; and the first one, for the page of one that joined.
    const first = host.memberOf ? ctx.hosts.byFingerprint(host.memberOf.first) : null
    res.json({
      host: hostView(host, loads),
      members: membersOf(ctx.hosts, host.fingerprint).map(h => hostView(h, loads)),
      first: first ? { fingerprint: first.fingerprint, siteName: first.siteName || first.machineName, machineName: first.machineName, lock: lockOf(ctx, first.fingerprint) } : null,
    })
  })

  const ofMember = (work: (of: { fingerprint: string; by: ReturnType<typeof actorOf> }, body: unknown) => Promise<object>, failed: string) => async (req: Request<{ fingerprint: string }>, res: Response) => {
    if (!ctx.hosts.byFingerprint(req.params.fingerprint)?.memberOf) {
      res.status(404).json({ error: 'not_found', message: "That machine is not one of a site's further machines." })
      return
    }
    try {
      res.json(await work({ fingerprint: req.params.fingerprint, by: actorOf(res) }, req.body))
    } catch (err) {
      notDone(res, err, failed)
    }
  }

  /** A press about a machine that is out by now is answered so, never as a failure. One on a page from before it joined again is refused. */
  const ofOneThatMayBeOut = (work: Parameters<typeof ofMember>[0], failed: string) => async (req: Request<{ fingerprint: string }>, res: Response) => {
    const host = ctx.hosts.byFingerprint(req.params.fingerprint)
    const named = (req.body as { membershipId?: unknown } | undefined)?.membershipId
    if (host?.memberOf && typeof named === 'string' && named !== host.memberOf.id) {
      res.status(409).json({ error: 'conflict', message: `${host.machineName} has joined its site again since this page was read. Nothing was changed. Look at what is on it now, then choose again.` })
    } else if (host && !host.memberOf && !host.executionSiteId && !host.hqMachine) res.json({ out: true, left: !host.leftBehind })
    else await ofMember(work, failed)(req, res)
  }

  /** *Remove a machine* from its site: it stays in the fleet, with nothing on it, until it is disconnected. */
  r.post('/hosts/:fingerprint/leave-site', ofOneThatMayBeOut((of, body) => removeMachine(ctx, { ...of, loseComputers: mayLoseIn((body as { loseComputers?: unknown } | undefined)?.loseComputers) }), 'The machine could not be removed from its site.'))
  r.post('/hosts/:fingerprint/stay-in-site', ofOneThatMayBeOut(of => keepMachine(ctx, of), 'The machine is still leaving its site.'))

  /** The free space of a site's other machines, as each last said; null for one that hasn't. */
  const othersOf = (first: string, but: string) => [ctx.hosts.byFingerprint(first), ...membersOf(ctx.hosts, first)].flatMap(h => (
    h && h.fingerprint !== but ? [{ name: h.machineName, freeBytes: ctx.presence.of(h.fingerprint).figures?.resources.disk.freeBytes ?? null }] : []))

  /** The projects that move first, and the Computers that are released. What hq doesn't name is still counted. */
  r.get('/hosts/:fingerprint/projects-kept', ofMember(async (of) => {
    const { projects: ids, computers, plan, older = [] } = await whatIsOn(ctx, of)
    const about = computers.length ? await ctx.link.call('computers.about', { byUserId: of.by.userId, computerIds: computers }).then(a => a.computers, () => []) : []
    const asked = [...new Set([...ids, ...older.map(c => c.project)])]
    const named = asked.length ? await ctx.link.call('project.names', { byUserId: of.by.userId, projectIds: asked }).then(a => a.projects, () => []) : []
    const first = ctx.hosts.byFingerprint(of.fingerprint)?.memberOf?.first
    return {
      count: ids.length, names: named.filter(p => ids.includes(p.id)).map(p => p.name),
      // Where each goes. Absent when the site did not say, which keeps nobody from asking.
      ...(plan && first ? { fits: plan.fits, projects: plan.projects.map(p => ({ name: named.find(n => n.id === p.id)?.name ?? null, bytes: p.bytes, to: p.to && machineOfNode(ctx, first, p.to) })) } : {}),
      ...(plan && !plan.fits && first ? { others: othersOf(first, of.fingerprint) } : {}),
      ...(older.length && first ? { older: older.map(c => ({ name: named.find(n => n.id === c.project)?.name ?? null, on: machineOfNode(ctx, first, c.on), lastChanged: c.lastChanged, folder: c.folder })) } : {}),
      computers: computers.map((id) => { const its = about.find(c => c.id === id); return { project: its?.project ?? null, person: its?.person ?? null } }),
    }
  }, 'What the machine keeps is not known.'))

  /** What a silent machine was home to. An hq that names none of them leaves their ids. */
  const withNames = async (lost: Lost, byUserId: string) => {
    const projectIds = lost.projects.map(p => p.id)
    const named = projectIds.length ? await ctx.link.call('project.names', { byUserId, projectIds }).then(a => a.projects, () => []) : []
    return { ...lost, projects: lost.projects.map(p => ({ ...p, name: named.find(n => n.id === p.id)?.name ?? null })) }
  }
  r.get('/hosts/:fingerprint/lost', ofMember(async of => withNames(await lostProjects(ctx, of), of.by.userId), 'What the machine kept is not known.'))
  r.post('/hosts/:fingerprint/restore-projects', ofMember(async (of, body) => {
    const projects = parseProjectIds((body as { projects?: unknown } | undefined)?.projects)
    if (!projects) throw new Error('Choose which projects to restore.')
    return withNames(await restoreProjects(ctx, of, projects), of.by.userId)
  }, 'The projects were not restored.'))
  r.post('/hosts/:fingerprint/give-up-project', ofMember(async (of, body) => {
    const { project, confirm } = (body ?? {}) as { project?: unknown; confirm?: unknown }
    const [id] = parseProjectIds([project]) ?? []
    if (!id || typeof confirm !== 'string' || confirm.trim().toLowerCase() !== 'yes') throw new Error('Choose the project, and type yes to give up its files.')
    const name = await ctx.link.call('project.names', { byUserId: of.by.userId, projectIds: [id] }).then(a => a.projects[0]?.name ?? null, () => null)
    return withNames(await giveUpProject(ctx, of, id, name), of.by.userId)
  }, 'The files of the project were not given up.'))

  /** Whether Computers may be started on one of a site's machines: asked of the site's first machine, which may be the one. */
  r.post('/hosts/:fingerprint/computers', async (req, res) => {
    const { node, membershipId, on } = (req.body ?? {}) as Record<string, unknown>
    if (!isClusterNode(node) || typeof on !== 'boolean') {
      res.status(400).json({ error: 'malformed', message: 'Say which machine, and whether Computers are on, true or false.' })
      return
    }
    const host = ctx.hosts.byFingerprint(req.params.fingerprint)
    if (!host || host.memberOf) {
      res.status(404).json({ error: 'not_found', message: "That machine is not a site's first one." })
      return
    }
    try {
      await setComputers(ctx, { fingerprint: host.fingerprint, by: actorOf(res) }, { node, ...(isMembershipId(membershipId) ? { membershipId } : {}) }, on)
      res.json({ node, on })
    } catch (err) {
      notDone(res, err, 'Computers were not switched.')
    }
  })

  r.post('/hosts/:fingerprint/disconnect', async (req, res) => {
    const result = await disconnectHost(ctx, req.params.fingerprint, actorOf(res))
    if (!result.done) {
      res.status(result.status).json({ error: result.status === 404 ? 'not_found' : 'conflict', message: result.message })
      return
    }
    res.json({ disconnected: true })
  })

  /** The site's own name, HQ's own site included; its machines keep theirs. */
  r.put('/hosts/:fingerprint/site-name', async (req, res) => {
    const name = parseSiteName((req.body as Record<string, unknown> | undefined)?.name)
    if (!name) {
      res.status(400).json({ error: 'malformed', message: SITE_NAME_RULE })
      return
    }
    if (ctx.moves.of(req.params.fingerprint)) {
      res.status(409).json({ error: 'conflict', message: 'This site is moving to another machine. Rename it once the move is over.' })
      return
    }
    try {
      await renameSite(ctx, { fingerprint: req.params.fingerprint, name, by: actorOf(res) })
      res.json({ siteName: name })
    } catch (err) {
      notDone(res, err, 'The site was not renamed.', err instanceof NameTaken ? 'name_taken' : 'conflict')
    }
  })

  /** *Notify the fleet admins if this machine stops answering*, on the machine's page. Not asked of hq's machine. */
  r.put('/hosts/:fingerprint/notify', async (req, res) => {
    const notify = (req.body as Record<string, unknown> | undefined)?.notify
    if (typeof notify !== 'boolean') {
      res.status(400).json({ error: 'malformed', message: 'Say whether to notify the fleet admins, true or false.' })
      return
    }
    const host = ctx.hosts.byFingerprint(req.params.fingerprint)
    if (!host) {
      res.status(404).json({ error: 'not_found', message: 'That machine is not connected to this Fleet Console.' })
      return
    }
    if (host.hqMachine) {
      res.status(409).json({ error: 'conflict', message: "HQ's machine is always told about: when it stops answering, HQ is down." })
      return
    }
    if (notifiesIfSilent(host) !== notify) {
      ctx.hosts.update(host.fingerprint, { notifyIfSilent: notify })
      // hq raises the one notice about a silent machine, so it is told the setting (hosts/silence.ts).
      void ctx.silence.sync()
      await ctx.activity.record(actorOf(res).userId, 'machine.notifySet',
        `${listedAs(host)}: ${notify ? 'notify' : 'do not notify'} the fleet admins if it stops answering`, false)
    }
    res.json({ host: hostView(ctx.hosts.byFingerprint(host.fingerprint)!, await ctx.hqFacts.siteLoads()) })
  })

  r.delete('/fleet/disconnected/:id', (req, res) => {
    if (!ctx.hosts.disconnected.dismiss(req.params.id)) {
      res.status(404).json({ error: 'not_found', message: 'That machine is no longer listed.' })
      return
    }
    res.status(204).end()
  })

  return r
}
