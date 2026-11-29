/**
 * Every content record of a conversation is written through the one place that labels it with its source places
 * (adr-0206): a message through the message store, an operation through `createOperation`, a segment by the
 * compactor. This keeps it that way: no other module makes one of those rows, by Prisma or by raw SQL.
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

const MAKES = /\.(create|createMany|createManyAndReturn|upsert)\(/.source

const WRITERS: Array<{ model: string; table: string; relation: string; only: string[] }> = [
  { model: 'conversationMessage', table: 'ConversationMessage', relation: 'messages', only: ['conversations/store/messages.ts'] },
  { model: 'operation', table: 'Operation', relation: 'operations', only: ['conversations/store/operations.ts'] },
  { model: 'conversationSegment', table: 'ConversationSegment', relation: 'segments', only: ['conversations/long/compactor.ts'] },
  // A channel is opened only by hq's router, from a record's label, the first time one is needed.
  { model: 'conversationChannel', table: 'ConversationChannel', relation: 'channels', only: ['conversations/store/routing.ts'] },
]

/** The demo's seed writes its conversations whole, each message labelled with its home as hq would. */
const SEEDS = ['demo/seed/activity.ts']

describe('the one labeller of a conversation record', () => {
  for (const { model, table, relation, only } of WRITERS) {
    it(`makes ${table} rows only where they are labelled`, () => {
      const direct = new RegExp(`\\b${model}${MAKES}`)
      const nested = new RegExp(`\\b${relation}:\\s*\\{\\s*(create|createMany|connectOrCreate)\\b`)
      const raw = new RegExp(`INSERT\\s+INTO\\s+"${table}"`, 'i')
      const making = files.filter(f => direct.test(f.text) || nested.test(f.text) || raw.test(f.text)).map(f => f.rel)
      expect(making.filter(rel => !only.includes(rel) && !SEEDS.includes(rel))).toEqual([])
    })
  }

  it("labels the demo's seeded messages with their home", () => {
    for (const rel of SEEDS) expect(files.find(f => f.rel === rel)?.text).toMatch(/sourcePlaces = \[homePlace\(/)
  })

  it('finds the writers it allows, so a rename does not pass it silently', () => {
    for (const { model, only } of WRITERS) {
      for (const rel of only) {
        const file = files.find(f => f.rel === rel)
        expect(file, rel).toBeDefined()
        expect(file!.text).toMatch(new RegExp(`\\b${model}${MAKES}`))
      }
    }
  })
})
