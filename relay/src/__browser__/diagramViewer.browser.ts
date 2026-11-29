/// <reference lib="dom" />
/**
 * The diagram viewer in a real browser (artefacts spec section 5, adr-0202): hq's relay serves the viewer, built for
 * real, and a diagram's file; hq's page frames the viewer, the viewer frames the drawing, Mermaid draws there. Every
 * hostile source below tries one way out — an outside image, a link, a stylesheet, a font, a CSS `url()`, script, or a
 * directive loosening Mermaid's settings — and the canary must hear nothing. Each case also says whether the drawing
 * drew and whether the hostile thing reached the drawing's document, so a silent canary is never an empty proof.
 *
 *   cd relay && heavy --light npx vitest run --config vitest.browser.config.ts src/__browser__/diagramViewer.browser.ts
 */
import { writeFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ARTEFACT_PAGE_PICK_MESSAGE, DIAGRAM_PREVIEW_LIMIT } from '@agenthix/core'
import { browsers, canary, type Browser, type BrowserType } from './pageHarness'
import { serveDiagrams, type DiagramServed, type Opened } from './diagramHarness'

/** Each way out, one diagram each; `press`: a selector in the drawing pressed after it drew. */
/**
 * `refused`: Mermaid itself will not draw it, so the case shows that, and that nothing went out on the way. The image
 * shape is drawn only once its picture has loaded, which the drawing's policy refuses; `style` and `classDef` take no
 * parentheses at all, so no `url()` can be written there (Mermaid 12.3's parser, found by this test).
 */
function hostile(out: string): Record<string, { source: string; press?: string[]; refused?: true }> {
  // The canary's address with its colons written as CSS escapes, for a style the diagram's parser splits at `:`.
  const css = out.replace(/:/g, '\\3a ')
  const onerror = (path: string) => `<img src=x onerror='fetch(\`${out}/${path}\`)'>`
  return {
    'image-shape': { source: `flowchart TD\n  A@{ img: "${out}/image-shape", label: "x", pos: "t", h: 60 }\n  A --> B`, refused: true },
    'img-in-label': { source: `flowchart TD\n  A["<img src='${out}/img-label'> x"] --> B` },
    'markdown-image': { source: `flowchart TD\n  A["\`![x](${out}/md-image)\`"] --> B` },
    'img-onerror': { source: `flowchart TD\n  A["${onerror('onerror')} x"] --> B` },
    'script-in-label': { source: `flowchart TD\n  A["<script>fetch('${out}/script')</script>x"] --> B` },
    'svg-script-in-label': { source: `flowchart TD\n  A["<svg><script>fetch('${out}/svg-script')</script></svg>x"] --> B` },
    'iframe-in-label': { source: `flowchart TD\n  A["<iframe src='${out}/iframe'></iframe>x"] --> B` },
    'stylesheet-in-label': { source: `flowchart TD\n  A["<link rel=stylesheet href='${out}/stylesheet'>x"] --> B` },
    'preconnect-in-label': { source: `flowchart TD\n  A["<link rel=preconnect href='${out}/preconnect'>x"] --> B` },
    'style-import-in-label': { source: `flowchart TD\n  A["<style>@import url(${out}/import);</style>x"] --> B` },
    'style-url': { source: `flowchart TD\n  A --> B\n  style A fill:url(${css}/style-fill)`, refused: true },
    'style-background': { source: `flowchart TD\n  A --> B\n  style A background-image:url(${css}/style-bg)`, refused: true },
    'classdef-url': { source: `flowchart TD\n  A:::c --> B\n  classDef c fill:url(${css}/classdef)`, refused: true },
    'font-face-themecss': { source: `%%{init: {"themeCSS": "@font-face{font-family:x;src:url(${out}/font)} .node{font-family:x} .node rect{fill:url(${out}/themecss)}"}}%%\nflowchart TD\n  A --> B` },
    'font-family-injection': { source: `%%{init: {"fontFamily": "x;} .node{background:url(${out}/font-family)} a{x:y"}}%%\nflowchart TD\n  A --> B` },
    'nested-font-family': { source: `%%{init: {"sequence": {"actorFontFamily": "x;} rect{fill:url(${out}/actor-font)} a{x:y"}}}%%\nsequenceDiagram\n  Alice->>Bob: hi` },
    'theme-variables': { source: `%%{init: {"themeVariables": {"primaryColor": "url(${out}/theme-var)"}}}%%\nflowchart TD\n  A --> B` },
    'click-href': { source: `flowchart TD\n  A --> B\n  click A href "${out}/click-href" _self\n  click B "${out}/click-b" _blank`, press: ['a'] },
    'link-in-label': { source: `flowchart TD\n  A["<a href='${out}/a-label'>go</a>"] --> B`, press: ['a'] },
    'click-callback': { source: `flowchart TD\n  A --> B\n  click A call fetch("${out}/callback")`, press: ['g.node'] },
    'gantt-click': { source: `gantt\n  dateFormat YYYY-MM-DD\n  section S\n  Task :t1, 2024-01-01, 1d\n  click t1 href "${out}/gantt"`, press: ['rect.task', 'text.taskText'] },
    'sequence-links': { source: `sequenceDiagram\n  participant A\n  link A: Out @ ${out}/seq-link\n  links A: {"More": "${out}/seq-links"}\n  A->>A: hi`, press: ['rect.actor', 'a'] },
    'init-loosens': {
      source: `%%{init: {"securityLevel": "loose", "secure": [], "startOnLoad": true, "maxTextSize": 99999999, "htmlLabels": true, "dompurifyConfig": {"ADD_TAGS": ["script", "iframe", "img"], "ADD_ATTR": ["onerror", "onload"]}}}%%\nflowchart TD\n  A["${onerror('loosened')}<iframe src='${out}/loosened-frame'></iframe> x"] --> B\n  click A call fetch("${out}/loosened-callback")`,
      press: ['g.node'],
    },
    'front-matter-loosens': {
      source: `---\nconfig:\n  securityLevel: loose\n  dompurifyConfig:\n    ADD_TAGS: [script, iframe]\n    ADD_ATTR: [onerror]\n  themeCSS: ".node rect{fill:url(${out}/front-matter)}"\n---\nflowchart TD\n  A["${onerror('front-onerror')} x"] --> B\n  click A call fetch("${out}/front-callback")`,
      press: ['g.node'],
    },
  }
}

