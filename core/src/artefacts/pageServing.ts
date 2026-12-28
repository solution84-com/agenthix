/**
 * How hq's relay serves a page artefact opened whole (adr-0202; artefacts spec section 5), so the relay and the browser
 * test read one copy of every header and document.
 *
 * - **The wrapper**: hq's viewer frames a small platform document at the folder ticket's own address
 *   (`/t/<ticket>`, with the entry in the fragment), and the wrapper frames the page. Its policy's `frame-src` names
 *   only the tickets' path of the files address (`<files host>/t/`), and a frame's navigations are checked against
 *   its parent's `frame-src` (CSP3 6.1.5), so a page that sets its own `location` anywhere else is refused by its
 *   parent.
 *   The wrapper holds no page content, runs only its own hashed script, and passes on only a link a person clicked.
 * - **The guard**: one platform script the relay puts first in every HTML file of the page, before any of the page's
 *   own scripts can run. It removes the WebRTC constructors with non-writable, non-configurable definitions, and turns
 *   a click on a link that leaves the folder into a message the viewer decides on (`decideLink`).
 * - **Cross-origin reads of its own files**: the page's frame has an opaque origin, so its `fetch`, module scripts and
 *   fonts are CORS requests with `Origin: null`. A folder ticket's own files answer those with
 *   `Access-Control-Allow-Origin: null` and no credentials; the ticket in the address is the only authority, as before.
 */
import { ARTEFACT_PAGE_LINK_MESSAGE } from './pagePolicy.js'
import { ARTEFACT_PAGE_PICK_MESSAGE, ARTEFACT_PAGE_PICKING_MESSAGE, ARTEFACT_PAGE_PICK_SCRIPT, ARTEFACT_PAGE_POINTING_MESSAGE } from './pagePick.js'
import { ARTEFACT_PAGE_CHANGE_SCRIPT, WRAPPER_READS_CHANGE } from './pageChange.js'
import { ARTEFACT_PAGE_PIN_SCRIPT, ARTEFACT_PAGE_PINS_MESSAGE, ARTEFACT_PAGE_PLACES_MESSAGE } from './pagePins.js'

const PICK = JSON.stringify(ARTEFACT_PAGE_PICK_MESSAGE)
const PICKING = JSON.stringify(ARTEFACT_PAGE_PICKING_MESSAGE)
const PINS = JSON.stringify(ARTEFACT_PAGE_PINS_MESSAGE)
const PLACES = JSON.stringify(ARTEFACT_PAGE_PLACES_MESSAGE)
const POINTING = JSON.stringify(ARTEFACT_PAGE_POINTING_MESSAGE)

/** The wrapper's own frame, in hq's viewer: its scripts, on the files address, as the PDF viewer's. */
export const ARTEFACT_WRAPPER_FRAME_SANDBOX = 'allow-scripts allow-same-origin'

/** The fragment the viewer puts the entry in: `#entry=<path>`, which a browser never sends. */
export const ARTEFACT_WRAPPER_ENTRY_PARAM = 'entry'

/**
 * The wrapper's script. It frames the entry from its own address, checking the path is a plain path inside the folder,
 * and passes on to hq only a link message from that frame, rebuilt from its `href` alone, and, only while hq's viewer
 * has told it ＋ Add is picking, a pick from that frame rebuilt from an element's or an area's fields alone
 * (`pagePick.ts`). The picking flag is set only by its parent, from hq's origin, and handed down to the page. The
 * parts whose pins hq draws (`pagePins.ts`) come only from its parent on hq's origin, rebuilt field by field, and are
 * handed down again when the page loads; the places the page reports go to hq only while it holds parts, each rebuilt
 * as a key and four numbers, or a key and `lost`. While picking, where the pointer's outline goes is passed on too, as
 * four numbers or none. Which data files changed since the page was opened (`pageChange.ts`) comes from hq alone too, and
 * is handed down again when the page loads.
 */
