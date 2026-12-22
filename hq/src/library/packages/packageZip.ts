/**
 * A library package's ZIP, read and written (`packageManifest.ts` has the
 * layout). An uploaded archive is untrusted even though importing needs an
 * admin, so it is opened by the bounded reader an agent archive goes through
 * too (`zipArchive.ts`); here it must hold one root folder, and every path is
 * checked with `isValidPackagePath` (no `..`, absolute or backslash segments).
 * A Finder zip's `__MACOSX/` and dotfile metadata is skipped, not treated as
 * an escape.
 *
 * An asset's package is read stricter (`readZipEntries`, spec part 3 *The
 * protocol* 2, security review H1): JSZip keeps one file per name, so two
 * central-directory records with one name, or a name it rewrote (`a/../b`),
 * would leave the files stored differing from the files the archive holds.
 * Both are refused, and nothing is skipped: the caller checks every name.
 */
import JSZip from 'jszip'
import { isValidPackagePath, PACKAGE_MAX_BYTES } from '@agenthix/core'
import { PACKAGE_MANIFEST_FILE, PackageManifestError, parseManifest, type PackageManifest } from './packageManifest'
import { isFinderMetadata, MAX_ARCHIVE_ENTRIES, openArchive, type ArchiveProblem } from './zipArchive'

export type PackageFile = { path: string; content: Buffer }

export type ReadPackage = {
  /** The root folder's name. */
  root: string
  /** Null for an archive with no package.json (an agent archive from before packages). */
  manifest: PackageManifest | null
  /** Every file under the root but the manifest, by path relative to the root, in ordinal order. */
  files: PackageFile[]
}

export class PackageZipError extends Error {}

function refusal(p: ArchiveProblem): PackageZipError {
  switch (p.kind) {
    case 'malformed': return new PackageZipError('Invalid package: not a ZIP archive')
    case 'zip64': return new PackageZipError('Invalid package: ZIP64 archives are not read')
    case 'entries': return new PackageZipError(`Invalid package: more than ${MAX_ARCHIVE_ENTRIES} entries`)
    case 'declared': return new PackageZipError(`Invalid package: its content is over the limit of ${PACKAGE_MAX_BYTES} bytes`)
    case 'symlink': return new PackageZipError(`Invalid package: ${p.name} is a symlink`)
    case 'inflated': return new PackageZipError(`Invalid package: its content passed the limit of ${PACKAGE_MAX_BYTES} bytes`)
    case 'unreadable': return new PackageZipError(`Invalid package: ${p.name} could not be read: ${p.reason}`)
  }
}

export type ZipEntry = { name: string; content: Buffer }

/**
 * Every file entry of an asset's archive, by its full name, read under the same bounds. `checkNames` sees every
 * entry's name, folders included, before any content is inflated, and throws to refuse.
 */
export async function readZipEntries(buffer: Buffer, checkNames: (names: string[]) => void): Promise<ZipEntry[]> {
  const zip = await openArchive(buffer, refusal)
  const entries = Object.values(zip.files)
  if (entries.length !== zip.records) {
    throw new PackageZipError('Invalid package: two entries in it have the same name')
  }
  for (const file of entries) {
    const original = file.unsafeOriginalName
    if (original !== undefined && original !== file.name) throw new PackageZipError(`Invalid package: unsafe path ${original}`)
  }
  checkNames(entries.map(f => f.name))
  const out: ZipEntry[] = []
  for (const file of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (!file.dir) out.push({ name: file.name, content: await zip.read(file) })
  }
  return out
}

export async function readPackageZip(buffer: Buffer): Promise<ReadPackage> {
  const zip = await openArchive(buffer, refusal)
  const names = Object.keys(zip.files).filter(n => !isFinderMetadata(n))
  const roots = new Set(names.map(n => n.split('/')[0]))
  const [root] = roots
  if (roots.size !== 1 || !root || !names.every(n => n.startsWith(`${root}/`))) {
    throw new PackageZipError('Invalid package: everything in it must sit in one folder')
  }
  const files: PackageFile[] = []
  let manifest: PackageManifest | null = null
  for (const name of names.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const file = zip.files[name]
    if (file.dir) continue
    const relative = name.slice(root.length + 1)
    if (!isValidPackagePath(relative)) throw new PackageZipError(`Invalid package: unsafe path ${relative}`)
    const content = await zip.read(file)
    if (relative !== PACKAGE_MANIFEST_FILE) {
      files.push({ path: relative, content })
      continue
    }
    try {
      manifest = parseManifest(JSON.parse(content.toString('utf-8')))
    } catch (err) {
      throw new PackageZipError(err instanceof PackageManifestError ? err.message : 'Invalid package: package.json is not valid JSON')
    }
  }
  return { root, manifest, files }
}

/** `manifest` is a format 1 manifest for a template, or an asset's format 2 manifest. */
/** `manifest` null: the files already hold it, byte for byte, so the package's fingerprint is unchanged. */
export async function writePackageZip(root: string, manifest: PackageManifest | object | null, files: PackageFile[]): Promise<Buffer> {
  const zip = new JSZip()
  const folder = zip.folder(root)!
  if (manifest !== null) folder.file(PACKAGE_MANIFEST_FILE, JSON.stringify(manifest, null, 2))
  for (const file of files) if (manifest === null || file.path !== PACKAGE_MANIFEST_FILE) folder.file(file.path, file.content)
  return zip.generateAsync({ type: 'nodebuffer' })
}

export function fileText(files: PackageFile[], path: string): string | null {
  return files.find(f => f.path === path)?.content.toString('utf-8') ?? null
}
