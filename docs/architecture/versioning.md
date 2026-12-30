# Versions

Every number the platform carries, what each one promises, and how to move it. Read this before changing anything
another part of the platform receives: a message on a channel, an HTTP route or its answer, a socket event, a stored
format, or a name on a person's machine. The decision behind it is
[ADR-0136](../adr/adr-0136-every-connection-restarts-at-1-0-and-peers-one-major-apart-still-talk.md); how a release
is made is [ADR-0146](../adr/adr-0146-a-release-is-a-proven-build-given-a-name.md).

**Until the platform is declared stable, a release may break**
([ADR-0235](../adr/adr-0235-until-it-is-declared-stable-a-release-may-break-and-the-previous-major-is-not-kept.md)).
From `0.2.0` until a later record says it is stable, at `1.0.0` at the latest: a minor release may remove or change
something without deprecating it first, the protocol's major moving with it, and no code is kept for the major before, so
two sides on different majors are refused. What that sets aside below is marked **once stable**. A patch still never
breaks, a breaking commit is still marked, and an installation's data is still carried forward.

**Until then, a release is upgraded to from the release line before it**
([ADR-0251](../adr/adr-0251-a-release-is-upgraded-to-from-the-line-before-it.md)): 0.4 from 0.3, 0.5 from 0.4. What only an
older line needed is removed in the release after, so 0.3 carries what 0.2 needs and 0.4 removes it. From 0.4 on, an upgrade
that skips a line is refused before anything changes, and says which version to go to first. Database migrations are
never removed.

There are two kinds of number, and they never stand in for each other:

- **The product version**, one for the whole repository, which the release tag names and every image, the core
  package and the container's environment are given at publish (`0.1.0-alpha.1`).
- **A protocol version** for each connection between parts that are installed and upgraded separately
  (`1.0`). Each moves on its own. A phone from an app store and a self-hosted hq are rarely on the same release, so
  what decides whether two parts can talk is the protocol version, never the release.

```mermaid
flowchart LR
    MA["mobile app"] -->|"(3) client protocol"| HQ["hq"]
    SITE["Execution Site"] -->|"(1) site protocol"| HQ
    FC["Fleet Console"] -->|"(2) host protocol: console link"| HQ
    HS["host service"] -->|"(2) host protocol: host link"| HQ
    HS -->|"(2) host protocol: Cloud's host link"| CL["Agenthix Cloud"]
    HQ -->|"(4) Cloud protocol"| CL
    SITE -->|"(5) relay protocol: site line"| RL["relay"]
    RL -->|"(5) relay protocol: hq link"| HQ
```

Each arrow points from the side that dials to the side that listens. hq's own web pages have no number: hq serves
them, so they always match it.

## The product version

