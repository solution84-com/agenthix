/**
 * An uploaded ZIP, opened within bounds: the one reader of agent archives (`agents/agentZipService.ts`) and library
 * packages (`packageZip.ts`). An archive is untrusted, even though importing one needs an admin, so what it declares
 * is read from its own end record and central directory before JSZip parses it: the number of entries and their sizes.
 * One that is over a limit, whose records do not add up, or that needs ZIP64 is refused there. A declared size can
 * still lie, so the bytes are counted again as they inflate, across the whole archive, and reading stops at the limit.
 *
 * The central directory is found as JSZip finds it, by the last end record and the size it gives, so both walk the
 * same records.
 */
import JSZip from 'jszip'
import { PACKAGE_MAX_BYTES } from '@agenthix/core'

/** A sane ceiling on how many entries an uploaded archive may carry. */
export const MAX_ARCHIVE_ENTRIES = 2000

/** Why an archive is refused; each caller has its own words for the person. */
export type ArchiveProblem =
  | { kind: 'malformed' }
  | { kind: 'zip64' }
  | { kind: 'entries'; count: number }
  | { kind: 'declared'; bytes: number }
  | { kind: 'symlink'; name: string }
  | { kind: 'inflated'; bytes: number; name: string }
  | { kind: 'unreadable'; name: string; reason: string }

export type OpenArchive = {
  /** Every entry by name. JSZip keeps the last of several with one name; `records` counts them all. */
  files: Record<string, JSZip.JSZipObject>
  records: number
  /** One entry's content, counted with all that was read before it. */
  read(file: JSZip.JSZipObject): Promise<Buffer>
}

const END_RECORD = Buffer.from([0x50, 0x4b, 0x05, 0x06])
const END_RECORD_BYTES = 22
const CENTRAL_HEADER = 0x02014b50
const CENTRAL_HEADER_BYTES = 46
const IN_ZIP64_16 = 0xffff
const IN_ZIP64_32 = 0xffffffff

/** A path's first segment names the metadata a Finder zip carries (`__MACOSX/`, dotfiles), not package content. */
export function isFinderMetadata(name: string): boolean {
  const first = name.split('/')[0]
  return first.startsWith('__') || first.startsWith('.')
}

/** What the archive's own records declare, or why they cannot be believed. */
function declaredShape(buffer: Buffer): { records: number; bytes: number } | ArchiveProblem {
  const end = buffer.lastIndexOf(END_RECORD)
  if (end < 0 || end + END_RECORD_BYTES > buffer.length) return { kind: 'malformed' }
  const [disk, startDisk, onThisDisk, count] = [4, 6, 8, 10].map(at => buffer.readUInt16LE(end + at))
  const size = buffer.readUInt32LE(end + 12), offset = buffer.readUInt32LE(end + 16)
  if ([disk, startDisk, onThisDisk, count].includes(IN_ZIP64_16) || size === IN_ZIP64_32 || offset === IN_ZIP64_32) return { kind: 'zip64' }
  if (offset + size > end || end + END_RECORD_BYTES + buffer.readUInt16LE(end + 20) > buffer.length) return { kind: 'malformed' }

  let at = end - size, records = 0, bytes = 0
  while (at + CENTRAL_HEADER_BYTES <= end && buffer.readUInt32LE(at) === CENTRAL_HEADER) {
    const packed = buffer.readUInt32LE(at + 20), unpacked = buffer.readUInt32LE(at + 24), local = buffer.readUInt32LE(at + 42)
    if ([packed, unpacked, local].includes(IN_ZIP64_32)) return { kind: 'zip64' }
    records++
    bytes += unpacked
    at += CENTRAL_HEADER_BYTES + buffer.readUInt16LE(at + 28) + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32)
  }
  return at === end && records === count ? { records, bytes } : { kind: 'malformed' }
}

export async function openArchive(buffer: Buffer, refusal: (problem: ArchiveProblem) => Error): Promise<OpenArchive> {
  const declared = declaredShape(buffer)
  if ('kind' in declared) throw refusal(declared)
  if (declared.records > MAX_ARCHIVE_ENTRIES) throw refusal({ kind: 'entries', count: declared.records })
  if (declared.bytes > PACKAGE_MAX_BYTES) throw refusal({ kind: 'declared', bytes: declared.bytes })

  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(buffer, { createFolders: false })
  } catch {
    throw refusal({ kind: 'malformed' })
  }
  for (const file of Object.values(zip.files)) {
    // S_IFLNK (0xA000): a symlink entry could point outside the extracted tree.
    if (!file.dir && typeof file.unixPermissions === 'number' && (file.unixPermissions & 0xf000) === 0xa000) {
      throw refusal({ kind: 'symlink', name: file.name })
    }
  }

  let used = 0
  const read = (file: JSZip.JSZipObject) => new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = []
    let settled = false
    const stream = file.nodeStream()
    const refuse = (problem: ArchiveProblem) => {
      settled = true
      // A paused stream asks JSZip for no more, so the inflate is abandoned where it stands.
      stream.pause()
      reject(refusal(problem))
    }
    stream.on('data', (chunk: Buffer) => {
      if (settled) return
      used += chunk.length
      if (used > PACKAGE_MAX_BYTES) refuse({ kind: 'inflated', bytes: used, name: file.name })
      else chunks.push(chunk)
    })
    stream.on('error', (err: Error) => {
      if (!settled) refuse({ kind: 'unreadable', name: file.name, reason: err.message })
    })
    stream.on('end', () => {
      if (!settled) resolve(Buffer.concat(chunks))
    })
  })
  return { files: zip.files, records: declared.records, read }
}
