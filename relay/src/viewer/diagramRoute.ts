/**
 * `GET`/`HEAD /viewer/diagram`, its drawing page `/viewer/diagram/draw` and their files, on the files host only and
 * only when the relay knows hq's origin (`diagramPolicy.ts`). Anywhere else the path is not answered here, and falls
 * through to the relay's 404. The files are the build's (`dist/viewer/diagram`), read once and served by exact name.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isFilesHost } from '../filesHost'
import { answerPlain, setCommonHeaders } from '../http/responseHeaders'
import type { ViewerAssets } from './viewerAssets'
import {
  DIAGRAM_DRAW_PAGE, DIAGRAM_DRAW_SCRIPT, DIAGRAM_DRAW_STYLE, DIAGRAM_ROOT,
  diagramDrawPage, diagramDrawPolicy, diagramViewerPage, diagramViewerPolicy, policyHost,
} from './diagramPolicy'

const ASSET_PREFIX = `${DIAGRAM_ROOT}/`
/** The drawing's files, loaded by a frame with an opaque origin, so not refused to other origins as the viewer's are. */
const DRAWING_FILES = new Set([DIAGRAM_DRAW_SCRIPT, DIAGRAM_DRAW_STYLE])

export type DiagramViewerDeps = { diagram: ViewerAssets | null; filesHost: string | null; appOrigin: string | null }

export function isDiagramViewerPath(path: string): boolean {
  return path === DIAGRAM_ROOT || path.startsWith(ASSET_PREFIX)
}

function send(req: IncomingMessage, res: ServerResponse, body: Buffer | string, contentType: string, policy: string): void {
  res.setHeader('Content-Security-Policy', policy)
  res.setHeader('Content-Type', contentType)
  res.setHeader('Content-Length', String(Buffer.byteLength(body)))
  res.writeHead(200)
  res.end(req.method === 'HEAD' ? undefined : body)
}

/** Answers the diagram viewer's paths on the files host; false when this request is not one of them. */
export function answerDiagramViewer(req: IncomingMessage, res: ServerResponse, path: string, deps: DiagramViewerDeps): boolean {
  if (!isDiagramViewerPath(path) || !isFilesHost(req.headers.host, deps.filesHost) || !deps.appOrigin) return false
  const refuse = (status: number, text: string, headers: Record<string, string> = {}) => {
    setCommonHeaders(req, res, null)
    answerPlain(res, status, text, headers)
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    refuse(405, 'Only GET and HEAD are answered here. Nothing was changed.', { Allow: 'GET, HEAD' })
    return true
  }
  const host = policyHost(req.headers.host)
  if (!deps.diagram || !host) {
    refuse(404, 'The diagram viewer is not built into this relay. Open the diagram’s source instead.')
    return true
  }

  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-cache')
  if (path === DIAGRAM_ROOT) {
    send(req, res, diagramViewerPage(deps.appOrigin), 'text/html; charset=utf-8', diagramViewerPolicy(deps.appOrigin, host))
    return true
  }
  if (path === DIAGRAM_DRAW_PAGE) {
    send(req, res, diagramDrawPage(), 'text/html; charset=utf-8', diagramDrawPolicy(deps.appOrigin, host))
    return true
  }

  const asset = deps.diagram.get(path.slice(ASSET_PREFIX.length))
  if (!asset) {
    refuse(404, 'Not found.')
    return true
  }
  res.setHeader('Cross-Origin-Resource-Policy', DRAWING_FILES.has(path) ? 'cross-origin' : 'same-origin')
  res.setHeader('ETag', asset.etag)
  if (req.headers['if-none-match'] === asset.etag) {
    res.setHeader('Content-Security-Policy', 'sandbox')
    res.writeHead(304)
    res.end()
    return true
  }
  send(req, res, asset.body, asset.contentType, "default-src 'none'; sandbox")
  return true
}
