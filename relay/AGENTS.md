# relay — the fleet's door for files and live apps

Read the repository's [`AGENTS.md`](../AGENTS.md) first; this file adds what applies to work in `relay/`.

A relay carries every byte of a file a browser opens, from the site that holds it to the browser
([adr-0153](../docs/adr/adr-0153-relays-carry-every-file-byte-and-hq-only-signs-tickets.md)). Sites dial out to it and hold a line; browsers
fetch `GET`/`HEAD /t/<ticket>` on the files address (or `/relay/t/<ticket>` on hq's own address, where there is no
files address); the relay passes one to the other. hq's relay also serves the files hq keeps itself (task attachments,
pictures, conversations' files) from hq's storage, given only the folders it serves, each mounted read-only
(`host/src/compose/relayStorage.ts`). hq's relay runs in hq's
compose set, reached through hq-web; a further relay runs on a machine of its own, never beside a site
([adr-0154](../docs/adr/adr-0154-a-machine-carries-a-site-or-a-relay-never-both-outside-hqs.md)). The design is part 1 and part 6 of the
unit that built it, under `docs/work/`.

**What a relay never does:** decide who may read what, make a ticket or a pass, write or store a file, hold a
database, or keep anything beyond its lines and its counters. A site's ticket it passes on unverified (the site
verifies it); an upload's ticket names the relay as its audience, so the relay verifies that one itself with core's
verifier, exactly as a site would, and reads only a path core's upload patterns accept. It never logs a ticket, a
path, a query string or any request header: a ticket travels in the path.

## A plain Node server

`node:http` and `ws`, with `@agenthix/core` bundled (as in `console/`). Nothing here imports from `hq/`, `site/`,
`host/` or `console/`.

- `src/main.ts` reads the environment (`src/config.ts`), starts the hq link and listens.
- `src/relay.ts` puts the server together; the tests give it hq's keys directly and no hq link.
- `src/lines/`: where sites dial (`RELAY_SITE_LINE_PATH`). A line is kept only for a pass hq signed (RS256, checked
  by core's `verifyRelayToken`) naming this relay as audience and the dialling site as subject. One line per site:
  a new dial takes new streams and the old line closes once its streams finish. On a line the relay is the content
  multiplexer's opener (`StreamMux('opener')`), the site its server.
- `src/hq/hqLink.ts`: dials hq's `RELAY_HQ_LINK_PATH` with the shared secret; hq's `relay.welcome` names the relay
  (the audience its passes must carry); it reports its load every `RELAY_REPORT_INTERVAL_MS`; it reconnects with
  backoff.
- `src/keySet.ts`: hq's public keys from `HQ_JWKS_PATH`, refetched for an unknown key id at most every 30 s.
- `src/http/door.ts`: which door a request came by. `/t/<ticket>` on the files host, or core's bare prefix
  (`/relay/t/<ticket>`) on the app's host, which hq-web passes through unchanged. The bare door is hq's origin, so
  core's `relayAnswerForm` rule for it applies: every answer an attachment, a picture keeps its type, any other preview
  is plain text, and a preview of a kind that needs a files address (a PDF) is refused.
- `/health` answers `ok` on any host, for the start test and compose.
- `src/uploads/`: hq's uploads. An `upload` ticket (core's `readTicketRoute` says `servedBy: 'relay'`) is verified
  with core's `verifyRelayToken` for this relay's id and the `upload` space only, then the file is opened from
  `HQ_UPLOADS_ROOT`: task attachments under `tasks/`, every other upload path as it reads; the last part opened with
  `O_NOFOLLOW`, its real path required to be exactly the path asked for (no link anywhere on the way), the open
  descriptor checked to be the entry at that path, and a file with another hard link refused. The version is checked
  against the open file, as a site checks it. Tickets without a person (pictures shown before sign-in) share one
  stream count.
