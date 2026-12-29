/**
 * Everything that starts or stops HQ or the site, or writes what they run from, and how each is kept from doing so while
 * an upgrade or a restore has the machine locked. A new one fails here until it is named.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SOURCE = path.join(__dirname, '..', '..')
const TOUCHES = /\.(composeUp|composeStart|composeStop|composeDownWithVolumes|stopSite|startServices|keepHomes)\(|\['(?:hq|site)', 'compose\.json'\]/

const HOW: Record<string, string> = {
  // The change that has the lock.
  'compose/running.ts': 'its own',
  'backups/partway.ts': 'onto an empty machine, which has nothing to lock',
  'backups/restoreEmpty.ts': 'onto an empty machine, which has nothing to lock',
  'backups/siteRestore.ts': 'onto an empty machine, which has nothing to lock',
  // Refused in `owner/whileLocked.ts`, before they begin.
  'owner/dispatch.ts': 'refused',
  'install/install.ts': 'refused',
  'install/console.ts': 'refused; touches the Fleet Console alone',
  'install/filesAddress.ts': 'refused, and `exclusive`',
  'install/managedSite.ts': 'refused: only on a machine without a site',
  'frontDoor/change.ts': 'refused',
  'frontDoor/frontDoor.ts': 'refused',
  'previews/previewsSet.ts': 'refused',
  'cluster/joining.ts': 'asks the lock as a step begins, and `exclusive` for what starts anything',
  // Begun by themselves or at a scheduled time.
  'demo/reset.ts': '`exclusive`',
  'lifecycle/suspend.ts': 'asks the lock',
  'lifecycle/erase.ts': '`exclusive`',
  'move/send.ts': 'asks the lock, and `exclusive`',
  'move/hqSend.ts': 'asks the lock, and `exclusive`',
  'move/hqSteps.ts': 'a step of `move/hqSend.ts`',
  'move/operations.ts': 'refused: what a move left',
  'move/receive.ts': 'a machine that takes a site in, whose move holds it',
  'move/hqReceive.ts': 'a machine that takes HQ in, whose move holds it',
  'move/restoreSite.ts': 'a step of `move/receive.ts`',
  'move/restoreHq.ts': 'a step of `move/hqReceive.ts`',
  'install/siteAddress.ts': 'refused; following HQ to a new address asks the lock, and leaves the file to the change that has it',
  // Ends the site here, whatever else is under way.
  'lifecycle/siteFolder.ts': 'a step of an erase, a move or a restore onto an empty machine',
  'link/manage.ts': 'refused; when HQ itself removed this machine, its site stops for good',
  'link/leaving.ts': 'refused with `link/manage.ts`',
}

const files = (fs.readdirSync(SOURCE, { recursive: true }) as string[])
  .filter(f => f.endsWith('.ts') && !f.includes('__tests__') && !['docker/docker.ts', 'backups/io.ts'].includes(f))

describe('what starts, stops or rewrites HQ and the site', () => {
  it('is listed, each with how the lock keeps it out', () => {
    expect(files.filter(f => TOUCHES.test(fs.readFileSync(path.join(SOURCE, f), 'utf8'))).sort()).toEqual(Object.keys(HOW).sort())
  })

  it('asks the lock where it says it does', () => {
    for (const [file, how] of Object.entries(HOW)) {
      const text = fs.readFileSync(path.join(SOURCE, file), 'utf8')
      if (/`exclusive`/.test(how)) expect(text, file).toMatch(/\bexclusive(WhenFree)?\(/)
      if (/asks the lock/.test(how)) expect(text, file).toMatch(/refuseWhileLocked\(|readLock\(/)
    }
  })

  it('finds what an earlier host service left unfinished before anything else begins', () => {
    const main = fs.readFileSync(path.join(SOURCE, 'main.ts'), 'utf8')
    expect(main.indexOf('takeOverUpgradeRecords(ctx)')).toBeGreaterThan(-1)
    expect(main.indexOf('takeOverUpgradeRecords(ctx)')).toBeLessThan(main.indexOf('new HostLink('))
  })
})
