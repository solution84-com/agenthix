---
created: 2026-11-25
description: How the visual companion and collaboration are built, phase by phase, from the unit's spec.
---

# Implementation Plan · The visual companion and collaboration

**Status:** Approved by the owner on 25 Nov 2026. The work starts on what is settled. The high-fidelity screens are
still with the owner: each set is reviewed before the phase that builds it (conversation work before phase 5,
collaboration before phases 7 and 8). Polish found there is added to the scope as it comes, in
the spec first, then here as a deviation. If a review changes the design substantially, the affected work pauses until
the spec is corrected.

## Goal

Build the unit's [spec](spec.md): artefacts and attachments as a conversation's own records, comments on any file,
shared conversations with channels and agent conversations, over the 0.2 storage layout.

**In scope:**
- everything in the spec and its feature files;
- the decision records the spec lists;
- the architecture, concepts, user guide and QA stories the work changes.

**Out of scope**, each for the reason the spec gives:
- guests from outside a project (later);
- Service Requests between projects with no shared person (a later Collaboration feature);
- an S3-compatible store, until hq's storage must grow.

## Approach

**One unit, in the spec's build order.** The spec's order is a chain of real dependencies:
- every later feature writes into the 0.2 folder layout;
- channels, comments and agent conversations all hang off the source place every record carries.

A third module, isolated machines for agents, was designed in this unit and deferred; its design is kept outside this
repository.

Each phase that adds a dependency checks it against [dependencies](../../architecture/dependencies.md) and pins its
version.

**Storage lands with 0.2, never behind a flag, and nothing is moved.** Files on a site can be in only one shape. There
are no outside users yet, so 0.2 is declared a breaking change for stored files: an installation from 0.1 is installed
again, and no code moves a folder (the owner, 25 Nov). The databases still carry their rows forward by migration, as
the project's rule requires. The maintainers' own installations are handled outside this repository. Nothing ships behind a flag: work is built to
be released (Deviations).

**How the work is carried out.**
- **Records first.** Phase 1 is the lead's: the decision records and the shared contracts (the new record columns),
  committed with the owner's approval before any lane starts, so lanes
  build against something fixed.
- **Lanes.** Phases 3–10 run as lanes: one purpose, one agent, one branch and worktree each. Lanes
  that may share a file run in sequence; the rest run in parallel. The phases run in order, several lanes within each.
- **Each lane:** lands squashed on the unit's branch, the lead merging. It runs only its own tests and the typecheck
  of the modules it touched. The lead runs the suites lanes may not: integration, cross-app, images.
- **Review on every build:** an independent designer reviews each screen lane against the high-fidelity screens. A
  usability reviewer checks failures are said where the rules say.
- **The owner walks each feature** as its phase ends, on a development install. Findings are fixed
  before the next phase builds on them.
- **Modules A and B are accepted one at a time** (the owner, 28 Nov). Module A is walked on a test installation of the
  final images; its findings are fixed in small lanes; the owner walks the fixes again and module A is accepted. Only
  then is module B walked, fixed and accepted the same way. Two gaps the walk of A found, files at a network address
  (5.18) and how the lead reads attachments (5.19), were planned for this unit and moved out of it at the close, each
  as work of its own. Then A and B land on `main`.
- **At the close:** the full regression; the screenshot walkthrough on the final images; QA stories written and tests
  tagged; then one merge to `main`, only with the owner's say. Nothing is pushed without the owner's say.

## Decision records

