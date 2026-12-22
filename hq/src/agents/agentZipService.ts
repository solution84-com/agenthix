/**
 * Agent archives from before packages (5b.13), imported: an agent's export is now an agent template package
 * (`agentPackageExport.ts`), installed in the Library.
 *
 * ZIP structure:
 *   {handle}/
 *     agent.json          ← identity and settings
 *     instructions.md
 *     skills/{slug}/…     ← every file of every skill
 *
 * Archives from before packages carry PROFILE.md and RESPONSIBILITIES.md;
 * importing one merges them into its instructions. The handle is the
 * upsert key — importing an existing handle replaces that agent's content and
 * settings. A `packageVersion` in an older archive's agent.json is ignored.
 *
 * An uploaded archive is untrusted input (an import requires ADMIN, but the
 * bytes themselves are attacker-controlled): it is opened by the bounded reader
 * library packages go through too (`library/packages/zipArchive.ts`), which
 * limits its entries and its bytes and refuses a symlink. Every skill path is
 * checked with `isValidPackagePath` (rejects `..`, absolute and backslash
 * segments) before it is read, and every entry must resolve under the
 * archive's single root folder — except a Finder-zip's `__MACOSX/`/dotfile
 * metadata, which is skipped rather than treated as an escape attempt.
 */
import { prisma, HttpError } from 'wasp/server'
import { isValidPackagePath, PACKAGE_MAX_BYTES, type ToolPermission, type BashPatternPermission } from '@agenthix/core'
import { createAgent } from './agentService'
import { triggerSnapshotPush } from '../server/dashboard/debouncedPush'
import { INVALID_AGENT_HANDLE_MESSAGE, isValidAgentHandle } from './agentHandle'
import { coerceToolPermissions, coerceBashPatternPermissions } from './toolPermissions'
import {
  writeAgentContent, mergeInstructions, defaultAgentSettings, settingsColumns,
  INSTRUCTIONS_FILE, type AgentContent, type AgentSettings,
} from '../packages/agentPackageService'
import { PackageContentError, type PackageFileInput } from '../packages/packageStore'
import { isFinderMetadata, MAX_ARCHIVE_ENTRIES, openArchive, type ArchiveProblem } from '../library/packages/zipArchive'
import { redrawIfFollowsName } from '../pictures/service'
import { syncAdminNotices } from '../notifications/adminNotices'

export interface AgentArchiveRecord {
  name: string
  handle: string
  role?: string
  /** @deprecated Written so an older HQ still imports the archive; ignored on import. The resolver decides the model. */
  defaultModel?: string
  /** @deprecated Written so an older HQ still imports the archive; ignored on import. The resolver decides the runtime. */
  runtime?: string
  approval?: string
  /** ToolPermission[]; archives from before tool states carry string[] — coerced on import. */
  allowedTools?: ToolPermission[] | string[]
  allowedBashPatterns?: BashPatternPermission[] | string[]
}

export interface ParsedAgentZip {
  record: AgentArchiveRecord
  instructions: string
  skillFiles: PackageFileInput[]
}

/** A `type` alias (not interface) so it satisfies Wasp's SuperJSON Payload constraint. */
export type ImportAgentResult = { agentId: string; handle: string; created: boolean }

function refusal(p: ArchiveProblem): PackageContentError {
  switch (p.kind) {
    case 'malformed': return new PackageContentError('Invalid ZIP: not a ZIP archive')
    case 'zip64': return new PackageContentError('Invalid ZIP: ZIP64 archives are not read')
    case 'entries': return new PackageContentError(`Invalid ZIP: ${p.count} entries exceeds the limit of ${MAX_ARCHIVE_ENTRIES}`)
    case 'declared': return new PackageContentError(`Invalid ZIP: declared uncompressed content is ${p.bytes} bytes; the limit is ${PACKAGE_MAX_BYTES}`)
    case 'symlink': return new PackageContentError(`Invalid ZIP: ${p.name} is a symlink, not a regular file`)
    case 'inflated': return new PackageContentError(
      `Invalid ZIP: uncompressed content reached ${p.bytes} bytes while streaming ${p.name}; the limit is ${PACKAGE_MAX_BYTES}`,
    )
    case 'unreadable': return new PackageContentError(`Invalid ZIP: ${p.name} could not be read: ${p.reason}`)
  }
}

