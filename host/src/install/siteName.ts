/** The site's own name, changed by a fleet admin on its page: what this machine's command line and its backups call it. */
import { exclusive, holding } from '../backups/take'
import { Refusal } from '../owner/results'
import { installed, type Context } from '../service/context'

const rename = async (ctx: Context, name: string): Promise<{ name: string }> => {
  const site = installed(ctx).site
  if (!site) throw new Refusal('not_installed', `No site runs on ${ctx.machine.name}.`)
  ctx.state.writeJson(['site', 'settings.json'], { ...site.settings, name })
  return { name }
}

/** Not held up by a backup, which only reads the settings and runs every hour on a site of several machines. */
export const nameSite = (ctx: Context, name: string): Promise<{ name: string }> =>
  holding() === 'backup' ? rename(ctx, name) : exclusive(ctx, 'rename', () => rename(ctx, name))