**The product stays below 1.0.0 until general availability.** Every `0.x` release is early access, and `1.0.0` is
general availability. The first public release is `0.1.0`; the cuts before it are `0.1.0-alpha.4`, `.5` and on, until it is called right,
and then `v0.1.0` itself, with no release candidate. Under `0.x` a breaking change moves the minor (`0.2.0`) and a fix
the patch; from `1.0.0`, a breaking change moves the major, as [Semantic Versioning](https://semver.org) says.

**What a version's name says about whether it can still change.** An alpha and a release candidate are both optional
for any version: `0.1.0`, a patch, a minor, `1.0.0`.

| | Means | Can it still change? |
|---|---|---|
| alpha, `-alpha.N` | Still adding: features are landing | Anything; a tester's data may not carry over to the release |
| release candidate, `-rc.N` | Done adding: being proved | Only fixes; if nothing is found, the same build becomes the release |
| release | Proved; the public installs it | Never: a fix takes the next number |

After `0.1.0` most releases go straight out, and a feature that is not ready ships behind a flag
([feature flags](feature-flags.md)). An alpha is for a change that cannot sit behind a flag; a release candidate is for
a finished release risky enough to prove first.

**A published version is never published again**, even when it turns out not to work: someone may already have it,
and two builds under one name cannot be told apart. The fix takes the next number, `0.1.0-alpha.5` after
`0.1.0-alpha.4` and `1.0.2` after `1.0.1`. Only a tag whose publishing
failed before it finished is tagged again under the same version ([ADR-0146](../adr/adr-0146-a-release-is-a-proven-build-given-a-name.md)):
nothing complete was published.

**The version is a name given at publish, never built in.**

- **The tag `v<version>` is the one place it is written.** Every `package.json` and lock file stays at `0.0.0`, and
  no commit sets a version. The publish workflow checks the tag's form (`.github/workflows/publish-images.yml`).
- **No image carries a version or a commit.** The Dockerfiles take no `VERSION` or `COMMIT` build argument and set no
  version label; each image is built with one label, `content-key` (next section). Two builds of the same content
  therefore never differ by a label.
- **The published index carries it.** At the tag, each image part's two platform images are put under one
  multi-platform index tagged `:<version>`, annotated `org.opencontainers.image.version` and
  `org.opencontainers.image.revision` (the commit), and signed. The tag's check that an image carries its version
  reads that annotation.
- **The core package is given it when it is packed** (`npm pkg set version=<version>`), then checked with
  `npm run check:package` and published. Under `0.x`, removing or changing anything it exports is a minor release;
  from `1.0.0`, a major. The check installs the packed package into an empty project and loads every entry point
  with plain Node.
- **A container is given it by the host service.** The host service writes it into the environment of each compose
  project it starts, beside the image it picks by that version: `APP_VERSION` for hq's server and the site,
  `CONSOLE_VERSION` for the Fleet Console. hq and the Fleet Console read it when they start; with none, they report
  `dev`. A running hq does not know its commit.
- **The host service learns its own version from the reference it was started from**, never from its image
  (`host/src/images/ownVersion.ts`): a host image of the trusted publisher by a published version's tag, with or
  without `@sha256:…`, is that version once the signature for that version checks and the image running is the one
  signed. Any other reference, a local build or a bare digest, and a host service given no Docker socket, are `dev`.
  A switch to a new version starts its successor from `<image>:<to>@<digest>`, so the successor reads the same
  version ([host-management.md](host-management.md#the-host-service)).

A version is therefore always backed by the signature the host service checked for it: the number travels beside the
image rather than inside it. A build made on a machine rather than by the release workflow reports `dev`.

**Every release is cut on its own branch**, `release/v<version>`, then merged into `main`
([ADR-0194](../adr/adr-0194-every-release-is-prepared-and-cut-on-its-own-release-branch.md)): a major or minor is cut
from `main`, a patch from the tag it fixes, so a patch carries nothing that was merged after it. The tag lands on the
branch's last commit; the `releasing` skill has the steps.

**At most two lines are maintained.** A *line* is the releases of one `major.minor`. Fixes, security fixes included, go
to the newest minor of the current major and the newest minor of the major before it; two majors back gets nothing,
and its users upgrade. Before `1.0.0` only the newest release gets fixes: under `0.x` every minor may break, so there
is no earlier major. Once stable, this matches the rule that protocol peers one major apart still talk.

## Breaking changes

A breaking change is one an installation of the previous release must act on: something removed that it relies on,
data a migration cannot carry, a protocol's major or a stored format's number moved. It ships only in a version that
may break, and only with the release notes saying what to do.

- **A breaking commit is marked**, in the [Conventional Commits](https://www.conventionalcommits.org) form:
  `type(area)!: what changed`, with a footer `BREAKING CHANGE: <what an installation must do>`
  ([CONTRIBUTING.md](../../CONTRIBUTING.md)).
- **Release's first stage finds every break** since the previous release, the newest version tag in the commit's
  history below the one being released (`scripts/release/breaks.mjs`): each commit marked breaking, and each break it
  finds by comparing that tag with the commit — a protocol's major moved in `core/snapshot/`; a stored format's
  number moved ([Stored data](#stored-data); the list is `FORMATS` in `scripts/release/breaks/found.mjs`); a new
  migration that drops a table or a column, changes a column's type, or makes one required with no default or backfill
  (`scripts/migration-check/narrowing.mjs`); an entry gone from a surface snapshot (below).
- **It refuses** a break it found that no marked commit explains (one of the commits since the tag that changed the
  break's file is marked), a marked commit with no footer, and any break in a version that may not carry one: a version
  on the previous release's line — the same `0.minor`, or from `1.0.0` the same major — that is not an alpha. So a
  patch never breaks, from `1.0.0` a minor never breaks, and a release never breaks what its own release candidate
  or, as `v0.1.0` after `0.1.0-alpha.6`, its last alpha installed.
- **Otherwise the release notes open with *Breaking changes, and what to do***, one line per marked commit with its
  footer's words and the breaks it explains; Publish release makes the same scan at the tag and puts it before the
  notes GitHub writes.

### The release's surface snapshots

What an installation relies on beyond the protocols has a committed snapshot each, a sorted list of entries the break
scan compares with the previous release's. An entry added is no break; an entry gone is one.

| Snapshot | What it holds | Its test |
|---|---|---|
| `core/snapshot/exports.json` | Every name each of `@agenthix/core`'s entry points exports | `core/src/__tests__/exportsSnapshot.test.ts` |
| `host/snapshot/cli.json` | The `agenthix` commands, the words they take and their options, from the help rows (Agenthix Cloud's, behind its flag, are not listed) | `host/src/__tests__/surfaceSnapshot.test.ts` |
| `host/snapshot/settings.json` | The start-up settings the host service reads from its own environment: `host.env` and its `docker run` | the same |
| `host/snapshot/names.json` | The names an installation creates from its namespace: projects, containers, volumes, networks, labels and databases | the same |

Each test fails when the code differs from its snapshot. To change one deliberately, change the code, run
`npm run snapshot:update` in `core/` or `host/`, and commit the code and the snapshot together; a removal is a commit
marked breaking.

## An image's content key

The platform publishes eight **image parts**: `hq-server`, `hq-web`, `relay`, `site-server`, `agent`, `executor` (what a workflow's steps run in, [workflows.md](workflows.md)), `host` and `console`. Each
is built once per content and reused until its code changes, so a patch to one part rebuilds that part alone.

- **`scripts/images/parts.json`** is the one list of the parts. Per part it holds the Dockerfile, the build target and
  the repository paths the image reads (its inputs), beside the **rebuild epoch**, a whole number. The release
  build, `scripts/images/start-test-all.sh` and `scripts/install-test/run.sh` all read it.
- **The content key** is a SHA-256 over the Dockerfile's path and target, the Git object ID of `.dockerignore`, of the
  Dockerfile and of each input path at the commit (a Git object ID changes exactly when a file under it does), the
  Dockerfile's `FROM` references, and the rebuild epoch. `node scripts/images/keys.mjs [<commit>]` prints the eight
  keys. It reads Git only. The same key is the same image.
- **A test holds the inputs to the Dockerfiles:** `scripts/__tests__/image-parts.test.mjs` parses every `COPY` (not
  `COPY --from`) and fails when a source path is not under one of its part's inputs. A key that missed an input
  would reuse a stale image.
- **Every `FROM` names a digest**, so a base image moves only on purpose: by the monthly dependency updates, which
  move each to the newest digest of its tag and are proved by the full regression before they reach `main`
  ([dependencies.md](dependencies.md#the-monthly-dependency-updates)). The keys of the parts built on
  a moved base change.
- **The rebuild epoch** is raised by one at every run of that step, even when nothing else moved, so the next release
  build rebuilds every image and takes the security fixes of system packages, such as the agent image's, into images
  whose code has not changed.
- **Built images are kept by key.** The release build pushes each image by digest, tags it `build-<key>-<arch>` and
  attests it; before building a part it reuses an image that tag names when the image is attested by the release
  build ([releases.md](releases.md)). A `build-…` tag is never offered as a
  version: the host service lists only release-version tags. On a dev machine the start test keeps its images as
  `imgtest/<part>:<tag>` with the key in a label, and builds only the parts whose key differs. The tag is `dev` in an
  ordinary clone, and the folder's name with a hash of its path in a git worktree, so one checkout's build never replaces the images another's
  tests run on (`scripts/images/tag.mjs`).

## The protocols

| # | Connection | Constant in `core/src/` | Stated in | Checked |
|---|---|---|---|---|
| 1 | hq ↔ an Execution Site, its control and content channels | `SITE_PROTOCOL_VERSION`, `protocol/connection.ts` | the header `X-Site-Protocol-Version` when the site dials either channel; the `version` field of every frame | hq, on the upgrade (`hq/src/sites/siteUpgrade.ts`) and on every frame (`hq/src/sites/channel/siteChannelServer.ts`); the site reads hq's version from a 426 (`site/src/server/hq/hqAnswers.ts`) |
| 2 | the Fleet Console and a host service ↔ hq's console and host links; a host service ↔ Agenthix Cloud's host link | `HOST_PROTOCOL_VERSION`, `host/relay.ts` | the header `X-Host-Protocol-Version` when a link is dialled; the `version` field of every frame | hq, on the upgrade (`hq/src/fleet/relay/upgrade.ts`) and on every frame (`hq/src/fleet/relay/frames.ts`); the host service on every frame (`host/src/link/frames.ts`); the Fleet Console reads hq's version from a 426 (`console/src/hq/wsLink.ts`) |
| 3 | the mobile app, and any later app, ↔ hq | `CLIENT_PROTOCOL_VERSION`, `client/protocol.ts` | the header `X-Client-Protocol-Version` on every request; `clientProtocolVersion` in the socket.io handshake's `auth` | hq, on every HTTP request and socket handshake (`hq/src/server/clientProtocol.ts`); hq states its own before sign-in, so the app can apply the rule from its side |
| 4 | hq ↔ Agenthix Cloud | `CLOUD_PROTOCOL_VERSION`, `cloud/version.ts` | the header `X-Cloud-Protocol-Version` on every call, in both directions | Cloud, on every call (`checkHqCloudProtocol`); hq, on every answer (`checkCloudAnswerProtocol`, in `hq/src/cloud/cloudClient.ts`) |
| 5 | an Execution Site ↔ its relay, on the site line; a relay ↔ hq, on the hq link | `RELAY_PROTOCOL_VERSION`, `relay/protocol.ts` | the header `X-Relay-Protocol-Version` when a site dials its relay's line and when a relay dials hq; the `version` field of every hq link frame. On the line a site states its site protocol as well, since the streams it serves there are site protocol methods | the relay, on a site's line; hq, on a relay's link |

`1.0` is the baseline every later version counts from, and every protocol is at it: the site, host, client, Cloud and relay protocols were each restarted at `1.0` before `v0.1.0`, the first release whose data is kept, with nothing deprecated and every piece only older peers needed removed, as [ADR-0136](../adr/adr-0136-every-connection-restarts-at-1-0-and-peers-one-major-apart-still-talk.md) did at `v0.1.0-alpha.1`. No alpha peer is supported against it: every alpha installation is installed again. The client protocol has since moved to `1.1` for adaptive voice listening (the events `listen`, `listened`, `line` and `linePlayed`, and `turnHeld` and the `trailedOff` flag on `continue` marked deprecated), and to `1.2` for the optional `style` on `listened` ([voice-listening.md](voice-listening.md)). It moved to `1.3` for the rest of adaptive voice (the listening style on `listen` and `listened`, the hum library's page events, and the person's settings `voiceHums` and `voiceExpressiveTone`); to `1.4` for files added to a conversation, kept by id (`attachments` on a person's message, the upload path, `getConversationAttachments` and `getAttachmentLink`; `shared` on a message and `shareConversationFile` marked deprecated); and to `1.5` for comments (`comments` and `replyTo` on a message and on sending one, and the event `conversation:comment`). It then moved to `1.6`, for shared conversations: the six membership operations and `getConversationParts`, the *To:* part a message is sent to, `before` to page back from a message by its id, and the channel a message, a running turn and an operation are in. Nothing changed shape for a `1.5` app; every message number a client is given is the time it was written, so no gap counts what its viewer cannot see. The conversation-places operations (`getConversationPlaces`, `addConversationPlace`, `removeConversationPlace`) and the lead's `suggest_place` are deprecated since 0.2, to stop working in 2.0: places are asked for rather than added, adding and removing answer 409, the list names nothing addable, and the tool is offered to no turn and refused if called. It moved to `1.7` for a conversation's header and home: `getConversationHeader`, `getHomeChoices` and `changeConversationHome`, the last person's `deleteIfLast` and a change's `deleted`, the add dialog's `offerHomeChange`, starting a conversation with `people` and `peopleOnly`, and each agent's `projects` in the agent picker; every change is additive. It moved to `1.8` for a person's Private channel: the memory note on a NOTICE (`memoryNote`) and `answerMemoryNote`, its *Use it here* and *Not now*; every change is additive. It moved to `1.9` for what hq writes in a shared conversation and for Share: `getSharePreview` and `shareConversationMessage`, and the `sharedFrom` label on a shared message; sharing an artefact, `getArtefactSharePreview` and `shareConversationArtefact`, and `sharedArtefact` on a shared message, the snapshot it carries; the way-in card on a NOTICE (`wayIn`) with `getWayInFacts`, `answerWayIn` and `answerAgentJoinRequest`; the one-time notice in a project conversation's tray, `getFilesNotice` and `dismissFilesNotice`; a project's conversations (`getProjectConversations`), the defaults for a new conversation (`getStartDefaults`) and the places *Copy to…* offers (`getCopyPlaces`); and `runAct` on a NOTICE, for a stop, a steer, an approval or a denial of a run by someone named by id, and with it `what` the request asked, where every reader of the line may read the request, and a steer's `messageId`; `steerTaskRun` and `getTaskSteer`, a person's message into a task's run that is going, from the task page; the lines hq writes when a conversation's people change (`membership` on a NOTICE) and the newcomer's line in their own Private channel (`newcomer`), both by id; `named` on a conversation's view, for everyone those lines and the work bar name; `mayStop` and `forPersonId` on a work bar row; `agentsAnswerOnlyWhenMentioned` on the header; `getOrgPeopleToChoose`, the organisation's people for any member to choose from; and comments in channels: `getCommentSendWhere`, which says where a message carrying comments, or a reply in a comment's thread, would go, and `comments` on starting a conversation; the event `conversations:partsChanged` to a person's own sockets, with the ids of the conversations whose parts may have changed for them when their access to a place, a project or a conversation ends or is granted; `answeredInProject` on the line in place of an answer in a project, for a viewer who can access that project; the `agents` that read each place's part on `getConversationParts`; the `actor` a notification is about; and an agent's asks on its task, `getAgentAskCards`, with each card's `failure`: why the ask was not answered, one of a fixed set of reasons (`AGENT_ASK_FAILURES`), for the run's person alone; `agentConversation` on an agent conversation's view, with the `agents` that wrote in it so each answer is named by the agent that gave it, and `runId` on each of its messages, the run that wrote it (*run ›*); the event `agentAskChanged` to a task's room, with the ids of the task and of the ask that changed; `yours` on `getTaskSteer`, the viewer's own last steer of the run going; and `artefacts` on a RESULT card, the artefacts its work published (`ResultArtefact`: id, title, kind, and whether its card first appeared then); every change is additive. It moved to `1.10` for spaces: `SPACE`, a project open to its space, added to a project's access level, and a project's optional `spaceId`, `startsOn`, `finishesOn` and `closedAt`; `SPACE`, a pinned team space, added to a pin's kind, and no such pin sent to a client on an earlier version (`getPins`); a client on an earlier version must read `SPACE` as private, never open, and `core/src/client/spaces.ts` holds that rule for each side (`readProjectAccessLevel` for a client, `accessLevelForClient` for what is sent to a client that stated an earlier version); every change is additive. It moved to `1.11` for the places' list panels: `TASK`, `ARTEFACT`, `WORKSPACE`, `ROUTINE` and `WORKROOM` added to a pin's kind, and no pin of a kind a client's version does not carry sent to it (`clientKnowsPinKind`, `getPins`); the operations `recordOpen`, `getPanelList` and `findInPlace`, whose items each carry where they live (`livesIn`); every change is additive. It moved to `1.12` for planning across projects: a task's `parent` and `milestone`, the role `PLANNER`, the type kind `INITIATIVE`, and on a comment `open`, `editedAt`, `resolvedAt`, `resolvedById` and `mentions`; and then to **`2.0`**, its first major: a task's `epicId` is gone, for `parent` (a name and a date, with an id and a key only where the reader can open it), its `milestone` is read the same way with whether it is released and never the day, a board's filter names `parentId` in its place, and a task's `runState` and `executionState` are null to a reader who doesn't see the project's work, and `addTaskComment` no longer takes `savedFromConversation`, which only comments saved before it still carry. Nothing is kept for `1.x`: an app on it is refused and told to update. It moved to `2.1` for the product tree: a task's `productIds` and `productIds` on creating one, and a project's `productIds` and `products`, with a project's `productId` marked deprecated (it is the first of them); every change is additive. It moved to `2.2` for operational work: the optional `operational` of a task's fields. It moved to `2.3` for connected agents: a task's `connectedAgent`, the one outside Agenthix that does it, with what it last reported of its work; the change is additive. It moved to `2.4` for a site of several machines: `disk` among the reasons a run waits, and a project's `executionSite.filesAway`, set while its files can't be reached, with the machine for fleet admins alone; every change is additive. The site protocol has moved to `1.1` for the 0.2 storage layout: the `artefact` file space and `location.listArtefacts` marked deprecated, since that layout has no `artefacts/` folder ([storage-and-placement.md](storage-and-placement.md#on-the-sites-disk)). It moved to `1.2` for files added to a conversation and kept artefacts: one checked write of a file into a place's folder, and collecting and placing an artefact's files; to `1.3` for comments: `file.quotePart`, which reads a part's text from a place's file with the file's fingerprint; and to `1.4` for `file.cutPicture`, a bounded picture of the part of an image a comment is on, and for the `answer` session type with the capability's `answering` claim, an answering run in an agent conversation that changes nothing (hq dispatches one only to a site that speaks `1.4` or later), and for `run.steer`, a person's message into a task's run going on the Claude harness, answered with whether it was delivered; and to `1.5` for operational work: the optional `operational` argument of `create_task`, `update_task` and `list_tasks`, which a site that speaks `1.4` doesn't offer its agents; to `1.6` for what a person wrote for agents about working with them: `person.about` in a run's context, which an older site leaves out, and the tools with which a run asks people (`ask_question`, `read_answers`) and keeps its project's artefacts and status update (`list_artefacts`, `read_artefact`, `publish_artefact`, `start_artefact_upload`, `read_status`, `write_status`), which a run on an older site does not have; and to `1.7` for a site of several machines: `disk` among the reasons a run waits, `machinesAway` in the health report, and a refusal marked as *this project's files can't be reached* (`core/src/protocol/filesUnreached.ts`). But for those and what `1.7` adds, each is an added method, and hq refuses to call one on a site that speaks an older version, before anything is sent. The relay protocol has moved to `1.1` for conversations' files: the `conversation` file space, its ticket's claims (the conversation, the item, one file or the item's folder, and the key for what it names, sealed for hq's relay alone), and a path after a folder ticket (`/t/<ticket>/<path>`); nothing was removed, and the site protocol did not move ([files-and-relays.md](files-and-relays.md)).

A protocol is named after the party hq or the host service talks to, so each constant is `<PARTY>_PROTOCOL_VERSION` and each header
`X-<Party>-Protocol-Version`; no name carries the product's. hq's one web server receives both the host protocol and
the client protocol, which is why they never share a header.

**Who is calling** goes in the standard `User-Agent` header, as `<party>/<release>`: `mobile/1.2.0` from the mobile
app, `hq/0.1.0-alpha.1` from hq to Cloud. It is logged, and decides nothing: anyone can write it.

**When a peer states no version**, each connection does what its peers need:

| Connection | No version stated |
|---|---|
| Site | Refused, as a version that cannot be read |
| Host | Accepted on the upgrade; every frame still carries its own `version`, and a frame the rule refuses is dropped |
| Client | Accepted: a browser, hq's own pages, or an app from before the client protocol |
| Cloud | Cloud refuses a call from hq without one; hq reads an answer without one as `1.0` |
| Relay | Refused, on the site line and on the hq link, as a version that cannot be read |

## The rule every connection follows

A protocol version is `major.minor`.

- **A minor version adds**: a new message, method, operation, event or optional field. Each side ignores what it does
  not know, so a minor version never breaks anyone.
- **A major version breaks**: something removed, renamed or given a new meaning, or a new required field.

**Two sides talk while they are on the same major**, each using only what the lower of the two minors has. On different
majors they are **refused**, with a message naming both versions and the side that must upgrade: the one behind.

**Once stable**, two sides talk while their majors are at most one apart, and the newer side speaks the older side's major:

| The peer is | The connection |
|---|---|
| On the same major | Works. Each side uses only what the lower of the two minors has |
| One major behind | Works. The newer side speaks the older major, through code kept for it |
| Two or more majors behind | **Refused**, with a message naming both versions and the side that must upgrade |
| Ahead | The peer decides, by the same rule from its side |

Every connection asks this of one function, `checkProtocolCompatibility` in `core/src/protocol/compatibility.ts`,
and never compares versions itself. It answers `ok` with what
this side may speak, or a refusal: `too_far_apart`, on another major (with the side to upgrade), `absent` or `malformed`.
`protocolRefusalMessage` and `peerRefusalMessage` turn a refusal into the words a person reads.

Once stable, the code for a previous major is written at a connection's next major change, kept apart from the current
code, with a test that runs it.

### How a refusal looks

**Site and host protocols.** The upgrade is answered `426 Upgrade Required`, with the listening side's own version
in the protocol's header. The dialling side applies the same rule to that version and says which side must upgrade,
rather than reporting a connection it cannot explain. hq also records a refused site as needing an upgrade.

**Client protocol, over HTTP.** `426`, with hq's version in `X-Client-Protocol-Version`, and this body
(`ClientProtocolRefusal`):

```json
{
  "error": "This app speaks protocol 1.12 and HQ speaks 2.0, too far apart to work together: upgrade this app.",
  "reason": "too_far_apart",
  "hqVersion": "2.0",
  "clientVersion": "1.12",
  "upgrade": "client"
}
```

`reason` is `too_far_apart` or `malformed` (a version that is not `major.minor`, which always asks the app to
update); `upgrade` is `hq` or `client`.

**Client protocol, on the socket.** The handshake fails, and socket.io's `connect_error` receives an error whose
`message` is `client_protocol_refused` and whose `data` is the same `ClientProtocolRefusal` (`ClientSocketRefusal`).

**Before sign-in**, hq states its release and its client protocol version in `GET /api/org/public-identity`
(`HqVersions`: `release`, `clientProtocolVersion`), which the mobile app already reads at its address step. An app
ahead of hq reads it and applies the rule from its side.

**Cloud protocol.** Cloud answers a call it refuses with `426`, its own version in `X-Cloud-Protocol-Version`, and
`{ "error": "unsupported_protocol_version" }` (`CloudProtocolRefusal`). A `426`, or an answer on another
major, stops hq calling Cloud: hq records why, naming the side that must upgrade, and asks nothing more of Cloud
until that can have changed.

## The lifecycle of a piece of a protocol

**Once stable.** Until then something may leave at a new major without having been deprecated, and is then gone at once.
What is already marked stays in the code until it is taken out, at the version its mark names at the latest.

| Stage | Example: deprecated in 1.4 | What it means | In the code |
|---|---|---|---|
| **Current** | 1.0–1.3 | Part of the current major | Normal |
| **Deprecated** | 1.4 to the last 1.x | Still works for everyone, but scheduled to leave | Marked `@deprecated` (below). Editors strike it through wherever it is used |
| **Previous major** | 2.x | Gone from the current major; still spoken to peers on 1.x | Moved into the connection's code for the previous major, apart from the current code |
| **Retired** | 3.0 on | Two majors back: **stops working** | Deleted. A peer still on 1.x is refused |

So a deprecated thing keeps working for the rest of its own major, and through the whole of the next one for peers
still on it. It fails at the second major after the one it was deprecated in. **Nothing is removed from the current
major unless it was deprecated for at least one minor first**, so a peer has had a release in which to stop using
it.

### The deprecation mark

Every mark says three things: the version it was deprecated in, the version from which it **stops working** (two
majors on, `.0`), and what to use instead. Exactly this form, so the snapshot test can read it:

```ts
/** @deprecated since 1.4; stops working in 3.0. Use `runPage` instead. */
```

Where nothing replaces it: `/** @deprecated since 1.4; stops working in 3.0. Nothing replaces it. */`

The "since" version is the version the mark ships in: deprecating something is itself a change, so the minor moves
with it.

### Writing rules, so most changes are minor

- A new field is optional, or has a default the older side would assume.
- An unknown field, value or message is ignored, never refused, so a closed set of values always has a way to say
  "something this side does not know".
- A field is never given a new meaning, and, once stable, never renamed: a new one is added and the old one deprecated.
- A value is never sent to a peer that has not stated a minor version that understands it. Gate on the version
  `checkProtocolCompatibility` says this side may speak, never on this side's own.

## The shape snapshot

`core/snapshot/` holds one committed file per connection, `site.json`, `host.json`, `client.json`, `cloud.json` and `relay.json`:
every type the connection declares in core, with its fields, their types, whether each is optional, and its
deprecation marks, and the version the shapes were recorded at. Which declarations make up each connection is
`core/src/__tests__/protocolSnapshot/connections.ts`: the site's, host's, Cloud's and relay's are what their entry module
exports, the site's method maps included; the client's is the mobile app's own list, `core/src/client/mobileApp.ts`
(each HTTP route, operation, socket room and event the mobile app relies on), with the version handshake beside it.

`core/src/__tests__/protocolSnapshot.test.ts` compares what the code declares with the committed file, and fails
when the version does not match what changed:

| The difference | The test requires |
|---|---|
| Only additions of optional things: a new type, field, message or value of a closed set | The minor moved, unless the committed version is after the last release's |
| A removal, a changed type, a renamed field, or a new required field | The major moved |
| A type renamed with its shape unchanged | Nothing: a type's name never crosses the connection |
| A removal of something that carried no mark in the committed snapshot | Once stable, refused: deprecate it first |
| A new or changed deprecation mark | The mark is in the form above, names the version it ships in, and stops working two majors on |
| The major passes a deprecated thing's "since" major | Once stable, it has left the current major's code, kept only for peers one major behind |
| The major reaches a deprecated thing's "stops working" version | It is gone, and its peers are refused |

A version after the last release's has reached no peer yet, so it takes more additions without the minor moving
again (a break still moves the major): the test reads each connection's highest version at any release tag (`v*`) from `v0.1.0` on that the checkout has, and when it cannot (a
checkout without its tags), requires a move for every difference as before.

The snapshot holds only what core declares, so every message a connection carries is declared there: the site's
channel methods each with their parameters and result, every operation the mobile app uses with an argument and
result built field by field rather than a database row, and no field left `unknown` except one that carries
arbitrary JSON by design, typed as JSON. A test fails while a mobile app operation's shape is undeclared.

### Changing a connection's shape

1. Change the declaration in `core/src/`, following the writing rules above.
2. Run core's tests (`npm test` in `core/`). The snapshot test says what changed and what the version must become.
3. Move the protocol's constant to that version: the minor for an addition, the major for a break. A version not yet
   released is not moved again for another addition.
4. Run `npm run snapshot:update` in `core/`. It records the new shape, and refuses while a rule is still broken.
5. Commit the declaration, the version and the snapshot together.

The cross-app suite (`tests/cross-app/`) runs hq and a site against each other, and hq's stand-in for Cloud
(`hq/src/cloud/__tests__/cloudStandIn.ts`) checks the Cloud protocol's version on every call. The committed snapshot
is also what a part built outside this repository, such as the mobile app, can test itself against.

### Restarting at 1.0

Once only, before a first release, the lead restarts every protocol at `1.0` (as for `v0.1.0`): the deprecated pieces
are removed with the code on both sides that used them, each constant is set to `1.0`, and
`PROTOCOL_SNAPSHOT_RESET=1 npm run snapshot:update` in `core/` records every connection's shapes as a new baseline,
without comparing them with the committed snapshot, which would refuse the removals and a version going down. It
refuses while any connection's version is not `1.0` or any of its shapes still carries a deprecation mark. It is
never a step of an ordinary change: from then on every difference is judged by the table above.

## Stored data

What one release writes, a later one reads: the databases, sealed backups, agent packages and the files kept in hq's
conversation store.

- **The databases.** Each app's migrations start from one initial migration (`hq/migrations/`,
  `site/migrations/`), made before `v0.1.0` from the reviewed schema; installations from before it are installed
  again, not upgraded. From it on, every schema change is a new migration that carries an installation's data
  forward, and the migration check (`scripts/migration-check/`) proves no row is lost and refuses a migration that
  drops or narrows a column unless its commit is marked breaking. That is a rule for the build,
  not a guarantee to users: an upgrade that cannot carry data forward is a breaking change, and the changelog says so
  before it ships, with what to do. The `database-migrations` skill (`.agents/skills/`) has the commands.
- **Formats carry a whole number, starting at 1**: the agent package's contents (`PACKAGE_FORMAT_VERSION`,
  `core/src/protocol/packages.ts`), a Library asset's manifest (`ASSET_MANIFEST_FORMAT`, now 2,
  `core/src/assets/manifest.ts`, which the signed statement also names; a package in the earlier format is refused),
  a sealed backup's header (`format`, `host/src/backups/seal.ts`), a conversation's sealed file in hq's conversation
  store (`SEALED_FORMAT`, `core/src/files/sealed/format.ts`, in each file's head; [storage-and-placement.md](storage-and-placement.md))
  and the host service's envelopes (`HOST_ENVELOPE_VERSION`, `core/src/host/envelope.ts`). Today each reader accepts exactly its own number and
  refuses any other. One more number counts content rather than a format: the voice settings (`hq/src/conversations/voiceClient/settings.ts`), whose number a voice event log records;
  a log recorded under another number is shown with it, and nothing from it is applied.
- **A later version reads what an earlier one wrote.** When a format changes in a way an older reader could not read,
  its number moves, and the newer reader reads one number back, as a protocol is spoken one major back.
- **A backup records the release it was taken from**, and a restore refuses one taken by a newer release than it
  runs.

## Names on a machine

Every container, volume, network and database an install creates is named `<namespace>-<part>[-<what>]` from the
namespace the host service records at its first start (`agenthix` for a new install), and labels are
`<namespace>.<key>`. The namespace is recorded once, when the host service first starts, and never changes for that install, so renaming the
product would leave an existing install's names as they are. Each part that lives a life of its own is its own
group in Docker, so acting on one never removes another. The full list of names, the groups, and the address ranges
an install's networks take (`10.214.0.0/16` for its own, `10.213.0.0/16` for the agents') are in
[installing.md](installing.md).

No product name goes into anything stored or exchanged: headers, fields, the `User-Agent` parties, the variables one
part passes another, and the settings a person writes in `host.env` use neutral words (site, host, client, Cloud,
hq). Where the product's name appears on a machine, it comes from the recorded namespace.

## Where the rule is enforced

| Where | What it holds |
|---|---|
| [ADR-0136](../adr/adr-0136-every-connection-restarts-at-1-0-and-peers-one-major-apart-still-talk.md) | The decision, and the options it was chosen over |
| This document | The rule as it stands, and how to move a version. Edited as the rule changes |
| `core/src/protocol/compatibility.ts` | The one compatibility function every connection asks |
| `core/snapshot/` and its test | Version moves, deprecation marks, and removals at the right major |
| `scripts/release/breaks.mjs`, the surface snapshots and their tests | Every break since the previous release marked, a patch carrying none, and the release notes saying what to do |
| `scripts/migration-check/` | No row lost by an upgrade, and no column dropped or narrowed by a migration not marked breaking |
| `scripts/images/parts.json` and `scripts/__tests__/image-parts.test.mjs` | The image parts and their inputs, held to what each Dockerfile copies, so a content key cannot miss an input |
| `.github/workflows/publish-images.yml`, `scripts/release/verify-candidate.mjs` | The tag's checks: its form, *Checks* and the release build passed for the commit, each image's attestation and recomputed content key, the index annotation, the signature as a host service checks it |
| [ADR-0146](../adr/adr-0146-a-release-is-a-proven-build-given-a-name.md), [ADR-0194](../adr/adr-0194-every-release-is-prepared-and-cut-on-its-own-release-branch.md) and the `releasing` skill | How a release is made: a tag on a proven commit of its release branch, the version given at publish |
