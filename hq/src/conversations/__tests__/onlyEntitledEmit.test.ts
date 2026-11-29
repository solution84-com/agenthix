/**
 * Everything told to a conversation's socket room goes through the one emitter that decides who in the room is
 * entitled to it (coordinator/entitledEmit.ts; adr-0206, every surface filters per viewer). This keeps it that way:
 * no other module sends to `conversation:<id>` by itself.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = path.resolve(__dirname, '../..')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return name === '__tests__' || name === 'node_modules' ? [] : sources(full)
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : []
  })
}

const files = sources(SRC).map(f => ({ rel: path.relative(SRC, f).split(path.sep).join('/'), text: readFileSync(f, 'utf8') }))

/**
 * Who holds voice in a conversation, told to its whole room: an id and a time, nothing a reader could be kept from.
 * What is spoken goes to the holder's own sockets, never the room.
 */
const WHOLE_ROOM = ['conversations/voice/speech.ts']

describe("a conversation's socket room @SC-2288", () => {
  it('is sent to only through the entitled emitter', () => {
    const direct = /\.to\(\s*conversationRoom\(/
    const sending = files.filter(f => direct.test(f.text)).map(f => f.rel)
    expect(sending.filter(rel => !WHOLE_ROOM.includes(rel))).toEqual([])
  })

  it('names its room in one place', () => {
    const naming = files.filter(f => /[`'"]conversation:\$\{/.test(f.text)).map(f => f.rel)
    expect(naming.filter(rel => !/^conversations\/(coordinator\/events|hooks\/conversationRoom)\.ts$/.test(rel))).toEqual([])
  })

  it('finds the emitter it allows, so a rename does not pass it silently', () => {
    expect(files.find(f => f.rel === 'conversations/coordinator/events.ts')?.text).toMatch(/emitToConversation\(io\(\), conversationRoom\(/)
    for (const rel of WHOLE_ROOM) expect(files.find(f => f.rel === rel)?.text).toMatch(/\.to\(\s*conversationRoom\(/)
  })
})
