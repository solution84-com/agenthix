/**
 * The streamed upload routes (attachments spec section 4 and 10; security rule 10): the body held to its cap as it
 * streams, the public demo's smaller cap and budget, and refusals answered as JSON.
 */
import { describe, it, expect, vi } from 'vitest'
import { Readable } from 'node:stream'
import type { Request, Response } from 'express'
import { HttpError } from 'wasp/server'
vi.mock('../../../demo/guard/storageBudget', () => ({ takeBytes: vi.fn(), giveBytes: vi.fn() }))
import { answerUpload, type UploadDeps } from '../uploadRoutes'
import { BodyCutShort, BodyTooLarge, readCappedBody } from '../streamedBody'

const body = (chunks: Buffer[], length?: number) =>
  Object.assign(Readable.from(chunks), { headers: length === undefined ? {} : { 'content-length': String(length) } })

describe('reading an upload as it streams @SC-2268', () => {
  it('reads a body within its cap', async () => {
    expect((await readCappedBody(body([Buffer.from('ab'), Buffer.from('c')], 3), 3)).toString()).toBe('abc')
  })
  it('refuses at once a body that says it is over the cap', async () => {
    await expect(readCappedBody(body([Buffer.from('abcd')], 4), 3)).rejects.toBeInstanceOf(BodyTooLarge)
  })
  it('refuses a body that runs past the cap without saying its length', async () => {
    await expect(readCappedBody(body([Buffer.from('ab'), Buffer.from('cd')]), 3)).rejects.toBeInstanceOf(BodyTooLarge)
  })
  it('refuses a body that ends short of what it said', async () => {
    await expect(readCappedBody(body([Buffer.from('ab')], 3), 10)).rejects.toBeInstanceOf(BodyCutShort)
  })
})

function res() {
  const out: { status: number; json: unknown } = { status: 200, json: undefined }
  const r = {
    setHeader: vi.fn(),
    status: vi.fn((s: number) => { out.status = s; return r }),
    json: vi.fn((j: unknown) => { out.json = j; return r }),
  }
  return { r: r as unknown as Response, out }
}

function deps(over: Partial<UploadDeps> = {}): UploadDeps {
  return {
    demo: () => false,
    read: async () => Buffer.from('abc'),
    take: vi.fn(async () => null),
    give: vi.fn(async () => {}),
    ...over,
  }
}

const opts = { cap: 10, tooLarge: 'Too large.', nothing: 'Nothing was added.' }
const req = {} as Request

describe('answering an upload', () => {
  it('answers the work as JSON', async () => {
    const { r, out } = res()
    await answerUpload(req, r, 'u1', opts, async bytes => ({ size: bytes.length }), deps())
    expect(out).toEqual({ status: 200, json: { size: 3 } })
  })

  it('refuses without a person', async () => {
    const { r, out } = res()
    const work = vi.fn()
    await answerUpload(req, r, undefined, opts, work, deps())
    expect(out.status).toBe(401)
    expect(work).not.toHaveBeenCalled()
  })

  it('answers 413 for a body over its cap, doing nothing', async () => {
    const { r, out } = res()
    const work = vi.fn()
    await answerUpload(req, r, 'u1', opts, work, deps({ read: async () => { throw new BodyTooLarge() } }))
    expect(out).toEqual({ status: 413, json: { message: 'Too large.' } })
    expect(work).not.toHaveBeenCalled()
  })

  it("holds the demo to its smaller cap and its budget, and gives the bytes back when the work fails", async () => {
    const read = vi.fn(async (_req: Request, _cap: number) => Buffer.from('abc'))
    const d = deps({ demo: () => true, read })
    const { r, out } = res()
    await answerUpload(req, r, 'u1', { ...opts, cap: 100 * 1024 * 1024 }, async () => { throw new HttpError(400, 'Nope.') }, d)
    expect(read.mock.calls[0][1]).toBe(2 * 1024 * 1024)
    expect(d.take).toHaveBeenCalledWith('u1', 3)
    expect(d.give).toHaveBeenCalledWith('u1', 3)
    expect(out).toEqual({ status: 400, json: { message: 'Nope.' } })
  })

  it("refuses in the demo once the visitor's budget is spent", async () => {
    const work = vi.fn()
    const { r, out } = res()
    await answerUpload(req, r, 'u1', opts, work, deps({ demo: () => true, take: async () => 'Full.' }))
    expect(out).toEqual({ status: 403, json: { message: 'Full.', demo: true } })
    expect(work).not.toHaveBeenCalled()
  })
})
