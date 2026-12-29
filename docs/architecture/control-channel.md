# The Control Channel

How hq and an Execution Site find each other, stay connected, and pass work and answers between them.
Read [the architecture overview](README.md) first if the words *hq*, *site* or *run* are new.

```mermaid
flowchart LR
    subgraph SITE ["Execution Site"]
        HC["server/hq/hqConnection.ts: dials out, reconnects"]
        CM["server/hq/channelMethods.ts: the methods hq may call"]
        EM["agents/runtime/SiteStreamEmitter.ts: status and output"]
        DC["dataClient.ts, capabilityRenewClient.ts"]
    end
    subgraph HQ ["hq"]
        CS["siteChannelServer.ts: /hq-link"]
        ST["typed stores: siteRuntimeStore.ts and others"]
        EH["siteEventHandler.ts"]
        API["HTTP endpoints: /api/v1/data and others"]
        IO["Socket.io: browser rooms"]
    end
    HC -->|"WebSocket, machine credential"| CS
    ST -->|"channel.request: run.dispatch, reads"| CM
    CM -->|"channel.response or channel.error"| ST
    EM -->|"site.event: run.status, run.stream"| EH
    EH -->|"re-emitted"| IO
    DC -->|"HTTPS with the machine credential"| API
```

**The site always dials hq; hq never dials a site.** A site may sit behind a home router or a company
firewall with no address anyone can reach, so the one connection that exists is the one the site opened.
Over that single WebSocket, hq sends requests and the site answers them, and the site sends one-way events
that need no answer. When the site needs something from hq (a platform tool call, a renewed token), it
makes an ordinary HTTPS request instead, because hq does not serve requests on the channel.

