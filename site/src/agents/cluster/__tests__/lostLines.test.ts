/** What counts as a lost connection, and when a container is known to have ended. */
import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import type { ClusterApi } from '../api'
import { clusterContainers } from '../containers'
import { giveUpPod, lineLostSince, lostTouch, podSeen } from '../lostLines'

const socket = () => Object.assign(new EventEmitter(), {
  readyState: 1, OPEN: 1, isPaused: false, ping: vi.fn(), pause() {}, resume() {}, close() {}, terminate(this: EventEmitter) { this.emit('close', 1006) },
  send: (_: unknown, done: (e?: Error) => void) => done(),
})
/** A command in a container whose pod has the container's name. */
const opened = (name: string) => {
  const line = socket()
  const on = clusterContainers({ socket: () => line } as unknown as ClusterApi, { machine: 'one', root: '/nowhere' })
  podSeen(name, name)
  const child = on.open(name, ['x'])
  const problem = new Promise<Error>(r => child.once('error', r))
  line.emit('open')
  return { line, child, problem, on }
}
/** A cluster that has these pods, one look after another; the last stays. */
const cluster = (...pods: (Error | { uid: string; phase?: string })[]) => {
  const deleted: unknown[] = []
  const api = { call: async (method: string, _path: string, ask: { body?: unknown }) => {
    if (method === 'DELETE') return void deleted.push(ask.body)
    const now = pods.length > 1 ? pods.shift()! : pods[0]
    if (now instanceof Error) throw now
    return { metadata: { uid: now.uid }, status: { phase: now.phase ?? 'Running' } }
  } } as unknown as ClusterApi
  return { api, deleted, pods }
}

describe('a lost connection @SC-2635', () => {
  it('is one that closed, failed or stopped answering before its command had ended', async () => {
    const began = Date.now()
    opened('closed').line.emit('close', 1006)
    opened('failed').line.emit('error', new Error('ECONNRESET'))
    expect(['closed', 'failed'].map(n => lineLostSince(n, began))).toEqual([true, true])
    expect(lineLostSince('closed', Date.now() + 1)).toBe(false)

    vi.useFakeTimers({ now: began })
    const quiet = opened('quiet')
    vi.advanceTimersByTime(61_000)
    vi.useRealTimers()
    expect((await quiet.problem).message).toBe('The connection to the command was lost: no answer within 30 seconds (1006)')
    expect(lineLostSince('quiet', began)).toBe(true)
  })

  it('is not one whose command ended, that was let go, or that asked once', async () => {
    const done = opened('done')
    done.line.emit('message', Buffer.concat([Buffer.from([3]), Buffer.from('{"status":"Success"}')]))
    done.line.emit('close', 1000)
    const killed = opened('killed')
    killed.child.kill()
    killed.line.emit('close', 1006)
    podSeen('asked', 'asked')
    const { line, on } = opened('other')
    const asked = on.run('asked', ['true'])
    line.emit('close', 1006)
    await expect(asked).rejects.toThrow('was lost')
    expect(['done', 'killed', 'asked'].map(n => lineLostSince(n, 1))).toEqual([false, false, false])
  })

  it('is asked for when a run fails, so one that would be missed only later is known', async () => {
    const { api } = cluster({ uid: 'dead' })
    const dead = opened('dead')
    const alive = opened('alive')
    alive.line.ping.mockImplementation(() => alive.line.emit('pong'))
    expect(await lostTouch(cluster({ uid: 'alive' }).api, 'alive', 'alive', 1)).toBe(false)
    vi.useFakeTimers()
    const lost = lostTouch(api, 'dead', 'dead', 1)
    await vi.advanceTimersByTimeAsync(10_000)
    vi.useRealTimers()
    expect(await lost).toBe(true)
    expect((await dead.problem).message).toContain('no answer within 10 seconds')
  })

  it('is no reason to go on when the container ended by itself, unless it was given up', async () => {
    opened('ended').line.emit('close', 1006)
    const { api } = cluster({ uid: 'ended', phase: 'Failed' })
    expect(await lostTouch(api, 'ended', 'ended', 1)).toBe(false)
    expect([giveUpPod('ended'), giveUpPod('ended')]).toEqual([true, false])
    expect(await lostTouch(api, 'ended', 'ended', 1)).toBe(true)
  })
})
