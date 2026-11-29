/**
 * `@agenthix/core/sealed-files`: how hq's conversation store seals a file at rest and how a ticket carries the key
 * for what it names (adr-0200), for hq and hq's relay. Kept off the root entry, like `host-crypto`, so nothing a
 * browser bundle reaches from `@agenthix/core` carries it. Every primitive is the platform's Web Crypto.
 */
export {
  SEALED_CHUNK_BYTES, SEALED_FORMAT, SEALED_HEAD_BYTES, SEALED_MAGIC, SealedFileError,
} from './format.js'
export { ITEM_KEY_FILE, SEALED_DISK_NAME, SEALED_KEY_BYTES, deriveFileKey, itemFolderVersion, sealedDiskName } from './keys.js'
export { openSealedFile, readSealedPath, sealFile, sealedFileOf, type ReadAt, type SealedReader } from './seal.js'
export { SEALED_TICKET_KEY, openTicketKey, sealTicketKey, type TicketKeyBinding } from './ticketKey.js'
export { randomBytes as randomKeyBytes } from '../../host/crypto/webCrypto.js'
