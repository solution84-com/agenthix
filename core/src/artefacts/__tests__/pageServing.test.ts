/** The wrapper and the guard a page artefact is served with (adr-0202; pageServing.ts). */
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  ARTEFACT_PAGE_GUARD_SCRIPT, ARTEFACT_WRAPPER_SCRIPT, ARTEFACT_WRAPPER_SCRIPT_HASH, ARTEFACT_WRAPPER_STYLE,
  ARTEFACT_WRAPPER_STYLE_HASH, artefactPageCorsOrigin, artefactWrapperDocument, artefactWrapperPolicy, withPageGuard,
  withoutResourceHints,
} from '../pageServing.js'

const hash = (s: string) => `sha256-${createHash('sha256').update(s).digest('base64')}`

describe("the page's wrapper @SC-2245", () => {
  it("runs only its own script and style, whose hashes its policy names", () => {
    expect(hash(ARTEFACT_WRAPPER_SCRIPT)).toBe(ARTEFACT_WRAPPER_SCRIPT_HASH)
    expect(hash(ARTEFACT_WRAPPER_STYLE)).toBe(ARTEFACT_WRAPPER_STYLE_HASH)
    const doc = artefactWrapperDocument('https://hq.example.com')
    expect(doc).toContain(`<script>${ARTEFACT_WRAPPER_SCRIPT}</script>`)
    expect(doc).toContain('sandbox="allow-scripts"')
  })

  it('frames only the relay\'s tickets on the files address, and is framed by hq alone', () => {
    const p = artefactWrapperPolicy({ appOrigin: 'https://hq.example.com', filesHost: 'files.example.com', ticket: 'a.b.c' })!
    expect(p).toContain("default-src 'none'")
    expect(p).toContain('frame-src files.example.com/t/;')
    expect(p).toContain('frame-ancestors https://hq.example.com')
    expect(p).not.toContain('unsafe')
  })

  it('names no host or ticket it cannot put in a policy safely', () => {
    expect(artefactWrapperPolicy({ appOrigin: 'https://hq', filesHost: 'evil; script-src *', ticket: 'a.b.c' })).toBeNull()
    expect(artefactWrapperPolicy({ appOrigin: 'https://hq', filesHost: 'files.example.com', ticket: 'a b' })).toBeNull()
  })
})

describe("the page's guard @SC-2245", () => {
  it('goes first, after a doctype so the page keeps its rendering mode', () => {
    expect(withPageGuard('<!DOCTYPE html><h1>x</h1>')).toBe(`<!DOCTYPE html><script>${ARTEFACT_PAGE_GUARD_SCRIPT}</script><h1>x</h1>`)
    expect(withPageGuard('<h1>x</h1>').startsWith(`<script>${ARTEFACT_PAGE_GUARD_SCRIPT}</script>`)).toBe(true)
  })

  it('takes away the WebRTC constructors for good', () => {
    expect(ARTEFACT_PAGE_GUARD_SCRIPT).toContain('RTCPeerConnection')
    expect(ARTEFACT_PAGE_GUARD_SCRIPT).toContain('configurable:false')
  })

  it('answers a page\'s own cross-origin reads only for an opaque origin', () => {
    expect(artefactPageCorsOrigin('null')).toBe('null')
    expect(artefactPageCorsOrigin('https://evil.example')).toBeNull()
    expect(artefactPageCorsOrigin(undefined)).toBeNull()
  })
})

describe("a page's resource hints (best effort against WebKit's preconnect)", () => {
  it('drops a preconnect, dns-prefetch or prerender, and a prefetch or preload of another origin', () => {
    const html = [
      '<link rel="preconnect" href="https://x.example">', "<link href='//y.example' rel='dns-prefetch'>",
      '<LINK REL=prerender HREF=https://z.example>', '<link rel="prefetch" href="https://a.example/p">',
      '<link rel="preload stylesheet" href="https://b.example/s.css" as="style">', '<link rel="modulepreload" href="//c.example/m.js">',
      '<link rel="preconnect" title="a > b" href="https://d.example">',
    ].join('')
    expect(withoutResourceHints(html)).toBe('')
  })

  it("keeps a page's own stylesheets, preloads and module preloads", () => {
    const own = '<link rel="stylesheet" href="style.css"><link rel="preload" href="data.json" as="fetch"><link rel="modulepreload" href="m.js"><link rel="icon" href="i.png">'
    expect(withoutResourceHints(own)).toBe(own)
  })

  it('drops them as the guard goes in', () => {
    expect(withPageGuard('<!doctype html><link rel=preconnect href=https://x.example><p>x</p>')).not.toContain('x.example')
  })
})
