import { Router } from 'express'
import { ask } from '../../join/siteMachines'
import type { ConsoleContext } from '../app'
import { notDone } from '../notDone'
import { actorOf } from './fleet'

/** Which of a site's projects have no new backup, and why: asked while the site's page is open, and kept nowhere. */
export function failingBackupsRoutes(ctx: ConsoleContext): Router {
  const r = Router()

  r.get('/hosts/:fingerprint/failing-backups', async (req, res) => {
    const host = ctx.hosts.byFingerprint(req.params.fingerprint)
    if (!host || host.memberOf) {
      res.status(404).json({ error: 'not_found', message: "That machine is not a site's first one." })
      return
    }
    const by = actorOf(res)
    try {
      const { failing } = await ask(ctx, host.fingerprint, { op: 'cluster.backups' }, by)
      const { projects } = failing.length ? await ctx.link.call('project.names', { byUserId: by.userId, projectIds: failing.map(f => f.project) }) : { projects: [] }
      // One hq doesn't name may be deleted.
      res.json({ failing: failing.flatMap(({ project, ...f }) => projects.filter(p => p.id === project).map(p => ({ id: p.id, name: p.name, ...f }))) })
    } catch (err) {
      notDone(res, err, 'Which projects are not backed up is not known.')
    }
  })

  return r
}
