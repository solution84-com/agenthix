/** The site's containers on a cluster, against a stand-in for the Kubernetes API that speaks its HTTP and its exec. */
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { WebSocketServer, type WebSocket } from 'ws'
import { clusterApi } from '../api'
import { clusterContainers, LABELS_ANNOTATION, NAME_ANNOTATION, namespaceFor, type Pod } from '../containers'

const NAME = 'agenthix-dev-agent-One_Two'
let server: http.Server
let answer: (req: http.IncomingMessage, body: string) => { status: number; body: unknown }
let exec: (socket: WebSocket, command: string[], url: URL) => void
let asked: string[]
let on: ReturnType<typeof clusterContainers>

const pod = (over: { name?: string; phase?: string; uid?: string; labels?: object; ended?: string; going?: boolean } = {}): Pod => ({
  metadata: {
    name: 'run', namespace: namespaceFor(over.name ?? NAME), uid: over.uid ?? 'one',
    annotations: { [NAME_ANNOTATION]: over.name ?? NAME, [LABELS_ANNOTATION]: JSON.stringify(over.labels ?? {}) },
    ...(over.going ? { deletionTimestamp: '2026-01-01T00:00:00Z' } : {}),
  },
  spec: { containers: [{ resources: { limits: { memory: '1024' } } }] },
  status: { phase: over.phase ?? 'Running', containerStatuses: over.ended ? [{ state: { terminated: { reason: over.ended } } }] : [] },
})
const say = (socket: WebSocket, channel: number, text: string) => socket.send(Buffer.concat([Buffer.from([channel]), Buffer.from(text)]))
const ended = (code: number) => JSON.stringify(code ? { status: 'Failure', reason: 'NonZeroExitCode', details: { causes: [{ reason: 'ExitCode', message: String(code) }] } } : { status: 'Success' })
/** What the command was given on its input, once that has ended. */
const input = (socket: WebSocket, then: (text: string) => void) => {
  let text = ''
  socket.on('message', (data: Buffer) => {
    if (data[0] === 0) text += data.subarray(1).toString()
    if (data[0] === 255 && data[1] === 0) then(text)
  })
}