export const ARTEFACT_WRAPPER_SCRIPT =
  "(function(){var m=/^entry=([^&]*)$/.exec(location.hash.slice(1));var e=m?decodeURIComponent(m[1]):'';" +
  "function plain(p){return p.split('/').every(function(s){return s&&s!=='.'&&s!=='..'&&!/[\\\\\\u0000-\\u001f]/.test(s)})}" +
  "var f=document.getElementById('page');if(!e||!plain(e)){return}" +
  "f.src=location.pathname+'/'+e.split('/').map(encodeURIComponent).join('/');" +
  "var hq=document.querySelector('meta[name=hq-origin]').content;var picking=false;" +
  WRAPPER_READS_CHANGE + 'var changed=null;' +
  "var pins=[],reveal=null;function k(v){return typeof v==='number'&&v>=0&&v<200&&Math.floor(v)===v}" +
  `function tell(){if(!f.contentWindow)return;f.contentWindow.postMessage({type:${PICKING},picking:picking},'*');` +
  `f.contentWindow.postMessage({type:${PINS},parts:pins,reveal:reveal},'*');if(changed)f.contentWindow.postMessage(changed,'*')}` +
  "f.addEventListener('load',tell);" +
  "function s(v,n){return typeof v==='string'&&v.length>0&&v.length<=n?v:null}" +
  "function x(v){return typeof v==='number'&&isFinite(v)?v:null}" +
  "function part(p){if(!p||typeof p!=='object')return null;" +
  "if(p.kind==='element'){var e=s(p.element,1000);if(!e)return null;var t=typeof p.text==='string'?p.text.slice(0,1000):'';" +
  "var r={kind:'element',element:e,text:t};if(Array.isArray(p.near)&&p.near.length===2&&x(p.near[0])!==null&&x(p.near[1])!==null)r.near=[p.near[0],p.near[1]];return r}" +
  "if(p.kind==='area'&&Array.isArray(p.area)&&p.area.length===4){var a=[];for(var i=0;i<4;i++){if(x(p.area[i])===null)return null;a.push(p.area[i])}return{kind:'area',area:a}}" +
  "return null}" +
  "addEventListener('message',function(v){var d=v.data;" +
  `if(v.source===parent&&v.origin===hq){if(d&&d.type===${PICKING}&&typeof d.picking==='boolean'){picking=d.picking;tell()}` +
  `else if(d&&d.type===${PINS}&&Array.isArray(d.parts)){var q=[];for(var i=0;i<d.parts.length&&i<200;i++){var o=d.parts[i],r=o&&k(o.key)?part(o):null;if(r){r.key=o.key;q.push(r)}}` +
  "pins=q;reveal=k(d.reveal)?d.reveal:null;tell()}" +
  "else if(d){var g=change(d);if(g){changed=g;tell()}}return}" +
  "if(v.source!==f.contentWindow)return;" +
  `if(d&&d.type===${JSON.stringify(ARTEFACT_PAGE_LINK_MESSAGE)}&&typeof d.href==='string')` +
  `parent.postMessage({type:${JSON.stringify(ARTEFACT_PAGE_LINK_MESSAGE)},href:d.href},hq);` +
  `else if(picking&&d&&d.type===${PICK}){var p=part(d.part);if(p)parent.postMessage({type:${PICK},part:p},hq)}` +
  `else if(picking&&d&&d.type===${POINTING}){var c=d.rect,n=null;if(Array.isArray(c)&&c.length===4){n=[];for(var t=0;t<4;t++){if(x(c[t])===null){n=null;break}n.push(c[t])}if(!n)return}else if(c!==null)return;` +
  `parent.postMessage({type:${POINTING},rect:n},hq)}` +
  `else if(pins.length&&d&&d.type===${PLACES}&&Array.isArray(d.places)){var o=[];for(var j=0;j<d.places.length&&j<200;j++){var e=d.places[j];if(!e||!k(e.key))continue;` +
  "if(e.lost===true){o.push({key:e.key,lost:true});continue}var c=e.rect;if(!Array.isArray(c)||c.length!==4)continue;var n=[];" +
  "for(var t=0;t<4;t++){if(x(c[t])===null)break;n.push(c[t])}if(n.length===4)o.push({key:e.key,rect:n})}" +
  `parent.postMessage({type:${PLACES},places:o},hq)}})})()`

