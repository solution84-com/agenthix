/**
 * What the viewer tells the page that framed it, by `postMessage`, only ever to hq's origin (named by the relay in the
 * page). The shapes are core's, shared with the framed renderer in `ui`, which checks it came from the files origin. The
 * page tells the viewer back the path of a renewed ticket for the same file, which the viewer reads by from then on,
 * and, in Comments mode, whether ＋ Add is picking and the pins' parts (`comments.ts`).
 */
import { pdfViewerMessage, pdfViewerPickMessage, pdfViewerPlacesMessage, readPdfViewerHostCommand, readPdfViewerHostMessage, type PdfViewerHostCommand } from '@agenthix/core/pdf-viewer'
import { isTicketPath } from './address'

export { pdfViewerMessage as viewerMessage, pdfViewerPickMessage, pdfViewerPlacesMessage }

/** A renewed ticket's path from the framing page, or null for anything not exactly that shape and a ticket's path. */
export function readHostMessage(data: unknown): string | null {
  const link = readPdfViewerHostMessage(data)
  return link !== null && isTicketPath(link) ? link : null
}

/**
 * What the framing page told the viewer: a renewed ticket's path (only a ticket's path), whether ＋ Add is picking, or
 * the pins' parts; null for anything else.
 */
export function readHostCommand(data: unknown): PdfViewerHostCommand | null {
  const command = readPdfViewerHostCommand(data)
  if (command && 'link' in command) return isTicketPath(command.link) ? command : null
  return command
}
