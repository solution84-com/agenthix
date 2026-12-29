/**
 * The kernel as a virtual machine starts it directly: `node kernel.mjs <from> <to>`. Ubuntu's for ARM is made for a
 * machine's own firmware to start, wrapped twice: in a small program that holds it as its section `.linux`, and in one
 * that unpacks it. For x86 it is as it should be.
 */
import fs from 'node:fs'
import zlib from 'node:zlib'

let kernel = fs.readFileSync(process.argv[2])
const isPe = b => b.toString('latin1', 0, 2) === 'MZ' && b.toString('latin1', b.readUInt32LE(0x3c), b.readUInt32LE(0x3c) + 4) === 'PE\0\0'

if (isPe(kernel)) {
  const pe = kernel.readUInt32LE(0x3c)
  const table = pe + 24 + kernel.readUInt16LE(pe + 20)
  for (let n = 0; n < kernel.readUInt16LE(pe + 6); n++) {
    const at = table + 40 * n
    if (kernel.toString('latin1', at, at + 8).replace(/\0+$/, '') !== '.linux') continue
    const from = kernel.readUInt32LE(at + 20)
    kernel = kernel.subarray(from, from + kernel.readUInt32LE(at + 8))
    break
  }
}
if (kernel.toString('latin1', 4, 8) === 'zimg') {
  const from = kernel.readUInt32LE(8)
  const packed = kernel.subarray(from, from + kernel.readUInt32LE(12))
  const how = kernel.toString('latin1', 24, 32).replace(/\0.*$/, '')
  const unpack = { gzip: zlib.gunzipSync, zstd: zlib.zstdDecompressSync }[how]
  if (!unpack) throw new Error(`The kernel is packed with ${how}, which this does not unpack`)
  kernel = unpack(packed)
}
const ready = process.arch === 'arm64' ? kernel.toString('latin1', 56, 60) === 'ARM\x64' : kernel.toString('latin1', 0x202, 0x206) === 'HdrS'
if (!ready) throw new Error('What is left is not a kernel a virtual machine starts directly')
fs.writeFileSync(process.argv[3], kernel)