export const ARTEFACT_WRAPPER_STYLE = 'html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block}'

/** SHA-256 of each, as CSP names them; `pageServing.test.ts` checks they are the script's and style's own. */
export const ARTEFACT_WRAPPER_SCRIPT_HASH = 'sha256-zG1Adp7P0MdcyH5FclDdjWLnQ2tqjkGt7AgsFREg6Z4='
export const ARTEFACT_WRAPPER_STYLE_HASH = 'sha256-Apyktckb/ejvW5DD4ynkj/+N2CGpcPZ9BpOdXuy4prk='

const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The wrapper document: the same for every artefact, apart from hq's origin, the one window it reports to. */
export function artefactWrapperDocument(appOrigin: string): string {
  return [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer">',
    `<meta name="hq-origin" content="${escapeAttribute(appOrigin)}">`,
    `<style>${ARTEFACT_WRAPPER_STYLE}</style></head>`,
    '<body><iframe id="page" title="Page" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe>',
    `<script>${ARTEFACT_WRAPPER_SCRIPT}</script></body></html>`,
    '',
  ].join('\n')
}

const HOST = /^[A-Za-z0-9.-]+(:\d{1,5})?$/
const TICKET = /^[A-Za-z0-9_.-]+$/

/**
 * The wrapper's policy: nothing but its own hashed script and style, and frames only of the artefact's own folder.
 * `filesHost` is the host the browser asked (the files address); null when it is not one a policy can name.
 */
