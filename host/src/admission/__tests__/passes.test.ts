import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SignatureCheck } from '../../images/signatures'
import { MOST_PASSES, passesIn } from '../passes'
import { remembering } from '../review'

const digest = (n: number) => `sha256:${n.toString(16).padStart(64, '0')}`
const image = (n: number) => `ghcr.io/solution84-com/agenthix-agent@${digest(n)}`
const SIGNER = { identity: 'workflow@refs/tags/v0.2.1', issuer: 'https://issuer.example' }
const OFFLINE: SignatureCheck = { kind: 'unchecked', reason: 'no network' }

let folder: string
let file: string
const log = vi.fn()
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'passes-'))
  file = path.join(folder, 'passed.json')
  log.mockReset()
})
afterEach(() => {
  fs.chmodSync(folder, 0o700)
  fs.rmSync(folder, { recursive: true, force: true })
})

/** The check as it starts, reading the folder: what it answers, and how often it had to ask. */
const started = (says: SignatureCheck) => {
  const verify = vi.fn(async () => says)
  return { verify, ask: remembering(verify, passesIn(folder, log)) }
}
const passed = async (n = 1) => started({ kind: 'signed', digest: digest(n) }).ask(image(n), SIGNER)

describe('after a restart with no network @SC-2621', () => {
  it('an image that passed passes, asking nobody', async () => {
    await passed()
    const { ask, verify } = started(OFFLINE)
    expect(await ask(image(1), SIGNER)).toEqual({ kind: 'signed', digest: digest(1) })
    expect(verify).not.toHaveBeenCalled()
  })
  it.each([
    ['another image', image(2), SIGNER],
    ['the image under another identity', image(1), { ...SIGNER, identity: 'workflow@refs/tags/v0.2.2' }],
    ['the image under another issuer', image(1), { ...SIGNER, issuer: 'https://other.example' }],
    ['the content under another name', image(1).replace('agent@', 'host@'), SIGNER],
  ])('%s is asked about again', async (_what, ref, signer) => {
    await passed()
    const { ask, verify } = started(OFFLINE)
    expect(await ask(ref, signer)).toEqual(OFFLINE)
    expect(verify).toHaveBeenCalledTimes(1)
  })
})

describe('what is written @SC-2621', () => {
  it.each<SignatureCheck>([
    { kind: 'unsigned' }, { kind: 'wrongSigner' }, { kind: 'missing' }, OFFLINE, { kind: 'signed', digest: digest(9) },
  ])('is nothing for %j', async check => {
    await started(check).ask(image(1), SIGNER)
    expect(fs.readdirSync(folder)).toEqual([])
  })
  it('is one whole file, readable by its owner only', async () => {
    await passed(1); await passed(2)
    expect(fs.readdirSync(folder)).toEqual(['passed.json'])
    expect(fs.statSync(file).mode & 0o777).toBe(0o600)
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({ format: 1, passed: [1, 2].map(n => ({ image: image(n), ...SIGNER })) })
  })
  it('is bounded, the oldest going first', () => {
    const full = Array.from({ length: MOST_PASSES }, (_, i) => ({ image: image(i + 1), ...SIGNER }))
    fs.writeFileSync(file, JSON.stringify({ format: 1, passed: full }))
    passesIn(folder, log).add(image(MOST_PASSES + 1), SIGNER)
    const again = passesIn(folder, log)
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).passed).toHaveLength(MOST_PASSES)
    expect([again.has(image(1), SIGNER), again.has(image(2), SIGNER), again.has(image(MOST_PASSES + 1), SIGNER)]).toEqual([false, true, true])
  })
  it('replaces the old file only once the new one is whole', async () => {
    await passed(1)
    const rename = vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw new Error('stopped') })
    try { await passed(2) } finally { rename.mockRestore() }
    expect(passesIn(folder, log).has(image(1), SIGNER)).toBe(true)
  })
  it('that fails is logged, and the image still passes, now and later in the same run', async () => {
    fs.chmodSync(folder, 0o500)
    const { ask, verify } = started({ kind: 'signed', digest: digest(1) })
    expect((await ask(image(1), SIGNER)).kind).toBe('signed')
    expect((await ask(image(1), SIGNER)).kind).toBe('signed')
    expect(verify).toHaveBeenCalledTimes(1)
    expect(log).toHaveBeenCalledWith(expect.stringContaining('could not be kept'))
  })
})

describe('nothing is remembered from @SC-2621', () => {
  const entry = (over: object = {}) => ({ image: image(1), ...SIGNER, ...over })
  const whole = (...entries: unknown[]) => JSON.stringify({ format: 1, passed: entries })
  const asksAgain = async () => {
    const { ask, verify } = started(OFFLINE)
    expect(await ask(image(1), SIGNER)).toEqual(OFFLINE)
    expect(verify).toHaveBeenCalledTimes(1)
  }

  it('no file, which is no fault', async () => { await asksAgain(); expect(log).not.toHaveBeenCalled() })
  it.each([
    ['an empty file', ''],
    ['half a file', whole(entry()).slice(0, -10)],
    ['null', 'null'],
    ['a list', JSON.stringify([entry()])],
    ['another format', JSON.stringify({ format: 2, passed: [entry()] })],
    ['a list that is none', JSON.stringify({ format: 1, passed: { 0: entry() } })],
    ['an entry that is null, beside a good one', whole(entry(), null)],
    ['an entry with no signer, beside a good one', whole(entry(), entry({ identity: undefined }))],
    ['an entry whose issuer is not text, beside a good one', whole(entry(), entry({ issuer: 7 }))],
    ['an entry with no digest, beside a good one', whole(entry(), entry({ image: 'ghcr.io/solution84-com/agenthix-agent:0.2.1' }))],
    ['more entries than are ever kept', whole(...Array.from({ length: MOST_PASSES + 1 }, () => entry()))],
    ['a file larger than one of ours', whole(entry()) + ' '.repeat(1024 * 1024)],
  ])('%s', async (_what, text) => {
    fs.writeFileSync(file, text)
    await asksAgain()
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Nothing is remembered'))
  })
  it('a file that cannot be read', async () => {
    fs.mkdirSync(file)
    await asksAgain()
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Nothing is remembered'))
  })
  it('a damaged file, which the next pass replaces', async () => {
    fs.writeFileSync(file, '{')
    await passed()
    expect(passesIn(folder, log).has(image(1), SIGNER)).toBe(true)
  })
})
