import { describe, expect, it } from 'vitest'
import { moveBackupFiles, parseMoveBackupAnswer, parseMoveBackupAsk } from '../moveBackups.js'

const ask = { id: 'a1', project: 'shop', from: 'agenthix-2', to: 'agenthix-1', when: 'locked' }

describe('the backup a move asks for', () => {
  it('is read as it was written, and lies beside its answer', () => {
    expect(parseMoveBackupAsk(JSON.stringify(ask))).toEqual(ask)
    expect(moveBackupFiles('shop')).toEqual({ ask: 'run/move-backups/shop.ask.json', answer: 'run/move-backups/shop.answer.json' })
  })

  it.each([['not JSON', '{'], ['a path for a project', { ...ask, project: '../shop' }], ['no machine', { ...ask, to: '../box' }], ['one machine', { ...ask, to: 'agenthix-2' }], ['another moment', { ...ask, when: 'soon' }]])('is nothing with %s', (_, v) => {
    expect(parseMoveBackupAsk(typeof v === 'string' ? v : JSON.stringify(v))).toBeNull()
  })

  it('is answered with where it is kept, or why there is none', () => {
    const kept = { id: 'a1', ok: true, at: '2026-12-27T10:00:00.000Z', keptOn: 'agenthix-3' }
    expect(parseMoveBackupAnswer(JSON.stringify(kept))).toEqual(kept)
    expect(parseMoveBackupAnswer(JSON.stringify({ ...kept, keptOn: undefined }))).toBeNull()
    expect(parseMoveBackupAnswer(JSON.stringify({ id: 'a1', ok: false, why: 'room', needsBytes: 5 }))).toEqual({ id: 'a1', ok: false, why: 'room', needsBytes: 5 })
    expect(parseMoveBackupAnswer(JSON.stringify({ id: 'a1', ok: false, why: 'from a later version' }))).toEqual({ id: 'a1', ok: false, why: 'failed' })
    expect(parseMoveBackupAnswer('')).toBeNull()
  })
})