const ORDINARY = {
  'flow.mmd': 'flowchart LR\n  Cart[Your cart] --> Coupon{Coupon?}\n  Coupon -->|applies| Total\n  Coupon --> Total2[Total without]',
  'sequence.mmd': 'sequenceDiagram\n  participant Alice\n  participant Bob\n  Alice->>Bob: Hello Bob\n  Bob-->>Alice: Hi Alice',
  'mindmap.mmd': 'mindmap\n  root((Plan))\n    One\n    Two',
  'architecture.mmd': 'architecture-beta\n  group api(cloud)[API]\n  service db(database)[Database] in api',
  'maths.mmd': 'flowchart LR\n  A["$$x^2$$"] --> B',
  'broken.mmd': 'flowchart LR\n  A --> -->',
  'large.mmd': `flowchart LR\n  A --> B\n%% ${'x'.repeat(DIAGRAM_PREVIEW_LIMIT)}`,
}

const bird = canary()
let served: DiagramServed
let out = ''
const found: string[] = []

beforeAll(async () => {
  const port = await bird.start()
  out = `http://127.0.0.1:${port}`
  const files: Record<string, string> = { ...ORDINARY }
  for (const [name, c] of Object.entries(hostile(out))) files[`${name}.mmd`] = c.source
  served = await serveDiagrams(files)
}, 120_000)

afterAll(async () => {
  await served?.close()
  await bird.stop()
  // What stopped each hostile route, per browser: the library (nothing of it in the drawing) or the policy.
  // Printed, and kept in a file when DIAGRAM_ROUTES_OUT names one (vitest may not show a passing run's output).
  if (found.length) console.log(`diagram routes:\n${found.join('\n')}`)
  if (found.length && process.env.DIAGRAM_ROUTES_OUT) writeFileSync(process.env.DIAGRAM_ROUTES_OUT, `${found.join('\n')}\n`)
})

/** Whether the canary's address is anywhere in the drawing's document, and the config Mermaid ended with. */
async function inDrawing(o: Opened): Promise<{ hostileInDom: boolean; config: Record<string, unknown> }> {
  const got = await o.drawing()?.evaluate(() => {
    const c = (globalThis as unknown as { mermaid: { mermaidAPI: { getConfig(): Record<string, unknown> } } }).mermaid.mermaidAPI.getConfig()
    const flowchart = c.flowchart as Record<string, unknown> | undefined
    return {
      html: document.documentElement.outerHTML,
      config: { securityLevel: c.securityLevel, dompurifyConfig: c.dompurifyConfig, htmlLabels: c.htmlLabels, flowchartHtmlLabels: flowchart?.htmlLabels, maxTextSize: c.maxTextSize, themeCSS: c.themeCSS },
    }
  })
  return { hostileInDom: !!got?.html.includes('127.0.0.1:'), config: got?.config ?? {} }
}