export function artefactWrapperPolicy(opts: { appOrigin: string; filesHost: string; ticket: string }): string | null {
  if (!HOST.test(opts.filesHost) || !TICKET.test(opts.ticket)) return null
  return [
    "default-src 'none'",
    `script-src '${ARTEFACT_WRAPPER_SCRIPT_HASH}'`,
    `style-src '${ARTEFACT_WRAPPER_STYLE_HASH}'`,
    // The tickets' path on the files address, not this ticket's folder: Firefox drops a source whose path is longer than
    // a few hundred characters (a ticket is about a thousand), and with it every frame. Every address under `/t/`
    // is hq's relay, answering only what hq signed.
    `frame-src ${opts.filesHost}/t/`,
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${opts.appOrigin}`,
    `sandbox ${ARTEFACT_WRAPPER_FRAME_SANDBOX}`,
  ].join('; ')
}

/**
 * The guard put first in every HTML file of a page. WebRTC's constructors are taken away for good; the page has no
 * other window to find fresh ones in (`frame-src 'none'`, no pop-ups) and workers have none. A click on a link that
 * leaves the folder is stopped and sent to the viewer, which decides; a link inside the folder is followed as usual.
 * Then `resourceHintGuard`, best effort. Ahead of all of it, Comments mode's pick script (`pagePick.ts`), which does
 * nothing until the wrapper says the viewer is picking, and the pin script (`pagePins.ts`), which reports nothing until
 * it is given parts; then the script that hands the page its changed data files (`pageChange.ts`).
 */
export const ARTEFACT_PAGE_GUARD_SCRIPT =
  // The pick first, so a press while picking is taken before the link handler below sees it; then where pins go.
  ARTEFACT_PAGE_PICK_SCRIPT + ARTEFACT_PAGE_PIN_SCRIPT + ARTEFACT_PAGE_CHANGE_SCRIPT +
  "(function(){var w=window,n=['RTCPeerConnection','webkitRTCPeerConnection','mozRTCPeerConnection','RTCDataChannel'," +
  "'RTCIceTransport','RTCDtlsTransport','RTCSctpTransport','RTCIceCandidate','RTCSessionDescription','RTCRtpSender'," +
  "'RTCRtpReceiver','RTCRtpTransceiver','RTCCertificate','RTCPeerConnectionIceEvent','RTCDTMFSender'];" +
  'for(var i=0;i<n.length;i++){try{Object.defineProperty(w,n[i],{value:undefined,writable:false,configurable:false,enumerable:false})}catch(e){}}' +
  "var base=location.pathname.split('/').slice(0,3).join('/')+'/';" +
  "w.addEventListener('click',function(v){var a=v.target&&v.target.closest&&v.target.closest('a[href]');if(!a)return;" +
  'var u=new URL(a.href,location.href);if(u.origin===location.origin&&u.pathname.indexOf(base)===0)return;' +
  `v.preventDefault();v.stopImmediatePropagation();parent.postMessage({type:${JSON.stringify(ARTEFACT_PAGE_LINK_MESSAGE)},href:u.href},'*')},true)})();` +
  `try{(${resourceHintGuard.toString()})()}catch(e){}`

/*
 * Resource hints (WebKit opens a connection for a `preconnect` whatever the page's policy says): best effort only.
 * A hint is refused when its `rel` names `preconnect`, `dns-prefetch` or `prerender`, or names `prefetch`, `preload`
 * or `modulepreload` with an address on another origin. A page's own stylesheets, preloads and module preloads of its
 * folder's files are left alone.
 *
 * `resourceHintGuard` runs in the page, written as plain script so its source is the guard's: it refuses such a link
 * made or changed by script through the `rel` and `href` properties, `relList`, `setAttribute`, and HTML handed to
 * `innerHTML`, `outerHTML`, `insertAdjacentHTML` and `document.write`. Not covered: a link made by `DOMParser`,
 * `Range.createContextualFragment`, `setHTMLUnsafe` or a `<template>`'s content and then put into the page; and a
 * `rel` set through `setAttributeNS`, `relList.value` or an `Attr` node's `value`.
 */
/* eslint-disable */
function resourceHintGuard() {
  // Core has no DOM types: the page's globals are read from globalThis.
  var g: any = globalThis
  var always = /(^|\s)(preconnect|dns-prefetch|prerender)(\s|$)/i
  var fetches = /(^|\s)(prefetch|preload|modulepreload)(\s|$)/i
  var tag = /<link\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi
  function other(href: any) {
    try { return new URL(String(href), g.location.href).origin !== g.location.origin } catch (e) { return true }
  }
  function bad(rel: any, href: any) {
    rel = String(rel || '')
    return always.test(rel) || (fetches.test(rel) && href != null && href !== '' && other(href))
  }
  function attr(t: string, name: string) {
    var m = new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(t)
    return m ? (m[1] != null ? m[1] : m[2] != null ? m[2] : m[3]) : null
  }
  function clean(html: any) {
    return String(html).replace(tag, function (t: string) { return bad(attr(t, 'rel'), attr(t, 'href')) ? '' : t })
  }
  var L: any = g.HTMLLinkElement.prototype
  var lists = new WeakMap()
  function guardProp(proto: any, name: string, check: (el: any, v: any) => boolean) {
    var d = Object.getOwnPropertyDescriptor(proto, name)
    if (!d || !d.set) return
    Object.defineProperty(proto, name, { configurable: false, enumerable: d.enumerable, get: d.get,
      set: function (this: any, v: any) { if (!check(this, v)) d!.set!.call(this, v) } })
  }
  guardProp(L, 'rel', function (el, v) { return bad(v, el.getAttribute('href')) })
  guardProp(L, 'href', function (el, v) { return bad(el.getAttribute('rel'), v) })
  var relList = Object.getOwnPropertyDescriptor(L, 'relList')
  if (relList && relList.get) {
    Object.defineProperty(L, 'relList', { configurable: false, enumerable: relList.enumerable,
      get: function (this: any) { var l = relList!.get!.call(this); lists.set(l, this); return l } })
  }
  var T: any = g.DOMTokenList.prototype
  ;['add', 'replace', 'toggle'].forEach(function (name) {
    var f = T[name]
    Object.defineProperty(T, name, { configurable: false, writable: false, value: function (this: any) {
      var el = lists.get(this)
      if (!el) return f.apply(this, arguments)
      var before = el.getAttribute('rel')
      var r = f.apply(this, arguments)
      if (bad(el.getAttribute('rel'), el.getAttribute('href'))) { if (before == null) el.removeAttribute('rel'); else el.setAttribute('rel', before) }
      return r
    } })
  })
  var E: any = g.Element.prototype
  var setAttr = E.setAttribute
  Object.defineProperty(E, 'setAttribute', { configurable: false, writable: false, value: function (this: any, n: any, v: any) {
    if (this instanceof g.HTMLLinkElement) {
      var k = String(n).toLowerCase()
      if (k === 'rel' && bad(v, this.getAttribute('href'))) return
      if (k === 'href' && bad(this.getAttribute('rel'), v)) return
    }
    return setAttr.call(this, n, v)
  } })
  ;['innerHTML', 'outerHTML'].forEach(function (name) {
    var d = Object.getOwnPropertyDescriptor(E, name)
    if (d && d.set) Object.defineProperty(E, name, { configurable: false, enumerable: d.enumerable, get: d.get,
      set: function (this: any, v: any) { d!.set!.call(this, clean(v)) } })
  })
  var ins = E.insertAdjacentHTML
  Object.defineProperty(E, 'insertAdjacentHTML', { configurable: false, writable: false,
    value: function (this: any, p: any, h: any) { return ins.call(this, p, clean(h)) } })
  var D: any = g.Document.prototype
  ;['write', 'writeln'].forEach(function (name) {
    var f = D[name]
    Object.defineProperty(D, name, { configurable: false, writable: false, value: function (this: any) {
      return f.apply(this, Array.prototype.map.call(arguments, clean))
    } })
  })
}
/* eslint-enable */

const LINK_TAG = /<link\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi
const ALWAYS_HINT = /(^|\s)(preconnect|dns-prefetch|prerender)(\s|$)/i
const FETCH_HINT = /(^|\s)(prefetch|preload|modulepreload)(\s|$)/i

function attrOf(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return m ? (m[1] ?? m[2] ?? m[3] ?? null) : null
}

/** An address another origin than the page's: anything with a scheme or starting `//` (a relative one never is). */
const absolute = (href: string) => /^\s*([a-z][a-z0-9+.-]*:|\/\/|\\\\)/i.test(href)

