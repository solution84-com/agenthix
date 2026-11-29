/**
 * hq's conversation store as hq's relay sees it mounted, made in a temporary folder the way hq writes it: each file
 * sealed under its item's key, at its name on disk, beside the item's wrapped key; with hq's other storage beside it,
 * which the relay must never reach. Also signs tickets for it as hq would, its key sealed with the relay secret.
 */
import { linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { CONVERSATION_ITEM_FOLDERS, FILE_TICKET_TTL_SECONDS, HQ_TOKEN_ISSUER, fileVersion, type ConversationItemKind } from '@agenthix/core'
import { ITEM_KEY_FILE, itemFolderVersion, openSealedFile, sealFile, sealTicketKey, sealedFileOf } from '@agenthix/core/sealed-files'

export const RELAY_SECRET = 'x'.repeat(48)

export type Item = { conversation: string; kind: ConversationItemKind; item: string }

export type ConversationsOnDisk = {
  base: string
  /** The conversation store: what `HQ_CONVERSATIONS_ROOT` names. */
  root: string
  /** hq's whole storage folder, the store inside it, as on hq's disk. */
  storage: string
  put(item: Item, filePath: string, content: string | Buffer): Promise<void>
  itemKey(item: Item): Uint8Array
  diskPath(item: Item, filePath: string): Promise<string>
  claims(item: Item, filePath: string | undefined, over?: Record<string, unknown>, keyOver?: { key?: Uint8Array; binding?: Record<string, unknown> }): Promise<Record<string, unknown>>
  remove(): void
}

export function makeConversationsOnDisk(): ConversationsOnDisk {
  const base = realpathSync(mkdtempSync(path.join(tmpdir(), 'relay-conversations-')))
  const storage = path.join(base, 'storage')
  const root = path.join(storage, 'conversations')
  mkdirSync(path.join(storage, 'tasks/t1/a1'), { recursive: true })
  writeFileSync(path.join(storage, 'tasks/t1/a1/notes.txt'), 'an upload')
  mkdirSync(root, { recursive: true })
  const keys = new Map<string, Uint8Array>()
  const dirOf = (i: Item) => path.join(root, i.conversation, CONVERSATION_ITEM_FOLDERS[i.kind], i.item)
  const keyOf = (i: Item) => {
    const id = `${i.conversation}/${i.kind}/${i.item}`
    if (!keys.has(id)) {
      keys.set(id, new Uint8Array(randomBytes(32)))
      mkdirSync(dirOf(i), { recursive: true })
      // Stands for the key wrapped by hq's data key: the relay only fingerprints it.
      writeFileSync(path.join(dirOf(i), ITEM_KEY_FILE), randomBytes(61))
    }
    return keys.get(id) as Uint8Array
  }
  const diskPath = async (i: Item, filePath: string) => path.join(dirOf(i), (await sealedFileOf(keyOf(i), filePath)).diskName)

  return {
    base, root, storage,
    async put(i, filePath, content) {
      const parts: Uint8Array[] = []
      for await (const p of sealFile(keyOf(i), filePath, new Uint8Array(Buffer.from(content)))) parts.push(p)
      writeFileSync(await diskPath(i, filePath), Buffer.concat(parts))
    },
    itemKey: keyOf,
    diskPath,
    async claims(i, filePath, over = {}, keyOver = {}) {
      const iat = Math.floor(Date.now() / 1000)
      let version: string
      let key: Uint8Array
      if (filePath === undefined) {
        version = await itemFolderVersion(new Uint8Array(readFileSync(path.join(dirOf(i), ITEM_KEY_FILE))))
        key = keyOf(i)
      } else {
        const at = await diskPath(i, filePath)
        let size = 0
        let mtime = 1
        try {
          const st = statSync(at)
          mtime = st.mtimeMs
          const fd = readFileSync(at)
          size = (await openSealedFile((await sealedFileOf(keyOf(i), filePath)).fileKey, async (p, l) => new Uint8Array(fd.subarray(p, p + l)), fd.length)).plainSize
        } catch { /* a file not there: any version */ }
        version = fileVersion(size, mtime)
        key = (await sealedFileOf(keyOf(i), filePath)).fileKey
      }
      const named = { ...i, ...(filePath === undefined ? {} : { path: filePath }) }
      const claims: Record<string, unknown> = {
        iss: HQ_TOKEN_ISSUER, aud: 'relay-1', iat, exp: iat + FILE_TICKET_TTL_SECONDS, tokenType: 'file-ticket',
        purpose: 'preview', space: 'conversation', ...named, version, person: 'person-1', relay: 'relay-1', ...over,
      }
      const binding = {
        ...named, relay: claims.relay as string, person: claims.person as string, version: claims.version as string,
        ...keyOver.binding,
      }
      claims.key = await sealTicketKey(RELAY_SECRET, keyOver.key ?? key, binding as Parameters<typeof sealTicketKey>[2])
      return claims
    },
    remove: () => rmSync(base, { recursive: true, force: true }),
  }
}

export { linkSync, symlinkSync }
