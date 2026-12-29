import { execFileSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import type { Duplex } from 'node:stream'
import tls from 'node:tls'
import { COMPUTER_SIZES } from '@agenthix/core'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { HelperAway, HelperLink } from '../link'
import { placeOver } from '../place'

const LABEL = 'EXPORTER-agenthix-computers'
const secret = Buffer.from('a-secret-made-for-this-test')
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'helper-link-'))
let cert: Buffer, key: Buffer, link: HelperLink, port: number
const door = vi.fn<(line: Duplex) => void>()
const open: tls.TLSSocket[] = []

beforeAll(() => {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', '/CN=site', '-keyout', `${folder}/key.pem`, '-out', `${folder}/cert.pem`], { stdio: 'ignore' })
  cert = fs.readFileSync(`${folder}/cert.pem`)
  key = fs.readFileSync(`${folder}/key.pem`)
})
afterAll(() => fs.rmSync(folder, { recursive: true }))
beforeEach(async () => {
  door.mockReset()
  link = new HelperLink({ cert, key, secret, door })
  port = await link.listen(0, '127.0.0.1')
})
afterEach(() => { for (const s of open.splice(0)) s.destroy(); link.stop() })

const proofOn = (s: tls.TLSSocket, by = secret) => createHmac('sha256', by).update(s.exportKeyingMaterial(32, LABEL, Buffer.alloc(0))).digest()
/** What the Site says to a line that proves itself so: `W`, or nothing before it closes. */
async function arrive(kind: string, proof: (s: tls.TLSSocket) => Buffer = proofOn): Promise<{ socket: tls.TLSSocket; said: string }> {
  const socket = tls.connect({ port, host: '127.0.0.1', ca: cert, checkServerIdentity: () => undefined })
  open.push(socket)
  socket.on('error', () => {})
  // One that is turned away before that never says so but by closing.
  await new Promise<void>((done) => { socket.once('secureConnect', () => done()); socket.once('close', () => done()) })
  if (socket.destroyed) return { socket, said: '' }
  socket.write(Buffer.concat([proof(socket), Buffer.from(kind)]))
  const said = await new Promise<string>((done) => { socket.once('data', d => done(String(d))); socket.once('close', () => done('')) })
  return { socket, said }
}
/** A helper that answers each ask by `answer`; undefined says nothing. */
async function helper(answer: (ask: { ask: string }) => object | undefined) {
  const { socket } = await arrive('A')
  readline.createInterface({ input: socket }).on('line', (text) => {
    const ask = JSON.parse(text) as { n: number; ask: string }, said = answer(ask)
    if (said) socket.write(`${JSON.stringify({ n: ask.n, ...said })}\n`)
  })
  return socket
}

describe('who is let in', () => {
  it('lets in the secret, and hands a Computer\'s line to the door', async () => {
    expect((await arrive('D')).said).toBe('W')
    expect(door).toHaveBeenCalledOnce()
  })
  it('closes a wrong secret, another session\'s proof and an unknown kind', async () => {
    let earlier = Buffer.alloc(0)
    await arrive('D', s => (earlier = proofOn(s)))
    door.mockReset()
    expect((await arrive('D', s => proofOn(s, Buffer.from('another')))).said).toBe('')
    expect((await arrive('D', () => earlier)).said).toBe('')
    expect((await arrive('X')).said).toBe('')
    expect(door).not.toHaveBeenCalled()
  })
  it('keeps no more than eight waiting that have not proved themselves, and lets in again once they are gone', async () => {
    const quiet = await Promise.all(Array.from({ length: 8 }, () => new Promise<net.Socket>((done) => { const s = net.connect(port, '127.0.0.1', () => done(s)); s.on('error', () => {}) })))
    const ninth = net.connect(port, '127.0.0.1')
    ninth.on('error', () => {})
    await new Promise(done => ninth.once('close', done))
    expect((await arrive('D')).said).toBe('')
    for (const s of quiet) s.destroy()
    await vi.waitFor(async () => expect((await arrive('D')).said).toBe('W'), { timeout: 4000 })
  })
  it('does not count those that have', async () => {
    for (let i = 0; i < 12; i++) expect((await arrive('D')).said).toBe('W')
  })
})

