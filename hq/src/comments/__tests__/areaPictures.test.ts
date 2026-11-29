/**
 * Where a turn's pictures of comments' areas come from (the unit's comments spec, the part and re-finding it, section
 * 1; security rules 2, 10 and 15): only comments on a place's image file that the messages this turn answers carried;
 * access asked again of every reader of the part before the site is asked anything; the site's answer taken only as
 * a PNG or JPEG within the size allowed.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: { request: vi.fn() } }))
vi.mock('../../files/openFileDeps', () => ({ siteFor: vi.fn() }))
vi.hoisted(() => { process.env.SECRETS_MASTER_KEY ??= Buffer.alloc(32, 4).toString('base64') })

import { CUT_PICTURE_LIMITS, placeOfLocation, type FileCutPictureResult } from '@agenthix/core'
import { sealJson } from '../../conversations/sealing'
import { commentAreasOf, pictureOf, type AreaPictureDeps } from '../areaPictures'
import { partFilterFrom } from '../../conversations/members/parts'

const loc = { ownerType: 'project', ownerId: 'proj-0001' } as const
const PLACE = placeOfLocation(loc)
const PNG_B64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]).toString('base64')

const copy = (id: string, over: Record<string, unknown> = {}) => ({
  id, on: 'shot.png in Storefront', file: { loc, path: 'files/shot.png' }, sourcePlace: PLACE, by: { id: 'sam', name: 'Sam' },
  says: 'this button', part: { kind: 'area', area: [0.1, 0.1, 0.2, 0.2] }, fingerprint: 'sha256:aa', replies: [], earlier: 0, ...over,
})

function deps(bodies: unknown[], answer: FileCutPictureResult = { ok: true, mediaType: 'image/png', data: PNG_B64, width: 1, height: 1, fingerprint: 'sha256:aa' }) {
  const asked: unknown[] = []
  const d: AreaPictureDeps = {
    bodies: vi.fn(async () => bodies.map(b => sealJson(b))),
    ask: vi.fn(async (file, area) => { asked.push({ file, area }); return answer }),
  }
  return { d, asked }
}

const everyone = { seesPlaces: vi.fn(async () => true) }
const nobody = { seesPlaces: vi.fn(async () => false) }

describe("the comments on an image's area a turn answers @SC-2258", () => {
  it("lists each comment on a place's image file once, and cuts its area through the file's site", async () => {
    const { d, asked } = deps([{ text: 'a', commentCopies: [copy('c1'), copy('c1')] }, { text: 'b', commentCopies: [copy('c2')] }])
    const areas = await commentAreasOf('conv', ['m1', 'm2'], everyone, d)
    expect(areas.map(a => a.commentId)).toEqual(['c1', 'c2'])
    const got = await areas[0].cut()
    expect(got).toMatchObject({ image: { mediaType: 'image/png' }, changed: false })
    expect(asked).toEqual([{ file: { space: 'place', loc, path: 'files/shot.png' }, area: [0.1, 0.1, 0.2, 0.2] }])
    expect(everyone.seesPlaces).toHaveBeenCalledWith([PLACE])
  })

  it("leaves out a part that is not an image's area: lines, a PDF page's area, a file that is no image, an attachment", async () => {
    const { d } = deps([{ commentCopies: [
      copy('lines', { part: { kind: 'lines', lines: [1, 1], text: 'x' } }),
      copy('pdf', { file: { loc, path: 'files/doc.pdf' }, part: { kind: 'area', area: [0, 0, 1, 1], page: 2 } }),
      copy('notimage', { file: { loc, path: 'files/notes.md' } }),
      copy('attachment', { file: { attachment: 'att1' }, sourcePlace: null }),
    ] }])
    expect(await commentAreasOf('conv', ['m1'], everyone, d)).toEqual([])
  })

  it("lists an artefact's image with no picture, and asks no site for it", async () => {
    const { d } = deps([{ commentCopies: [copy('art', { file: { artefact: 'a1', path: 'mock.png' }, sourcePlace: null })] }])
    const areas = await commentAreasOf('conv', ['m1'], everyone, d)
    expect(areas.map(a => a.commentId)).toEqual(['art'])
    expect(await areas[0].cut()).toBeNull()
    expect(d.ask).not.toHaveBeenCalled()
  })

  it("asks the site nothing, and gives no picture, when a reader of the part cannot access the file's place", async () => {
    const { d } = deps([{ commentCopies: [copy('c1')] }])
    const [area] = await commentAreasOf('conv', ['m1'], nobody, d)
    expect(await area.cut()).toBeNull()
    expect(d.ask).not.toHaveBeenCalled()
  })

  it('asks the site nothing without the part the turn answers in', async () => {
    const { d } = deps([{ commentCopies: [copy('c1')] }])
    const [area] = await commentAreasOf('conv', ['m1'], undefined, d)
    expect(await area.cut()).toBeNull()
    expect(d.ask).not.toHaveBeenCalled()
  })

  it('reads no message when the turn answers none', async () => {
    const { d } = deps([])
    expect(await commentAreasOf('conv', [], everyone, d)).toEqual([])
    expect(d.bodies).not.toHaveBeenCalled()
  })

  it('says the file changed since the comment when the site cut from other content', async () => {
    const { d } = deps([{ commentCopies: [copy('c1')] }], { ok: true, mediaType: 'image/png', data: PNG_B64, width: 1, height: 1, fingerprint: 'sha256:bb' })
    const [area] = await commentAreasOf('conv', ['m1'], everyone, d)
    expect(await area.cut()).toMatchObject({ changed: true })
  })

  it("gives no picture when the site refuses", async () => {
    const { d } = deps([{ commentCopies: [copy('c1')] }], { ok: false, refusal: 'outside' })
    const [area] = await commentAreasOf('conv', ['m1'], everyone, d)
    expect(await area.cut()).toBeNull()
  })
})

describe("access asked through the part's own filter", () => {
  const OTHER = placeOfLocation({ ownerType: 'project', ownerId: 'proj-0002' })
  const filter = (access: Record<string, string[]>) => {
    const readers = new Map(Object.entries(access).map(([id, places]) => [id, new Set(places)] as const))
    return partFilterFrom(null, readers, async () => readers)
  }

  it("asks the site when every reader of the part can access the file's place", async () => {
    const { d } = deps([{ commentCopies: [copy('c1')] }])
    const [area] = await commentAreasOf('conv', ['m1'], filter({ sam: [PLACE], kim: [PLACE, OTHER] }), d)
    expect(await area.cut()).not.toBeNull()
    expect(d.ask).toHaveBeenCalledTimes(1)
  })

  it("asks the site nothing when one reader of the part cannot, and the turn gets no picture", async () => {
    const { d } = deps([{ commentCopies: [copy('c1')] }])
    const [area] = await commentAreasOf('conv', ['m1'], filter({ sam: [PLACE], kim: [OTHER] }), d)
    expect(await area.cut()).toBeNull()
    expect(d.ask).not.toHaveBeenCalled()
  })
})

describe("the site's answer", () => {
  const ok = { ok: true as const, width: 1, height: 1, fingerprint: 'sha256:aa' }
  it('is taken only as a PNG or JPEG within the size allowed', () => {
    expect(pictureOf({ ...ok, mediaType: 'image/png', data: PNG_B64 })).toMatchObject({ mediaType: 'image/png' })
    expect(pictureOf({ ...ok, mediaType: 'image/svg+xml' as never, data: PNG_B64 })).toBeNull()
    expect(pictureOf({ ...ok, mediaType: 'image/png', data: '' })).toBeNull()
    const huge = 'A'.repeat(Math.ceil(CUT_PICTURE_LIMITS.pictureBytes / 3) * 4 + 4)
    expect(pictureOf({ ...ok, mediaType: 'image/png', data: huge })).toBeNull()
    expect(pictureOf({ ok: false, refusal: 'busy' })).toBeNull()
    expect(pictureOf(null as never)).toBeNull()
  })
})