/**
 * The page's HTML without its resource-hint links (best effort, see above): dropped by the relay as it serves the
 * page, so the browser's parser never meets one. A page's own stylesheets and same-folder preloads stay.
 */
export function withoutResourceHints(html: string): string {
  return html.replace(LINK_TAG, tag => {
    const rel = attrOf(tag, 'rel') ?? ''
    const href = attrOf(tag, 'href')
    return ALWAYS_HINT.test(rel) || (FETCH_HINT.test(rel) && href !== null && absolute(href)) ? '' : tag
  })
}

const DOCTYPE = /^(﻿?\s*<!doctype[^>]*>)/i

/** The HTML with the guard first: after its doctype when it has one, so the page keeps its rendering mode. Its
 *  resource-hint links are dropped on the way (best effort). */
export function withPageGuard(raw: string): string {
  const html = withoutResourceHints(raw)
  const tag = `<script>${ARTEFACT_PAGE_GUARD_SCRIPT}</script>`
  const m = DOCTYPE.exec(html)
  return m ? `${m[1]}${tag}${html.slice(m[1].length)}` : `${tag}${html}`
}

/** The largest HTML file the relay guards; a larger one is not served as a page. */
export const ARTEFACT_PAGE_GUARDED_MAX_BYTES = 8 * 1024 * 1024

/** The CORS answer for a page's own file: only for a request from an opaque origin (a sandboxed page's), and never with credentials. */
export function artefactPageCorsOrigin(requestOrigin: string | undefined): 'null' | null {
  return requestOrigin === 'null' ? 'null' : null
}