A second WebSocket, the **content transport** (`/hq-content`), runs beside the control channel with the
same credential. It carries the bytes hq itself needs (a place's instruction file, a knowledge page, agent packages)
so a large transfer never delays a control message
([ADR-0063](../adr/adr-0063-preview-traffic-crosses-on-its-own-transport.md); a live app's traffic has since moved to relays, [ADR-0169](../adr/adr-0169-live-apps-travel-through-relays.md)). **The bytes of a file a person opens do
not cross it**: the site serves them to its relay, on a third WebSocket it dials to the relay, which reuses the same
frames and stream multiplexer ([files-and-relays.md](files-and-relays.md#the-sites-line)).

---

## The connection

| | Where |
|---|---|
| Path on hq | `/hq-link` (`HQ_SITE_CHANNEL_PATH`, `core/src/protocol/connection.ts`) |
| Library | The `ws` package on both sides, not Socket.io. Socket.io is only between browsers and hq |
| Site side | `site/src/server/hq/hqConnection.ts` (`hqConnectionManager`) |
| hq side | `hq/src/sites/channel/siteChannelServer.ts`, attached in `hq/src/server/setup.ts` |
| One live connection per site | `hq/src/sites/channel/siteChannelRegistry.ts`: a newer connection closes the older one, and any request still waiting on the old one fails as `disconnected` |

**The handshake.** The site opens the WebSocket with three headers: `Authorization: Bearer <machine
credential>`, `X-Site-Id` (its own id, `SiteConfig.siteId`) and `X-Site-Protocol-Version`. hq checks them in
`hq/src/sites/siteUpgrade.ts` before accepting the upgrade:

1. The credential must match the site's stored hash and the site must not be revoked
   (`authenticateSite`, `hq/src/sites/registrationService.ts`). Otherwise `401`.
2. The protocol versions must be on one major (`checkProtocolCompatibility`,
   `core/src/protocol/compatibility.ts`). Otherwise, or when the site states no version or one that is not
   `major.minor`, hq records the site as `VERSION_MISMATCH` and answers `426`, stating its own version in the same
   header so the site can say which of the two must upgrade; the site keeps retrying once a minute, and work for it
   waits ([dispatch.md](dispatch.md#dispatch-how-work-reaches-a-site)).

The machine credential and where it comes from are in [identity-and-trust.md](identity-and-trust.md).

**Staying connected.** hq pings each site every 30 seconds and drops a connection that sent nothing for a
whole interval. The site drops its side if hq has been silent for 75 seconds (`SITE_SILENCE_TIMEOUT_MS`).
After any drop the site reconnects, waiting 5 seconds and doubling up to a minute.

```mermaid
stateDiagram-v2
    [*] --> REGISTERED: added by the Fleet Console, or the default site created at boot
    REGISTERED --> ONLINE: connected
    ONLINE --> OFFLINE: connection lost
    OFFLINE --> ONLINE: reconnected
    ONLINE --> VERSION_MISMATCH: reconnected on another protocol major
    VERSION_MISMATCH --> ONLINE: reconnected on the same major
    REGISTERED --> REVOKED: disconnected, or the site leaves
    ONLINE --> REVOKED: disconnected, or the site leaves
    OFFLINE --> REVOKED: disconnected
    VERSION_MISMATCH --> REVOKED: disconnected
    REVOKED --> [*]
```

That is `ExecutionSite.status` in hq's database (`hq/schema.prisma`; written by
`hq/src/sites/channel/siteStatusStore.ts`). The site keeps its own view in its `HqConnection` row:
`LINKING`, `PENDING`, `ACTIVE`, `DEGRADED`, `VERSION_MISMATCH` or `REVOKED` (`site/src/server/hq/connectionStatus.ts`); `agenthix-site status` prints it.

**What happens when a site reconnects** (`onSiteConnected`, `hq/src/sites/channel/index.ts`):

1. Instructions the site must not miss are replayed in order: today, the ones that end a person's
   membership. hq writes each to a `HeldSiteInstruction` row before sending it, and marks it done only when
   the site acknowledges it (`hq/src/sites/heldInstructions.ts`).
2. Task state is reconciled (`hq/src/agents/reconcileService.ts`): for each task hq thinks is running on
   that site, hq asks the site for the task's latest run (`run.list`) and applies its outcome as if the
   status frame had arrived live.
3. Tasks held while the site was away are started again (`drainHeldTasks`, `hq/src/agents/TaskRunner.ts`).

---

## Three kinds of message

Every frame is an `HQConnectionMessage` (`core/src/protocol/connection.ts`): a `type`, the sender's
`siteId`, a `payload`, and correlation fields for requests.

```mermaid
sequenceDiagram
    participant HQ as hq
    participant S as Execution Site
    HQ->>S: channel.request (requestId 7, method, params)
    S-->>HQ: channel.response (replyTo 7, result)
    Note over HQ,S: or channel.error (replyTo 7, message, code)
    S-)HQ: site.event (event, data) with no reply
    HQ->>S: ping
    S-->>HQ: pong
```

- **Requests and responses** ([ADR-0045](../adr/adr-0045-request-response-on-the-control-channel.md)).
  Only hq sends requests. Request ids are counted per socket, so a late answer from a dropped connection
  can never settle a request made on the new one (`hq/src/sites/channel/pendingRequests.ts`). A
  request times out after 15 seconds by default. An error carries a code: `unknown_method`,
  `handler_failed`, or, raised on hq's side, `offline`, `timeout` and `disconnected`.
- **Site events** ([ADR-0050](../adr/adr-0050-dispatch-and-status-cross-the-control-channel.md),
  [ADR-0051](../adr/adr-0051-live-site-data-crosses-as-typed-events-not-a-generic-relay.md)). One way,
  site to hq, never answered. The list is closed: `run.status`, `run.stream`, `session.patch`,
  `run.waiting`, `site.health`, `site.credentialRefreshed`, `site.credentialHealth`, `site.subscriptionRefreshed`, `workflow.step` and `workflow.result`. Each has its own handler in
  `hq/src/sites/channel/siteEventHandler.ts` that validates every field before touching a row or a
  browser, and hq drops anything else. There is deliberately no general-purpose relay.
- **Control frames**: `ping` and `pong`, `revoke` (hq tells the site it is revoked), `site.detach` (the
  site tells hq it has left).

**The methods hq can call** are string constants in `core/src/protocol/`, grouped by file:

| Group | File | Examples |
|---|---|---|
| Runs, sessions, transcripts | `runtimeData.ts` (`RUNTIME_METHODS`), `runSteer.ts` | `run.dispatch`, `run.cancel`, `run.approve`, `transcript.list`; `run.steer`, a person's message into a task's run going on the Claude harness, answered with whether it was delivered (or why not), repeated safely by its `steerId` |
| Workspace and attachment rows | `siteData.ts` (`SITE_DATA_METHODS`) | creating and listing workspaces |
| Files | `locationFiles.ts`, `fileAbout.ts` | `location.listFiles`, `location.findFiles` (a place's files by name, bounded and never following a link), `location.readFile`, and the deprecated `location.listArtefacts`, which answers empty since the 0.2 layout has no `artefacts/`; `file.about` (a file's facts before hq opens it, no content); `location.uploadFile`, one checked write of a person's file into a folder of a place's `container/`, never through a link and never over a file that is there, with `location.shareFile` deprecated since 1.2; `file.quotePart` (a part's text read from a place's file, with the file's fingerprint) and `file.cutPicture` (a bounded picture of the part of an image a comment is on), for [comments](../concepts/conversations/conversations.md#artefacts-attachments-and-comments) |
| An artefact's working copy | `artefactProtocol.ts` (`ARTEFACT_SITE_METHODS`) | `artefact.collect` and `artefact.place`, on the content transport: the site reads a running run's working copy from its scratch folder and answers a bundle, sending no bytes for a file hq already holds by hash; and writes an artefact's published files into the run's working folder, or into a folder of a place's `container/` for a copy (a taken name gets a number, nothing is overwritten). A conversation's files themselves live in hq ([storage-and-placement.md](storage-and-placement.md)) |
| A place's skills | `locationSkills.ts` | `location.scanSkills`, the skill folders in a place's files and its workspaces, each with its fingerprint; `location.removeSkill` (control) and `location.writeSkill` (content), which remove or write one whole skill folder of a place, never a workspace's. See [skills-and-assets.md](skills-and-assets.md) |
| Computers | `computers.ts` (`COMPUTER_METHODS`) | `computer.room`, whether the site could start one now; `computer.start`, `computer.list` and `computer.end`; `computer.save`, answered once the Computer has pushed its work, so hq waits up to 13 minutes for it. See [computers.md](computers.md) |
| Relays | `relayFiles.ts` | `relay.assign`: which relay the site holds its file line to, with the pass that admits it, renewed before the pass ends. Its partner `files.serve` is a content method a relay opens on that line, never hq. See [files-and-relays.md](files-and-relays.md) |
| Knowledge | `locationFiles.ts`, `locationKnowledge.ts` | An owner's pages, addressed by owner (a project, a person, or the organisation) and not by location: `location.listKnowledge` (sections and pages with their properties and problems), `location.readKnowledge` (content transport; a page or one of its versions), `location.searchKnowledge` (Grep's parameters, run by ripgrep), and the gate's `location.writeKnowledge`, `location.editKnowledge`, `location.deleteKnowledge`, `location.restoreKnowledge` and `location.knowledgeVersions`. See [storage and placement](storage-and-placement.md#where-knowledge-lives) |
| Git | `repoWork.ts`, `gitStatus.ts` | `repo.connect`, `repo.state`; `git.status`, a folder's branch, changed count and last commit, read without running anything the repository holds |
| Workflow runs | `workflowRuns.ts` (`WORKFLOW_RUN_METHODS`) | `workflow.run`, the one message that carries secret values, answered at once and followed by `workflow.step` and `workflow.result` events; `workflow.stop`, `workflow.get`; `workflow.readFiles`, a proposal's files, refusing any link. See [workflows.md](workflows.md) |
| Agent packages, and the skills a run names | `packages.ts` | `packages.missing`, `packages.put`; the `skill` package kind carries an installed or personal skill's published version |
| Live previews | `livePreviews.ts`, `livePreviewApps.ts` | `livePreview.open`, `.resume`, `.stop`, `.list`, `.act` (apps, services and package answers), `.refresh` (a copy of `main`), `.commit`; the events `livePreview.state`, `.appState`, `.services`, `.guard`, `.guardReport`, `.branchMoved` and `.packageBlocked`; `site.livePreviews`, a site's setting and capacity. `app.serve`, a content stream a relay opens, carries an app's bytes. See [sites/site_live_preview.md](sites/site_live_preview.md) |
| Branches between sites | `branchBundles.ts`, `branchPackages.ts` | `bundle.make`, `bundle.drop`, `branch.bringBackBundle`; the streams `bundle.read` and `bundle.write` a relay opens; `branch.packageBlocked` and `branch.packageUse` for an install script asked about in a branch's thread |
| A person leaving | `membership.ts` | `membership.memberLeftProject`, `membership.personLeftOrganisation` |
| What is running in one boundary | `activeRuns.ts` | `run.listActive`: each `PENDING` or `RUNNING` run's ids, status and times, never its content; hq resolves the names. The platform tool `list_active_runs` is built on it |
| What runs add up to | `runUsage.ts` | `run.usage`: run counts and tokens summed on the site, grouped by session, agent or storage owner, for a period; hq resolves each session's person and project |
| Claude sign-in | `claudeLogin.ts` | start, finish, cancel |
| The site itself | `connection.ts` (the result type), `siteDeviceApproval.ts` | `site.describe` (a string literal, not a constant) |
| The site's logs and health now | `siteDiagnostics.ts` (`SITE_DIAGNOSTICS_METHODS`) | `site.readLogs`: one page of the site's own log, newest first; `site.healthNow`: its health report taken at once. See [logs-and-diagnostics.md](logs-and-diagnostics.md) |

The site's side of every one is the closed map in `site/src/server/hq/channelMethods.ts`.

---

## Dispatch: how work reaches a site

How work reaches a site, and what happens when the site is down, is in [dispatch.md](dispatch.md).

---

## Reading across the channel

hq never reads a site's disk or database. When it needs a transcript, a run, a workspace list or a file, it
asks the site that holds it with a `channel.request`, through a typed store that turns channel failures
into `SiteUnreachableError` rather than returning empty results:

| Store (hq) | Reads |
|---|---|
| `hq/src/sessions/siteRuntimeStore.ts` | Sessions, runs, transcripts, tool-call logs, run statistics |
| `hq/src/storage/workspaceStore.ts` | Workspace and repository-attachment rows |
| `hq/src/storage/locationFileStore.ts` | File listings and contents |
| `hq/src/storage/repoWorkStore.ts` | Git state of a location |

Some views have no single owning site: the Organisation page's Today figures, what is running now. Those
ask every site at once with a 4-second deadline and show what came back, naming the sites that stayed
silent (`hq/src/sites/combinedRead.ts`, `siteSilence.ts`).

---

## The site calling hq

The site never sends a `channel.request` (hq answers one with `unknown_method`). Its calls to hq are HTTPS,
authenticated with the same machine credential:

| Call | Site side | hq side |
|---|---|---|
| A platform tool's data operation | `callHqData`, `site/src/server/hq/dataClient.ts` | `POST /api/v1/data`, `hq/src/server/controlplane/dataApi.ts` |
| Renew a run capability | `site/src/server/hq/capabilityRenewClient.ts` | `POST /api/v1/capabilities/renew`, `hq/src/server/identity/identityApi.ts` |
| Report the usage of the model calls its relay made | `sendUsageReports`, `site/src/server/modelRelay/usageReportClient.ts` | `POST /api/v1/usage/report` (`HQ_USAGE_REPORT_PATH`), `hq/src/sites/usageReports.ts` |
| Ask for hq's Agenthix Cloud token, for a container's calls through Cloud's gateway | `requestCloudAiToken`, the same file | `POST /api/v1/cloud/ai-token` (`HQ_CLOUD_AI_TOKEN_PATH`), `hq/src/sites/cloudAiTokenApi.ts` |
| Let one of the Site's Computers in, and decide each of its fetches and pushes | `askHq` (`site/src/computers/hqAsk.ts`) | `POST /api/v1/sites/computer` (`HQ_COMPUTER_PATH`), `hq/src/computers/computerApi.ts` |
| Leave, sent by the site or by its machine's host service | the host service's disconnect command | `hq/src/sites/leaveApi.ts` |

The usage report is an HTTPS call and not a channel method because a site sends no request on the channel (hq would answer `unknown_method`), and because the
site must send a report again until hq acknowledges its call ids: it keeps each as a file, sends batches of at most 100,
and hq counts a call id once ([model-resolution.md](model-resolution.md#the-relay-and-its-usage-reports)).

---

## How a site takes part

How hq's own site and every other site take part, the site's own command, leaving and the notifications to admins are in [site-participation.md](site-participation.md).

---

## Protocol versions

`SITE_PROTOCOL_VERSION` in `core/src/protocol/connection.ts` is `major.minor`, currently `1.0`, the baseline every
later version counts from. A site states it in the `X-Site-Protocol-Version` header when it dials either channel
([ADR-0136](../adr/adr-0136-every-connection-restarts-at-1-0-and-peers-one-major-apart-still-talk.md); [`versioning.md`](versioning.md) has every connection's version and how to
move one).

- **Two sides talk while they are on the same major**, at the lower of their two minors. On another major, hq answers `426` and a site that reads such a `426` says which side must upgrade
  (`checkProtocolCompatibility`, `protocolRefusalMessage`, `core/src/protocol/compatibility.ts`). Every
  versioned connection asks this one function, never compares majors itself.
  Once the platform is declared stable, one major apart works too
  ([ADR-0235](../adr/adr-0235-until-it-is-declared-stable-a-release-may-break-and-the-previous-major-is-not-kept.md)).
- **A minor only adds**: a new method, event or optional field. A major is a break: something removed, renamed or
  given a new meaning, or a new required field.
- **A site ignores a field it does not know**; it never refuses a request for one. There are no per-feature
  minimum versions: what a version adds is whatever the shared contract in `core/src/protocol/` says at that
  version.
- hq records the version each site presented (`ExecutionSite.protocolVersion`).

---

## Adding a control-channel method

Find the nearest existing method and copy its shape. For something the Execution Sites page shows about a
site, the nearest is `site.describe`: the page (`hq/src/sites/pages/ExecutionSitesPage.tsx`) calls the
query `describeExecutionSite` (`hq/src/sites/queries.ts`, declared in `hq/src/sites/sites.wasp.ts`), which checks the
person is an admin and asks the one site, turning a failed request into a `409` the page can show as a
state ("offline") rather than as a server error. For a figure from every site at once, use `askEverySite` in
`hq/src/sites/combinedRead.ts`, which never fails because one site did.

The places a new method touches, using `livePreview.stop` as the example:

1. **The contract, in `core`.** Add the method name and its parameter and result types to the right file in `core/src/protocol/` (here `livePreviews.ts`), export it from
   `core/src/protocol/index.ts`, and bump `SITE_PROTOCOL_VERSION`'s minor.
2. **The site's handler.** Write it beside its peers (here `site/src/server/livePreviews/livePreviewMethods.ts`),
   validating its parameters with zod, and add it to the closed map in
   `site/src/server/hq/channelMethods.ts`. A method missing from the map is answered `unknown_method`.
3. **hq's caller.** Call `siteChannelRegistry.request(siteId, method, params)` from a typed store, so a
   down site becomes `SiteUnreachableError` and an old site a version error.
4. **Tests** beside the existing ones: `site/src/server/hq/__tests__/`,
   `hq/src/sites/channel/__tests__/`.

Bytes hq needs go over the content transport instead (`site/src/server/hq/content/contentMethods.ts`); bytes for a
browser go through a relay on a ticket, never through hq ([files-and-relays.md](files-and-relays.md)). Something
the site must tell hq unprompted is a new `site.event`, with its own validating handler in
`siteEventHandler.ts`, never a generic one.

---

## What must not break

- **The site dials out.** Nothing may require hq to reach a site's address.
- **hq never trusts a frame's claims about ownership.** A `run.stream` or `run.status` frame is applied
  only to a session that belongs to the site that sent it (`sessionOwnerSite.ts`).
- **No empty results for a down site.** A read that cannot reach its site fails with
  `SiteUnreachableError`; it never returns nothing, which a person would read as "no data".
- **Dispatch acknowledges acceptance only.** Never make hq wait on the request for a run to finish.
- **Additive changes are minor bumps; anything else is a major.** Get it wrong and a site misreads frames
  from a side it was meant to refuse.

## Decisions behind this

[ADR-0042](../adr/adr-0042-hq-is-the-orgs-own.md) (hq is the org's own; sites execute) ·
[ADR-0045](../adr/adr-0045-request-response-on-the-control-channel.md) ·
[ADR-0136](../adr/adr-0136-every-connection-restarts-at-1-0-and-peers-one-major-apart-still-talk.md) ·
[ADR-0050](../adr/adr-0050-dispatch-and-status-cross-the-control-channel.md) ·
[ADR-0051](../adr/adr-0051-live-site-data-crosses-as-typed-events-not-a-generic-relay.md) ·
[ADR-0063](../adr/adr-0063-preview-traffic-crosses-on-its-own-transport.md) ·
[ADR-0065](../adr/adr-0065-a-site-serves-no-web-page.md) ·
[ADR-0070](../adr/adr-0070-hq-and-its-own-site-are-connected-by-configuration.md) ·
[ADR-0115](../adr/adr-0115-a-site-takes-part-when-a-fleet-admin-or-cloud-adds-it.md) ·
[ADR-0153](../adr/adr-0153-relays-carry-every-file-byte-and-hq-only-signs-tickets.md)
