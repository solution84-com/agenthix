/**
 * `file.quotePart` (the unit's comments spec, the agent's side, section 3; security rules 8 and 15): a moved part's
 * text read from a place's file by the checked read, with the fingerprint of what was read; no link out, no second
 * hard link, no path that steps out, and nothing taken from the agent. Off, it refuses before reading.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { LocationRef } from '@agenthix/core'
import { locationDir } from '../../storage/paths'
import { fileQuotePart } from '../quotePart'
import { fileAbout } from '../fileAbout'
import { channelMethods } from '../../hq/channelMethods'

const loc: LocationRef = { ownerType: 'project', ownerId: 'proj-0001' }
const MD = '# Plan\nStandard delivery\nNext day delivery · the default\n'
let root: string
let outside: string
let place: string
const saved = process.env.SITE_ROOT

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'site-root-'))
  outside = await fs.mkdtemp(path.join(os.tmpdir(), 'site-outside-'))
  process.env.SITE_ROOT = root
  place = locationDir(loc)
  await fs.mkdir(place, { recursive: true })
  await fs.writeFile(path.join(place, 'plan.md'), MD)
  await fs.writeFile(path.join(outside, 'secret.md'), 'OUTSIDE SECRET\nline two\n')
  await fs.symlink(path.join(outside, 'secret.md'), path.join(place, 'link.md'))
  await fs.link(path.join(outside, 'secret.md'), path.join(place, 'hard.md'))
})

afterEach(async () => {
  if (saved === undefined) delete process.env.SITE_ROOT
  else process.env.SITE_ROOT = saved
  await fs.rm(root, { recursive: true, force: true })
  await fs.rm(outside, { recursive: true, force: true })
})

const file = (p: string) => ({ space: 'place', loc, path: p })
const sha = (s: string) => `sha256:${createHash('sha256').update(s).digest('hex')}`

describe('file.quotePart', () => {
  it('reads the part from the file, ignoring any text the agent gave, with the fingerprint of what it read', async () => {
    const answer = await fileQuotePart({ file: file('plan.md'), part: { kind: 'block', lines: [3, 3], text: 'made up' } })
    expect(answer).toEqual({ ok: true, part: { kind: 'block', lines: [3, 3], text: 'Next day delivery · the default' }, fingerprint: sha(MD) })
  })

  it('refuses a part that is not in the file', async () => {
    expect(await fileQuotePart({ file: file('plan.md'), part: { kind: 'lines', lines: [9, 9] } })).toEqual({ ok: false, refusal: 'not-a-part' })
  })

  it('reads nothing through a link out of the place, a second hard link, or a path that steps out', async () => {
    const link = await fileQuotePart({ file: file('link.md'), part: { kind: 'lines', lines: [1, 1] } })
    const hard = await fileQuotePart({ file: file('hard.md'), part: { kind: 'lines', lines: [1, 1] } })
    expect(link.ok).toBe(false)
    expect(hard).toEqual({ ok: false, refusal: 'linked' })
    await expect(fileQuotePart({ file: file('../x.md'), part: { kind: 'lines', lines: [1, 1] } })).rejects.toThrow()
    expect(JSON.stringify([link, hard])).not.toContain('OUTSIDE SECRET')
  })

})

const params = { file: file('plan.md'), part: { kind: 'lines', lines: [1, 1] } }

describe('file.quotePart on the control channel', () => {
  it('answers', async () => {
    await expect(channelMethods['file.quotePart'](params as never)).resolves.toMatchObject({ ok: true })
  })
})

describe("file.about's fingerprint", () => {
  it('is the SHA-256 of the content, and changes with it', async () => {
    const first = await fileAbout(file('plan.md'))
    expect(first).toMatchObject({ ok: true, fingerprint: sha(MD) })
    await fs.writeFile(path.join(place, 'plan.md'), `${MD}more\n`)
    expect(await fileAbout(file('plan.md'))).toMatchObject({ ok: true, fingerprint: sha(`${MD}more\n`) })
  })
})
