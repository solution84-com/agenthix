/** Hostile and broken archives, against both readers: each refused in its reader's own words, and before JSZip parses it. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import JSZip from 'jszip'
import { PACKAGE_MAX_BYTES } from '@agenthix/core'
import { parseAgentZip } from '../../../agents/agentZipService'
import { PackageContentError } from '../../../packages/packageStore'
import { PackageZipError, readPackageZip, readZipEntries } from '../packageZip'
import { MAX_ARCHIVE_ENTRIES } from '../zipArchive'
import { centralRecord, edited, withDeclaredSize } from './forgedZip'

const SKILL = 'scout/skills/x/SKILL.md'
async function archive(add: (zip: JSZip) => void = () => {}, options: JSZip.JSZipGeneratorOptions = {}): Promise<Buffer> {
  const zip = new JSZip()
  zip.file('scout/agent.json', JSON.stringify({ name: 'Scout', handle: 'scout' }), { createFolders: false })
  zip.file(SKILL, 'a skill', { createFolders: false })
  add(zip)
  return await zip.generateAsync({ compression: 'DEFLATE', ...options, type: 'nodebuffer' })
}
const files = (count: number) => (zip: JSZip) => { for (let n = 0; n < count; n++) zip.file(`scout/skills/x/${n}`, '', { createFolders: false }) }

const parsed = vi.spyOn(JSZip, 'loadAsync')
beforeEach(() => { parsed.mockClear() })

const READERS = [
  ['an agent archive', parseAgentZip, PackageContentError],
  ['a package', readPackageZip, PackageZipError],
  ['an asset’s package', (b: Buffer) => readZipEntries(b, () => {}), PackageZipError],
] as const

describe.each(READERS)('%s that cannot be trusted @SC-680 @SC-181', (_, read, Refusal) => {
  const refused = async (buffer: Buffer, words: RegExp, beforeParsing = true) => {
    const err = await read(buffer).then(() => null, e => e)
    expect(err).toBeInstanceOf(Refusal)
    expect(err.message).toMatch(words)
    expect(parsed).toHaveBeenCalledTimes(beforeParsing ? 0 : 1)
    parsed.mockClear()
  }

  it('is read when its records are true, up to the most entries it may have', async () => {
    await expect(read(await archive())).resolves.toBeTruthy()
    await expect(read(await archive(files(MAX_ARCHIVE_ENTRIES - 2)))).resolves.toBeTruthy()
    await expect(read(await archive(() => {}, { comment: 'a comment', platform: 'UNIX' }))).resolves.toBeTruthy()
  })

  it('is refused for one entry too many', async () => {
    await refused(await archive(files(MAX_ARCHIVE_ENTRIES - 1)), /2001 entries exceeds|more than 2000 entries/)
  })

  it('is refused when its end record counts other entries than it holds', async () => {
    const buffer = await archive(files(MAX_ARCHIVE_ENTRIES))
    for (const count of [0, 1, 60_000]) {
      await refused(edited(await archive(), (b, end) => b.writeUInt16LE(count, end + 10)), /not a ZIP archive/)
      await refused(edited(buffer, (b, end) => b.writeUInt16LE(count, end + 10)), /not a ZIP archive/)
    }
  })

  it('is refused for the sizes it declares, together and alone', async () => {
    const half = PACKAGE_MAX_BYTES / 2 + 1
    const over = withDeclaredSize(withDeclaredSize(await archive(), SKILL, half), 'scout/agent.json', half)
    await refused(over, /declared uncompressed content is|over the limit/)
    // Past 2^31, which JSZip reads as less than nothing.
    await refused(withDeclaredSize(await archive(), SKILL, 0x80000001), /declared uncompressed content is|over the limit/)
  })

  it('is refused while it inflates when it declares less than it holds', async () => {
    const buffer = await archive(zip => zip.file(SKILL, Buffer.alloc(PACKAGE_MAX_BYTES * 2)))
    await refused(withDeclaredSize(buffer, SKILL, 10), /bytes while streaming|passed the limit/, false)
    // Each within the limit by itself, but not together.
    const two = await archive(zip => ['scout/skills/a', 'scout/skills/b'].forEach(n => zip.file(n, Buffer.alloc(PACKAGE_MAX_BYTES * 0.6))))
    await refused(withDeclaredSize(two, 'scout/skills/b', 10), /bytes while streaming|passed the limit/, false)
  })

  it('is refused when its records are cut short or point outside it', async () => {
    const good = await archive()
    const end = good.length - 22
    for (const length of [0, 3, 21, end - 1, end + 4, good.length - 1]) await refused(good.subarray(0, length), /not a ZIP archive/)
    // The directory's own bytes gone, from its start, its middle and its end.
    const start = good.readUInt32LE(end + 16)
    for (const [from, to] of [[start, start + 20], [start + 30, start + 50], [end - 5, end]] as const) {
      await refused(Buffer.concat([good.subarray(0, from), good.subarray(to)]), /not a ZIP archive/)
    }
    await refused(edited(good, (b, at) => b.writeUInt32LE(good.length, at + 12)), /not a ZIP archive/)
    await refused(edited(good, (b, at) => b.writeUInt32LE(0, at + 12)), /not a ZIP archive/)
    await refused(edited(good, (b, at) => b.writeUInt32LE(0x80000000, at + 16)), /not a ZIP archive/)
    await refused(edited(good, (b, at) => b.writeUInt16LE(50, at + 20)), /not a ZIP archive/)
    await refused(edited(good, b => b.writeUInt16LE(0xfff0, centralRecord(b, SKILL) + 30)), /not a ZIP archive/)
    // Only JSZip reads the entries' own headers.
    await refused(edited(good, b => b.writeUInt32LE(5, centralRecord(b, SKILL) + 42)), /not a ZIP archive/, false)
  })

  it('is refused when it needs ZIP64, in its end record or in one entry’s', async () => {
    const good = await archive()
    for (const at of [4, 6, 8, 10]) await refused(edited(good, (b, end) => b.writeUInt16LE(0xffff, end + at)), /ZIP64/)
    for (const at of [12, 16]) await refused(edited(good, (b, end) => b.writeUInt32LE(0xffffffff, end + at)), /ZIP64/)
    for (const at of [20, 24, 42]) await refused(edited(good, b => b.writeUInt32LE(0xffffffff, centralRecord(b, SKILL) + at)), /ZIP64/)
  })

  it('is refused for a symlink in it', async () => {
    await refused(await archive(zip => zip.file('scout/skills/x/link', '/etc', { unixPermissions: 0o120777 }), { platform: 'UNIX' }), /symlink/, false)
  })
})
