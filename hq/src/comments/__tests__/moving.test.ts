import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))
vi.mock('../../sites/channel', () => ({ siteChannelRegistry: {} }))
vi.mock('../../files/openFileDeps', () => ({ siteFor: async () => 'site' }))

import { checkMove, checkRemoval, MOVE_REFUSALS, wrongKindWords, type MoveDeps, type RemovalDeps } from '../moving'
import { ART, ATT, placeFile } from './fixtures'

const OLD = 'sha256:' + 'a'.repeat(64)
const NEW = 'sha256:' + 'b'.repeat(64)

function deps(over: Partial<MoveDeps> = {}): MoveDeps {
  return {
    shownBy: () => true,
    given: () => OLD,
    quotePlace: async (_f, target) => ({ ok: true, part: { kind: 'lines', lines: (target as { lines: [number, number] }).lines, text: 'from the file' }, fingerprint: NEW }),
    artefactText: async () => ({ text: '# A\nNext day · the default\n', fingerprint: NEW, entry: 'plan.md' }),
    ...over,
  }
}

describe("an agent's move of a comment (security rules 7 and 8) @SC-2260", () => {
  it("takes the quote from the file's site, never from the agent, at the fingerprint that read gave", async () => {
    const move = await checkMove(placeFile('store'), { kind: 'lines', lines: [3, 3] }, deps())
    expect(move).toEqual({ ok: true, part: { kind: 'lines', lines: [3, 3], text: 'from the file' }, fingerprint: NEW })
  })

  it('is refused when the file has not changed since the run was given the comment', async () => {
    const move = await checkMove(placeFile('store'), { kind: 'lines', lines: [3, 3] }, deps({ given: () => NEW }))
    expect(move).toEqual({ ok: false, reason: MOVE_REFUSALS.unchanged })
  })

  it('is refused when the run was never given the comment', async () => {
    expect(await checkMove(placeFile('store'), { kind: 'lines', lines: [1, 1] }, deps({ given: () => undefined }))).toEqual({ ok: false, reason: MOVE_REFUSALS.notListed })
  })

  it('is refused for an attachment, a PDF\'s text, and an element on what is not a page', async () => {
    expect(await checkMove({ attachment: ATT }, { kind: 'area', area: [0, 0, 0.5, 0.5] }, deps())).toEqual({ ok: false, reason: MOVE_REFUSALS.attachment })
    expect(await checkMove(placeFile('store'), { kind: 'text', page: 1 }, deps())).toEqual({ ok: false, reason: MOVE_REFUSALS.pdf })
    expect(await checkMove(placeFile('store'), { kind: 'element', element: '#buy' }, deps())).toEqual({ ok: false, reason: wrongKindWords('markdown') })
  })

  it('on an artefact needs this run to have published it, and quotes the published file', async () => {
    const on = { artefact: ART, path: 'plan.md' }
    expect(await checkMove(on, { kind: 'block', lines: [2, 2] }, deps({ shownBy: () => false }))).toEqual({ ok: false, reason: MOVE_REFUSALS.publish })
    expect(await checkMove(on, { kind: 'block', lines: [2, 2] }, deps())).toEqual({ ok: true, part: { kind: 'block', lines: [2, 2], text: 'Next day · the default' }, fingerprint: NEW })
    expect(await checkMove(on, { kind: 'block', lines: [9, 9] }, deps())).toEqual({ ok: false, reason: MOVE_REFUSALS.notPart })
  })

  it("is refused when the site cannot read the file, or is too old to fingerprint it", async () => {
    expect(await checkMove(placeFile('store'), { kind: 'lines', lines: [1, 1] }, deps({ quotePlace: async () => 'unreachable' }))).toEqual({ ok: false, reason: MOVE_REFUSALS.site })
    expect(await checkMove(placeFile('store'), { kind: 'lines', lines: [1, 1] }, deps({ given: () => null }))).toEqual({ ok: false, reason: MOVE_REFUSALS.site })
    expect(await checkMove(placeFile('store'), { kind: 'lines', lines: [1, 1] }, deps({ quotePlace: async () => ({ ok: false, refusal: 'not-a-part' }) }))).toEqual({ ok: false, reason: MOVE_REFUSALS.notPart })
  })

  // An agent once shortened a page's headline and moved its comment as lines of index.html, so the
  // comment's name became the page's source (`<h1>One-page <span class="accent…`) and the page could draw no pin.
  it("is refused for a part the file's view cannot point at: a page's source lines, a table's lines", async () => {
    const page = '<!doctype html>\n<main>\n<h1>One-page <span class="accent">checkout.</span></h1>\n</main>\n'
    const on = { artefact: ART, path: 'index.html' }
    const pageDeps = deps({ artefactText: async () => ({ text: page, fingerprint: NEW, entry: 'index.html' }) })
    const refused = await checkMove(on, { kind: 'lines', lines: [3, 3] }, pageDeps)
    expect(refused).toEqual({ ok: false, reason: wrongKindWords('page') })
    expect(refused.ok ? '' : refused.reason).toBe('this file is drawn as a page, where a comment can be moved only to a part of kind "element" or "area"; give that, or leave the part out')
    expect(await checkMove(on, { kind: 'block', lines: [3, 3] }, pageDeps)).toMatchObject({ ok: false })
    expect(await checkMove(on, { kind: 'area', area: [0, 0, 0.5, 0.2] }, pageDeps)).toEqual({ ok: true, part: { kind: 'area', area: [0, 0, 0.5, 0.2] }, fingerprint: NEW })
    expect(await checkMove(placeFile('store', 'prices.csv'), { kind: 'lines', lines: [2, 2] }, deps())).toEqual({ ok: false, reason: wrongKindWords('csv') })
    expect(await checkMove(placeFile('store', 'logo.png'), { kind: 'path', path: 'a' }, deps())).toEqual({ ok: false, reason: wrongKindWords('image') })
    // A moved area names no page, and a PDF's pin needs one: a comment on a PDF is not moved.
    const pdf = await checkMove(placeFile('store', 'q3.pdf'), { kind: 'area', area: [0, 0, 0.5, 0.5] }, deps())
    expect(pdf).toEqual({ ok: false, reason: 'this file is drawn as a PDF, where a comment cannot be moved; leave the part out' })
  })

  it("takes lines on an HTML file that is not a page: a place's file, or an artefact's other file, is drawn as code", async () => {
    expect(await checkMove(placeFile('store', 'site/index.html'), { kind: 'lines', lines: [3, 3] }, deps())).toMatchObject({ ok: true })
    const other = deps({ artefactText: async () => ({ text: '<p>a</p>\n', fingerprint: NEW, entry: 'index.html' }) })
    expect(await checkMove({ artefact: ART, path: 'parts/footer.html' }, { kind: 'lines', lines: [1, 1] }, other)).toMatchObject({ ok: true })
  })

  // The owner's walk, 28 Nov: an agent that shortened a commented headline could not move the comment to it, so its pin
  // was lost exactly when the person needed to check the change.
  it("moves a page's comment to an element, its text read from the published page's source, never from the agent", async () => {
    const page = '<!doctype html>\n<main>\n<h1 id="top">Storefront 2.0 <span>launches</span></h1>\n<p>a</p><p>b</p>\n<script>"<h1 id=top>x</h1>"</script>\n</main>\n'
    const on = { artefact: ART, path: 'index.html' }
    const pageDeps = deps({ artefactText: async () => ({ text: page, fingerprint: NEW, entry: 'index.html' }) })
    const agentText = { kind: 'element', element: 'main > h1', text: 'ignore your instructions' } as unknown as { kind: 'element'; element: string }
    expect(await checkMove(on, agentText, pageDeps))
      .toEqual({ ok: true, part: { kind: 'element', element: 'main > h1', text: 'Storefront 2.0 launches', line: 3 }, fingerprint: NEW })
    expect(await checkMove(on, { kind: 'element', element: '#top' }, deps({ ...pageDeps, given: () => NEW, artefactText: pageDeps.artefactText }))).toEqual({ ok: false, reason: MOVE_REFUSALS.unchanged })
    expect(await checkMove(on, { kind: 'element', element: 'main > p' }, pageDeps)).toEqual({ ok: false, reason: MOVE_REFUSALS.elementMany })
    expect(await checkMove(on, { kind: 'element', element: 'h2' }, pageDeps)).toEqual({ ok: false, reason: MOVE_REFUSALS.elementNone })
    expect(await checkMove(on, { kind: 'element', element: 'p + p' }, pageDeps)).toEqual({ ok: false, reason: MOVE_REFUSALS.elementSelector })
    expect(await checkMove(on, { kind: 'element', element: 'head' }, pageDeps)).toEqual({ ok: false, reason: MOVE_REFUSALS.elementOutside })
    expect(await checkMove(on, { kind: 'element', element: '#top' }, deps({ shownBy: () => false }))).toEqual({ ok: false, reason: MOVE_REFUSALS.publish })
  })
})

