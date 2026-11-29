/**
 * A part proposed from inside a page (the unit's comments spec, section 7; security rules 11 to 13): the messages are
 * core's, beside the page's link message (`core/src/artefacts/pagePick.ts`), where the relay's pick script and the
 * wrapper read them too.
 */
export {
  ARTEFACT_PAGE_PICK_MESSAGE as PAGE_PICK_MESSAGE,
  ARTEFACT_PAGE_PICKING_MESSAGE as PAGE_PICKING_MESSAGE,
  readPagePickMessage,
} from '@agenthix/core'
