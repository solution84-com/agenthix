/** Archives whose records lie, made by changing the bytes of a real one. */
const CENTRAL = Buffer.from([0x50, 0x4b, 0x01, 0x02])
export const END = Buffer.from([0x50, 0x4b, 0x05, 0x06])

export function edited(buffer: Buffer, change: (copy: Buffer, end: number) => void): Buffer {
  const copy = Buffer.from(buffer)
  change(copy, copy.lastIndexOf(END))
  return copy
}

/** Where the central directory's record of one entry starts. */
export function centralRecord(buffer: Buffer, name: string): number {
  for (let at = buffer.indexOf(CENTRAL); at >= 0; at = buffer.indexOf(CENTRAL, at + 4)) {
    if (buffer.toString('utf-8', at + 46, at + 46 + buffer.readUInt16LE(at + 28)) === name) return at
  }
  throw new Error(`no entry ${name}`)
}

export const withDeclaredSize = (buffer: Buffer, name: string, bytes: number) =>
  edited(buffer, copy => copy.writeUInt32LE(bytes, centralRecord(copy, name) + 24))