export async function parseAgentZip(buffer: Buffer): Promise<ParsedAgentZip> {
  const zip = await openArchive(buffer, refusal)
  const fileNames = Object.keys(zip.files)
  const rootDir = [...new Set(fileNames.filter(f => f.includes('/')).map(f => f.split('/')[0]))]
    .find(d => d && !isFinderMetadata(d))
  if (!rootDir) throw new PackageContentError('Invalid ZIP: no root directory found')
  const prefix = `${rootDir}/`
  // Every entry must live under the archive's single root folder — except a
  // Finder-zip's own `__MACOSX/` AppleDouble sibling and dotfiles (`.DS_Store`
  // and the like), which are metadata, not content, and are skipped rather
  // than treated as an escape attempt. A crafted `..` segment (e.g.
  // `scout/skills/../../evil.md`) still resolves outside the root and is
  // rejected — the whole archive refuses rather than silently dropping what
  // escaped.
  for (const name of fileNames) {
    if (isFinderMetadata(name)) continue
    if (!name.startsWith(prefix)) throw new PackageContentError(`Invalid ZIP: unsafe path ${name}`)
  }

  const read = async (relative: string): Promise<string | null> => {
    const file = Object.hasOwn(zip.files, prefix + relative) ? zip.files[prefix + relative] : null
    return file && !file.dir ? (await zip.read(file)).toString('utf-8') : null
  }

  const recordJson = await read('agent.json')
  if (!recordJson) throw new PackageContentError('Invalid ZIP: agent.json not found')
  let record: AgentArchiveRecord
  try {
    record = JSON.parse(recordJson)
  } catch {
    throw new PackageContentError('Invalid ZIP: agent.json is not valid JSON')
  }
  if (!record.name || !record.handle) throw new PackageContentError('Invalid agent.json: "name" and "handle" are required')

  const skillFiles: PackageFileInput[] = []
  for (const [filePath, file] of Object.entries(zip.files)) {
    if (file.dir || !filePath.startsWith(`${prefix}skills/`)) continue
    const relative = filePath.slice(prefix.length)
    if (!isValidPackagePath(relative)) throw new PackageContentError(`Invalid ZIP: unsafe path ${relative}`)
    skillFiles.push({ path: relative, content: await zip.read(file) })
  }
  // Ordinal, not locale-collated: package file order must be stable across
  // environments.
  skillFiles.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))

  return {
    record,
    instructions: (await read(INSTRUCTIONS_FILE)) ?? mergeInstructions(await read('PROFILE.md'), await read('RESPONSIBILITIES.md')),
    skillFiles,
  }
}

function settingsFromRecord(record: AgentArchiveRecord): AgentSettings {
  const base = defaultAgentSettings()
  return {
    ...base,
    approval: record.approval ?? base.approval,
    permissions: {
      tools: record.allowedTools == null ? null : coerceToolPermissions(record.allowedTools),
      bashPatterns: record.allowedBashPatterns == null ? null : coerceBashPatternPermissions(record.allowedBashPatterns),
    },
  }
}

export async function importAgentZip(buffer: Buffer, importedById: string | null): Promise<ImportAgentResult> {
  const { record, instructions, skillFiles } = await parseAgentZip(buffer)
  if (!isValidAgentHandle(record.handle)) throw new HttpError(400, INVALID_AGENT_HANDLE_MESSAGE)
  const content: AgentContent = { instructions, skillFiles }
  const settings = settingsFromRecord(record)

  const existing = await prisma.agent.findUnique({ where: { handle: record.handle } })
  let agentId: string
  let created: boolean
  if (existing) {
    // One transaction: the settings are validated before anything is written,
    // and the content, settings and identity ride the same transaction, so
    // neither a bad archive nor a failed rename leaves half an import behind.
    const columns = settingsColumns(settings)
    await prisma.$transaction(async tx => {
      await writeAgentContent(existing.id, content, importedById, tx)
      await tx.agent.update({ where: { id: existing.id }, data: { name: record.name, role: record.role, ...columns } })
    })
    triggerSnapshotPush()
    if (existing.name !== record.name) await redrawIfFollowsName({ kind: 'agent', id: existing.id })
    await syncAdminNotices()
    agentId = existing.id
    created = false
  } else {
    // createAgent validates settings before writing anything, so it is
    // already atomic on its own.
    const agent = await createAgent({
      name: record.name,
      handle: record.handle,
      role: record.role,
      initialContent: content,
      settings,
      createdById: importedById,
    })
    agentId = agent.id
    created = true
  }

  return { agentId, handle: record.handle, created }
}
