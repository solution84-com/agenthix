import { describe, expect, it } from 'vitest'
import { DIAGRAM_PREVIEW_LIMIT } from '@agenthix/core/diagram-viewer'
import { readDiagramAddress } from '../address'
import { readDrawSource, readDrawState } from '../frameMessages'
import { readSource } from '../readSource'
import { fontSettings, siteConfig } from '../draw/config'
import { arrowInSource } from '../draw/names'

const T = '/t/aaa.bbb.ccc'

describe('the diagram viewer’s address', () => {
  it('takes a ticket’s path, or a file inside a folder ticket, and nothing else', () => {
    expect(readDiagramAddress(`#link=${T}&theme=dark`)).toEqual({ ticketPath: T, theme: 'dark' })
    expect(readDiagramAddress(`#link=${encodeURIComponent(`${T}/plans/flow.mmd`)}`)).toEqual({ ticketPath: `${T}/plans/flow.mmd`, theme: 'light' })
    for (const bad of ['', '#link=https://evil.org/t/a.b.c', '#link=//evil.org/t/a.b.c', `#link=${T}/../x`, `#link=${T}/./x`,
      `#link=${T}?x=1`, '#link=/viewer/diagram', `#link=${T}//x`]) {
      expect(readDiagramAddress(bad), bad).toBeNull()
    }
  })
})

describe('the messages between the viewer and its drawing', () => {
  it('reads only their own shapes', () => {
    expect(readDrawState({ type: 'agenthix:diagram-draw-state', state: 'drawn', extra: 1 })).toEqual({ type: 'agenthix:diagram-draw-state', state: 'drawn' })
    expect(readDrawState({ type: 'agenthix:diagram-draw-state', state: 'failed', reason: 'odd' })?.reason).toBe('unreadable')
    expect(readDrawState({ type: 'agenthix:diagram-draw-state', state: 'other' })).toBeNull()
    expect(readDrawSource({ type: 'agenthix:diagram-draw-source', text: 'graph TD', theme: 'x' })).toEqual({ type: 'agenthix:diagram-draw-source', text: 'graph TD', theme: 'light' })
    expect(readDrawSource({ type: 'agenthix:diagram-draw-source', text: 3 })).toBeNull()
  })
})

describe('reading the source', () => {
  const answer = (status: number, body: Uint8Array | string) => async () => new Response(status === 416 ? null : body, { status })
  it('reads up to the limit, says too large past it, and asks for one byte past it with no credentials', async () => {
    let asked: RequestInit | undefined
    const ok = await readSource('https://f/t/a.b.c', async (_u, init) => { asked = init; return new Response('graph TD', { status: 206 }) })
    expect(ok).toEqual({ ok: true, text: 'graph TD' })
    expect(asked?.credentials).toBe('omit')
    expect((asked?.headers as Record<string, string>).Range).toBe(`bytes=0-${DIAGRAM_PREVIEW_LIMIT}`)
    expect(await readSource('x', answer(206, new Uint8Array(DIAGRAM_PREVIEW_LIMIT + 1)))).toEqual({ ok: false, reason: 'too-large' })
    expect(await readSource('x', answer(200, new Uint8Array([0xff, 0xfe, 0x00])))).toEqual({ ok: false, reason: 'unreadable' })
    expect(await readSource('x', answer(409, ''))).toEqual({ ok: false, reason: 'changed' })
    expect(await readSource('x', answer(403, ''))).toEqual({ ok: false, reason: 'unavailable' })
    expect(await readSource('x', async () => { throw new Error('down') })).toEqual({ ok: false, reason: 'unavailable' })
  })
})

describe('Mermaid’s settings', () => {
  it('are strict, capped, and keep every loosening setting from a diagram’s own text', () => {
    const config = siteConfig('dark', { sequence: { actorFontFamily: 'x', noteFontFamily: 'y' }, fontFamily: 'z' })
    expect(config).toMatchObject({ securityLevel: 'strict', startOnLoad: false, maxTextSize: DIAGRAM_PREVIEW_LIMIT, theme: 'dark', suppressErrorRendering: true })
    for (const key of ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'maxEdges', 'suppressErrorRendering', 'dompurifyConfig',
      'themeCSS', 'themeVariables', 'fontFamily', 'altFontFamily', 'htmlLabels', 'actorFontFamily', 'noteFontFamily']) {
      expect(config.secure, key).toContain(key)
    }
    expect([...fontSettings({ a: { b: { messageFontFamily: 1 } }, fontSize: 3 })]).toEqual(['messageFontFamily'])
  })
})

describe('an arrow’s name', () => {
  it('is the arrow as the source writes it between its two boxes', () => {
    const source = 'flowchart LR\n%% Cart --> Coupon in a comment\n  Cart-->Coupon\n  Coupon -->|applies| Total\n  Total -.-> Done\n  A -- text --> B'
    expect(arrowInSource(source, 'Cart', 'Coupon')).toBe('Cart-->Coupon')
    expect(arrowInSource(source, 'Coupon', 'Total')).toBe('Coupon -->|applies| Total')
    expect(arrowInSource(source, 'Total', 'Done')).toBe('Total -.-> Done')
    expect(arrowInSource(source, 'A', 'B')).toBe('A -- text --> B')
    expect(arrowInSource(source, 'Cart', 'Total')).toBeNull()
    expect(arrowInSource('flowchart LR\n  Cart[Your cart] --> Coupon{Coupon?}\n  Coupon((c)):::warn -->|yes| Total', 'Cart', 'Coupon')).toBe('Cart[Your cart] --> Coupon')
    expect(arrowInSource('flowchart LR\n  Coupon((c)):::warn -->|yes| Total', 'Coupon', 'Total')).toBe('Coupon((c)):::warn -->|yes| Total')
    expect(arrowInSource('flowchart LR\n  MyCart --> Coupon', 'Cart', 'Coupon')).toBeNull()
  })
})
