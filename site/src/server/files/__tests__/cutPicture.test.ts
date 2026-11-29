/**
 * `file.cutPicture` (the unit's comments spec, the part and re-finding it, section 1; security rule 15): a picture of
 * an image's area, read by the checked read and bounded in size, pixels and time; nothing through a link, a second
 * hard link or a path that steps out; nothing but the four image formats reaches the decoder; nothing written, nothing
 * logged. The images are made here, so no binary is committed.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { crc32 } from 'node:zlib'
import sharp from 'sharp'
import { CUT_PICTURE_LIMITS, type LocationRef } from '@agenthix/core'
import { locationDir } from '../../storage/paths'
import { cutsRunning, fileCutPicture, pixelsOf } from '../cutPicture'
import { channelMethods } from '../../hq/channelMethods'

const loc: LocationRef = { ownerType: 'project', ownerId: 'proj-0001' }
let root: string
let outside: string
let place: string
const saved = process.env.SITE_ROOT

const RED = { r: 255, g: 0, b: 0 }
const BLUE = { r: 0, g: 0, b: 255 }

/** A PNG `width` by `height`, its left half red and its right half blue. */
async function halves(width: number, height: number): Promise<Buffer> {
  const half = Math.floor(width / 2)
  const left = await sharp({ create: { width: half, height, channels: 3, background: RED } }).png().toBuffer()
  return sharp({ create: { width, height, channels: 3, background: BLUE } }).composite([{ input: left, left: 0, top: 0 }]).png().toBuffer()
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

/** A tiny PNG whose header declares `side` by `side` pixels: a decompression bomb's shape. */
function declaring(side: number): Buffer {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(side, 0); ihdr.writeUInt32BE(side, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', Buffer.alloc(16)), chunk('IEND', Buffer.alloc(0))])
}

const file = (p: string) => ({ space: 'place', loc, path: p })
const sha = (b: Buffer) => `sha256:${createHash('sha256').update(b).digest('hex')}`
const at = (p: string) => path.join(place, p)

async function pixel(data: string, x: number, y: number) {
  const { data: raw, info } = await sharp(Buffer.from(data, 'base64')).raw().toBuffer({ resolveWithObject: true })
  const i = (y * info.width + x) * info.channels
  return { r: raw[i], g: raw[i + 1], b: raw[i + 2] }
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'site-root-'))
  outside = await fs.mkdtemp(path.join(os.tmpdir(), 'site-outside-'))
  process.env.SITE_ROOT = root
  place = locationDir(loc)
  await fs.mkdir(place, { recursive: true })
  await fs.writeFile(at('shot.png'), await halves(100, 50))
  await fs.writeFile(path.join(outside, 'secret.png'), await halves(40, 40))
  await fs.symlink(path.join(outside, 'secret.png'), at('link.png'))
  await fs.link(path.join(outside, 'secret.png'), at('hard.png'))
})

afterEach(async () => {
  vi.restoreAllMocks()
  if (saved === undefined) delete process.env.SITE_ROOT
  else process.env.SITE_ROOT = saved
  await fs.rm(root, { recursive: true, force: true })
  await fs.rm(outside, { recursive: true, force: true })
})

