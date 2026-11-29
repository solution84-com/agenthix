// @vitest-environment jsdom
/**
 * The browser side of hq's two upload routes: the bytes as the body, what they are about in the query, the session's
 * token, progress as a share, and every failure as words a person can act on.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ATTACHMENT_UPLOAD_PATH, PLACE_UPLOAD_PATH } from '@agenthix/core'

const session = vi.hoisted(() => ({ id: 'tok' as string | null }))
vi.mock('wasp/client/api', () => ({ getSessionId: () => session.id }))
vi.mock('wasp/client', () => ({ config: { apiUrl: 'https://hq.example.com' } }))

import { UploadFailed, uploadAttachment, uploadIntoPlace } from '../streamUpload'

class FakeXhr {
  static last: FakeXhr
  method = ''
  url = ''
  headers: Record<string, string> = {}
  body: unknown = null
  status = 0
  responseText = ''
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null }
  onerror: (() => void) | null = null
  onload: (() => void) | null = null
  constructor() { FakeXhr.last = this }
  open(method: string, url: string) { this.method = method; this.url = url }
  setRequestHeader(name: string, value: string) { this.headers[name] = value }
  send(body: unknown) { this.body = body }
  answer(status: number, body: string) { this.status = status; this.responseText = body; this.onload?.() }
}

beforeEach(() => { session.id = 'tok'; vi.stubGlobal('XMLHttpRequest', FakeXhr) })
afterEach(() => vi.unstubAllGlobals())

const file = new File(['hello'], 'notes v2.md', { type: 'text/markdown' })
const query = (url: string) => Object.fromEntries(new URL(url).searchParams)

describe('uploadAttachment', () => {
  it('streams the file as the body, naming the conversation, the file and the channel in the query', async () => {
    const view = { id: 'a1', name: 'notes v2.md' }
    const done = uploadAttachment('c1', file, { channel: 'project:p2' })
    const xhr = FakeXhr.last
    expect(xhr.method).toBe('POST')
    expect(xhr.url.startsWith(`https://hq.example.com${ATTACHMENT_UPLOAD_PATH}?`)).toBe(true)
    expect(query(xhr.url)).toEqual({ conversationId: 'c1', name: 'notes v2.md', channel: 'project:p2' })
    expect(xhr.headers).toEqual({ 'Content-Type': 'application/octet-stream', Authorization: 'Bearer tok' })
    expect(xhr.body).toBe(file)
    xhr.answer(200, JSON.stringify(view))
    expect(await done).toEqual(view)
  })

  it('sends no channel in the main conversation, and no token when there is no session', () => {
    session.id = null
    void uploadAttachment('c1', file).catch(() => {})
    expect(query(FakeXhr.last.url)).toEqual({ conversationId: 'c1', name: 'notes v2.md' })
    expect(FakeXhr.last.headers.Authorization).toBeUndefined()
  })

  it('reports progress as a share of the file sent', () => {
    const onProgress = vi.fn()
    void uploadAttachment('c1', file, { onProgress }).catch(() => {})
    FakeXhr.last.upload.onprogress?.({ lengthComputable: true, loaded: 2, total: 8 })
    FakeXhr.last.upload.onprogress?.({ lengthComputable: false, loaded: 0, total: 0 })
    expect(onProgress.mock.calls).toEqual([[0.25]])
  })
})

describe('uploadIntoPlace', () => {
  it('names the location and the folder in the query', async () => {
    const done = uploadIntoPlace({ ownerType: 'project', ownerId: 'p1', taskId: 't1', folder: 'in' }, file)
    expect(FakeXhr.last.url.startsWith(`https://hq.example.com${PLACE_UPLOAD_PATH}?`)).toBe(true)
    expect(query(FakeXhr.last.url)).toEqual({ ownerType: 'project', ownerId: 'p1', taskId: 't1', folder: 'in', name: 'notes v2.md' })
    FakeXhr.last.answer(201, JSON.stringify({ name: 'notes v2 (2).md', path: 'in/notes v2 (2).md' }))
    expect(await done).toEqual({ name: 'notes v2 (2).md', path: 'in/notes v2 (2).md' })
    void uploadIntoPlace({ ownerType: 'user', ownerId: 'u1', workspaceId: 'w1', folder: '' }, file).catch(() => {})
    expect(query(FakeXhr.last.url)).toEqual({ ownerType: 'user', ownerId: 'u1', workspaceId: 'w1', folder: '', name: 'notes v2.md' })
  })
})

describe('a failed upload', () => {
  it("says HQ's own words with the status", async () => {
    const done = uploadIntoPlace({ ownerType: 'project', ownerId: 'p1', folder: '' }, file)
    FakeXhr.last.answer(403, JSON.stringify({ message: "You're a Viewer here. Nothing was uploaded." }))
    await expect(done).rejects.toMatchObject({ message: "You're a Viewer here. Nothing was uploaded.", status: 403 })
    await expect(done).rejects.toBeInstanceOf(UploadFailed)
  })

  it('says the file did not reach HQ when the answer is not one of its own, or nothing answers', async () => {
    const proxied = uploadAttachment('c1', file)
    FakeXhr.last.answer(502, '<html>Bad gateway</html>')
    await expect(proxied).rejects.toMatchObject({ message: "The file didn't reach HQ. Check the connection and try again.", status: 502 })
    const lost = uploadAttachment('c1', file)
    FakeXhr.last.onerror?.()
    await expect(lost).rejects.toMatchObject({ message: "The file didn't reach HQ. Check the connection and try again.", status: null })
  })

  it('takes a success with no body as a failure, never as a file kept', async () => {
    const done = uploadAttachment('c1', file)
    FakeXhr.last.answer(200, '')
    await expect(done).rejects.toBeInstanceOf(UploadFailed)
  })
})
