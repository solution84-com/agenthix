import { afterEach, beforeEach, expect, it } from 'vitest'
import { whileReached } from '../reached'
import { fakeSite, type FakeSite } from './site'

let site: FakeSite
beforeEach(() => { site = fakeSite() })
afterEach(() => { site.cleanup() })

const stopped = (gone: AbortSignal) => new Promise<never>((_, reject) => { gone.addEventListener('abort', () => reject(gone.reason as Error)) })
const soon = (ms: number) => new Promise<string>(resolve => { setTimeout(() => resolve('done'), ms) })

it('lets the work go on while its machine answers', async () => {
  await expect(whileReached(site.ctx, ['agenthix-2'], gone => Promise.race([soon(60), stopped(gone)]), 5)).resolves.toBe('done')
})

it.each([
  ['stops answering', () => { site.nodes['agenthix-2'] = { ready: false } }],
  ['leaves the Site', () => { delete site.nodes['agenthix-2'] }],
  ['left and is back, its files mounted anew', () => { site.mounts['agenthix-2'] = '812' }],
])('stops the work when its machine %s', async (_, change) => {
  const work = whileReached(site.ctx, ['agenthix-2'], gone => Promise.race([soon(5_000), stopped(gone)]), 5)
  setTimeout(change, 15)
  await expect(work).rejects.toThrow('agenthix-2 stopped answering')
})

it("asks nothing of the first machine's own files", async () => {
  await expect(whileReached(site.ctx, ['agenthix-1'], () => soon(20), 5)).resolves.toBe('done')
  expect(site.ran).toEqual([])
})