describe('file.cutPicture @SC-2258', () => {
  it('cuts the area as a small PNG, with the fingerprint of the content it was cut from', async () => {
    const answer = await fileCutPicture({ file: file('shot.png'), area: [0.5, 0, 0.5, 1] })
    expect(answer).toMatchObject({ ok: true, mediaType: 'image/png', width: 50, height: 50, fingerprint: sha(await fs.readFile(at('shot.png'))) })
    if (!answer.ok) return
    expect(await pixel(answer.data, 25, 25)).toEqual(BLUE)
    expect(await sharp(Buffer.from(answer.data, 'base64')).metadata()).toMatchObject({ format: 'png' })
  })

  it('reads the area of the image as it is shown, after its orientation', async () => {
    // Stored 100 wide by 50 high, shown turned a quarter: 50 wide by 100 high.
    await fs.writeFile(at('turned.jpg'), await sharp(await halves(100, 50)).jpeg().withMetadata({ orientation: 6 }).toBuffer())
    const top = await fileCutPicture({ file: file('turned.jpg'), area: [0, 0, 1, 0.5] })
    const bottom = await fileCutPicture({ file: file('turned.jpg'), area: [0, 0.5, 1, 0.5] })
    expect(top).toMatchObject({ ok: true, width: 50, height: 50 })
    if (!top.ok || !bottom.ok) return
    // Turned a quarter clockwise, the stored left half (red) is shown on top and the right half (blue) below.
    const near = (c: { r: number; g: number; b: number }, want: typeof RED) => Math.abs(c.r - want.r) + Math.abs(c.g - want.g) + Math.abs(c.b - want.b) < 60
    expect(near(await pixel(top.data, 25, 25), RED)).toBe(true)
    expect(near(await pixel(bottom.data, 25, 25), BLUE)).toBe(true)
  })

  it('scales a large area down to the longest side allowed, and never enlarges a small one', async () => {
    await fs.writeFile(at('wide.png'), await halves(3000, 1500))
    expect(await fileCutPicture({ file: file('wide.png'), area: [0, 0, 1, 1] })).toMatchObject({ ok: true, width: CUT_PICTURE_LIMITS.edge, height: CUT_PICTURE_LIMITS.edge / 2 })
    expect(await fileCutPicture({ file: file('shot.png'), area: [0, 0, 0.01, 0.01] })).toMatchObject({ ok: true, width: 1, height: 1 })
  })

  it('gives a JPEG when the area as a PNG is over the bytes allowed', async () => {
    // Noise does not compress: as a PNG it is over the bytes allowed, as a JPEG under them.
    const side = 700
    await fs.writeFile(at('noise.png'), await sharp(randomBytes(side * side * 3), { raw: { width: side, height: side, channels: 3 } }).png().toBuffer())
    const answer = await fileCutPicture({ file: file('noise.png'), area: [0, 0, 1, 1] })
    expect(answer).toMatchObject({ ok: true, mediaType: 'image/jpeg' })
    if (answer.ok) expect(Buffer.from(answer.data, 'base64').length).toBeLessThanOrEqual(CUT_PICTURE_LIMITS.pictureBytes)
  })

  it('refuses an area outside the image, and a request that names no area', async () => {
    expect(await fileCutPicture({ file: file('shot.png'), area: [0.8, 0, 0.5, 1] })).toEqual({ ok: false, refusal: 'outside' })
    expect(await fileCutPicture({ file: file('shot.png'), area: [-0.1, 0, 0.5, 1] })).toEqual({ ok: false, refusal: 'outside' })
    expect(await fileCutPicture({ file: file('shot.png'), area: [0, 0, 0, 1] })).toEqual({ ok: false, refusal: 'outside' })
    await expect(fileCutPicture({ file: file('shot.png') })).rejects.toThrow()
  })

  it('refuses an image whose header declares more pixels than allowed, before decoding it', async () => {
    await fs.writeFile(at('bomb.png'), declaring(100_000))
    expect(await fileCutPicture({ file: file('bomb.png'), area: [0, 0, 1, 1] })).toEqual({ ok: false, refusal: 'too-large' })
  })

  it('refuses a file over the bytes allowed without reading it', async () => {
    const big = await fs.open(at('big.png'), 'w')
    await big.truncate(CUT_PICTURE_LIMITS.sourceBytes + 1)
    await big.close()
    expect(await fileCutPicture({ file: file('big.png'), area: [0, 0, 1, 1] })).toEqual({ ok: false, refusal: 'too-large' })
  })

  it('refuses a malformed image', async () => {
    const png = await halves(100, 50)
    await fs.writeFile(at('broken.png'), Buffer.concat([png.subarray(0, 40), Buffer.alloc(200, 7)]))
    expect(await fileCutPicture({ file: file('broken.png'), area: [0, 0, 1, 1] })).toEqual({ ok: false, refusal: 'unreadable' })
  })

  it('gives nothing but the four image formats to the decoder: text, SVG, PDF and TIFF are not images', async () => {
    await fs.writeFile(at('notes.png'), 'just some words\n')
    await fs.writeFile(at('draw.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>')
    await fs.writeFile(at('doc.pdf'), '%PDF-1.4\n%%EOF\n')
    await fs.writeFile(at('scan.tif'), await sharp(await halves(10, 10)).tiff().toBuffer())
    await fs.writeFile(at('empty.png'), '')
    for (const name of ['notes.png', 'draw.svg', 'doc.pdf', 'scan.tif', 'empty.png']) {
      expect(await fileCutPicture({ file: file(name), area: [0, 0, 1, 1] }), name).toEqual({ ok: false, refusal: 'not-an-image' })
    }
  })

  it('reads nothing through a link out of the place, a second hard link, or a path that steps out', async () => {
    const link = await fileCutPicture({ file: file('link.png'), area: [0, 0, 1, 1] })
    const hard = await fileCutPicture({ file: file('hard.png'), area: [0, 0, 1, 1] })
    const up = await fileCutPicture({ file: { space: 'place', loc, path: '../../secret.png' }, area: [0, 0, 1, 1] }).catch(() => ({ ok: false }))
    expect(link).toEqual({ ok: false, refusal: 'not-found' })
    expect(hard).toEqual({ ok: false, refusal: 'linked' })
    expect(up.ok).toBe(false)
    expect(await fileCutPicture({ file: file('gone.png'), area: [0, 0, 1, 1] })).toEqual({ ok: false, refusal: 'not-found' })
  })

  it('answers that it timed out when the cut takes longer than allowed', async () => {
    await fs.writeFile(at('large.png'), await halves(4000, 4000))
    expect(await fileCutPicture({ file: file('large.png'), area: [0, 0, 1, 1] }, 1)).toEqual({ ok: false, refusal: 'timed-out' })
    // The answer came back, but the cut keeps its slot until its decoder stops: memory stays bounded.
    expect(cutsRunning()).toBe(1)
    await vi.waitFor(() => expect(cutsRunning()).toBe(0), { timeout: 15_000 })
  })

  it('refuses a cut beyond the ones it runs at once', async () => {
    const all = await Promise.all([1, 2, 3].map(() => fileCutPicture({ file: file('shot.png'), area: [0, 0, 1, 1] })))
    expect(all.filter(a => a.ok)).toHaveLength(2)
    expect(all.filter(a => !a.ok)).toEqual([{ ok: false, refusal: 'busy' }])
    expect(await fileCutPicture({ file: file('shot.png'), area: [0, 0, 1, 1] })).toMatchObject({ ok: true })
  })

  it('writes nothing to the place or the temporary folder, and logs nothing', async () => {
    const logged = (['log', 'info', 'warn', 'error', 'debug'] as const).map(k => vi.spyOn(console, k).mockImplementation(() => {}))
    const before = await fs.readdir(place)
    const tmpBefore = new Set(await fs.readdir(os.tmpdir()))
    await fileCutPicture({ file: file('shot.png'), area: [0, 0, 1, 1] })
    await fileCutPicture({ file: file('notes.png'), area: [0, 0, 1, 1] })
    expect(await fs.readdir(place)).toEqual(before)
    const made = (await fs.readdir(os.tmpdir())).filter(n => !tmpBefore.has(n) && /vips|sharp/i.test(n))
    expect(made).toEqual([])
    for (const spy of logged) expect(spy).not.toHaveBeenCalled()
  })

  it('answers on the control channel', async () => {
    await expect(channelMethods['file.cutPicture']({ file: file('shot.png'), area: [0, 0, 1, 1] } as never)).resolves.toMatchObject({ ok: true })
  })
})

describe('the area in pixels', () => {
  it('is at least one pixel each way and never past an edge', () => {
    expect(pixelsOf([0.999, 0.999, 0.001, 0.001], 100, 50)).toEqual({ left: 99, top: 49, width: 1, height: 1 })
    expect(pixelsOf([0, 0, 1, 1], 100, 50)).toEqual({ left: 0, top: 0, width: 100, height: 50 })
  })
})