beforeEach(async () => {
  asked = []
  server = http.createServer(async (req, res) => {
    asked.push(`${req.method} ${req.url} ${req.headers.authorization}`)
    let given = ''
    for await (const part of req) given += part
    const { status, body } = answer(req, given)
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  })
  const sockets = new WebSocketServer({ server, handleProtocols: protocols => (protocols.has('v5.channel.k8s.io') ? 'v5.channel.k8s.io' : false) })
  sockets.on('connection', (socket, req) => {
    const url = new URL(req.url!, 'http://x')
    exec(socket, url.searchParams.getAll('command'), url)
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  on = clusterContainers(clusterApi({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token: () => 'token' }), { machine: 'one', root: '/nowhere' })
})
afterEach(() => new Promise<void>(r => { server.closeAllConnections(); server.close(() => r()) }))

describe('finding containers', () => {
  it('gives those with every label asked for, and the values asked to see', async () => {
    answer = () => ({ status: 200, body: { items: [
      pod({ name: 'a', labels: { site: '1', runner: 'user:7' } }), pod({ name: 'b', labels: { site: '2', runner: 'user:7' } }),
      pod({ name: 'c', labels: { site: '1' } }), pod({ name: 'd', labels: { site: '1', runner: 'x' }, phase: 'Failed' }),
      pod({ name: 'e', labels: { site: '1', runner: 'x' }, going: true }),
    ] } })
    const ask = { labels: { site: '1', runner: null }, show: ['runner', 'none'], timeoutMs: 1000 }
    expect(await on.list(ask)).toEqual([{ name: 'a', labels: { runner: 'user:7', none: '' } }])
    expect((await on.list({ ...ask, stopped: true })).map(f => f.name)).toEqual(['a', 'd', 'e'])
    expect(asked[0]).toBe('GET /api/v1/pods?labelSelector=agenthix.io/container,agenthix.io/home%3Done Bearer token')
  })

  it('rejects when the API refuses, and when it does not answer', async () => {
    answer = () => ({ status: 403, body: { message: 'not yours' } })
    await expect(on.list({ labels: {}, timeoutMs: 1000 })).rejects.toThrow('not yours')
    server.removeAllListeners('request')
    await expect(on.isRunning(NAME, 50)).rejects.toThrow('did not answer within 0.05 seconds')
  })

  it('says why one ended and what it was allowed', async () => {
    answer = () => ({ status: 200, body: pod({ phase: 'Failed', ended: 'OOMKilled' }) })
    expect(await on.facts(NAME, 1000)).toEqual({ oomKilled: true, memory: 1024, pids: 0 })
    expect(await on.isRunning(NAME, 1000)).toBe(false)
  })

  it('names a namespace Kubernetes and the cluster rules accept, one for each name', () => {
    const names = [NAME, NAME.toLowerCase(), 'x'.repeat(200), `${'x'.repeat(200)}y`, '__']
    expect(new Set(names.map(namespaceFor)).size).toBe(names.length)
    for (const name of names) expect(namespaceFor(name)).toMatch(/^agenthix-runs-[a-z0-9-]{1,48}[a-z0-9]$/)
  })
})

describe('removing a container', () => {
  it('ends the commands still open in it, which a machine that does not answer never does', async () => {
    exec = () => {}
    let there = true
    answer = req => {
      if (req.method === 'DELETE') there = false
      return req.method === 'DELETE' || there ? { status: 200, body: pod() } : { status: 404, body: {} }
    }
    const child = on.open(NAME, ['sleep', 'forever'])
    const ended = new Promise<Error>(r => child.once('error', r))
    await new Promise(r => child.once('spawn', r))
    await on.remove(NAME, 5000)
    expect((await ended).message).toBe('The connection to the command was lost')
  })

  it('is done once the pod is gone, or another has its name', async () => {
    let looks = 0
    answer = req => {
      if (req.method === 'DELETE') return { status: 200, body: pod() }
      return ++looks < 3 ? { status: 200, body: pod({ going: true }) } : { status: 200, body: pod({ uid: 'two' }) }
    }
    expect(await on.remove(NAME, 5000)).toBe('removed')
    expect(looks).toBe(3)
  })
  it('ends the one it is asked for alone, and counts it as gone when another has its name', async () => {
    let given: unknown
    answer = (_, body) => { given = JSON.parse(body); return { status: 409, body: {} } }
    expect(await on.remove(NAME, 300, 'one')).toBe('absent')
    expect(given).toMatchObject({ gracePeriodSeconds: 1, preconditions: { uid: 'one' } })
    await expect(on.remove(NAME, 300)).rejects.toThrow()
  })
  it('takes the namespace of one that runs one command also when it ends too late', async () => {
    const once = { ...pod(), metadata: { ...pod().metadata, labels: { 'agenthix.io/container': 'once' } } }
    answer = () => ({ status: 200, body: once })
    await expect(on.remove(NAME, 300)).rejects.toThrow('was not removed within')
    expect(asked.at(-1)).toMatch(new RegExp(`^DELETE /api/v1/namespaces/${namespaceFor(NAME)} `))
  })
  it('waits until its machine says that it ended, and is forced only on a machine that is lost, whose folders are taken away', async () => {
    let ready = 'True'
    let there = true
    const forced: boolean[] = []
    // Another name than the other tests': what is known of it is kept.
    const lost = 'agenthix-agent-project-lost-project-rw'
    const away = pod({ name: lost })
    away.spec.nodeName = 'two'
    answer = (req, body) => {
      if (req.url!.startsWith('/api/v1/nodes')) return { status: 200, body: { items: [{ metadata: { name: 'two' }, status: { conditions: [{ type: 'Ready', status: ready }] } }] } }
      if (req.method === 'DELETE') {
        const now = (JSON.parse(body) as { gracePeriodSeconds: number }).gracePeriodSeconds === 0
        forced.push(now)
        if (!there) return { status: 404, body: {} }
        if (now) there = false
        return { status: 200, body: away }
      }
      return there ? { status: 200, body: away } : { status: 404, body: {} }
    }
    await expect(on.remove(lost, 300)).rejects.toThrow('was not removed within')
    expect(forced).toEqual([false])

    ready = 'Unknown'
    // Its folders can't be taken away here: nobody may take it for removed, not even once the cluster forgot it.
    await expect(on.remove(lost, 300)).rejects.toThrow()
    expect(forced).toEqual([false, false, true])
    await expect(on.remove(lost, 300)).rejects.toThrow()
  })

  it('says when it was not there, and rejects any other answer', async () => {
    answer = () => ({ status: 404, body: { message: 'not found' } })
    expect(await on.remove(NAME, 1000)).toBe('absent')
    answer = () => ({ status: 500, body: { message: 'broken' } })
    await expect(on.remove(NAME, 1000)).rejects.toThrow('broken')
  })
})

describe('a command in a container', () => {
  it('gets its values on its input, before its own, and never on its command line', async () => {
    let line = ''
    exec = (socket, command, url) => {
      line = url.href
      input(socket, text => { say(socket, 1, `${command.join(' ')}|${text}`); say(socket, 3, ended(0)) })
    }
    const child = on.open(NAME, ['claude', '--x'], { folder: '/projects/p1', env: { KEY: 'hidden-value' } })
    let out = ''
    child.stdout!.on('data', d => { out += String(d) })
    child.stdin!.write('hello ')
    child.stdin!.end('there')
    const code = await new Promise(r => child.once('close', r))
    expect(code).toBe(0)
    expect(out).toBe('/usr/local/lib/agenthix/bin/agenthix-start -C /projects/p1 claude --x|17\nKEY=hidden-value\0hello there')
    expect(line).not.toContain('hidden-value')
  })

  it('gives what it wrote, and rejects with its exit code when it fails', async () => {
    exec = socket => input(socket, () => { say(socket, 1, 'out'); say(socket, 2, 'why'); say(socket, 3, ended(0)) })
    expect(await on.run(NAME, ['x'])).toEqual({ stdout: 'out', stderr: 'why' })
    exec = socket => input(socket, () => { say(socket, 2, 'why'); say(socket, 3, ended(3)) })
    await expect(on.run(NAME, ['x'])).rejects.toMatchObject({ code: 3, stderr: 'why', message: expect.stringContaining('failed with 3: why') })
  })

  it('rejects when the connection is lost, when the API refuses it, and past its time', async () => {
    exec = socket => input(socket, () => socket.terminate())
    await expect(on.run(NAME, ['x'])).rejects.toThrow('The connection to the command was lost')
    exec = () => {}
    await expect(on.run(NAME, ['x'], { timeoutMs: 50 })).rejects.toThrow('within 0.05 seconds')
    exec = socket => input(socket, () => say(socket, 3, JSON.stringify({ status: 'Failure', message: 'no such container' })))
    await expect(on.run(NAME, ['x'])).rejects.toThrow('no such container')
  })

  it('loses nothing when its output comes faster than it is read', async () => {
    const part = 'x'.repeat(50_000)
    exec = socket => input(socket, () => { for (let i = 0; i < 100; i++) say(socket, 1, part); say(socket, 3, ended(0)) })
    const child = on.open(NAME, ['x'])
    child.stdin!.end()
    await new Promise(r => setTimeout(r, 100))
    let size = 0
    for await (const data of child.stdout!) { size += (data as Buffer).length; await new Promise(r => setTimeout(r, 1)) }
    expect(size).toBe(5_000_000)
  })

  it('ends for its reader when it is killed or its signal aborts', async () => {
    exec = () => {}
    const killed = on.open(NAME, ['x'])
    const exit = new Promise(r => killed.once('exit', (code, signal) => r([code, signal])))
    expect(killed.kill('SIGKILL')).toBe(true)
    expect(await exit).toEqual([null, 'SIGKILL'])
    expect(killed.kill()).toBe(false)

    const stop = new AbortController()
    const aborted = on.open(NAME, ['x'], { signal: stop.signal })
    const problem = new Promise<Error>(r => aborted.once('error', r))
    stop.abort()
    expect((await problem).name).toBe('AbortError')
  })
})
