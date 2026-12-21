/**
 * A browser's preflight for an `api()` route, with the routes arranged as Wasp's generated server arranges them: an
 * `apiNamespace`'s middleware hung on its path, then the route with the global middleware on its own method only.
 * Without the namespace the preflight gets no CORS answer, and a page on another origin than hq's server (development,
 * the e2e stack) cannot stream an upload.
 */
import { readFileSync, readdirSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import express from 'express'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { MiddlewareConfig } from 'wasp/server/middleware'

const PAGE = 'http://web.test'
vi.mock('wasp/server', async () => ({ ...(await vi.importActual<object>('wasp/server')), config: { allowedCORSOrigins: ['http://web.test'] } }))

const { corsOnly, hqCors, middlewareConfig } = await import('../middleware')

let server: http.Server
let url: string

beforeAll(async () => {
  const pass: express.RequestHandler = (_req, _res, next) => next()
  const global = middlewareConfig(new Map([['helmet', pass], ['cors', hqCors()], ['logger', pass], ['express.json', pass]]) as MiddlewareConfig)
  const router = express.Router()
  router.use('/api/with-namespace', ...corsOnly(new Map(global)).values())
  router.post('/api/with-namespace', ...global.values(), (_req, res) => { res.json({ ok: true }) })
  router.post('/api/without-namespace', ...global.values(), (_req, res) => { res.json({ ok: true }) })
  const app = express()
  app.use(router)
  server = http.createServer(app)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => new Promise<void>(resolve => server.close(() => resolve())))

const preflight = (path: string) => fetch(`${url}${path}?name=a.png`, {
  method: 'OPTIONS',
  headers: { Origin: PAGE, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' },
})

describe('corsOnly', () => {
  it('keeps hq\'s CORS rule and nothing else of the global middleware', () => {
    const pass: express.RequestHandler = (_req, _res, next) => next()
    const rule = hqCors()
    expect([...corsOnly(new Map([['helmet', pass], ['cors', rule], ['logger', pass]]) as MiddlewareConfig).entries()]).toEqual([['cors', rule]])
  })

  it('answers the preflight of a route under its namespace for a page hq allows', async () => {
    const res = await preflight('/api/with-namespace')
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe(PAGE)
    expect(res.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('authorization')
  })

  it('refuses the preflight for a page hq does not allow', async () => {
    const res = await fetch(`${url}/api/with-namespace`, {
      method: 'OPTIONS', headers: { Origin: 'http://elsewhere.test', 'Access-Control-Request-Method': 'POST' },
    })
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('is needed: a route with no namespace gives its preflight no CORS answer', async () => {
    const res = await preflight('/api/without-namespace')
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })
})

describe("the routes the page calls through Wasp's API client", () => {
  const SRC = path.resolve(import.meta.dirname, '../..')
  const files = (readdirSync(SRC, { recursive: true }) as string[]).filter(f => /\.(ts|tsx)$/.test(f) && !f.includes('__tests__'))
  const text = (f: string) => readFileSync(path.join(SRC, f), 'utf8')
  // That client sends to hq's server, another origin than the page's in development and the e2e stack.
  const called = [...new Set(files.flatMap(f => [...text(f).matchAll(/\bapi\.(?:get|post|put|patch|delete)\(\s*['`]\/?(api\/[^'`?$]+)/g)].map(m => `/${m[1]}`)))]
  const namespaces = files.filter(f => f.endsWith('.wasp.ts')).flatMap(f => [...text(f).matchAll(/apiNamespace\("([^"]+)"/g)].map(m => m[1]!))

  it('are found', () => {
    expect(called).toEqual(expect.arrayContaining(['/api/auth/change-password', '/api/v1/usage/export']))
  })

  it.each(called)('%s is under a namespace that answers its preflight', route => {
    expect(namespaces.some(ns => route === ns || route.startsWith(`${ns}/`))).toBe(true)
  })
})
