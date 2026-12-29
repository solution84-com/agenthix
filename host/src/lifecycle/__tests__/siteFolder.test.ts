import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { clearRestored } from '../../backups/partway'
import { clearHq } from '../../move/restoreHq'
import { settleAfterRestart } from '../../move/receive'
import { clearSite, deleteSiteFolder, mountedUnder } from '../siteFolder'

let m: FakeMachine
let theirs: string
const site = (...at: string[]) => m.ctx.state.path('site', ...at)
const mount = (at: string) => `36 35 0:51 / ${fs.realpathSync(at).replace(/ /g, '\\040')} rw,relatime shared:1 - nfs4 10.43.0.65:/ rw`

beforeEach(() => {
  m = fakeMachine()
  m.ctx.state.folder('site', 'data', 'projects', 'p1')
  fs.writeFileSync(site('settings.json'), '{}')
  theirs = m.ctx.state.folder('site', 'data-homes', 'agenthix-2', 'projects', 'p2')
  fs.writeFileSync(path.join(theirs, 'work.txt'), 'only here')
})
afterEach(() => m.cleanup())
const onlyTheirsIsLeft = () => {
  expect(fs.readFileSync(path.join(theirs, 'work.txt'), 'utf8')).toBe('only here')
  expect(fs.readdirSync(site())).toEqual(['data-homes'])
}

describe("deleting a site's folder", () => {
  it('leaves the projects a further machine keeps, though nothing is on record about them', () => {
    deleteSiteFolder(m.ctx, '')
    onlyTheirsIsLeft()
  })

  it.each([
    ['a restore of a site, or a move, that did not finish', () => clearSite(m.ctx)],
    ['a move that a restart cut off', async () => {
      m.ctx.state.writeJson(['move', 'receive.json'], { transferId: 't1', phase: 'receiving', deadline: null, reason: null })
      await settleAfterRestart(m.ctx)
    }],
    ['a move of HQ that did not finish', () => clearHq(m.ctx)],
    ['a restore onto an empty machine that stopped partway', () => clearRestored(m.ctx, { onto: 'empty' } as never)],
  ])('is what %s does', async (_what, clear) => {
    fs.rmSync(site('settings.json'))
    await clear()
    onlyTheirsIsLeft()
  })

  it('deletes nothing that is mounted there, and the empty folders of machines that have left', () => {
    fs.rmSync(theirs, { recursive: true })
    const kept = m.ctx.state.folder('site', 'data-homes', 'agenthix-3')
    fs.rmSync(site('data-homes', 'agenthix-2'), { recursive: true })
    m.ctx.state.folder('site', 'data-homes', 'agenthix-2')
    deleteSiteFolder(m.ctx, [mount(site('data')), mount(kept)].join('\n'))
    expect(fs.existsSync(site('data', 'projects', 'p1'))).toBe(true)
    expect(fs.readdirSync(site()).sort()).toEqual(['data', 'data-homes'])
    expect(fs.readdirSync(site('data-homes'))).toEqual(['agenthix-3'])
  })

  it('takes all of it where no other machine has anything', () => {
    fs.rmSync(site('data-homes'), { recursive: true })
    m.ctx.state.folder('site', 'data-homes', 'agenthix-2')
    deleteSiteFolder(m.ctx, '')
    expect(fs.existsSync(site())).toBe(false)
    deleteSiteFolder(m.ctx, '')
  })

  it('reads a mount by its whole name', () => {
    const list = '36 35 0:51 / /state/site/data\\040two rw - nfs4 a:/ rw\n37 35 0:52 / /state/site/data-homes/agenthix-2 rw - nfs4 b:/ rw'
    expect(mountedUnder('/state/site/data', list)).toEqual([])
    expect(mountedUnder('/state/site/data two', list)).toEqual(['/state/site/data two'])
    expect(mountedUnder('/state/site', list)).toHaveLength(2)
  })
})
