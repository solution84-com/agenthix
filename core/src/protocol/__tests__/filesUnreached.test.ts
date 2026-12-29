import { expect, it } from 'vitest'
import { decodeFilesUnreached, encodeFilesUnreached, FILES_CUT_OFF, FILES_UNREACHED, parseMachinesAway, parseOlderCopiesReport } from '../filesUnreached.js'

it('is told from any other failure, the same words without the mark among them', () => {
  for (const words of [FILES_UNREACHED, FILES_CUT_OFF]) {
    expect(decodeFilesUnreached(encodeFilesUnreached(words))).toBe(words)
    expect(decodeFilesUnreached(words)).toBeNull()
  }
  expect(decodeFilesUnreached(undefined)).toBeNull()
})

it('reads the machines that are away, and leaves out what does not read', () => {
  const since = '2026-12-23T09:00:00.000Z'
  const good = { machine: 'office-2', since, projectIds: ['p1', 'p2'] }
  expect(parseMachinesAway([good, { ...good, since: 'soon' }, { ...good, machine: '' }, { ...good, projectIds: 'p1' }, null, 7])).toEqual([good])
  expect(parseMachinesAway([{ ...good, projectIds: ['p1', 4, ''] }])).toEqual([{ ...good, projectIds: ['p1'] }])
  for (const nothing of [undefined, null, {}, 'x']) expect(parseMachinesAway(nothing)).toEqual([])
})

it('reads where older copies are, and is nothing when none are and all machines answer', () => {
  const good = { on: [{ machine: 'office-2', projectIds: ['p1'] }], silent: ['office-3'] }
  expect(parseOlderCopiesReport({ on: [...good.on, { machine: 'x' }, null], silent: ['office-3', 4, ''] })).toEqual(good)
  for (const none of [undefined, null, 'x', {}, { on: [], silent: [] }]) expect(parseOlderCopiesReport(none)).toBeNull()
})
