/**
 * The version a client stated reaches the operation answering it (spaces spec S28, SR11): through hq's middleware as
 * `middlewareConfig` leaves it, with a real JSON body parser and a body that arrives after the headers.
 */
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { MiddlewareConfig } from 'wasp/server/middleware'

vi.mock('wasp/server', async () => ({ ...(await vi.importActual<object>('wasp/server')), config: { allowedCORSOrigins: [] } }))

const { middlewareConfig } = await import('../middleware')
const { statedClientVersion, withStatedClientVersion } = await import('../clientScope')

let server: http.Server
let port: number
let keys: string[]

beforeAll(async () => {
  const pass: express.RequestHandler = (_req, _res, next) => next()
  const configured = middlewareConfig(new Map([['helmet', pass], ['cors', pass], ['logger', pass], ['express.json', express.json()]]) as MiddlewareConfig)
  keys = [...configured.keys()]
  const app = express()
  app.use(...configured.values())
  app.post('/operations/get-projects', async (req, res) => {
    await new Promise(resolve => setTimeout(resolve, 5))
    res.json({ body: req.body, version: statedClientVersion() })
  })
  server = http.createServer(app)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
})

afterAll(() => new Promise<void>(resolve => server.close(() => resolve())))

/** Posts with the headers first and the body a moment later, as a slow phone's request arrives. */
function postLate(headers: Record<string, string>): Promise<{ body: unknown; version: string | null }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, method: 'POST', path: '/operations/get-projects', headers: { 'Content-Type': 'application/json', ...headers } },
      res => {
        let text = ''
        res.on('data', chunk => { text += chunk })
        res.on('end', () => resolve(JSON.parse(text)))
      },
    )
    req.on('error', reject)
    req.flushHeaders()
    setTimeout(() => req.end(JSON.stringify({ json: { a: 1 } })), 20)
  })
}

describe('the stated client version, carried to the operation @SR11', () => {
  it('is entered after the body is read', () => {
    expect(keys.indexOf('clientScope')).toBeGreaterThan(keys.indexOf('express.json'))
    expect(keys.at(-1)).toBe('clientScope')
  })

  it('reaches the operation, with its body read', async () => {
    expect(await postLate({ 'X-Client-Protocol-Version': '2.0' })).toEqual({ body: { json: { a: 1 } }, version: '2.0' })
  })

  it("is null for hq's own pages, which state none", async () => {
    expect(await postLate({})).toMatchObject({ version: null })
  })

  it('keeps two requests apart', async () => {
    const [app, own] = await Promise.all([postLate({ 'X-Client-Protocol-Version': '2.0' }), postLate({})])
    expect([app.version, own.version]).toEqual(['2.0', null])
  })

  it('outside any request is hq’s own, and can be entered for a socket handler', () => {
    expect(statedClientVersion()).toBeNull()
    expect(withStatedClientVersion('2.0', statedClientVersion)).toBe('2.0')
  })
})
