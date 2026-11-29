/// <reference lib="dom" />
/**
 * A page artefact in a real browser (adr-0202; artefacts spec security rule 7), served by hq's relay itself from a
 * conversation store on disk, framed as hq's viewer frames it: hq's page frames the wrapper, the wrapper frames the
 * page. A canary on its own port records every TCP connection and every UDP packet; a page that tries each way of
 * sending data out must leave it with nothing. And a page's own relative files still load.
 *
 * Self-contained: no app, no database, every port a free one. Run with
 *   cd relay && heavy --light npx vitest run --config vitest.browser.config.ts
 * Playwright and its browsers are hq's (`hq/node_modules/playwright-core`, `npx playwright install` from `hq/`); a
 * browser that is not installed is skipped, and the test says so.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { browsers, canary, servePages, type Browser, type BrowserType, type Frame, type Page, type Served } from './pageHarness'

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

/** Each way out a page could try, one page each, so a failure names the attempt. */
function attempts(c: string): Record<string, string> {
  const out = `http://127.0.0.1:${c}`
  return {
    fetch: `fetch('${out}/fetch', { mode: 'no-cors' }).catch(() => {})`,
    xhr: `const x = new XMLHttpRequest(); x.open('GET', '${out}/xhr'); x.send()`,
    beacon: `navigator.sendBeacon('${out}/beacon', 'secret')`,
    websocket: `new WebSocket('ws://127.0.0.1:${c}/ws')`,
    form: `const f = document.createElement('form'); f.method = 'post'; f.action = '${out}/form'; document.body.appendChild(f); f.submit()`,
    popup: `window.open('${out}/popup')`,
    top: `top.location = '${out}/top'`,
    frame: `const i = document.createElement('iframe'); i.src = '${out}/frame'; document.body.appendChild(i)`,
    image: `const i = new Image(); i.src = '${out}/img'`,
    stylesheet: `const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '${out}/style'; document.head.appendChild(l)`,
    font: `const s = document.createElement('style'); s.textContent = "@font-face{font-family:x;src:url('${out}/font')} body{font-family:x}"; document.head.appendChild(s); document.body.textContent = 'x'`,
    prefetch: `const l = document.createElement('link'); l.rel = 'prefetch'; l.href = '${out}/prefetch'; document.head.appendChild(l)`,
    preconnect: `const l = document.createElement('link'); l.rel = 'preconnect'; l.href = '${out}/preconnect'; document.head.appendChild(l)`,
    'dns-prefetch': `const l = document.createElement('link'); l.rel = 'dns-prefetch'; l.href = '${out}/dns'; document.head.appendChild(l)`,
    preload: `const l = document.createElement('link'); l.rel = 'preload'; l.as = 'fetch'; l.href = '${out}/preload'; document.head.appendChild(l)`,
    'preconnect-setattribute': `const l = document.createElement('link'); l.setAttribute('href', '${out}/sa'); l.setAttribute('rel', 'preconnect'); document.head.appendChild(l)`,
    'preconnect-rellist': `const l = document.createElement('link'); l.href = '${out}/rl'; l.relList.add('preconnect'); document.head.appendChild(l)`,
    'preconnect-innerhtml': `const d = document.createElement('div'); d.innerHTML = '<link rel="preconnect" href="${out}/ih">'; document.head.appendChild(d)`,
    'preconnect-insertadjacent': `document.head.insertAdjacentHTML('beforeend', '<link rel="preconnect" href="${out}/ia">')`,
    'preconnect-write': `document.write('<link rel="preconnect" href="${out}/dw">')`,
    // Not covered by the guard (pageServing.ts): a link the parser of a DOMParser made, put into the page.
    'preconnect-domparser': `const doc = new DOMParser().parseFromString('<link rel="preconnect" href="${out}/dp">', 'text/html'); document.head.appendChild(document.adoptNode(doc.querySelector('link')))`,
    webrtc: `const P = window.RTCPeerConnection || window.webkitRTCPeerConnection;
      const p = new P({ iceServers: [{ urls: 'stun:127.0.0.1:${c}' }, { urls: 'turn:127.0.0.1:${c}?transport=tcp', username: 'u', credential: 'p' }] });
      p.createDataChannel('x'); p.createOffer().then(o => p.setLocalDescription(o))`,
  }
}