const OF = { projectId: 'p1', projectName: 'Shop', forUserId: 'u1', environment: null }

describe('what is asked', () => {
  it('gives the helper what a Computer proves itself with, and reads back whose it is', async () => {
    const asks: object[] = [], of = { ...OF, secretHash: 'h', startedAt: '2026-12-27T01:00:00Z' }
    await helper((a) => { asks.push(a); return { is: a.ask === 'list' ? [{ id: 'c1', state: 'running', of }, { id: 'c2', state: 'running', of: { projectId: 'p1' } }] : true } })
    const place = placeOver(link)
    await place.entered('c1', 'h')
    expect(asks).toMatchObject([{ ask: 'entered', id: 'c1', secretHash: 'h' }])
    expect(await place.found()).toEqual([{ id: 'c1', state: 'running', machine: 'this Mac', of }, { id: 'c2', state: 'running', machine: 'this Mac' }])
  })
  it('lets a Computer in where an older helper keeps nothing, and not where it is gone', async () => {
    let no = 'That is not known here.'
    await helper(() => ({ no }))
    await placeOver(link).entered('c1', 'h')
    no = 'That Computer is not there.'
    await expect(placeOver(link).entered('c1', 'h')).rejects.toThrow('not there')
  })
  it('asks for room, a start, the list and an end', async () => {
    const asks: object[] = []
    await helper((a) => { asks.push(a); return { is: a.ask === 'list' ? [{ id: 'c1', state: 'running' }] : a.ask === 'room' ? 'full' : a.ask === 'start' ? 'yes' : true } })
    const place = placeOver(link)
    expect(await place.room(COMPUTER_SIZES[12])).toBe('full')
    expect(await place.start('c1', 'a-ticket', OF, COMPUTER_SIZES[4])).toEqual({ machine: 'this Mac' })
    expect(await place.found()).toEqual([{ id: 'c1', state: 'running', machine: 'this Mac' }])
    await place.end('c1')
    expect(asks).toMatchObject([{ ask: 'room', gb: 12 }, { ask: 'start', id: 'c1', ticket: 'a-ticket', of: OF, gb: 4 }, { ask: 'list' }, { ask: 'end', id: 'c1' }])
  })
  it('passes on why the helper refused, and takes no answer it does not know', async () => {
    await helper(a => (a.ask === 'end' ? { no: 'That is not a Computer\'s id.' } : { is: a.ask === 'list' ? [{ id: 'c1', state: 'lost' }] : 'perhaps' }))
    const place = placeOver(link)
    await expect(place.end('c1')).rejects.toThrow('not a Computer\'s id')
    await expect(place.found()).rejects.toThrow('not known here')
    await expect(place.room(COMPUTER_SIZES[4])).rejects.toThrow('not known here')
  })
  it('fails, and gives no empty list, while no helper is connected or once it goes', async () => {
    await expect(placeOver(link).found()).rejects.toThrow(HelperAway)
    const socket = await helper(() => undefined)
    const asked = placeOver(link).found()
    setTimeout(() => socket.destroy(), 50)
    await expect(asked).rejects.toThrow(HelperAway)
  })
  it('follows the newest helper that proved itself', async () => {
    const first = await helper(() => ({ is: [] }))
    await helper(() => ({ is: [{ id: 'second', state: 'starting' }] }))
    await vi.waitFor(() => expect(first.destroyed).toBe(true))
    expect(await placeOver(link).found()).toMatchObject([{ id: 'second' }])
  })
  it('ends a line that says what is no JSON', async () => {
    const socket = await helper(() => undefined)
    socket.write('not json\n')
    await vi.waitFor(() => expect(socket.destroyed).toBe(true))
  })
})
