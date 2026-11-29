/**
 * The diagram viewer's two documents and their header policies (artefacts spec section 5, adr-0202). A diagram's text
 * is untrusted, so it is drawn as a page artefact is, two frames deep:
 *
 * - **The viewer** (`/viewer/diagram`) is the PDF viewer's kind of page: its own script, framed by hq's origin alone,
 *   with scripts and its own origin, so it can read the ticket from its own address. It never puts the diagram's text
 *   in its document: it hands the text to the drawing frame by message. Its `frame-src` names only the drawing's
 *   address, and a frame's navigation is checked against its parent's `frame-src` (CSP3), so the drawing cannot
 *   navigate itself anywhere else.
 * - **The drawing** (`/viewer/diagram/draw`) is where Mermaid runs, framed with scripts alone: an origin of its own,
 *   no access to the viewer or the ticket, no top navigation, pop-ups or forms. Its policy takes its one script, no
 *   inline script and no eval, so nothing written in a diagram can run; it may make no request of any kind (no
 *   images, fonts, stylesheets, connections, frames or workers), and WebRTC is blocked where a browser enforces that.
 *   Mermaid styles what it draws with a `<style>` element and style attributes, so inline style is allowed there,
 *   which reaches nothing: every `url()` it could name is a request the policy refuses.
 *
 * The drawing's frame has an opaque origin, which WebKit does not match to `'self'`, so its sources name the files
 * host the browser asked, with each scheme, as a page artefact's policy does.
 */
export const DIAGRAM_ROOT = '/viewer/diagram'
export const DIAGRAM_DRAW_PAGE = `${DIAGRAM_ROOT}/draw`
export const DIAGRAM_DRAW_SCRIPT = `${DIAGRAM_ROOT}/draw.js`
export const DIAGRAM_DRAW_STYLE = `${DIAGRAM_ROOT}/draw.css`

const HOST = /^[A-Za-z0-9.-]+(:\d{1,5})?$/

/** The files host as the browser asked it (with its port), or null when it is not one a policy can name. */
export function policyHost(hostHeader: string | undefined): string | null {
  return hostHeader && HOST.test(hostHeader) ? hostHeader.toLowerCase() : null
}

const both = (host: string, path: string) => `http://${host}${path} https://${host}${path}`

export function diagramViewerPolicy(appOrigin: string, host: string): string {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "connect-src 'self'",
    `frame-src ${both(host, DIAGRAM_DRAW_PAGE)}`,
    "webrtc 'block'",
    `frame-ancestors ${appOrigin}`,
    "base-uri 'none'",
    "form-action 'none'",
    'sandbox allow-scripts allow-same-origin',
  ].join('; ')
}

export function diagramDrawPolicy(appOrigin: string, host: string): string {
  return [
    "default-src 'none'",
    `script-src ${both(host, DIAGRAM_DRAW_SCRIPT)}`,
    `style-src ${both(host, DIAGRAM_DRAW_STYLE)} 'unsafe-inline'`,
    "img-src 'none'",
    "font-src 'none'",
    "connect-src 'none'",
    "media-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
    "manifest-src 'none'",
    "webrtc 'block'",
    "base-uri 'none'",
    "form-action 'none'",
    // Its parent is the viewer on the files address, and the viewer's is hq.
    `frame-ancestors http://${host} https://${host} ${appOrigin}`,
    'sandbox allow-scripts',
  ].join('; ')
}

const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The viewer: hq's origin, the one window it reports to, and the drawing's frame. No inline script or style. */
export function diagramViewerPage(appOrigin: string): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="referrer" content="no-referrer">',
    `<meta name="report-to-origin" content="${escapeAttribute(appOrigin)}">`,
    '<title>Diagram</title>',
    `<link rel="stylesheet" href="${DIAGRAM_ROOT}/viewer.css">`,
    `<script type="module" src="${DIAGRAM_ROOT}/viewer.js"></script>`,
    '</head>',
    '<body>',
    `<iframe id="draw" title="Diagram" sandbox="allow-scripts" referrerpolicy="no-referrer" src="${DIAGRAM_DRAW_PAGE}"></iframe>`,
    '</body>',
    '</html>',
    '',
  ].join('\n')
}

/** The drawing: its one classic script (a module would be a CORS request from its opaque origin) and its style. */
export function diagramDrawPage(): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="referrer" content="no-referrer">',
    '<title>Diagram</title>',
    `<link rel="stylesheet" href="${DIAGRAM_DRAW_STYLE}">`,
    `<script src="${DIAGRAM_DRAW_SCRIPT}"></script>`,
    '</head>',
    '<body></body>',
    '</html>',
    '',
  ].join('\n')
}