- `src/conversations/`: conversations' files (adr-0200), from hq's conversation store, named by its own setting
  (`HQ_CONVERSATIONS_ROOT`), never read through `HQ_UPLOADS_ROOT`. A `conversation` ticket is verified for this relay's
  id and that space only. Files there are sealed at rest; the ticket carries the key for what it names, sealed with a
  key derived from `HQ_RELAY_SECRET` and bound to the ticket, which the relay opens (core's `sealed-files`). A one-file
  ticket carries that file's key; a folder ticket the item's, and is fetched as `/t/<ticket>/<path inside the
  folder>`, the path decoded once and checked part by part. The file's name on disk is derived from its key, opened
  as an upload is (`src/hqFiles/openWithin.ts`), and its first chunk opened before anything is answered; a range is
  unsealed chunk by chunk. No other ticket takes a path after it.
  A **page artefact** opened whole (a folder ticket for an artefact, purpose `preview`, no path) is answered in two ways:
  the folder ticket's own address returns the wrapper (`artefactWrapperDocument`, with `artefactWrapperPolicy` naming only
  that host's `/t/` for framing), and a path under it returns the page's files with `artefactPagePolicy` in place of
  `sandbox`, CORS for the page's opaque origin only (`Access-Control-Allow-Origin: null`, no credentials), and, for an HTML
  file, the platform guard script put first (`withPageGuard`, `core/src/artefacts/pageServing.ts`: the file is read and
  unsealed whole, at most `ARTEFACT_PAGE_GUARDED_MAX_BYTES`). The guard, the pick script and the pin script are platform
  code from core, put in by the relay and never taken from the page: the wrapper passes hq's viewer only a link, a pick or
  a pin place rebuilt field by field, and a pick only while hq has said ＋ Add is picking. Browser tests try the page
  frame, picking and pins (`src/__browser__/page*.browser.ts`).
- `src/http/`: a browser's request for a site's file. Cookies and authorisation dropped; the ticket's `site`
  and `person` read unverified to choose the line and count streams (16 per person, then 429); `files.serve` opened
  with the ticket and the raw `Range`; the site's head turned into the status and headers; the bytes passed on. Every
  answer, refusals included, carries `Content-Security-Policy: sandbox`, `nosniff`, `no-referrer`, and CORS for the
  app's origin only, never with credentials. A download is an attachment and an octet stream.
- `src/viewer/` and `viewer/pdf/`: the PDF viewer page (spec part 2), `GET`/`HEAD /viewer/pdf` and its files under
  `/viewer/pdf/`, on the files host only and only when the relay knows hq's origin. `viewer/pdf/` is browser code:
  pdf.js's display API draws pages onto canvases, reading the file by range from the ticket path given in the page's
  address fragment (never a query string, never an origin), through its own range transport
  (`viewer/pdf/ticketSource.ts`), and reports to hq's page by `postMessage`, to hq's origin only. When hq renews the
  file's tickets it sends the new ticket's path by `postMessage` (`pdf-viewer-host`); the page takes it only from its
  parent, from hq's origin, and only a `/t/` ticket path, and reads on with it without reopening the document.
  It never uses pdf.js's viewer component, scripting manager or sandbox, so a PDF's script has nothing to run it; XFA is off. Its answers carry their own policy in place of `sandbox`: script, style, connections and workers
  from its own origin only, no eval (pdf.js's worker alone may compile WebAssembly, for its image decoders), framed
  only by hq's origin, no forms, no base. The files are read into memory at start from `dist/viewer/pdf` and served by
  exact name, never by joining a path. A relay built without them answers the page 404 in words.
- `src/viewer/diagram*.ts` and `viewer/diagram/`: the diagram viewer (artefacts spec section 5, adr-0202), two frames
  deep because a diagram's text is untrusted. `GET /viewer/diagram`, framed by hq with scripts and its own origin as the
  PDF viewer is, reads the file by the ticket in its fragment (one file's, or a file inside a folder ticket) up to
  core's `DIAGRAM_PREVIEW_LIMIT`, and hands the text by message to `/viewer/diagram/draw`, framed with scripts alone
  (an opaque origin). Mermaid (the small build, `@mermaid-js/tiny`, pinned, bundled into the drawing's one classic
  script after a guard that takes away WebRTC and `window.open`) runs only there, strict, with every loosening setting
  on its `secure` list. The viewer's `frame-src` names only the drawing's address; the drawing's policy takes its own
  script, inline style, and no request of any kind. Reports go to hq's origin only (core's `diagram-viewer`
  messages); in Comments mode a press on a box or an arrow is passed on only while hq says ＋ Add is picking, rebuilt
  as a `node` part that the source names. Links in a diagram are never followed. The browser test
  (`src/__browser__/diagramViewer.browser.ts`) tries each way out it found for a diagram's text, and the drawing's policy alone against what Mermaid would otherwise drop.
- `npm run build` bundles `dist/relay.js` with esbuild, the diagram viewer into `dist/viewer/diagram` (`scripts/buildDiagramViewer.mjs`), and the PDF viewer into `dist/viewer/pdf` (pdf.js, pinned, bundled
  in; its worker, fonts, character maps and image decoders copied beside it; ui's design tokens ahead of its style).
  `npm run typecheck` checks the server and the viewer, and needs `core/` built first.
- `src/apps/`: live apps (live preview spec sections 4 and 6, adr-0169). Every name under the preview pattern
  (`PREVIEW_PATTERN`, development's `p-<id>.preview.localhost` when hq is on localhost; none: live
  apps off) is answered here and nowhere else, before the files door drops cookies. `appRules.ts` decides from fetch
  metadata and `Origin` alone: the entry is a `POST` from hq's page; WebSockets from the app's own page; navigations
  the app's own or the person's typed one; everything else same-origin only; no fetch metadata fails closed. The entry
  (`appEntry.ts`) verifies the app ticket with core's verifier (the site it names as audience, this relay, before
  `enterBy`), takes it once and sets the `__Host-` cookie it names, its value a random handle (`appJar.ts`, memory
  only). Before every new stream the relay asks hq (`relay.ask`); a no, or no answer, forgets the cookie. Each request
  and WebSocket is its own duplex `app.serve` stream (`appHttp.ts`, `appSocket.ts`), where the site checks the ticket
  again; app cookies lose `Domain`, the relay's own names are dropped, and every answer may be framed only by hq or
  the app. `relay.revoke` (a person, apps, live previews or tickets) ends what it covers at once. Refusals are counted
  per app and reported to hq. `p-check` answers the Fleet Console's check.
- `src/bundles/carryBundle.ts`: a Git bundle carried between two sites' lines on hq's `relay.bundle` order
  (`bundle.read` on the source, `bundle.write` on the destination, flow-controlled at both ends). Each site checks the
  bundle ticket itself, and the destination checks the size and SHA-256 before it keeps anything; the relay reports
  only what the sites cannot (`relay.bundleReport`).
- The image is `docker/Dockerfile`, built from the repository root.

Its environment:

| Variable | What it is |
|---|---|
| `RELAY_HQ_ADDRESS` | Where it dials hq. https, or plain http only to this machine, a private address or a container name. Required |
| `HQ_RELAY_SECRET` | The secret it shares with hq, at least 32 characters. Required, never logged |
| `HQ_URL` | hq's public address: the one origin given CORS. `RELAY_HQ_ADDRESS` when unset |
| `FILES_ORIGIN` | The files address it answers browsers on; unset, `files.localhost` when hq is on localhost, else none (as hq-web decides) |
| `RELAY_PORT` | Its port; the relay's server port by default ([`docs/architecture/ports.md`](../docs/architecture/ports.md)) |
| `RELAY_LISTEN_HOST` | `127.0.0.1` by default; `0.0.0.0` in its image |
| `PREVIEW_PATTERN` | Live apps' address pattern, such as `https://p-{id}.preview.example.com`, set by the host service from the preview domain. Unset: development's pattern when hq is on localhost, else live apps are off |
| `DEMO_MODE` | `true` only on the public demo (adr-0186): every file is served as an attachment, never as a page. Read once, at the first file served |
| `HQ_CONVERSATIONS_ROOT` | hq's relay only: hq's conversation store (`HQ_STORAGE_ROOT/conversations`), mounted read-only; read only through this setting. Unset or not a folder: the relay starts, says so, and answers a conversation file's ticket 503 |
| `HQ_UPLOADS_ROOT` | hq's relay only: where hq's upload folders are, at the same paths as below hq's `HQ_STORAGE_ROOT`; in a compose set only those folders (`tasks/`, `agents/`, `people/`, `teams/`, `org/images/`) are mounted there, each read-only. Unset or not a folder: the relay starts, says plainly that it does not serve uploads, and answers an upload's ticket 503 |

## Testing

`npm test` runs the unit tests: the server on 127.0.0.1 with fake sites on real lines and hq's keys made in the
test, including a ranged download end to end; uploads against a temporary storage folder with planted links; the viewer's
route and policy, its address and options, and a PDF that carries JavaScript (`viewer/pdf/__tests__/fixtures/`) against
the viewer's bundle. No Docker. A browser test opens that fixture in the frame.
