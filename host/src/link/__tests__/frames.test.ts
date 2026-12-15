import { describe, expect, it } from 'vitest'
import { HOST_PROTOCOL_VERSION, parseProtocolVersion } from '@agenthix/core'
import { parseFrame } from '../frames'

const { major } = parseProtocolVersion(HOST_PROTOCOL_VERSION)!
const raw = (version: unknown) => JSON.stringify({ version, type: 'revoke', payload: { a: 1 } })

describe('parseFrame @SC-1129', () => {
  it('reads a frame of this major', () => {
    for (const version of [HOST_PROTOCOL_VERSION, `${major}.99`]) {
      expect(parseFrame(raw(version))).toEqual({ type: 'revoke', payload: { a: 1 } })
    }
  })

  it('drops a frame of another major, one apart too (adr-0235), or without a readable version', () => {
    for (const version of [`${major + 1}.0`, `${major - 1}.0`, `${major + 3}.4`, 'one', '', undefined, 1]) {
      expect(parseFrame(raw(version))).toBeNull()
    }
  })
})