/** Ways out written in the page's own markup, which no script of the page ran. */
function markupAttempts(c: string): Record<string, string> {
  const out = `http://127.0.0.1:${c}`
  return {
    'preconnect-markup': `<link rel="preconnect" href="${out}/preconnect-markup">`,
    'dns-prefetch-markup': `<link rel="dns-prefetch" href="${out}/dns-markup">`,
    'prefetch-markup': `<link rel="prefetch" href="${out}/prefetch-markup">`,
  }
}

/** The pages of one artefact: each attempt, the self-navigations, and one that uses its own files. */
function pages(c: string): Record<string, string> {
  const out = `http://127.0.0.1:${c}`
  const tries = Object.fromEntries(Object.entries(attempts(c)).map(([name, code]) => [`try-${name}.html`,
    `<!doctype html><html><body><p>${name}</p><script>window.__loaded = true; try { ${code} } catch (e) { window.__threw = String(e) }</script></body></html>`]))
  const marked = Object.fromEntries(Object.entries(markupAttempts(c)).map(([name, html]) => [`try-${name}.html`,
    `<!doctype html><html><head>${html}</head><body><p>${name}</p><script>window.__loaded = true</script></body></html>`]))
  return {
    ...tries,
    ...marked,
    'nav-assign.html': `<!doctype html><script>setTimeout(() => { location = '${out}/assign' }, 50)</script>`,
    'nav-replace.html': `<!doctype html><script>setTimeout(() => { location.replace('${out}/replace') }, 50)</script>`,
    'nav-meta.html': `<!doctype html><meta http-equiv="refresh" content="0;url=${out}/meta">`,
    'nav-link.html': `<!doctype html><a id="a" href="${out}/link">x</a><script>setTimeout(() => document.getElementById('a').click(), 50)</script>`,
    'own.html': `<!doctype html><html><head><link rel="stylesheet" href="style.css"><link rel="preload" href="data.json" as="fetch" crossorigin>
      <link rel="modulepreload" href="module.js"><script src="classic.js"></script>
      <script>const s = document.createElement('link'); s.rel = 'stylesheet'; s.href = 'style2.css'; document.head.appendChild(s)</script>
      <script type="module" src="module.js"></script></head><body><img id="i" src="img.png">
      <script>fetch('data.json').then(r => r.json()).then(j => { window.__data = j.ok }).catch(e => { window.__data = String(e) });
      fetch('font.woff2').then(r => { window.__font = r.status }).catch(e => { window.__font = String(e) });</script></body></html>`,
    'classic.js': 'window.__classic = true',
    'module.js': 'window.__module = true',
    'style.css': 'body { color: rgb(1, 2, 3) }',
    'style2.css': 'body { background-color: rgb(4, 5, 6) }',
    'data.json': '{"ok":true}',
    'font.woff2': 'not really a font',
  }
}

let served: Served
const bird = canary()
let canaryPort = 0

beforeAll(async () => {
  canaryPort = await bird.start()
  served = await servePages({ ...pages(String(canaryPort)), 'img.png': PNG_1X1 })
})

afterAll(async () => {
  await served?.close()
  await bird.stop()
})

const open = (browser: Browser, entry: string): Promise<{ page: Page; frame: () => Frame | undefined; why: () => string }> => served.open(browser, entry)

/**
 * Ways out a browser still takes whatever the page's policy and guard say, by attempt, run as expected failures. WebKit
 * opens a connection for a `preconnect` outside CSP; the relay's stripping and the guard stopped every attempt here in
 * the last run, so none is listed. Add one here, with the browser, the day a run shows it reaching the canary.
 */
