// What a person adds, and the files hq keeps itself, opened through hq's relay (spec part 1, *hq's relay*; part 6, V5
// and V6; attachments spec sections 4, 5 and 10):
//
// - Upload into a task's folder streams the file to hq, which has its site write it with the site's checked write
//   (`location.uploadFile`): it lands in the task's folder on the real site, a taken name gets a number, and it opens
//   from the site like every file in a place.
// - A photo or file added to a message is kept in hq's conversation store and opens through hq's relay on a
//   conversation ticket, for someone who may read the conversation and no one else.
// - An agent's picture opens from hq's storage folder on an upload ticket.
//
// hq-server answers the request for a link and never the file. On hq's own address, the bare-address path serves
// downloads and text, and nothing inline.
//
// Runs after 08 on the pair 04-pairing left, or alone (`npx vitest run 09-upload-relay`), pairing its own default site.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { ATTACHMENT_UPLOAD_PATH, PLACE_UPLOAD_PATH } from '../../core/dist/index.js'
import { hqDb } from './harness/db'
import { HQ_CLIENT_URL, HQ_URL, PORTS, SITE_ROOT_DIR } from './harness/env'
import { browserGet } from './harness/fileRelay'
import { MARKER, hq, hqAnswers, hqGet, putOnSite, stageFileRelay, type FileRelayStage } from './harness/fileRelaySetup'
import { ticketOf } from './harness/hqSigner'

const FILES_ORIGIN = `http://files.localhost:${PORTS.hqClient}`
const BARE = `${HQ_CLIENT_URL}/relay/t/`
const HANDBACK = `Handed back with the task.\n${MARKER}\n`
const NOTES = `Notes for the agent.\n${MARKER}\n`
// A 1×1 PNG, with the marker in a text chunk after its header, so its bytes can be looked for too.
const ONE_PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const PNG_HEADER_BYTES = 33 // the signature and the IHDR chunk
const PNG = Buffer.concat([ONE_PIXEL.subarray(0, PNG_HEADER_BYTES), textChunk(MARKER), ONE_PIXEL.subarray(PNG_HEADER_BYTES)])

function textChunk(text: string): Buffer {
  const data = Buffer.from(`Comment\0${text}`, 'latin1')
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write('tEXt', 4, 'latin1')
  // The decoder in a browser checks the CRC; nothing here decodes the picture, so it is left zero.
  return Buffer.concat([head, data, Buffer.alloc(4)])
}

type Ready = { state: 'ready'; facts: { name: string; size: number; kind: string }; previewLink: string; downloadLink: string }

let stage: FileRelayStage
let taskId: string
let picturePath: string
let conversationId: string
let photo: { id: string; name: string }
let notes: { id: string; name: string }

