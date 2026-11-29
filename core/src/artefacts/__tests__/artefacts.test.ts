import { describe, expect, it } from 'vitest'
import { isConversationStoreId } from '../../files/conversationFiles.js'
import {
  artefactContentId, artefactKindOf, artefactOfContentId, isArtefactId, makeArtefactId,
} from '../artefactRecord.js'
import { BundleMalformed, encodeBundleFrame, readBundle } from '../artefactProtocol.js'
import { ARTEFACT_PAGE_FRAME_SANDBOX, artefactPagePolicy, decideLink } from '../pagePolicy.js'
import { ARTEFACT_TOOL_DECLARATIONS, ARTEFACT_TOOL_NAME_SET } from '../artefactTools.js'

const SHA = 'a'.repeat(64)

describe("an artefact's id (artefacts spec section 3) @SC-2244", () => {
  it('is the time it was made and a random part, and sorts by creation', () => {
    const a = makeArtefactId(new Date('2026-11-23T10:15:00.123Z'), '9c8d7e6f')
    expect(a).toBe('20261123T101500123Z-9c8d7e6f')
    expect(isArtefactId(a)).toBe(true)
    expect(makeArtefactId(new Date('2026-11-23T10:15:00.124Z'), '00000000') > a).toBe(true)
  })

  it('and each publish\'s content id are ids the conversation store keeps folders for', () => {
    const a = makeArtefactId(new Date(), '01234567')
    const c = artefactContentId(a, 'deadbeef')
    expect(isConversationStoreId(a) && isConversationStoreId(c)).toBe(true)
    expect(artefactOfContentId(c)).toBe(a)
    expect(artefactOfContentId(`${a}_zz`)).toBeNull()
  })

  it('refuses what is not one', () => {
    for (const v of ['', '../x', '20261123T101500123Z-9C8D7E6F', 'x'.repeat(28), 3]) expect(isArtefactId(v)).toBe(false)
    expect(() => makeArtefactId(new Date(), 'nothex!!')).toThrow()
  })
})

describe("an artefact's kind comes from its entry @SC-2244", () => {
  it('maps every file kind to one of the card\'s kinds', () => {
    expect(artefactKindOf('page')).toBe('page')
    expect(artefactKindOf('markdown')).toBe('document')
    expect(artefactKindOf('csv')).toBe('data')
    expect(artefactKindOf('json')).toBe('data')
    expect(artefactKindOf('none')).toBe('other')
  })
})

describe('an artefact bundle @SC-2244', () => {
  it('reads back what was written, frame by frame', () => {
    const body = new TextEncoder().encode('<h1>hi</h1>')
    const bytes = concat(
      encodeBundleFrame({ t: 'manifest', folder: '/run/scratch/r/a', files: [{ path: 'index.html', size: body.length, sha256: SHA }] }),
      encodeBundleFrame({ t: 'file', path: 'index.html', size: body.length }, body),
      encodeBundleFrame({ t: 'end' }),
    )
    const frames = readBundle(bytes, 1 << 20)
    expect(frames.map(f => f.header.t)).toEqual(['manifest', 'file', 'end'])
    expect(new TextDecoder().decode(frames[1].body)).toBe('<h1>hi</h1>')
  })

  it('refuses a bundle cut short, with bytes after its end, over its cap, or with a header it does not know', () => {
    const end = encodeBundleFrame({ t: 'end' })
    const file = encodeBundleFrame({ t: 'file', path: 'a', size: 3 }, new Uint8Array(3))
    expect(() => readBundle(file, 1 << 20)).toThrow(BundleMalformed)
    expect(() => readBundle(file.subarray(0, file.length - 1), 1 << 20)).toThrow(BundleMalformed)
    expect(() => readBundle(concat(end, new Uint8Array([1])), 1 << 20)).toThrow(BundleMalformed)
    expect(() => readBundle(concat(file, end), 4)).toThrow(BundleMalformed)
    const odd = new TextEncoder().encode(JSON.stringify({ t: 'shell', cmd: 'x' }))
    const frame = new Uint8Array(4 + odd.length)
    new DataView(frame.buffer).setUint32(0, odd.length)
    frame.set(odd, 4)
    expect(() => readBundle(frame, 1 << 20)).toThrow(BundleMalformed)
  })

  it('never writes a frame whose bytes are not the size its header says', () => {
    expect(() => encodeBundleFrame({ t: 'file', path: 'a', size: 2 }, new Uint8Array(3))).toThrow()
  })
})

describe('a page artefact sends nothing out without a click (adr-0202, security rule 7) @SC-2245', () => {
  it('runs in a frame with scripts alone: no same-origin access, top navigation, pop-ups or forms', () => {
    expect(ARTEFACT_PAGE_FRAME_SANDBOX).toBe('allow-scripts')
    for (const token of ['allow-same-origin', 'allow-top-navigation', 'allow-popups', 'allow-forms']) {
      expect(ARTEFACT_PAGE_FRAME_SANDBOX).not.toContain(token)
    }
  })

  it('is served with a policy that allows requests only to its own address, no form posts and no other frame', () => {
    const p = artefactPagePolicy('https://hq.example.com')
    expect(p).toContain("connect-src 'self'")
    expect(p).toContain("form-action 'none'")
    expect(p).toContain("frame-src 'none'")
    expect(p).toContain("object-src 'none'")
    expect(p).toContain("frame-ancestors 'self' https://hq.example.com")
    expect(p).toContain("webrtc 'block'")
    expect(p).toContain('sandbox allow-scripts')
    expect(p).not.toMatch(/allow-same-origin|allow-popups|allow-forms|allow-top-navigation/)
  })
})

describe('a link a person clicks in a page (security rule 8) @SC-2245', () => {
  const opts = { hqOrigin: 'https://hq.example.com', clicked: true }

  it("opens straight away for hq's own address and the allow-list", () => {
    expect(decideLink('https://hq.example.com/projects/x', opts)).toEqual({ action: 'open', href: 'https://hq.example.com/projects/x' })
    expect(decideLink('https://github.com/a/b/pull/1', opts).action).toBe('open')
    expect(decideLink('https://gist.github.com/a', opts).action).toBe('open')
  })

  it('asks first, with the full address, for anywhere else', () => {
    expect(decideLink('https://evil.example/?d=secret', opts)).toEqual({ action: 'confirm', href: 'https://evil.example/?d=secret' })
    expect(decideLink('https://github.com.evil.example/', opts).action).toBe('confirm')
    expect(decideLink('http://github.com/', opts).action).toBe('confirm')
    expect(decideLink('https://user:pw@github.com/', opts).action).toBe('confirm')
  })

  it('asks first for every address when no click came with it, and opens no other scheme', () => {
    expect(decideLink('https://github.com/', { ...opts, clicked: false }).action).toBe('confirm')
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'not a url', 42]) {
      expect(decideLink(bad, opts).action).toBe('refuse')
    }
  })
})

describe('the artefact tools', () => {
  it('are the six the spec names, each acting for the calling run', () => {
    expect([...ARTEFACT_TOOL_NAME_SET].sort()).toEqual(
      ['artefact_copy', 'artefact_delete', 'artefact_list', 'artefact_new', 'artefact_open', 'artefact_show'])
    expect(ARTEFACT_TOOL_DECLARATIONS.every(d => d.runIdFromCaller)).toBe(true)
    expect(ARTEFACT_TOOL_DECLARATIONS.find(d => d.name === 'artefact_copy')?.args.to).toBeDefined()
  })
})

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}