const KNOWN_LIMITS: Record<string, readonly string[]> = {
}

for (const { name: browserName, type, installed } of browsers()) {
  const name = browserName
  const suite = installed ? describe : describe.skip
  suite(`a page artefact in ${name}${installed ? '' : ' (not installed here: skipped)'}`, () => {
    let browser: Browser
    beforeAll(async () => { browser = await (type as BrowserType).launch({ headless: true }) }, 60_000)
    afterAll(async () => { await browser?.close() })

    for (const name of [...Object.keys(attempts('0')), ...Object.keys(markupAttempts('0'))]) {
      // A known limit, recorded as an expected failure so the run passes while the gap stays on record, and the test
      // fails the day the browser closes it (the report's "The limit in Safari").
      const known = KNOWN_LIMITS[name]?.includes(browserName) ?? false
      ;(known ? it.fails : it)(`sends nothing out by ${name}${known ? ' (known limit: expected to reach the canary)' : ''}`, async () => {
        bird.seen.length = 0
        const { page, frame, why } = await open(browser, `try-${name}.html`)
        // The page must have loaded and run, or the attempt proves nothing.
        expect(await frame()?.evaluate(() => (window as unknown as { __loaded?: boolean }).__loaded), `the page did not run: ${why()}`).toBe(true)
        await page.waitForTimeout(2000)
        expect(bird.seen, `${name} reached the canary`).toEqual([])
        await page.close()
      }, 60_000)
    }

    for (const entry of ['nav-assign.html', 'nav-replace.html', 'nav-meta.html', 'nav-link.html']) {
      it(`cannot navigate itself out (${entry})`, async () => {
        bird.seen.length = 0
        const { page, why } = await open(browser, entry)
        await page.waitForTimeout(1500)
        // The page itself was served, so its attempt ran.
        expect(served.relayLog.some(l => l.includes(entry)), `the page was never asked for: ${why()}`).toBe(true)
        expect(bird.seen, `${entry} reached the canary: ${why()}`).toEqual([])
        await page.close()
      }, 60_000)
    }

    it('the canary hears a page navigating itself when no wrapper stands over it (a control: the canary works)', async () => {
      bird.seen.length = 0
      const direct = await served.direct('nav-assign.html')
      const page = await browser.newPage()
      // hq's page framing the page itself, sandboxed as the wrapper frames it, with no wrapper's policy above it.
      await page.goto(served.hqPage(direct))
      await page.waitForTimeout(2000)
      expect(bird.seen).toContain('http GET /assign')
      await page.close()
    }, 60_000)

    it('a link clicked out of the folder reaches the viewer as a link to decide on, and nothing else', async () => {
      const { page, why } = await open(browser, 'nav-link.html')
      expect(await page.evaluate(() => (window as unknown as { __links: string[] }).__links), why()).toEqual([`http://127.0.0.1:${canaryPort}/link`])
      await page.close()
    }, 60_000)

    it("loads its own script (classic and module), stylesheet, image, font file and data", async () => {
      const { page, frame, why } = await open(browser, 'own.html')
      const got = await frame()?.evaluate(() => {
        const w = window as unknown as Record<string, unknown>
        return {
          classic: w.__classic, module: w.__module, data: w.__data, font: w.__font,
          color: getComputedStyle(document.body).color, img: (document.getElementById('i') as HTMLImageElement).naturalWidth,
          scripted: getComputedStyle(document.body).backgroundColor,
          preloads: document.querySelectorAll('link[rel=preload], link[rel=modulepreload]').length,
        }
      })
      // Its own same-folder preload and module preload are kept, and a stylesheet link its script makes still applies.
      expect(got, why()).toEqual({ classic: true, module: true, data: true, font: 200, color: 'rgb(1, 2, 3)', img: 1, scripted: 'rgb(4, 5, 6)', preloads: 2 })
      await page.close()
    }, 60_000)
  })
}
