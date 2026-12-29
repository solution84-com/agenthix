/** Several tar streams as one: each without the empty blocks that end it, and those once after the last. */
import type { Bytes } from '../io'
import { DamagedBackup } from '../seal'

const BLOCK = 512

/** A header's size field: octal digits, or, for what is too large for those, a number in the bytes themselves. */
function sizeIn(header: Buffer): number {
  const field = header.subarray(124, 136)
  if (field[0]! & 0x80) return field.subarray(1).reduce((n, b) => n * 256 + b, 0)
  const digits = field.toString('latin1').replace(/[\0 ]+$/, '').trim()
  if (!/^[0-7]*$/.test(digits)) throw new DamagedBackup('a part of it is not readable')
  return parseInt(digits || '0', 8)
}
const filled = (bytes: number) => Math.ceil(bytes / BLOCK) * BLOCK

async function* entries(tar: Bytes): AsyncGenerator<Buffer> {
  let rest: Buffer = Buffer.alloc(0)
  /** Of the entry under way, with what fills its last block. */
  let left = 0
  let ended = false
  /** An entry of type `x` says more of the next one, such as the size of a file too large for its own field. */
  let more: Buffer[] | null = null
  let size: number | null = null
  for await (const chunk of tar) {
    // Read to its end, or what gives it would count as stopped.
    if (ended) continue
    rest = rest.length ? Buffer.concat([rest, chunk]) : chunk
    while (rest.length) {
      if (left) {
        const now = rest.subarray(0, left)
        yield now
        more?.push(now)
        left -= now.length
        rest = rest.subarray(now.length)
        if (!left && more) {
          const said = /(?:^|\n)\d+ size=(\d+)\n/.exec(Buffer.concat(more).toString('latin1'))
          size = said ? Number(said[1]) : null
          more = null
        }
        continue
      }
      if (rest.length < BLOCK) break
      const header = rest.subarray(0, BLOCK)
      rest = rest.subarray(BLOCK)
      if (header.every(b => b === 0)) {
        ended = true
        break
      }
      yield header
      if (header[156] === 'x'.charCodeAt(0)) more = []
      left = filled(more ? sizeIn(header) : size ?? sizeIn(header))
      if (!more) size = null
    }
  }
  if (left || (!ended && rest.length)) throw new DamagedBackup('it ends partway through a part')
}

export async function* joinTars(tars: Iterable<Bytes>): AsyncGenerator<Buffer> {
  for (const tar of tars) yield* entries(tar)
  yield Buffer.alloc(2 * BLOCK)
}
