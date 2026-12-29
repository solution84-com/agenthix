/**
 * The one way in which a site's folder is deleted from this machine, whatever ends the site here: an erase, a move, or a
 * restore that did not finish. On a site of several machines that folder holds more than the site's own: the files of
 * the projects that a further machine keeps, which are in no backup of the site, and other machines' folders, which are
 * mounted there. Neither is ever deleted here.
 */
import fs from 'node:fs'
import path from 'node:path'
import { homesFolder } from '@agenthix/core'
import { installed, type Context } from '../service/context'

const PROJECTS_OF_MACHINES = homesFolder('data')

/** What is mounted anywhere under `folder`. Read from the kernel's list, since asking the folder waits on a machine that is gone. */
export function mountedUnder(folder: string, list: string): string[] {
  return list.split('\n').flatMap((line) => {
    const at = line.split(' ')[4]?.replace(/\\(\d{3})/g, (_, code: string) => String.fromCharCode(parseInt(code, 8)))
    return at && (at === folder || at.startsWith(`${folder}/`)) ? [at] : []
  })
}

export function mountsHere(): string {
  try {
    return fs.readFileSync('/proc/self/mountinfo', 'utf8')
  } catch (err) {
    // No Linux, as where the tests run on a Mac: nothing of another machine's is mounted there.
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return ''
    throw err
  }
}

/** Only while it is empty: `rmdir` deletes nothing that holds something. */
function removeEmpty(folder: string): void {
  try {
    fs.rmdirSync(folder)
  } catch (err) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST', 'EBUSY'].includes((err as NodeJS.ErrnoException).code ?? '')) throw err
  }
}

export function deleteSiteFolder(ctx: Context, mountList: string = mountsHere()): void {
  const site = ctx.state.path('site')
  if (!fs.existsSync(site)) return
  const real = fs.realpathSync(site)
  const isMounted = (...below: string[]) => mountedUnder(path.join(real, ...below), mountList).length > 0
  for (const name of fs.readdirSync(site)) {
    const at = path.join(site, name)
    if (name === PROJECTS_OF_MACHINES) {
      for (const machine of fs.readdirSync(at)) if (!isMounted(name, machine)) removeEmpty(path.join(at, machine))
      removeEmpty(at)
    } else if (isMounted(name)) {
      ctx.log?.(`${at} was not deleted: another machine's files are mounted there.`)
    } else fs.rmSync(at, { recursive: true, force: true })
  }
  removeEmpty(site)
}

/** Takes away what a move or a restore put here of a site: its containers, its database's volume, its data and settings. */
export async function clearSite(ctx: Context): Promise<void> {
  const site = installed(ctx).site
  if (site) {
    await ctx.docker.composeDownWithVolumes(site.project, site.file).catch(() => {})
    await ctx.docker.removeGroup(ctx.names.agentsProject).catch(() => {})
  }
  deleteSiteFolder(ctx)
}