/** A file streamed as the body to one of hq's upload routes, as the browser's `streamUpload` sends it; its answer recorded. */
async function upload(route: string, query: Record<string, string>, body: Buffer, token: string | undefined) {
  const res = await fetch(`${HQ_URL}${route}?${new URLSearchParams(query)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: new Uint8Array(body),
  })
  const text = await res.text()
  hqAnswers.push(text)
  // Either route's JSON answer, read by each test as it needs it, as `op` answers `any`.
  let json: any = null
  try { json = JSON.parse(text) } catch { /* not JSON: the status says enough */ }
  return { status: res.status, json }
}

const intoTask = (name: string, body: string, token: string | undefined) => upload(PLACE_UPLOAD_PATH, {
  ownerType: 'project', ownerId: stage.project.id, taskId, folder: '', name,
}, Buffer.from(body), token)

const taskFile = (path: string) => ({ space: 'place', loc: { ownerType: 'project', ownerId: stage.project.id, taskId }, path })
const onSite = (name: string) => join(SITE_ROOT_DIR, 'projects', stage.project.id, 'container', 'tasks', taskId, name)

async function openTaskFile(path: string, token = stage.admin): Promise<Ready> {
  const answer = await hq('open-file', { file: taskFile(path) }, token)
  expect(answer.status, JSON.stringify(answer.json)).toBe(200)
  expect(answer.json.state, JSON.stringify(answer.json)).toBe('ready')
  return answer.json
}

async function openAttachment(id: string, token: string | undefined) {
  return hq('open-conversation-attachment', { conversationId, attachmentId: id }, token as string)
}

async function link(path: string, token: string | undefined): Promise<{ status: number; url?: string }> {
  const answer = await hqGet(`/file-link?path=${encodeURIComponent(path)}`, token)
  return { status: answer.status, ...(answer.status === 200 ? { url: JSON.parse(answer.text).url as string } : {}) }
}

beforeAll(async () => {
  stage = await stageFileRelay('Uploads Through The Relay')
  // A task takes a file, and a message a photo.
  const task = await hq('create-task', { projectId: stage.project.id, title: 'Cross-App Upload' }, stage.admin)
  expect(task.status, JSON.stringify(task.json)).toBe(200)
  taskId = task.json.id

  const agent = await hq('create-agent', { name: 'Cross-App Picture Agent', handle: `crossapp-picture-${Date.now().toString(36)}` }, stage.admin)
  expect(agent.status, JSON.stringify(agent.json)).toBe(200)
  const picture = await hq('upload-agent-image', { agentId: agent.json.id, type: 'avatar', dataUrl: `data:image/png;base64,${PNG.toString('base64')}` }, stage.admin)
  expect(picture.status, JSON.stringify(picture.json)).toBe(200)
  picturePath = picture.json.url

  // A conversation in the project, with a photo and a text file sent on a message. Its turn is not what is tested;
  // no model this run holds is a real one.
  await hqDb.projectAgent.create({ data: { projectId: stage.project.id, agentId: agent.json.id } })
  const started = await hq('start-conversation', {
    home: 'PROJECT', projectId: stage.project.id, agentId: agent.json.id, clientMessageId: `upload-relay-${Date.now()}`, text: 'Here is the bug.',
  }, stage.admin)
  expect(started.status, JSON.stringify(started.json)).toBe(200)
  conversationId = started.json.conversationId
  const added = await upload(ATTACHMENT_UPLOAD_PATH, { conversationId, name: 'checkout-bug.png' }, PNG, stage.admin)
  expect(added.status, JSON.stringify(added.json)).toBe(200)
  photo = added.json
  const addedNotes = await upload(ATTACHMENT_UPLOAD_PATH, { conversationId, name: 'notes.txt' }, Buffer.from(NOTES), stage.admin)
  expect(addedNotes.status, JSON.stringify(addedNotes.json)).toBe(200)
  notes = addedNotes.json
  const sent = await hq('send-conversation-message', {
    conversationId, clientMessageId: `upload-relay-sent-${Date.now()}`, text: '', attachments: [{ id: photo.id }, { id: notes.id }],
  }, stage.admin)
  expect(sent.status, JSON.stringify(sent.json)).toBe(200)

  // A place's file, for the bare-address path's rule on a site's file too.
  putOnSite(stage.project.id, 'files', 'bare/page.html', `<script>alert('${MARKER}')</script>`)
  putOnSite(stage.project.id, 'files', 'bare/manual.pdf', `%PDF-1.4\n% ${MARKER}\n%%EOF\n`)
}, 600_000)

describe("Upload into a task's folder @SC-2274", () => {
  it("V6: is written by the task's site into its folder, a taken name numbered, and opens from the site through hq's relay @SC-1572 @SC-1577", async () => {
    const first = await intoTask('handback.txt', HANDBACK, stage.admin)
    expect(first.status, JSON.stringify(first.json)).toBe(200)
    expect(first.json).toMatchObject({ name: 'handback.txt' })
    expect(readFileSync(onSite('handback.txt'), 'utf8')).toBe(HANDBACK)
    const again = await intoTask('handback.txt', 'A second one.\n', stage.admin)
    expect(again.status, JSON.stringify(again.json)).toBe(200)
    expect(again.json).toMatchObject({ name: 'handback (2).txt' })
    expect(readFileSync(onSite('handback.txt'), 'utf8')).toBe(HANDBACK)
    expect(readFileSync(onSite('handback (2).txt'), 'utf8')).toBe('A second one.\n')

    const before = await hqDb.fileOpened.count({ where: { space: 'place', taskId, path: 'handback.txt' } })
    const opened = await openTaskFile('handback.txt')
    expect(opened.facts).toMatchObject({ name: 'handback.txt', size: Buffer.byteLength(HANDBACK) })
    expect(opened.previewLink.startsWith(`${FILES_ORIGIN}/t/`)).toBe(true)
    const shown = await browserGet(opened.previewLink, { Origin: HQ_CLIENT_URL })
    expect(shown.status).toBe(200)
    expect(shown.body.toString()).toBe(HANDBACK)
    expect(shown.headers['content-security-policy']).toBe('sandbox')
    expect(shown.headers['content-disposition']).toMatch(/^inline/)
    const saved = await browserGet(opened.downloadLink)
    expect(saved.headers['content-disposition']).toMatch(/^attachment; filename="handback.txt"/)
    expect(saved.body.toString()).toBe(HANDBACK)
    expect(await hqDb.fileOpened.count({ where: { space: 'place', taskId, path: 'handback.txt' } })).toBe(before + 2)
  })

  it('V6: refuses someone outside the project and no session, and writes nothing @SC-1577', async () => {
    const outsider = await intoTask('outsider.txt', 'not theirs\n', stage.operator)
    expect([403, 404], JSON.stringify(outsider.json)).toContain(outsider.status)
    expect((await intoTask('nobody.txt', 'no one\n', undefined)).status).toBe(401)
    for (const name of ['outsider.txt', 'nobody.txt']) expect(() => readFileSync(onSite(name))).toThrow()
  })
})

describe("a message's photos and files open through hq's relay", () => {
  it("V6: a photo opens for a reader of the conversation from hq's conversation store, on a conversation ticket, and each link is recorded @SC-1572 @SC-1577", async () => {
    const recorded = { space: 'conversation', path: `${conversationId}/attachment/${photo.id}/${photo.name}` }
    const before = await hqDb.fileOpened.count({ where: recorded })
    const answer = await openAttachment(photo.id, stage.admin)
    expect(answer.status, JSON.stringify(answer.json)).toBe(200)
    expect(answer.json.state, JSON.stringify(answer.json)).toBe('ready')
    const opened = answer.json as Ready
    expect(opened.facts).toMatchObject({ name: 'checkout-bug.png', size: PNG.length })
    expect(opened.previewLink.startsWith(`${FILES_ORIGIN}/t/`)).toBe(true)

    const shown = await browserGet(opened.previewLink, { Origin: HQ_CLIENT_URL })
    expect(shown.status, shown.body.toString()).toBe(200)
    // Kept exactly as sent: the bytes are the ones uploaded.
    expect(shown.body.equals(PNG)).toBe(true)
    expect(shown.headers['content-type']).toBe('image/png')
    expect(shown.headers['content-security-policy']).toBe('sandbox')
    expect(shown.headers['x-content-type-options']).toBe('nosniff')
    expect(shown.headers['referrer-policy']).toBe('no-referrer')
    expect(shown.headers['access-control-allow-origin']).toBe(HQ_CLIENT_URL)
    expect(shown.headers['content-disposition']).toMatch(/^inline/)

    const saved = await browserGet(opened.downloadLink)
    expect(saved.status).toBe(200)
    expect(saved.headers['content-disposition']).toMatch(/^attachment; filename="checkout-bug.png"/)
    expect(saved.body.equals(PNG)).toBe(true)
    const part = await browserGet(opened.downloadLink, { Range: 'bytes=0-7' })
    expect(part.status).toBe(206)
    expect(part.body.equals(PNG.subarray(0, 8))).toBe(true)
    expect(await hqDb.fileOpened.count({ where: recorded })).toBe(before + 2)
  })

  it('V6: someone who may not read the conversation gets no link to it, and no session gets none @SC-1577', async () => {
    const outsider = await openAttachment(photo.id, stage.operator)
    expect(outsider.status, JSON.stringify(outsider.json)).toBe(200)
    expect(outsider.json).toEqual({ state: 'not-found' })
    const asked = await hq('get-attachment-link', { conversationId, attachmentId: photo.id }, stage.operator)
    expect(asked.status, JSON.stringify(asked.json)).toBe(404)
    expect((await openAttachment(photo.id, undefined)).status).toBe(401)
    expect((await link(picturePath, undefined)).status).toBe(401)
  })
})

describe("an agent's picture", () => {
  it('V6: opens as a picture, inline on the files address @SC-1577 @SC-2013', async () => {
    const preview = await link(picturePath, stage.operator)
    expect(preview.status).toBe(200)
    const shown = await browserGet(preview.url!)
    expect(shown.status).toBe(200)
    // hq re-encodes every uploaded picture as WebP (generated avatars and covers spec, *Upload*).
    expect(shown.headers['content-type']).toBe('image/webp')
    expect(shown.body.subarray(0, 4).toString('ascii')).toBe('RIFF')
    expect(shown.body.subarray(8, 12).toString('ascii')).toBe('WEBP')
  })
})

describe('hq-server', () => {
  it('V5: answers no upload path and no ticket path with the file, signed in or not @SC-1577', async () => {
    const opened = (await openAttachment(photo.id, stage.admin)).json as Ready
    const ticketPaths = [new URL(opened.previewLink).pathname, new URL(opened.downloadLink).pathname]
    for (const path of [picturePath, ...ticketPaths]) {
      for (const token of [stage.admin, undefined]) {
        const answer = await hqGet(path, token)
        expect(answer.status, `${path} ${token ? 'signed in' : 'no session'}`).not.toBe(200)
        expect(answer.text).not.toContain(MARKER)
      }
    }
    // hq's web page, on its own name and on the files name, has no route to an upload either.
    for (const origin of [HQ_CLIENT_URL, FILES_ORIGIN]) {
      const answer = await browserGet(`${origin}${picturePath}`)
      expect(answer.body.toString('latin1'), `${origin}${picturePath}`).not.toContain(MARKER)
    }
  })
})

describe("the bare-address path on hq's own address", () => {
  it("V6: serves a download and text, as attachments, and never anything inline: a message's file and a task's @SC-1577", async () => {
    const opened = (await openAttachment(notes.id, stage.admin)).json as Ready
    expect(opened.state, JSON.stringify(opened)).toBe('ready')
    const saved = await browserGet(`${BARE}${ticketOf(opened.downloadLink)}`)
    expect(saved.status).toBe(200)
    expect(saved.headers['content-disposition']).toMatch(/^attachment/)
    expect(saved.body.toString()).toBe(NOTES)
    const text = await browserGet(`${BARE}${ticketOf(opened.previewLink)}`)
    expect(text.status).toBe(200)
    expect(text.headers['content-type']).toBe('text/plain; charset=utf-8')
    expect(text.headers['content-disposition']).toMatch(/^attachment/)

    const handback = await openTaskFile('handback.txt')
    const siteText = await browserGet(`${BARE}${ticketOf(handback.previewLink)}`)
    expect(siteText.status).toBe(200)
    expect(siteText.headers['content-disposition']).toMatch(/^attachment/)
    expect(siteText.body.toString()).toBe(HANDBACK)
  })

  it('V6 V11: an HTML preview there is plain text to save, and a PDF preview is refused @SC-1568', async () => {
    const page = await hq('open-file', { file: { space: 'place', loc: { ownerType: 'project', ownerId: stage.project.id }, path: 'bare/page.html' } }, stage.admin)
    const html = await browserGet(`${BARE}${ticketOf(page.json.previewLink)}`)
    expect(html.status).toBe(200)
    expect(html.headers['content-type']).toBe('text/plain; charset=utf-8')
    expect(html.headers['content-disposition']).toMatch(/^attachment/)
    expect(html.headers['content-security-policy']).toBe('sandbox')

    const pdf = await hq('open-file', { file: { space: 'place', loc: { ownerType: 'project', ownerId: stage.project.id }, path: 'bare/manual.pdf' } }, stage.admin)
    const refused = await browserGet(`${BARE}${ticketOf(pdf.json.previewLink)}`)
    expect(refused.status).toBe(403)
    expect(refused.body.toString()).not.toContain(MARKER)
  })
})

describe('no file byte passes through hq-server', () => {
  it("V5: no answer hq-server gave this file carries an upload's or a file's content @SC-1577", () => {
    expect(hqAnswers.length).toBeGreaterThan(10)
    const pictureBase64 = PNG.toString('base64')
    for (const body of hqAnswers) {
      expect(body).not.toContain(MARKER)
      expect(body).not.toContain(pictureBase64)
    }
  })
})
