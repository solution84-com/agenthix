import http from 'node:http'
import { WebSocketServer, type WebSocket as Socket } from 'ws'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HQ_SITE_CONTENT_PATH } from '@agenthix/core'
import { sealed } from './testCredential'

const findFirst = vi.hoisted(() => vi.fn())
vi.mock('#db', () => ({
  prisma: {
    hqConnection: { findFirst, updateMany: vi.fn(async () => ({ count: 1 })) },
    siteConfig: { findFirst: vi.fn(async () => ({ siteId: 's1', name: 'Box' })) },
  },
}))

let server: http.Server
let dialled: string[]
let line: Socket | null
let heard: string[]
let refuse: boolean

beforeEach(async () => {
  vi.resetModules()
  dialled = []
  heard = []
  line = null
  refuse = false
  server = http.createServer()
  const channel = new WebSocketServer({ noServer: true })
  server.on('upgrade', (req, socket, head) => {
    dialled.push(req.url ?? '')
    if (refuse) return void socket.end('HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\n\r\n')
    channel.handleUpgrade(req, socket, head, (ws) => {
      line = ws
      ws.on('message', m => heard.push(String(m)))
      ws.send(JSON.stringify({ version: '1.0', type: 'ping', payload: {} }))
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  findFirst.mockResolvedValue({ status: 'ACTIVE', hqWsUrl: `ws://127.0.0.1:${(server.address() as { port: number }).port}`, connectionToken: sealed('tok') })
})
afterEach(async () => {
  line?.terminate()
  await new Promise<void>(resolve => server.close(() => resolve()))
})

async function checking() {
  const { hqConnectionManager: m } = await import('../hqConnection')
  const opened = vi.fn()
  const health = vi.fn(() => () => {})
  m.setHealthReporter(health)
  m.onOpen(opened)
  m.onlyCheck()
  return { m, opened, health }
}

describe('a site on trial', () => {
  it('reaches hq once, says so, and hangs up without taking or sending anything', async () => {
    const { m, opened, health } = await checking()
    expect(m.connectionState()).toBe('disconnected')
    await m.start()
    await vi.waitFor(() => expect(m.connectionState()).toBe('connected'))
    await vi.waitFor(() => expect(line?.readyState).toBe(3))
    await m.start()
    await m.restart()
    expect(m.connectionState()).toBe('connected')
    expect(opened).not.toHaveBeenCalled()
    expect(health).not.toHaveBeenCalled()
    expect(heard).toEqual([])
    expect(dialled).toHaveLength(1)
    expect(dialled).not.toContain(HQ_SITE_CONTENT_PATH)
  })

  it('does not say it reached an hq that refused it', async () => {
    refuse = true
    const { m } = await checking()
    await m.start()
    await vi.waitFor(() => expect(m.lastError).toContain('503'))
    expect(m.connectionState()).not.toBe('connected')
    m.stop()
  })
})
