import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeMachine, type FakeMachine } from '../../__tests__/fakeMachine'
import { changeLock, lock } from '../../lifecycle/lock'
import { refuseByLock } from '../whileLocked'

/** Every request `dispatch.ts` answers, read from it, so a new one is in this test the day it is made. */
const OPS = [...new Set([...fs.readFileSync(path.join(__dirname, '..', 'dispatch.ts'), 'utf8').matchAll(/case '([a-zA-Z.]+)'/g)].map(m => m[1]!))] as Parameters<typeof refuseByLock>[1][]

let m: FakeMachine
beforeEach(() => { m = fakeMachine() })
afterEach(() => m.cleanup())

const passing = () => OPS.filter((op) => {
  try {
    refuseByLock(m.ctx, op)
    return true
  } catch {
    return false
  }
}).sort()

describe('what may be asked while an upgrade or a restore has the machine locked', () => {
  it('is everything while it is not', () => {
    expect(OPS.length).toBeGreaterThan(40)
    expect(passing()).toEqual([...OPS].sort())
  })

  it('is what reads, what changes no more than the host service\'s own records, and what may end it', () => {
    lock(m.ctx, { why: 'upgrade', target: 'hq', from: '0.2.0', to: '0.2.1' })
    const during = passing()
    expect(during).toEqual(expect.arrayContaining(['backup.list', 'backup.restore', 'logs.read', 'machine.status', 'unlock', 'upgrade']))
    for (const op of ['start', 'stop', 'suspend', 'resume', 'erase', 'backup.take', 'frontDoor.set', 'previews.set', 'address.set', 'capacity.set', 'console.disconnect', 'machine.uninstall']) expect(during).not.toContain(op)
  })

  it('adds a way out once it cannot end by itself', () => {
    const l = lock(m.ctx, { why: 'upgrade', target: 'hq', from: '0.2.0', to: '0.2.1' })
    const during = passing()
    changeLock(m.ctx, l.id, (r) => { r.problem = 'it does not start' })
    expect(passing().filter(op => !during.includes(op))).toEqual(['upgrades.hostSwitch'])
  })
})