| | Records |
|---|---|
| **Depends on** | ADR-0042, ADR-0044 and ADR-0063 (in part), ADR-0060, ADR-0074, ADR-0079, ADR-0082, ADR-0095, ADR-0100, ADR-0101, ADR-0102, ADR-0139, ADR-0155, ADR-0168, ADR-0169, ADR-0175 (as a principle), ADR-0188. All Accepted |
| **Implements** | The new records in [the spec's list](spec.md#decisions), drafted on this branch as Accepted in phase 1, and the amendments to ADR-0041, ADR-0077, ADR-0096, ADR-0127, ADR-0153 and ADR-0173 |
| **Revisits** | ADR-0152 (superseded by record 9) |

## Key decisions

| Decision | Why |
|---|---|
| Storage and record columns ship with 0.2, not behind flags | Files on a site are in one shape or the other. A flag can't hold two folder layouts |
| No file moves: 0.2 is a declared breaking change for stored files | No outside users yet. Move code would be built and tested only for the maintainers' own installations, and deleted a release later |
| *Against:* moving today's files in the code | It would need a step-by-step plan the owner approves, a migration test and an upgrade test, plus readers for every old path, for data that is the maintainers' own |
| *Against:* an execution plan for any phase | Lanes from the spec and short briefs do as well, faster. The spec's feature files are the acceptance |
| Channels, membership and memory are one phase (7), apart from agent conversations (8) | Agent conversations reuse channels, the held-answer approval and the Private channel, so they can only be built on them |

## Work breakdown

The seams:
- 1, the records and contracts every lane builds against;
- 3–4, storage and the record columns, which everything later writes into;
- 5–8, one feature group each, in the spec's order;
- 10, the documents and QA stories for what was built.

### Shared work

The records and contracts every module builds against.

#### Phase 1 — Decision records and contracts
**Delivers:** the unit's records committed on its branch; the protocol messages and record columns lanes build
against.
**Starts when:** the owner has approved the spec and this plan.
**Execution plan:** none — by hand (the lead writes records and contracts).

- [x] 1.1 Draft the new decision records as Accepted. Done: adr-0199 to adr-0212, and adr-0218
- [x] 1.2 Write the amendments to the amended records, and mark ADR-0152 superseded. Done: sections marked or annotated in each
- [x] 1.4 Define the source-place and channel columns, and the conversation membership, artefact, attachment and comment record shapes. Done: the member and channel rows and the two columns written as field tables in `spec/collaboration-records.md`; the artefact, attachment and comment records already had theirs. Nothing in `core`, since no other program reads these rows (see Deviations)
- [x] 1.5 Add the feature flags at their first stage: artefacts, attachments, comments, shared conversations, agent conversations. Done: five flags at experimental with their words

### Module A · What agents make and people mark up

The 0.2 storage layout, the source place on every record, artefacts, attachments and comments. It needs nothing from B.

#### Phase 3 — The 0.2 storage layout
**Delivers:** `container/` as a place's one read-write mount, with `knowledge/` and `code/` protected beside it, on a
fresh 0.2 installation.
**Starts when:** 1.4 and 1.5 are committed.
**Execution plan:** none — lanes.

- [x] 3.1 The new folder layout and the one mount, in the site and the runner. Done: `paths.ts` is the one place that knows the layout; every bind and walk starts from `container/`
- [x] 3.2 The checked copy-in rule for writes from agent-writable folders (storage section 10). Done: `readCopyIn` and `writeCopyIn` on the site with the caps in `core`; no caller of today's needed moving
- [x] 3.3 Today's `artefacts/` folder gone from the layout and the code; shared uploads and task attachments stay until their replacements land (5.5, 5.8). Done: the folder, its tool and its queries removed; the `artefact` file space deprecated and answering not found (site protocol 1.1)
- [x] 3.4 The breaking change for stored files declared: the commit marked, the release notes saying to install fresh. Done: the commit and its merge carry the footer; the release-notes text is in `CHANGELOG.md`

#### Phase 4 — Source place on every record
**Delivers:** every content record carries its source place and channel; in a conversation of one person it is
written as the home, or none.
**Starts when:** 3.1 has landed.
**Execution plan:** none — lanes.

- [x] 4.1 The `ConversationChannel` table and the source-place and channel columns on messages, runs, summaries and files, added by migration ([the records](spec/collaboration-records.md)). Done: the table and the two columns on messages, operations and summary segments, with the migration and its backfill
- [x] 4.2 hq writes them on every new record. Done: every write goes through one place that sets them, from the home or the operation's admitted place
- [x] 4.3 Summaries kept per source place. Part done: each segment is labelled with the places it folds; one segment per place and part moves to 7.5; a channel's segments are its own (7.44)
- [x] 4.4 hq's conversation store: a conversation's files on hq's disk beside its records, served by hq's relay, removed with it in one step (adr-0200). Done: one module in hq is its only writer and reader; removed with the conversation, and a daily job removes folders with no record
- [x] 4.5 Conversation files sealed at rest with hq's data key; a ticket carries the key for what it names; hq's relay given only the conversation store, read-only, with paths from ids. Done: a key per item wrapped by hq's data key, a key per file derived from it, names on disk hashed; a ticket's key readable only by hq's relay (relay protocol 1.1). The relay is given only the six folders it serves, each read-only, proved by a probe inside an installed relay; hq needs Docker Engine 26.0 or later, and the host service refuses an older one
- [x] 4.6 A reply's source places computed by hq from its context; each part numbered on its own, with no conversation-wide number sent to a client. Done: a reply's label is what hq put in its context and what its tools read; each part has its own counter
- [x] 4.7 Deleting a place, or erasing a person's own space, deletes every conversation record and file sourced from it. Done for records; a function removes items' folders for phase 5's records to call

#### Phase 5 — Artefacts and attachments
**Delivers:** artefacts and attachments as the spec describes.
**Starts when:** phase 4 has landed.
**Execution plan:** none — lanes.

- [x] 5.1 The artefact record, the working copy and `artefact_show` publishing by content hash. Done: each publish is a whole new set under a content id, pointed at by one row update, so a viewer never sees a mixture; unchanged files are not sent again
- [x] 5.2 The artefact card in the conversation; the artefact's full-screen view with its own address, refreshed live. Done: the card under the reply that made it; the view is a layer over the window with its own address (`?open=`), refreshed on publish. No browser run has passed for it yet
- [x] 5.3 Artefact pages sandboxed: no sending without a click, the links rule (record 4). Done: the page sits in a sandboxed frame inside the platform's wrapper, whose policy keeps it from navigating out; proved by a browser test in Chromium, Firefox and WebKit. WebRTC and connection hints are taken away by the platform's script and the relay, which is best effort (see Deviations)
- [x] 5.4 The diagram renderer for Mermaid files with its *Diagram · Source* switch, and `chooseFileKind`'s two new rules (`.mmd`/`.mermaid`, an `.html` entry). Done: drawn by a viewer on the files address, Mermaid in a frame of its own that can make no request, proved in three browsers; mind maps, architecture diagrams and maths are not drawn (the small build of the library)
- [x] 5.5 The attachment record; adding photos and files to a message; named by id in the turn. Done: streamed upload into hq's store, the record before its message, ids on the message, tickets only for a live record the reader may see; the screens in lane 5d
- [x] 5.6 `artefact_copy(id, to)` and `attachment_copy(id, to)`, with `to` required, into the agent's own place and only when that is the item's source place or the item has none. Done
- [x] 5.7 Copy to…, Share (whole, as a snapshot, every file named) and clearing. Part done: Copy to… for attachments and artefacts on the server, and for attachments on screen; an artefact's is lane 5c; Share is 7.22 Then done (lane 7t): Share for an artefact, every file into a snapshot of the main conversation, sharing again replacing it.
- [x] 5.8 Tasks: attachments and the `TaskAttachment` table dropped, the file manager uploads into any folder of a place the person may work in, a task's folder included. Done: the table dropped by a migration marked breaking; one checked write on the site (`location.uploadFile`); adding a file to a task is not behind the flag.; Upload in a workspace's files and a drop onto a folder of the tree (lane 6f)
- [x] 5.9 `attach_file` deprecated, as versioning says. Done: deprecated since 0.2, still working, writing into the task's folder
- [x] 5.10 The chat panel pinned to the artefact's conversation, opened from Chat. Done
- [x] 5.11 Your artefacts: every artefact the person may see, across places. Done
- [x] 5.12 The file viewer becomes the same full-screen view and bar for a file opened from elsewhere. Done (its flag later removed, 10.5)
- [x] 5.13 Publishing streams a working copy to hq's store; a project's Artefacts tool lists the artefacts of conversations homed there. Done: the query; its screen is lane 5c
- [x] 5.14 The lead finds what its background work can do: `find_tools` also searches the tools the work would have for this person in this place, under the run's own permissions, each marked background work only, and its answer tells the lead to start the work and name the tool; the lead asks for an artefact when a person asks for a page, a document, a diagram or a table of options, with a model check on the baseline (from the walk of A, 28 Nov) Done (lane W3): only hq's declared tools are searched (not the harness's own file tools); the code and app tools are left to their own rules; the instruction alone failed on the baseline, so start_work's description asks for an artefact too (lane W6, 5 of 5); run_task's is lane W7
- [x] 5.15 The user guide's artefact pages describe artefacts as built, since the agent reads them (from the walk of A) Done (lanes W3, W5): no page describes an `artefacts/` folder of a place; Copy to…'s folder described
- [x] 5.16 Copy to… and `artefact_copy` put every artefact in a folder of its own, named after its title, a second copy numbered (the owner, 28 Nov) Done (lane W2): the site makes the folder by one exclusive create, its name made safe from the title; the dialog and the tool name it
- [x] 5.17 A page that can't be drawn says why (no files address), never that the relay isn't answering; a background work's card says what the work made (from the walk of A) Done (lane W4): hq answers that a files address is needed and gives a Download ticket; a work that stated no result shows its last paragraph; the jump-to-latest button at the thread's edge (narrow widths to check at the walk)
- [ ] 5.18 Files at a network address: an installation reached at a bare network address serves its files from a second port of that address, so pages, PDFs and diagrams are drawn there and from other computers; a security check of the shared host first; the install test opens a page and a PDF at its network address (from the walk of A) **Moved out of this unit** (the owner, 29 Nov): planned on its own; meanwhile a page that can't be drawn says why (5.17)
- [ ] 5.19 How a conversation's lead reads what people attach: a design pass with the owner, then the build, with no file parser of our own; if it is not done before 0.2, sending attachments to the lead is held back by a flag so nobody expects them to be read (the owner, 28 Nov) **Moved out of this unit** (the owner, 29 Nov): planned on its own and built for 0.2, not held back by a flag
- [x] 5.20 A run's `attachment_copy` reaches hq (it had no schema at hq's door), and a test proves every tool a site forwards has hq's schema (found by lane W3) Done (lane W5): a shared list in core of the tools a site forwards from declarations, checked on both sides; no other gap found
- [x] 5.21 After its work made an artefact, the lead names the artefact, never a path in Files; a long name in the Files tree keeps its end (the owner's second walk of A) Done (lane X3): a result card carries the titles of the artefacts its work published, for readers who may see them

#### Phase 6 — Comments
**Delivers:** comments on any file or artefact a viewer draws, belonging to what they're on, seen by whoever sees it,
and reaching an agent only when a person sends one to a conversation.
**Starts when:** phase 5 has landed.
**Execution plan:** none — lanes.

- [x] 6.1 The comment record and its thread: open, resolved by a person only, and final; replies; each send to a conversation. Done on the server
- [x] 6.2 The part, per renderer: Markdown, text, code, JSON, table, image (with a picture), PDF, HTML page, diagram, and the Changes view (the pair of versions it compares). Part done: Markdown, text, code, JSON, table, image (an area) and HTML page. A diagram's box or arrow is done for flowcharts and sequence diagrams.; an area of a PDF's page (lane 6f). Then an image's picture for the turn (6.12). Left out, to confirm at the walk: text in a PDF (the viewer has no text layer). The Changes view is left out: nothing that draws it has a comment target
- [x] 6.3 Comments mode of the right panel: the list, Open (with "to review") and Resolved, ＋ Add, the thread with its reply box and Resolve, pins linked to rows, comments at one spot stacked as one pin with a count. Done: built and proved in a browser (Markdown, table, page), its end-to-end specs passing as shipped and with every flag on. Pins inside a page and the pin's card are 6.11
- [x] 6.4 Re-finding a comment's part when its file changes, moves or goes. Done: the site gives a file's fingerprint and quotes a part; a part is re-found, marked moved, or marked missing
- [x] 6.5 Send to chat on each comment and pin; a person's reply going to the conversation the comment was sent to; comment chips in the message box and in sent messages; a send names its conversation only to that conversation's readers. Part done: built and proved in a browser.; chips on a new conversation's first message, *Comments · n* in the Files tool, and a send into a place's channel, opened with the message and said before Send (lane 7m)
- [x] 6.6 The agent's tools: list the comments sent to its conversation, and reply in a comment's thread, moving it to where its part now is (the site quotes the moved part). Done: for a worker's run; a lead's turn has no such tools
- [x] 6.7 A part proposed from inside a page is marked on the Add form; nothing is posted without the person's Add. Done: proved in three browsers on the relay and in hq's own screens
- [x] 6.8 An agent's reply's words shown only to those who can read the part of the conversation it was written in and can access every place its turn read; "replied in a conversation" and the move for everyone else. Done, with today's one reader per conversation: `hq/src/comments/readers.ts` is the function phase 7 replaces with membership
- [x] 6.9 Clearing: resolved comments removed after 30 days, comments going with their file, and the copy a message keeps of each comment it carried. Done
- [x] 6.10 A person's reply from a thread fitted to the conversation again when sent, going to the place's channel when the part no longer qualifies Done (lane 7m): the message, its send and its reply always agree on the part; an artefact's or attachment's comment is never moved
- [x] 6.11 The screens of 6.3 left: pins drawn inside a page, and the pin's card on the page Done: a page's pins drawn by hq over its frame, the page saying only where its commented parts are; the pin's card on a wide screen, the thread in the sheet on a phone (lane 6f)
- [x] 6.12 A picture of an image's commented area for the turn: cut by the file's site through the checked read, bounded in size and time, never stored or logged; the turn says so when none is available (from 6.2) Done (lane 6g): the site cuts the picture (site protocol 1.4) after checking the file's size and its first bytes (PNG, JPEG, GIF, WebP only); LICENSING.md names the site's sharp and libvips (owner, 27 Nov); the site image starts. Left as a hardening follow-up: decode in a worker process.
- [x] 6.13 Picking a part shows it: the element under the pointer outlined on a page, the box drawn while dragging on an image; the mark on a part picked inside a page a plain line naming the part, not a warning (from the walk of A) Done (lane W1): the page reports the hovered element's rectangle while picking, advisory only; the line reads "Picked on the page: ‘…’"
- [x] 6.14 An area's pin sits on the area, and an area is named by where it is (from the walk of A) Done (lane W1): the pin inside the area's top-left corner; "Area, top right", "The whole picture", a PDF's page named
- [x] 6.15 A part an agent moves a comment to is checked by hq and never named by markup; a part that can't be placed reads *Part changed*, never a pin silently gone (from the walk of A) Done (lane W1): a move must be to a part the view can point at (a page: an area; a PDF: none); a part with no place reads Part changed, on a PDF too
- [x] 6.16 An agent that changes a commented part moves the comment's pin there (on a page, an element the site reads from the page's source as text); an element found by its position keeps its pin when only its text changed; the one lost state is *Unpinned*, when the part is gone; no *To review* badge or count (the owner's second walk of A, 28 Nov) Done (lane X1): the element read from the published page in hq's store by a text-only, bounded reader
- [x] 6.17 The comments list as readable cards: at most four lines per comment, the latest reply only, *Mention* and *Mentioned* in place of Send to chat, *Open thread*, Resolve in the thread (the owner's second walk of A) Done (lane X2)

### Module B · Conversations with several people and agents

Shared conversations with channels, and agent conversations. It needs A: channels are cut by each record's source
place, and a channel holds A's artefacts, attachments and comments.

#### Phase 7 — Shared conversations
**Delivers:** every conversation with a home, anyone able to join, members and admins, channels opened only when needed, the Private
channel, and acting on someone else's run.
**Starts when:** phase 6 has landed.
**Execution plan:** none — lanes.

- [x] 7.1 Conversation membership on the server: anyone can be added, admins and members, never without an admin, the facts the joining warnings need (what they won't see; a conversation only you read), leaving and removal, from the conversation and from the organisation. Done: the member record; add, promote and demote, remove, leave; succession; the warnings' facts; removal, erase and leaving a project through membership (lanes 7a, 7c); the last person's confirmed leave deletes the conversation (lane 7f). The screens are 7.27
- [x] 7.2 Every conversation's home: a project or the starter's own space; work defaults to the home (the asker's own space when they can't access it); talk billed to the home, attributed to its asker; a space home passing to the new admin. Part done: the home's decision functions; `workPlaceFor` written and tested (lane 7f); used at the mint, with every reader that took places from the conversation checked: every member but a project's Viewer may speak, and a member who cannot act in the home has their turn act in their own space (lane 7i); live voice and speech tokens only for a member who acts in the home. Billing is lane 7g; talk billed to the home and attributed to its asker, through one function (lane 7g)
- [x] 7.3 The one rule: a message shows in the main conversation only if every member can access its source place. Done: the reading rule at every read hq makes for a person (lane 7a), and hq routes every message and operation it writes (lane 7b). The check that every tool names the places it read (7.15) has passed, which this rests on
- [x] 7.4 Channels on the server: opened when first needed, every message and operation routed into its part at write, the line in place of an answer, a message sent to a channel, and a person's timeline read in time order with no conversation-wide number. Done: channels opened, routing at write, a card following its operation, the line in place of an answer (lane 7b); a person's timeline of every part they may read, numbers as times, a cursor that is a message id, read marks by time, sending to a place's channel or one's own private channel, client protocol 1.6 (lane 7e)
- [x] 7.5 Each turn built for one channel; conversation tools cut to their channel and the main conversation; summary segments split per source place and part (from 4.3). Part done: a turn takes messages of one part, and its context, tools' answers, reply, ledger, zoom tools and title are cut to it; new summaries are kept per set of source places (lane 7b). Report turns are one per part and per person, and read as that person (lane 7j). Left out: a channel's title (nothing shows one) and anything more for a task's conversation, which stays whole for its project's members. Done since: checked tools, approved calls, re-runs after a restart and the live preview offer are refused before they run outside the places every reader of the part can access (lane 7i); `get_product` is refused whole there
- [x] 7.6 When agents answer: a mention, or the lead picking none, one or several Done: a mention answers; otherwise the lead on the light model picks none, one or several agents, each in turn; a mention in the main conversation adds an agent (lane 7g)
- [x] 7.7 Losing access to a place, the home included, hides its work and stops the person's runs there. Done on the server: hidden at the next read, which asks access again (lane 7a); the person's runs there stop at the change, on the room sweep and when the site connects, asked again until the site confirms (lane 7c). The line saying why is 7.29
- [x] 7.8 The Private channel; the memory probe and its answer; `recall` answering only there. The screens are 7.30 Done: on the server (lane 7h): memory in a conversation of several people only in a person's own Private channel; the probe's note there with *Use it here* / *Not now*; the note's words are the memory item's own, no model writes them; client protocol 1.8
- [x] 7.9 Someone else's task run on the server: stop, steer, approve and deny, each recorded under the person who did it. The screens are 7.31 Done on the server (lane 7l): stop, approve and deny recorded in the task's conversation under who did it, with no name in the stored text; a member who reads a worker's channel and works in its project may stop it. Steer is 7.43
- [x] 7.10 Which model answers, on the server: *Automatic*, each person's own pick for every agent answering them, and the model recorded on each answer. The screens are 7.32 Part done: the server (Automatic, each person's pick, the model on each answer; existing conversations keep their model as the opener's pick) (lane 7g) The screens done (lane S3).
- [x] 7.11 Every conversation that worked in a project found by its records' source places, for a pinned project and the project's Conversations tab. The screens are 7.33 Done on the server (lane 7l): `getProjectConversations`, for someone in them, by what they may see
- [x] 7.12 Starting a conversation: the message box at once, *With* filled in, *Where* only once an agent is in it; the agent picker naming each agent's projects; *Bring Ledger in* beside *Add me* Part done: the agent picker's projects and starting with people (lane 7f); *Bring Ledger in*'s candidates as a function, its card with 7.20; the defaults for *With* and *Where* (`getStartDefaults`, lane 7l); *Bring Ledger in*'s card is lane 7k's. The screens are 7.27 onward
- [x] 7.13 Changing a conversation's home on the server, and the fact that offers it when someone is added to a conversation homed in a person's space. Done: an admin changes the home (to a project they work in or their own space), a running turn keeps its capability, and the fact that offers it when someone is added (lane 7f). The screens are 7.34
- [x] 7.14 A person's own plan serves only a conversation they alone are in; a conversation's talk and work switch to the organisation's providers once another person is in it, with its line Done: a person's own plan only where they are alone; the switch to the organisation's providers with its line, once (lane 7g)
- [x] 7.15 Every agent read filtered by source place for the part it answers in; a worker's tools returning only records with no source place or its own place's; a fresh worker session when its part gains a reader. Done: the lead's reads and a worker's conversation tools are cut to their part; a fresh worker session when its part gains a reader; every tool declares the places it read, nine that did not now do, and a test fails for a tool that declares nothing (lane 7d). What a tool's description lists is 7.37
- [x] 7.16 Other members' words given to a turn as their authors', never from outside the place it acts in; `answer_approval` and `remember` absent where more than one person reads. Done: other members' words are named as theirs; `answer_approval` and `remember` are refused where more than one person reads, and the instructions and the tool search describe no approval, memory or place tool there (lane 7d)
- [x] 7.17 One memory rule: only in a conversation of one person with no comment others see; staged memory cleared and workers restarted when a part's readers grow Done: one rule every reader and writer goes through, with a test that fails on a reader outside it (lane 7h); when people grow, a running turn built with memory is withheld, and work it started and workers holding memory are stopped. The comment clause is conversation-wide: once a comment others see has been sent to a conversation, it uses no memory
- [x] 7.18 Streams only to sockets entitled when a turn started, no replay for a join mid-turn, sockets removed on any membership or access change. Done: a turn's audience is its part's readers at its start, asked again on every change and sweep, and a main turn is given nothing of a place some member cannot access (lanes 7a, 7b, 7c). The check of what each tool names (7.15) has passed, which this rests on
- [x] 7.19 Leaving or removal stops the person's workers and cancels their continuations and approvals; a space home passing to the longest-standing admin; a stop retried until its site confirms. Done: leaving or removal stops the person's workers, approvals and lead calls and clears their next steps; a space home passes on in the same step; a stop asked again until its site confirms (lane 7c); a turn for someone who left is refused at the claim, the mint, work admission and every tool call, and a reply already running for them is stopped (lane 7f)
- [x] 7.20 The lines and cards hq writes: an answer given privately, *Add to Storefront* from a refused admission, requests and mentions with no conversation content; counts that show only what the viewer may see Done on the server (lane 7k): the private answer's line and the way-in card store no person's name (an id, named on screen); one card for a turn; the request to a project's admins names no one; counts were already the viewer's
- [x] 7.21 Voice with several people speaking and hearing the main part only, announcing other answers without content Done (lane 7n): what is spoken, heard, read aloud, recapped and given to the light model is the main part only; an answer for the holder given elsewhere is announced once for a part, with no content, and never stored; voice ends when a person joins; a recap is forgotten for a person who loses access. The mobile app does not hear the announcement yet
- [x] 7.22 Sharing a message from a channel on the server: what is shared, its "shared from" label, and the rule that nothing else crosses. The screens are 7.35 Done on the server (lane 7k): words only, checked against its preview when made, the sharer's own message with its label, and no request: no turn answers it; *Use it here* is written the same way
- [x] 7.23 *Add place…* and `suggest_place` replaced: `ConversationPlace` rows carried forward as places already used, then the table deprecated Done: on the server (lane 7i): admission is the asker's alone; *Add place…* and `suggest_place` retired and marked deprecated since 0.2; rows read as places already used, never authority; the table is deprecated, not dropped (its carry-forward SQL is in the lane's report for the release that removes it). The bar and card on screen go with 10.6
- [x] 7.24 What the header needs from the server (title, home and members); a conversation of people only, where the lead never runs; a mention adding an agent as a member. Done: the header's one read (title, home, members); a conversation of people only, where the lead never runs and everyone speaks until an agent joins (lane 7f); a mention adding an agent is lane 7g's. The screens are 7.36
- [x] 7.25 The one-time notice in a project conversation's tray, with its line on the project's settings page Done on the server (lane 7k); the settings page's line is a screen
- [x] 7.26 Comments in channels, tested now that channels exist: a comment sent with a message in a place's channel (6.5), who reads an agent's reply (6.8), a reply refitted to the place's channel (6.10) Done (lane 7m)
- [x] 7.37 What a tool's description lists, cut to the part: the workspaces named to a turn (in `start_work`, `create_task`) only for places every reader of the part can access; place keys and names stay, since the turn must be able to hand work to them (found by lane 7d's check; the model list is 7.10) Done: wired by lane 7d and tested at the wiring for both descriptions (lane 7i); a task's conversation keeps reaching its project alone
- [x] 7.38 The line in place of an answer written only when the moved reply answers a request the main conversation shows (today any agent message the router moves out leaves one; no writer does so without such a request, but nothing enforces it; found by lane 7e) Done (lane 7k): only for a person's message in the main conversation; a reply to cards leaves none
- [x] 7.40 A channel's work runs in a worker session of its own: the worker slot's key gains the channel, so nothing of a Private channel shares a harness session with the main conversation's work (found by lane 7h); the personal plan's test uses the one memory rule, comment clause included Done (lane 7j): the slot's key gains the part, three gates each fail closed, a session never serves two parts; the plan test is the memory rule as for a worker
- [x] 7.39 The lead's decision calls (the light model choosing who answers) recorded under a usage purpose of their own, not voice's `listener` (found by lane 7g) Done (lane 7k): the purpose `lead`
- [x] 7.41 For a member who cannot act in the home: the files finder and the skill list offer their own space; the turn's words for where it is name the place it acts in; model checks that name `suggest_place` rewritten (found by lane 7i) Done (lane 7l)
- [x] 7.42 *Copy to…* reads the places it offers through an operation of its own, not the deprecated `getConversationPlaces` (found by lanes 10a and 10b); the dock's file-beside layouts, which the full-screen view now covers, removed Done (lane 7l): `getCopyPlaces`
- [x] 7.43 Steer: a person's message joining a run that is already going, checked against the run's starter and recorded under who sent it (needs a site method; from 7.9, found by lane 7l) Done (lane 7s): for a task's run on the Claude harness, read at its next tool boundary (site protocol 1.4); a plain message in the task's conversation while its run goes is a steer; never into a conversation's worker; an OpenCode run is not steered (its version cannot take a message mid-run reliably), the lead answers instead. Steer in the task header.
- [x] 7.44 A channel's own compaction: when it is due, what its turns read of it, *Summarise now* for a part, and one segment per place and part (from 7.5 and 4.3) Done (lane 7o): a channel folds only its own records, leaving room for the main window its turn reads; its segments reach only its own turns while every reader can access what they fold (withheld, never rewritten, when someone who cannot joins); *Summarise now* for a part is told only to that part's readers
- [x] 7.45 What the screens asked of the server: a person who acted on a run named as everywhere else when erased or gone ("Former member"); a work bar row saying whether the viewer may stop it; what was approved, on the recorded line (found by lane S3; added to as the other screen lanes report) Part done (lane 7p), server side: the people to choose from across the organisation, membership lines and the newcomer's line, names from ids (`named`), the *answer only when mentioned* setting on the header, `mayStop` on a work bar row, `what` on a run's recorded act, and rows that name their members and where work ran; leaving fifty conversations takes under two seconds. Then lane 7q: a person whose access changes is told at once which conversations to read again (ids only, to them alone); the line in place of an answer carries its project for viewers who can access it; a part names its agents; the join request names who asked (blanked on erasure). Screens wire these in with S6.
- [x] 7.46 End-to-end specs for module B's screens: each screen's main path and one refusal, written once the screens have merged, by a lane that may run the app Done (lane 9e): every module B spec runs against a seeded project the operator cannot access; the end-to-end step 221 passed, 0 failed, 63 skipped (the skipped are older specs, not module B's); no product bug found. Steer's delivery to a real run is proved by the cross-app and site container suites; Read aloud needs a speech provider the stack lacks.
- [x] 7.48 The Share dialog bounded to the window, its preview scrolling inside and its buttons always in view; every dialog drawn over the whole page, never inside the panel it opened from; the Share preview and the shared copy drawn as Markdown Done (lane Z1): Modal portalled to the page body; a bounded Modal with its footer in view, used by both Share dialogs
- [x] 7.47 Live voice for one person only: refused while more than one person is in the conversation, ended when a second is added; dictation and Read aloud work in every conversation; what only served voice with several people removed; a person's Interrupt stops only their own reply Done (lane 7r): counted by the people who can read the conversation (a task's: its project's); a member without the home's authority dictates and is read aloud to on their own speech access, never the home's; Send also stops only your own reply.
- [x] 7.27 The screens of 7.1: Members (roles, promote, remove, leave; the last admin leaving told who becomes admin; the last person's leave confirming the delete), Adding someone with its warnings, the newcomer's line; the operations declared in core's client protocol Part done (lane S1): Members, roles, remove and leave with their confirms, Add with its warnings. Left, waiting for 7.45: *Add people* for someone who is not an organisation admin, the membership lines and the newcomer's line, and the *answer only when mentioned* switch Then done (lane S6): Add for every member, the membership and newcomer's lines, the *answer only when mentioned* switch; names from ids; a removed person's screen drops the conversation at once.
- [x] 7.28 The screens of 7.4: one timeline with a channel's work in marked blocks, *Reply in* and the line in place of an answer, and the message box's *To:* choice, on a phone too Done (lane S2). Send waits until the screen knows who can read the message. Left: a reply being written in a channel joins its block only once written; the place mark on the line in place of an answer and the agents of a part wait for the server (lane 7q).
- [x] 7.29 The screens of 7.7: a lost place's blocks gone at once, with a line saying why Done (lane S2), within 30 seconds; at once waits for the server's access-change event (lane 7q), then the wire-in.
- [x] 7.30 The screens of 7.8: the block marked "Only you", and the memory note with *Use it here* / *Not now* Done (lane S2).
- [x] 7.31 The screens of 7.9: Stop and Steer in the task's header, Approve and Deny, the recorded acts in the task's conversation, an approval refused Done (lane S3) without Steer (7.43): Stop stays in the task's header; who started the run and who was notified are named; the recorded acts name their person from an id; a refused approval says why
- [x] 7.32 The screens of 7.10: the model picker's *Automatic*, and the model shown on each answer Done (lane S3)
- [x] 7.33 The screens of 7.11: a pinned project's list in the chat's right nav, and the Conversations tab with its filters Done (lane S4), with the new conversation's *With* and *Where*, the way-in card and the files notice. Left, waiting for 7.45: people in *With*, the members named on a row, and a pinned tile counting every conversation that worked in the project
- [x] 7.34 The screens of 7.13: *Change home* in ⋯, and its offer when someone is added Done (lane S1)
- [x] 7.35 The screens of 7.22: *Share…*, its preview dialog, the "shared from" label, a share that failed Done (lane S2). Sharing an artefact and *Share…* on a result card then done (lane 7t).
- [x] 7.36 The screens of 7.24: the header every conversation shares (title, home and members, the generated picture, the ⋯ menu) Done (lane S1)

#### Phase 8 — Agent conversations
**Delivers:** agents talking to each other in ordinary conversations, read-only, within the asking run's own place.
**Starts when:** phase 7 has landed.
**Execution plan:** none — lanes.

- [x] 8.1 Starting an agent conversation from a run, on behalf of its person; each message linked to its run Done (lane 8a), server side.
- [x] 8.2 Read-only answers: `container/` read-only, no Git or platform writes, the gate refusing write tools Done (lane 8a): the site runs an answering run read-only and offline, proved in a container; hq never sends one to a site older than protocol 1.4.
- [x] 8.3 A standing worker per conversation, place and agent, run as the place with no outbound network Done (lane 8a).
- [x] 8.4 An answer that read another place held for the person: Read it first (the main button), Let it in, Keep it out Done (lane 8a), server side; the card's screens are S5.
- [x] 8.5 The run paused while it waits, woken with the answer; the cap on messages Done (lane 8a).
- [x] 8.6 My agent conversations in the project's Conversations tab Done (lane 8a), server side (`getMyAgentConversations`); the filter's screen is S5.
- [x] 8.7 The held answer's approval for the run's person alone: no content on the card, Let it in only after Read it first, access checked again when pressed Done (lane 8a). Left: a routine's run asking (only a task's run asks today); an ask cancelled when its person leaves the project; the conversation's only reader is the run's person, so a held answer stays its person's until let in (the spec now says so; the lead's call, to list at the walk).
- [x] 8.8 An ask whose place has no working model refused up front with the reason, taking none of the run's exchanges; a failed answering run's reason shown on the person's card Done (lane 8b), server side: one of a fixed set of reasons, given to the ask's person alone; no provider or site words kept. The card's screen is S5.
- [x] 8.9 Asks within the run's own place only: an ask to an agent in another place refused, pointing to a conversation (or, later, a Service Request); the held answer of 8.4 and 8.7 removed, server and screens (Read it first, Let it in, Keep it out, the check again, its card and notification); the answering agent named on its answer Done (lane Z2): refused on the server before anything is made, spent or sent, the same words whatever the other project; asks stored before fail closed; `AgentAskState` HELD, LET_IN, KEPT_OUT and `AgentAsk.readMessageId`/`readAt` left unused

### The close

The documents and QA for what every module built.

#### Phase 10 — Documents and QA
**Delivers:** the documents describe the system as built, and every changed behaviour has stories, scenarios and
tagged tests.
**Starts when:** each feature's phase has landed (written per feature as it lands, finished at the close).
**Execution plan:** none — lanes.

- [x] 10.1 Architecture: storage, conversations, ports if any are added Done (at the close): written from the code; no port was added
- [x] 10.2 Concepts and the user guide for each feature Done (at the close): the guide gains *Shared conversations* and *Comments*; two screenshots of older screens are retaken at release, since no image is committed
- [x] 10.3 QA stories and scenarios for each feature, and the tests tagged Done (at the close): US-501 to US-511 and SC-2243 to SC-2296, each with a test; the retired places scenarios kept as deprecated and refused
- [x] 10.4 Before modules A and B land on `main` as a checkpoint: how we use feature flags is rewritten in `AGENTS.md`, `docs/architecture/feature-flags.md` and the skills that repeat it (`planned-work`, `testing-a-change`). Work is built to be released; a flag is used sparingly, only for an added feature released for preview that one simple switch can hold back, never for a change of architecture, which is carried by a migration. A unit that lands only when complete needs none Done (at the close): `AGENTS.md` and `feature-flags.md`; the skills repeat no rule of their own
- [x] 10.5 Module A's flags removed before the owner's walk of module A, as soon as its server work has merged: artefacts, attachments and comments, with the behaviour each kept beside the new one, its tests and its flag fixtures; existing data carried by migration where a flag-off path still read the old shape. Lanes built after it are built with no flag Done (lane 10a): the three flags, their gates and the behaviour kept beside each are gone; the file viewer over the main area went with the artefacts flag, so every file opens in the full-screen view; no stored data in an old shape (an organisation's stored switches are cleared with 10.6's migration)
- [x] 10.6 Module B's flags removed before the owner's walk of module B, as soon as its server work has merged: shared conversations and agent conversations, likewise, and lanes built after it are built with no flag; every conversation is then a shared conversation of one or more people, and the every-flag-on proof steps go when no experimental flag of this unit is left Done (lane 10b): both flags, 52 gates and the opener-alone path are gone; every membership operation is proved against the reading rule for an outsider; a migration carries forward member rows, model picks and the stored switches of all five flags; found and fixed on the way: a task's conversation streams to its project's readers, a one-person conversation folds into one summary, and deleting a project deletes its conversations' records. The every-flag-on steps stay, since other flags exist

## Deviations

| Phase | What changed | Why |
|---|---|---|
| 1, 10 | No feature flag ships with this unit. Modules A and B's five flags, and the behaviour kept beside each, are removed before the owner's walk (10.5, 10.6), so the owner walks what will ship; the flag rule itself is rewritten (10.4) | The owner, 26 Nov: build with the view to release. A flag is used sparingly, for an added feature in preview that a simple switch holds back; a change of architecture is migrated, not switched. The flags here kept two behaviours alive, doubled the proof and hid failing tests as skipped |
| 5 | A page artefact is framed by a wrapper document of the platform's, and its files pass through the relay, which puts a small script first and drops connection hints. In Safari, stopping a page opening a connection to a host it names rests on that script and that pass, not on the browser: best effort, and accepted by the owner as a stated limit (adr-0202, *Risks*) until agents' own internet access is limited | The sandbox cannot stop a frame navigating itself, and WebKit applies no policy to preconnect; found by the browser test |
| 5 | Adding a file to a task (Upload in the task's files, a picture pasted into a new task) is not behind the attachments flag; the spec's *Flag* paragraph says so now | With task attachments gone and the flag experimental, a released 0.2 would otherwise have no way to put a file on a task |
| 4 | hq needs Docker Engine 26.0 or later: the relay's mounts are single folders of hq's storage volume, which older engines cannot mount. The host service refuses an older engine at install, upgrade and restore | Giving the relay only what it serves without a second volume, which would have changed backups and their format |
| 6, 7 | Phase 7 starts with phase 6 not fully landed: its first lane (members and the reading rule) runs while phase 6's remainder is finished beside it. 6.10 and the channel half of 6.5 are done with 7.26. The rest of 6.2 (PDF, diagram, the Changes view) stays open, and the rest of 6.3 is 6.11 | What remains of phase 6 touches renderers and screens, not the member record or the reading rule that phase 7 builds on; 6.10 cannot be finished before channels exist |
| 4, 7 | 4.3 stops at labelling each summary segment; splitting segments per place and part moves to 7.5 | Splitting changes how the window and zoom read segments, which only per-part turns need |
| 3–7 | Task lines brought into line with the settled spec before the first lane: 3.3 keeps shared uploads and task attachments until 5.5 and 5.8; 4.1 adds the channel table; 5.4 is the diagram renderer (a page sending a draft is not in the design); 5.6, 5.8, 6.2 and 6.5 reworded; 7.22 to 7.26 added | A check of every task in phases 3 to 8 against the spec, 26 Nov |
| 1 | 1.4 is field tables in the spec, not types in `core` or models in the schema | These rows are hq's alone, so nothing shared needs them; each model is added with its migration in its own phase (4.1, 5, 6, 7), and a typed copy made ahead of it would drift. The file space for conversation files is defined with its first reader, in 4.4 |
| 6, 7 | A task covering both the server and the screens is split in two: the task keeps its number and the server's part; the screens' part is a new task (6.11, 7.27 to 7.36) naming the task it came from | Lanes build the server and the screens apart, so a tick means the same everywhere: built, and its tests passed |
| 7 | Every message number a client is given is the message's time, a page's cursor is a message id, and read marks are times (`ConversationReader.lastReadAt`) | A part's own number counts records hidden from some readers, so sending it would tell a person that hidden work exists; a time counts nothing, and existing clients keep sorting, paging and marking read by it. With the flag off nothing changed |
| 5, 6 | The owner's walks of module A (28 Nov) added 5.14 to 5.21 and 6.13 to 6.17. Modules A and B are accepted one at a time; 5.18 and 5.19, first planned for this unit, were moved out of it at the close (the owner, 29 Nov), to land A and B and move on to collaboration across projects (Approach) | The walk found: the lead could not find the tools its background work has, so it never made an artefact unasked; an installation at a bare network address could draw no page or PDF and blamed the relay; the lead could not read an attachment; picking a part showed no outline, an agent's move of a comment could lose its pin, Copy to… left files loose. The owner: building all of A and B before any walk left the work intertwined, so each module is closed before the next opens |
| 7 | Live voice is for one person: with several people it would be a voice call, which this unit does not build. Dictation and Read aloud stay for everyone. Task 7.47 added; lane 7n's announcements and other code for voice with several people removed | The owner, 27 Nov, after reading the code showed voice's joins, cuts and held turns all assume one person. A voice-call feature is a separate, low-priority request |
| 8 | Agent conversations ask only agents in the asking run's own place; asks across places one person can access, and the held answer with *Read it first* and *Let it in*, are removed (8.9). Content crosses places only when a person shares it; asks between projects wait for Service Requests. Task 7.48 added from the same walk | The owner's walk of module B, 29 Nov: across places, an unattended run's ask came back as an approval made later, out of context, and blurred who did what for whom, while saving nothing (the run waited for its person anyway). In a conversation the person is present; for work between projects a Service Request names the requester and the person the work is for |
| 3, 7 | An agent joins a conversation only where it can answer in the conversation's home (any agent in a person's own space, an agent of the project in a project); elsewhere the way-in card offers to bring it in. The spec had any agent added to any conversation | Found writing the documents at the close; the code is the safer rule and was walked (C1 to C8) |
| 7 | Tools are cut by the places they read, not only by the channel they are called from: every tool names the places it read, and a turn in a part others read is given nothing from a place one of them cannot access. The collaboration spec's rule 5 states the narrower channel rule | Found at the close; the cut by source place is what the security review asked for |
| 7 | A person's own model plan serves only work handed to workers, never the lead's own turns, which are hq's calls on an API; adr-0218 is worded so | Found writing the documents at the close |

## Closing note (29 Nov 2026)

- **Accepted by the owner:** module A on 29 Nov after its re-walk, module B on 29 Nov after its re-walk (R1 to R3).
  The screenshot walkthrough at the close was not run: the owner walked both modules on the final images.
- **Moved out:** a third module, isolated machines for agents, was designed in this unit and deferred; its design is
  kept outside this repository. Files at a network address (5.18) and how the lead reads attachments (5.19) are planned
  on their own.
- **Open items:** the close's triage checked 134 items against the code: 85 were already closed; one critical item, a
  branch's title read from a channel's message, was fixed with a test; the rest are issues, #337 to #377 in this
  repository and 14 in the maintainers' planning. None blocks a release.
- **QA:** the unit's stories and scenarios are written (10.3); no QA audit ran at the close, so they await the audit
  before the next release.
- **Records:** adr-0199 to adr-0212 and adr-0218 made by this unit, Accepted; adr-0218 corrected to what was built
  before it landed. Records this unit had amended for the deferred module are back as they were.
- **History:** the branch lands as two commits, the design and the build: its work was too closely coupled for
  feature commits that build on their own.

