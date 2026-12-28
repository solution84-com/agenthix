/**
 * An open page whose data changed: a publish that changed only data files is handed to the page it is open in, so the
 * page can draw itself again and the person keeps their place. Any other publish loads the page again, as before.
 *
 * - **hq's viewer** sends the wrapper where the files are now (a new folder ticket's path) and which changed since the
 *   page was opened (`ARTEFACT_PAGE_CHANGE_MESSAGE`).
 * - **The wrapper** passes it down only from its parent on hq's origin, and only as a ticket's path and plain file paths,
 *   and says the last one again when the page loads.
 * - **The page**: the platform's script fetches those files and fires `artefactchange` on the page's window, with their
 *   contents. A page that redraws calls `preventDefault()` on it. In every other case the script loads the page again from
 *   the new address: nobody listens, a listener throws, or a file can't be fetched. So no page keeps old data by accident.
 *
 * Nothing new comes out of the page, not even whether it redrew. The requests go only where its policy already allows them,
 * the tickets' path of the files address (adr-0202).
 */

/** hq's viewer to the wrapper, and the wrapper to the page: where its files are now, and which changed. */
export const ARTEFACT_PAGE_CHANGE_MESSAGE = 'agenthix:artefact-change'
/** The event a page listens for on its window. Named in the tools' descriptions and the guide: pages rely on it. */
export const ARTEFACT_PAGE_CHANGE_EVENT = 'artefactchange'
/** The most changed files one page is handed; with more it loads again. */
export const PAGE_CHANGE_MAX = 200

const TICKET_PATH = /^\/t\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/
/** What a page is made of rather than what it shows: a change to one loads the page again. */
const PAGE_CODE = /\.(html?|xhtml|m?js|cjs|css|wasm)$/i

export type PublishedFiles = { entry: string; hashes: Readonly<Record<string, string>> }

/** The data files that differ between two publishes, or null when anything else does, or nothing: the page then loads again. */
export function changedDataFiles(before: PublishedFiles, after: PublishedFiles): string[] | null {
  const paths = Object.keys(after.hashes)
  if (before.entry !== after.entry || paths.length !== Object.keys(before.hashes).length) return null
  if (paths.some(p => !Object.prototype.hasOwnProperty.call(before.hashes, p))) return null
  const changed = paths.filter(p => before.hashes[p] !== after.hashes[p])
  if (changed.length === 0 || changed.length > PAGE_CHANGE_MAX) return null
  return changed.some(p => p === after.entry || PAGE_CODE.test(p)) ? null : changed
}

/** The message for a folder ticket's path (`/t/<ticket>`), or null for anything else. */
export function pageChangeMessage(at: string, paths: readonly string[]) {
  if (!TICKET_PATH.test(at) || paths.length === 0 || paths.length > PAGE_CHANGE_MAX) return null
  return { type: ARTEFACT_PAGE_CHANGE_MESSAGE, at, paths: [...paths] }
}

/** The wrapper's part, as plain script: `d` is a message from hq, `plain` its check of a file's path; the message rebuilt, or null. */
export const WRAPPER_READS_CHANGE =
  `function change(d){if(d.type!==${JSON.stringify(ARTEFACT_PAGE_CHANGE_MESSAGE)}||typeof d.at!=='string'||!${TICKET_PATH.toString()}.test(d.at))return null;` +
  `if(!Array.isArray(d.paths)||d.paths.length<1||d.paths.length>${PAGE_CHANGE_MAX})return null;` +
  `var o=[];for(var i=0;i<d.paths.length;i++){if(typeof d.paths[i]!=='string'||!plain(d.paths[i]))return null;o.push(d.paths[i])}` +
  'return{type:d.type,at:d.at,paths:o}}'

/* eslint-disable */
function pageChangeScript(CHANGE: string, EVENT: string) {
  // Core has no DOM types: the page's globals are read from globalThis.
  var g: any = globalThis
  // Taken before the page's own scripts can change them.
  var get: any = g.fetch.bind(g)
  var latest = 0
  var drawn = ''
  function encoded(path: string) { return path.split('/').map(encodeURIComponent).join('/') }
  function textOf(bytes: any) { try { return new g.TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch (e) { return null } }
  g.addEventListener('message', function (e: any) {
    if (e.source !== g.parent) return
    var m = e.data
    if (!m || m.type !== CHANGE || typeof m.at !== 'string' || !Array.isArray(m.paths)) return
    var here = g.location.pathname.split('/')
    // Said again when the page loads: this page is already the new one, or has drawn it.
    if (m.at === here.slice(0, 3).join('/') || m.at === drawn) return
    var mine = ++latest
    var base = g.location.origin + m.at + '/'
    var stop = new g.AbortController()
    var slow = g.setTimeout(function () { stop.abort() }, 30000)
    function again() {
      g.clearTimeout(slow)
      if (mine === latest) g.location.replace(base + here.slice(3).join('/') + g.location.hash)
    }
    Promise.all(m.paths.map(function (path: string) {
      var url = base + encoded(path)
      return get(url, { signal: stop.signal }).then(function (r: any) {
        if (!r.ok) throw new Error('not there')
        return r.arrayBuffer()
      }).then(function (bytes: any) { return { path: path, url: url, text: textOf(bytes) } })
    })).then(function (files: any[]) {
      g.clearTimeout(slow)
      // A newer publish came meanwhile, and names these files too.
      if (mine !== latest) return
      var threw = false
      function failed() { threw = true }
      var event = new g.CustomEvent(EVENT, { cancelable: true, detail: { files: files, base: base } })
      g.addEventListener('error', failed, true)
      g.dispatchEvent(event)
      g.removeEventListener('error', failed, true)
      if (event.defaultPrevented && !threw) drawn = m.at
      else again()
    }).catch(again)
  })
}
/* eslint-enable */

/** The page's part, in the guard the relay puts first in every page. */
export const ARTEFACT_PAGE_CHANGE_SCRIPT =
  `try{(${pageChangeScript.toString()})(${JSON.stringify(ARTEFACT_PAGE_CHANGE_MESSAGE)},${JSON.stringify(ARTEFACT_PAGE_CHANGE_EVENT)})}catch(e){}`