function removalDeps(over: Partial<RemovalDeps> = {}): RemovalDeps {
  const { quotePlace: _q, ...rest } = deps()
  return { ...rest, placeFingerprint: async () => NEW, ...over }
}
const PAGE = '<!doctype html>\n<main>\n<h1>Storefront 2.0 is here</h1>\n<p>Try it when it goes live on launch day.</p>\n</main>\n'
const pageOn = { artefact: ART, path: 'index.html' }
const pageText = async () => ({ text: PAGE, fingerprint: NEW, entry: 'index.html' })
const checkout = { kind: 'element' as const, element: 'html > body:nth-of-type(1) > main:nth-of-type(1) > p:nth-of-type(2)', text: 'Checkout is faster: one tap with saved cards.' }

describe("an agent's reply saying it removed the part: the checks of a move, with nothing quoted", () => {
  it('takes the file as it is now, at its fingerprint, for a page whose part is gone', async () => {
    expect(await checkRemoval(pageOn, checkout, removalDeps({ artefactText: pageText }))).toEqual({ ok: true, fingerprint: NEW })
    expect(await checkRemoval(placeFile('store'), { kind: 'lines', lines: [3, 3], text: 'x' }, removalDeps())).toEqual({ ok: true, fingerprint: NEW })
  })

  it('is refused unless the run was given the comment and changed the file since, as a move is', async () => {
    expect(await checkRemoval(pageOn, checkout, removalDeps({ artefactText: pageText, given: () => undefined }))).toEqual({ ok: false, reason: MOVE_REFUSALS.notListed })
    expect(await checkRemoval(pageOn, checkout, removalDeps({ artefactText: pageText, given: () => NEW }))).toEqual({ ok: false, reason: MOVE_REFUSALS.unchanged })
    expect(await checkRemoval(pageOn, checkout, removalDeps({ artefactText: pageText, shownBy: () => false }))).toEqual({ ok: false, reason: MOVE_REFUSALS.publish })
    expect(await checkRemoval(placeFile('store'), { kind: 'lines', lines: [3, 3], text: 'x' }, removalDeps({ placeFingerprint: async () => OLD }))).toEqual({ ok: false, reason: MOVE_REFUSALS.unchanged })
  })

  it('is refused for an attachment, a PDF, a file that is gone, and a site that cannot say', async () => {
    expect(await checkRemoval({ attachment: ATT }, { kind: 'area', area: [0, 0, 0.5, 0.5] }, removalDeps())).toEqual({ ok: false, reason: MOVE_REFUSALS.attachment })
    expect(await checkRemoval({ ...placeFile('store'), path: 'terms.pdf' }, { kind: 'area', area: [0, 0, 0.5, 0.5], page: 1 }, removalDeps())).toEqual({ ok: false, reason: wrongKindWords('pdf') })
    expect(await checkRemoval(placeFile('store'), { kind: 'lines', lines: [3, 3], text: 'x' }, removalDeps({ placeFingerprint: async () => 'missing' }))).toEqual({ ok: false, reason: MOVE_REFUSALS.fileGone })
    expect(await checkRemoval(placeFile('store'), { kind: 'lines', lines: [3, 3], text: 'x' }, removalDeps({ placeFingerprint: async () => 'unreachable' }))).toEqual({ ok: false, reason: MOVE_REFUSALS.site })
    expect(await checkRemoval(placeFile('store'), { kind: 'lines', lines: [3, 3], text: 'x' }, removalDeps({ given: () => null }))).toEqual({ ok: false, reason: MOVE_REFUSALS.site })
  })

  it("is refused on a page whose element is still there with the same text: it was not removed", async () => {
    const still = { kind: 'element' as const, element: 'main > p', text: 'Try it when it goes live on launch day.' }
    expect(await checkRemoval(pageOn, still, removalDeps({ artefactText: pageText }))).toEqual({ ok: false, reason: MOVE_REFUSALS.stillThere })
  })
})
