/**
 * No writer replaces a session's metadata whole (sessionMetadata.ts): a read, a change and a write of the object would
 * drop a key another writer set meanwhile, such as the mark that a worker holds a person's memory, which must not fail
 * open. Every change of a key goes through `mergeSessionMetadata` or `dropSessionMetadataKey`.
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

const WHOLE = /agentSession\.(update|updateMany)\(\{[^;]{0,400}?\bmetadata\b/s
const RAW = /UPDATE\s+"AgentSession"\s+SET\s+metadata\s*=/i

describe('a session\'s metadata', () => {
  it('is never written whole by an update', () => {
    const writers = sources(SRC)
      .map(f => ({ rel: path.relative(SRC, f).split(path.sep).join('/'), text: readFileSync(f, 'utf8') }))
      .filter(f => WHOLE.test(f.text) || (RAW.test(f.text) && f.rel !== 'sessions/sessionMetadata.ts'))
      .map(f => f.rel)
    expect(writers).toEqual([])
  })
})
