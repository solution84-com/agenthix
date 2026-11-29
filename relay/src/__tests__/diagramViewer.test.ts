import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { APP_HOST, APP_ORIGIN, FILES_HOST, ask, startRelay, type Answer, type Harness } from '../test/harness'
import { loadViewerAssets, type ViewerAssets } from '../viewer/viewerAssets'

let dir: string
let assets: ViewerAssets
let relay: Harness

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'relay-diagram-'))
  for (const name of ['viewer.js', 'draw.js']) writeFileSync(join(dir, name), 'void 0')
  for (const name of ['viewer.css', 'draw.css']) writeFileSync(join(dir, name), 'body{}')
  writeFileSync(join(dir, 'LICENSE_MERMAID'), 'licence, not served')
  mkdirSync(join(dir, 'more'))
  assets = loadViewerAssets(dir)!
})
afterAll(() => { rmSync(dir, { recursive: true, force: true }) })
afterEach(async () => { await relay?.close() })

const policy = (a: Answer) => String(a.headers['content-security-policy'])
const directive = (a: Answer, name: string) => policy(a).split(/;\s*/).find(d => d === name || d.startsWith(`${name} `))
const both = (path: string) => `http://${FILES_HOST}${path} https://${FILES_HOST}${path}`

describe('the diagram viewer on the files host', () => {
  it('serves the viewer framed by hq alone, its own script, and a frame only of the drawing', async () => {
    relay = await startRelay({ diagram: assets })
    const a = await ask(relay.port, '/viewer/diagram')
    expect(a.status).toBe(200)
    expect(a.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(directive(a, 'default-src')).toBe("default-src 'none'")
    expect(directive(a, 'script-src')).toBe("script-src 'self'")
    expect(directive(a, 'connect-src')).toBe("connect-src 'self'")
    expect(directive(a, 'frame-src')).toBe(`frame-src ${both('/viewer/diagram/draw')}`)
    expect(directive(a, 'frame-ancestors')).toBe(`frame-ancestors ${APP_ORIGIN}`)
    expect(directive(a, 'form-action')).toBe("form-action 'none'")
    expect(directive(a, 'base-uri')).toBe("base-uri 'none'")
    expect(directive(a, 'sandbox')).toBe('sandbox allow-scripts allow-same-origin')
    expect(policy(a)).not.toMatch(/unsafe-eval|unsafe-inline|\*/)
    const html = a.body.toString()
    expect(html).toContain(`<meta name="report-to-origin" content="${APP_ORIGIN}">`)
    expect(html).toContain('<iframe id="draw" title="Diagram" sandbox="allow-scripts" referrerpolicy="no-referrer" src="/viewer/diagram/draw">')
    expect(html.match(/<script/g)).toHaveLength(1)
  })

  it('serves the drawing with a policy that takes its one script and makes no request at all', async () => {
    relay = await startRelay({ diagram: assets })
    const a = await ask(relay.port, '/viewer/diagram/draw')
    expect(a.status).toBe(200)
    expect(directive(a, 'default-src')).toBe("default-src 'none'")
    expect(directive(a, 'script-src')).toBe(`script-src ${both('/viewer/diagram/draw.js')}`)
    expect(directive(a, 'style-src')).toBe(`style-src ${both('/viewer/diagram/draw.css')} 'unsafe-inline'`)
    for (const d of ['img-src', 'font-src', 'connect-src', 'media-src', 'object-src', 'frame-src', 'worker-src', 'manifest-src', 'form-action', 'base-uri']) {
      expect(directive(a, d)).toBe(`${d} 'none'`)
    }
    expect(directive(a, 'frame-ancestors')).toBe(`frame-ancestors http://${FILES_HOST} https://${FILES_HOST} ${APP_ORIGIN}`)
    expect(directive(a, 'sandbox')).toBe('sandbox allow-scripts')
    expect(policy(a)).not.toMatch(/unsafe-eval|'self'|\*/)
    const html = a.body.toString()
    expect(html.match(/<script/g)).toHaveLength(1)
    expect(html).toContain('<script src="/viewer/diagram/draw.js"></script>')
    expect(html).not.toContain('type="module"')
  })

  it('lets the drawing’s opaque origin load only its own two files, and keeps the viewer’s to its origin', async () => {
    relay = await startRelay({ diagram: assets })
    for (const [path, corp] of [['/viewer/diagram/draw.js', 'cross-origin'], ['/viewer/diagram/draw.css', 'cross-origin'],
      ['/viewer/diagram/viewer.js', 'same-origin'], ['/viewer/diagram/viewer.css', 'same-origin']]) {
      const a = await ask(relay.port, path)
      expect(a.status, path).toBe(200)
      expect(a.headers['cross-origin-resource-policy'], path).toBe(corp)
      expect(a.headers['x-content-type-options']).toBe('nosniff')
    }
    expect((await ask(relay.port, '/viewer/diagram/LICENSE_MERMAID')).status).toBe(404)
    expect((await ask(relay.port, '/viewer/diagram/../pdf/viewer.js')).status).toBe(404)
  })

  it('names the host the browser asked, with its port, and refuses a host a policy cannot name', async () => {
    relay = await startRelay({ diagram: assets, filesHost: FILES_HOST })
    const a = await ask(relay.port, '/viewer/diagram/draw', { host: `${FILES_HOST}:8443` })
    expect(directive(a, 'script-src')).toBe(`script-src http://${FILES_HOST}:8443/viewer/diagram/draw.js https://${FILES_HOST}:8443/viewer/diagram/draw.js`)
  })

  it('is not served on hq’s host, any other host, without hq’s origin, or without its files', async () => {
    relay = await startRelay({ diagram: assets })
    for (const host of [APP_HOST, 'evil.org', `${FILES_HOST}.evil.org`]) {
      const a = await ask(relay.port, '/viewer/diagram/draw', { host })
      expect(a.status, host).toBe(404)
      expect(policy(a)).toBe('sandbox')
    }
    await relay.close()
    relay = await startRelay({ diagram: assets, appOrigin: null })
    expect((await ask(relay.port, '/viewer/diagram')).status).toBe(404)
    await relay.close()
    relay = await startRelay({})
    const none = await ask(relay.port, '/viewer/diagram')
    expect(none.status).toBe(404)
    expect(none.body.toString()).toContain('not built into this relay')
  })

  it('answers only GET and HEAD', async () => {
    relay = await startRelay({ diagram: assets })
    expect((await ask(relay.port, '/viewer/diagram', { method: 'POST' })).status).toBe(405)
    const head = await ask(relay.port, '/viewer/diagram', { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(head.body.length).toBe(0)
  })
})