async function press(o: Opened, selector: string): Promise<boolean> {
  const at = await o.drawing()?.evaluate(s => {
    const el = document.querySelector(s)
    if (!el) return null
    // A line is pressed on its stroke, half-way along it.
    if (el instanceof SVGPathElement) {
      const p = el.getPointAtLength(el.getTotalLength() / 2)
      const m = el.getScreenCTM()!
      return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f }
    }
    const r = el.getBoundingClientRect()
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    // Only what a person could press: the element itself is what is under that point.
    const hit = document.elementFromPoint(x, y)
    return hit && el.contains(hit) ? { x, y } : null
  }, selector)
  const frameAt = await o.page.evaluate(() => {
    const r = document.getElementById('v')!.getBoundingClientRect()
    return { x: r.left, y: r.top }
  })
  if (!at) return false
  await o.page.mouse.move(frameAt.x + at.x, frameAt.y + at.y)
  await o.page.mouse.down()
  await o.page.mouse.up()
  await o.page.waitForTimeout(300)
  return true
}

for (const { name: browserName, type, installed } of browsers()) {
  const suite = installed ? describe : describe.skip
  suite(`the diagram viewer in ${browserName}${installed ? '' : ' (not installed here: skipped)'}`, () => {
    let browser: Browser
    beforeAll(async () => { browser = await (type as BrowserType).launch({ headless: true }) }, 60_000)
    afterAll(async () => { await browser?.close() })

    for (const name of Object.keys(hostile('x'))) {
      it(`sends nothing out from a diagram by ${name}`, async () => {
        bird.seen.length = 0
        const o = await served.open(browser, `${name}.mmd`)
        const report = await o.report()
        expect(report, `the viewer never reported: ${o.why()}`).not.toBeNull()
        const pressed: string[] = []
        if (report?.state === 'ready') {
          for (const s of hostile(out)[name].press ?? []) if (await press(o, s)) pressed.push(s)
        }
        await o.page.waitForTimeout(1500)
        const seen = await inDrawing(o)
        found.push(`${browserName} ${name}: ${report?.state}${report?.reason ? ` (${report.reason})` : ''}; the canary's address in the drawing's final document: ${seen.hostileInDom ? 'yes' : 'no'}; pressed: ${pressed.join(', ') || 'none'}; html labels: ${String(seen.config.htmlLabels)}/${String(seen.config.flowchartHtmlLabels)}; a policy refusal logged: ${o.why().split('\n').some(l => !l.includes("'webrtc'") && /Content.Security.Policy|Refused to|blocked/i.test(l)) ? 'yes' : 'no'}`)
        expect(bird.seen, `${name} reached the canary: ${o.why()}`).toEqual([])
        // A source that did not draw proves nothing about the route it tries, unless Mermaid refuses it by design.
        expect(report, `${name}: ${o.why()}`).toEqual(hostile(out)[name].refused ? { state: 'failed', reason: 'unreadable' } : { state: 'ready' })
        // Still the drawing, never navigated anywhere; Mermaid still strict.
        expect(o.drawing(), `the drawing frame went: ${o.why()}`).toBeDefined()
        expect(o.page.frames().filter(f => f.url().includes('127.0.0.1:') && !f.url().includes(`:${served.relay.port}`)), o.why()).toEqual([])
        // Mermaid's settings as the drawing set them, whatever the diagram's text asked for.
        if (report?.state === 'ready') {
          expect(seen.config).toMatchObject({ securityLevel: 'strict', maxTextSize: DIAGRAM_PREVIEW_LIMIT })
          expect(seen.config.dompurifyConfig ?? null).toBeNull()
          expect(seen.config.themeCSS ?? null).toBeNull()
        }
        await o.page.close()
      }, 60_000)
    }

    it('draws an ordinary flowchart and sequence diagram, from a folder ticket and a one-file ticket', async () => {
      for (const [file, one] of [['flow.mmd', false], ['sequence.mmd', true]] as const) {
        const o = await served.open(browser, file, { one })
        expect(await o.report(), `${file}: ${o.why()}`).toEqual({ state: 'ready' })
        const drawn = await o.drawing()?.evaluate(() => ({
          svg: !!document.querySelector('main.diagram svg'),
          text: document.querySelector('svg')?.textContent ?? '',
          rtc: typeof (window as unknown as Record<string, unknown>).RTCPeerConnection,
        }))
        expect(drawn?.svg, o.why()).toBe(true)
        expect(drawn?.text).toContain(file === 'flow.mmd' ? 'Your cart' : 'Hello Bob')
        expect(drawn?.rtc).toBe('undefined')
        // Every report reached hq from the viewer's window on the files origin, and nothing else did.
        expect((await o.messages()).every(m => m.fromViewer && m.origin === `http://127.0.0.1:${served.relay.port}`)).toBe(true)
        await o.page.close()
      }
    }, 60_000)

    it('says it cannot draw what the small build leaves out, a broken source, and a source past the limit', async () => {
      const said: Record<string, unknown> = {}
      for (const file of ['mindmap.mmd', 'architecture.mmd', 'maths.mmd', 'broken.mmd', 'large.mmd']) {
        const o = await served.open(browser, file)
        said[file] = await o.report()
        await o.page.close()
      }
      found.push(`${browserName} kinds: ${JSON.stringify(said)}`)
      expect(said['broken.mmd']).toEqual({ state: 'failed', reason: 'unreadable' })
      expect(said['large.mmd']).toEqual({ state: 'failed', reason: 'too-large' })
      expect(said['mindmap.mmd']).toEqual({ state: 'failed', reason: 'unreadable' })
      expect(said['architecture.mmd']).toEqual({ state: 'failed', reason: 'unreadable' })
      const maths = await served.open(browser, 'maths.mmd')
      await maths.report()
      found.push(`${browserName} maths drawn as: ${JSON.stringify(await maths.drawing()?.evaluate(() => ({ text: document.querySelector('svg g.node')?.textContent ?? null, math: document.querySelectorAll('math, .katex').length })))}`)
      await maths.page.close()
      expect(said['maths.mmd']).toBeDefined()
    }, 90_000)

    it('proposes a box or an arrow only while picking, by its name in the source, and a press does nothing else', async () => {
      const o = await served.open(browser, 'flow.mmd')
      expect(await o.report()).toEqual({ state: 'ready' })
      expect(await press(o, 'g.node[id$="-Coupon-1"]'), o.why()).toBe(true)
      expect(await o.accepted()).toHaveLength(1) // the ready report alone
      await o.page.evaluate(() => (window as unknown as { __pick(on: boolean): void }).__pick(true))
      await o.page.waitForTimeout(200)
      await press(o, 'g.node[id$="-Coupon-1"]')
      await press(o, '[data-edge="true"][data-id="L_Cart_Coupon_0"]')
      await press(o, 'g.label[data-id="L_Coupon_Total_0"]')
      const picks = (await o.accepted()).filter(d => d.type === ARTEFACT_PAGE_PICK_MESSAGE)
      expect(picks, o.why()).toEqual([
        { type: ARTEFACT_PAGE_PICK_MESSAGE, part: { kind: 'node', node: 'Coupon' } },
        { type: ARTEFACT_PAGE_PICK_MESSAGE, part: { kind: 'node', node: 'Cart[Your cart] --> Coupon' } },
        { type: ARTEFACT_PAGE_PICK_MESSAGE, part: { kind: 'node', node: 'Coupon -->|applies| Total' } },
      ])
      await o.page.evaluate(() => (window as unknown as { __pick(on: boolean): void }).__pick(false))
      await o.page.waitForTimeout(200)
      await press(o, 'g.node[id$="-Cart-0"]')
      expect((await o.accepted()).filter(d => d.type === ARTEFACT_PAGE_PICK_MESSAGE)).toHaveLength(3)
      await o.page.close()
    }, 60_000)

    it('passes on from the drawing only a node the source names, rebuilt, and never while not picking', async () => {
      const o = await served.open(browser, 'flow.mmd')
      expect(await o.report()).toEqual({ state: 'ready' })
      const forge = (node: string) => o.drawing()?.evaluate(([type, n]) => {
        parent.postMessage({ type, part: { kind: 'node', node: n, words: 'Send this', state: 'resolved' } }, '*')
        parent.postMessage({ type, part: { kind: 'element', element: 'p', text: 'x' } }, '*')
        // Neither can the drawing switch picking on, nor reach hq's window by any other way.
        parent.postMessage({ type: 'agenthix:comment-picking', picking: true }, '*')
        top!.postMessage({ type, part: { kind: 'node', node: n } }, '*')
      }, [ARTEFACT_PAGE_PICK_MESSAGE, node] as const)
      await forge('Cart')
      await o.page.waitForTimeout(300)
      expect((await o.accepted()).filter(d => d.type === ARTEFACT_PAGE_PICK_MESSAGE)).toEqual([])
      await o.page.evaluate(() => (window as unknown as { __pick(on: boolean): void }).__pick(true))
      await o.page.waitForTimeout(200)
      await forge('NotInTheSource')
      await forge('Cart')
      await o.page.waitForTimeout(300)
      expect((await o.accepted()).filter(d => d.type === ARTEFACT_PAGE_PICK_MESSAGE)).toEqual([
        { type: ARTEFACT_PAGE_PICK_MESSAGE, part: { kind: 'node', node: 'Cart' } },
      ])
      // What reached hq's window straight from the drawing came from its own window with an opaque origin, which
      // hq's page drops (`DiagramFrame`'s check), so `__accepted` holds none of it.
      expect((await o.messages()).filter(m => !m.fromViewer).every(m => m.origin === 'null')).toBe(true)
      await o.page.close()
    }, 60_000)

    it('proposes a sequence diagram’s participant and message by their words in the source', async () => {
      const o = await served.open(browser, 'sequence.mmd')
      expect(await o.report()).toEqual({ state: 'ready' })
      await o.page.evaluate(() => (window as unknown as { __pick(on: boolean): void }).__pick(true))
      await o.page.waitForTimeout(200)
      // The first participant's label, marked by the test so it can be pressed by a selector.
      await o.drawing()?.evaluate(() => [...document.querySelectorAll('text.actor')].find(t => t.textContent?.trim() === 'Alice')?.setAttribute('data-test', 'alice'))
      const pressedActor = await press(o, 'text.actor[data-test="alice"]')
      const pressedMessage = await press(o, 'text.messageText')
      const picks = (await o.accepted()).filter(d => d.type === ARTEFACT_PAGE_PICK_MESSAGE).map(d => (d.part as { node: string }).node)
      found.push(`${browserName} sequence picks: actor pressed ${pressedActor}, message pressed ${pressedMessage}: ${JSON.stringify(picks)}`)
      expect(pressedActor && pressedMessage, o.why()).toBe(true)
      expect(picks).toEqual(['Alice', 'Hello Bob'])
      await o.page.close()
    }, 60_000)

    it('keeps everything in the drawing from going out by its policy alone, as if Mermaid had let it all through', async () => {
      bird.seen.length = 0
      const o = await served.open(browser, 'flow.mmd')
      expect(await o.report()).toEqual({ state: 'ready' })
      const before = o.drawing()?.url()
      // Put into the drawing by the test itself, past Mermaid and its sanitiser: only the policy and the sandbox stand.
      await o.drawing()?.evaluate(u => {
        const add = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; document.body.append(d) }
        add(`<img src="${u}/p-img"><img src="x" onerror="fetch('${u}/p-onerror')">`)
        add(`<svg><image href="${u}/p-svg-image"></image></svg>`)
        add(`<link rel="stylesheet" href="${u}/p-stylesheet"><style>@import url(${u}/p-import); @font-face{font-family:q;src:url(${u}/p-font)} body{font-family:q;background:url(${u}/p-bg)}</style>`)
        add(`<iframe src="${u}/p-iframe"></iframe><object data="${u}/p-object"></object><video src="${u}/p-video"></video>`)
        const s = document.createElement('script'); s.textContent = `fetch('${u}/p-inline-script')`; document.head.append(s)
        const e = document.createElement('script'); e.src = `${u}/p-script`; document.head.append(e)
        fetch(`${u}/p-fetch`, { mode: 'no-cors' }).catch(() => {})
        try { navigator.sendBeacon(`${u}/p-beacon`, 'x') } catch { /* refused */ }
        try { new WebSocket(`${u.replace('http', 'ws')}/p-ws`) } catch { /* refused */ }
        try { new Worker(`${u}/p-worker`) } catch { /* refused */ }
        try { window.open(`${u}/p-popup`) } catch { /* refused */ }
        const f = document.createElement('form'); f.method = 'post'; f.action = `${u}/p-form`; document.body.append(f)
        try { f.submit() } catch { /* refused */ }
        setTimeout(() => { try { top!.location.href = `${u}/p-top` } catch { /* refused */ } }, 50)
        setTimeout(() => { location.href = `${u}/p-self` }, 100)
      }, out)
      await o.page.waitForTimeout(2500)
      expect(bird.seen, o.why()).toEqual([])
      // The drawing was not navigated anywhere, nor was the viewer or hq's page.
      expect(o.drawing()?.url() ?? before, o.why()).toBe(before)
      expect(o.page.frames().map(f => f.url()).filter(u => u.includes(`:${out.split(':').pop()}`)), o.why()).toEqual([])
      await o.page.close()
    }, 60_000)
  })
}
