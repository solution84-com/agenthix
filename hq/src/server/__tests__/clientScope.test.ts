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
const { accessLevelForCaller, statedClientVersion, withStatedClientVersion } = await import('../clientScope')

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
    res.json({ body: req.body, version: statedClientVersion(), level: accessLevelForCaller('SPACE') })
  })
  server = http.createServer(app)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
})

afterAll(() => new Promise<void>(resolve => server.close(() => resolve())))

/** Posts with the headers first and the body a moment later, as a slow phone's request arrives. */
function postLate(headers: Record<string, string>): Promise<{ body: unknown; version: string | null; level: string }> {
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

  it('gives a client on 1.9 open-to-the-space as private, with its body read', async () => {
    expect(await postLate({ 'X-Client-Protocol-Version': '1.9' })).toEqual({ body: { json: { a: 1 } }, version: '1.9', level: 'PRIVATE' })
  })

  it('gives a client on 1.10 the value as it is', async () => {
    expect(await postLate({ 'X-Client-Protocol-Version': '1.10' })).toMatchObject({ version: '1.10', level: 'SPACE' })
  })

  it("gives hq's own pages, which state no version, the value as it is", async () => {
    expect(await postLate({})).toMatchObject({ version: null, level: 'SPACE' })
  })

  it('keeps two requests apart', async () => {
    const [old, own] = await Promise.all([postLate({ 'X-Client-Protocol-Version': '1.9' }), postLate({})])
    expect([old.level, own.level]).toEqual(['PRIVATE', 'SPACE'])
  })

  it('outside any request is hq’s own, and can be entered for a socket handler', () => {
    expect(statedClientVersion()).toBeNull()
    expect(withStatedClientVersion('1.9', () => accessLevelForCaller('SPACE'))).toBe('PRIVATE')
    expect(accessLevelForCaller('OPEN')).toBe('OPEN')
  })
})
