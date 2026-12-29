import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { exclusive } from '../../backups/take'
import { collectFigures } from '../../figures/figures'
import { hostOperation } from '../../owner/dispatch'
import { install } from '../install'

let m: FakeMachine
beforeEach(() => { m = fakeMachine() })
afterEach(() => m.cleanup())

const rename = (name: string) => hostOperation(m.ctx, { op: 'site.name', name }, () => {})
const settings = () => m.ctx.state.readJson('site', 'settings.json') as { name: string; version: string }

describe("a site's own name", () => {
  it("is its machine's to begin with, then the one given, which its figures say and an install run again keeps", async () => {
    await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
    expect(settings().name).toBe('hq-box')
    const { version } = settings()
    expect(await rename('Home')).toEqual({ name: 'Home' })
    expect(settings()).toMatchObject({ name: 'Home', version })
    expect((await collectFigures(m.ctx)).machine).toMatchObject({ name: 'hq-box', siteName: 'Home' })
    await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
    expect(settings().name).toBe('Home')
  })

  it('is refused where no site runs, and while a change that writes the same settings runs', async () => {
    await expect(rename('Home')).rejects.toMatchObject({ code: 'not_installed' })
    await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
    await exclusive(m.ctx, 'version upgrade', () => expect(rename('Home')).rejects.toMatchObject({ code: 'busy' }))
    expect(settings().name).toBe('hq-box')
  })

  it('is not held up by a backup, which only reads them', async () => {
    await install(m.ctx, { address: 'https://hq.acme.example' }, () => {})
    await exclusive(m.ctx, 'backup', () => rename('Home'))
    expect(settings().name).toBe('Home')
  })
})
