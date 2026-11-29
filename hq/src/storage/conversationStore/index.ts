/**
 * hq's conversation store (adr-0200): a conversation's artefacts and attachments, on hq's own disk beside its records,
 * sealed at rest, written and read only through this module and served to browsers only by hq's relay.
 */
export { ConversationStoreError, type ConversationItem, type ConversationStoreErrorCode } from './folders'
export {
  conversationFileFacts, conversationItemVersion, listConversationItemFiles, openConversationFile, readConversationFile,
  writeConversationFile, type OpenedConversationFile, type StoredFileFacts,
} from './files'
export { removeConversationFiles, removeConversationItems } from './removal'
export { prismaSweepDeps, startConversationStoreSweep, sweepConversationStore, type SweepDeps } from './sweep'
export { ticketScopeOf, type TicketScope } from './ticketScope'
