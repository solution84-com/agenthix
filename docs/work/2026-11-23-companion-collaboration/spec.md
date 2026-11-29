---
name: The visual companion and collaboration — spec
description: One design for what agents show people, where a conversation's files live, and how people and agents work together across places — the overview, the rules every part follows, and the decisions behind them.
created: 2026-11-24
author: leang
---

# The visual companion and collaboration — spec

**Status:** Approved by the owner on 25 Nov 2026; the high-fidelity screens are reviewed phase by phase (see the [plan](plan.md)). The design is settled screen by screen.

This overview holds what cuts across the features. Each feature has its own file:

| # | Feature | File | In one line |
|---|---|---|---|
| 1 | Artefacts | [spec/artefacts.md](spec/artefacts.md) | What an agent makes to show you: edited in a working copy, published, drawn by the file viewer |
| 2 | Comments | [spec/comments.md](spec/comments.md) | Point at part of any file or artefact and say something about it, seen by everyone who sees it and sent to a conversation's agent by a person |
| 2a | Comments: the part and re-finding it | [spec/comments-parts.md](spec/comments-parts.md) | Each renderer's anchor for a part, and finding it again when the file changes |
| 2b | Comments: the record | [spec/comments-record.md](spec/comments-record.md) | The comment, reply and send rows, the caps, and the copy a message keeps of each comment it carried |
| 2c | Comments: the agent's side | [spec/comments-agents.md](spec/comments-agents.md) | What the agent receives, its list and reply tools, and how its reply moves a comment with its change |
| 3 | Attachments | [spec/attachments.md](spec/attachments.md) | Photos and files a person adds to a message; task attachments become the task's folder |
| 4 | Storage | [spec/storage.md](spec/storage.md) | Where a conversation's records and files live; the project folder and its one mount |
| 5 | Collaboration | [spec/collaboration.md](spec/collaboration.md) | What a project shares; every conversation's home; shared conversations and their channels; which model answers |
| 5b | Collaboration: members and the header | [spec/collaboration-members.md](spec/collaboration-members.md) | Members and admins, the header every conversation shares, the conversation's picture |
| 5f | Collaboration: the records | [spec/collaboration-records.md](spec/collaboration-records.md) | The member and channel rows, and the source places and channel every content record carries |
| 5e | Collaboration: safeguards | [spec/collaboration-safeguards.md](spec/collaboration-safeguards.md) | What an agent may read and how its writing is labelled, others' words in a turn, the one memory rule, streams and numbers, leaving and deletion, live voice for one person |
| 5c | Collaboration: someone else's run | [spec/collaboration-runs.md](spec/collaboration-runs.md) | Stop, steer, approve and deny on a teammate's task run, each recorded under who did it |
| 5d | Collaboration: which model answers | [spec/collaboration-models.md](spec/collaboration-models.md) | The model picker with several agents and people; a person's own plan serves only a conversation they alone are in |
| 5a | Agent conversations | [spec/agent-conversations.md](spec/agent-conversations.md) | Agents asking each other during a task or routine, read-only, within the run's place |

The "visual companion" is not a feature of its own: it is the file viewer's renderers (with HTML pages and Mermaid
diagrams added), artefacts and comments.

## Purpose and outcome

Agents can only show people text in a reply, and can only work with one person at a time inside one place. This
unit lets an agent show a page or a diagram and improve it with the people looking at it, and lets several people and their agents
share conversations across places without anything crossing an access boundary that a person didn't choose to
share.

Done when:

- An agent publishes an HTML page, a diagram or any file as an artefact; people open it full screen, with its conversation
  one press away, see it refresh as the agent changes it, and comment on any part of any file the viewer draws.
- A photo or file added to a message is the conversation's, opened by id, deleted with the conversation, and copied
  into a place only by a tool call naming where.
- A conversation's files are kept by hq with its messages, and the project folder has one read-write mount,
  `container/`, with everything protected beside it.
- People in one conversation see only what came from places they can access; work in other places appears in that
  place's channel, and only a person's Share moves content across.
- An agent's run asks agents in its own place, read-only, on behalf of the person behind the run; an ask to another
  place's agent is refused before anything is asked.
- Every security rule in the feature files has a test, and every surface that shows a conversation has a leak test.

## The features, and how they fit

```mermaid
flowchart TB
    subgraph CONV["A conversation (held in hq)"]
        A1["1 · Artefacts<br/>what agents make to show"]
        A2["2 · Comments<br/>pointing at part of any file"]
        A3["3 · Attachments<br/>what people add"]
    end
    S4["4 · Storage<br/>a conversation's records and files in hq<br/>project folder: one container/ mount"]
    K6["5 · Collaboration<br/>channels per place · membership<br/>agent conversations · someone else's run"]
    CONV --> S4
    K6 -->|"who sees which part"| CONV
```

1. **Artefacts and attachments** belong to a conversation, and **comments** to the file or artefact they are on; their records are rows in hq.
2. **Storage** keeps those files in hq with their conversation, and keeps the project folder safe to mount.
3. **Collaboration** decides who sees which part of a conversation, and who may act on a run.

## Rules every feature follows

| # | Rule | Where it's specified |
|---|---|---|
| R1 | **Storage follows its owner.** A conversation is hq's: its records are rows in hq, and its files (artefacts, attachments, Share snapshots) are kept by hq beside them, in its conversation store, whatever the home or the source place. Who sees a file follows its record, as for messages. No S3-compatible store until hq's storage must grow | [storage](spec/storage.md) |
| R2 | **Every record carries its source place**: messages, comments, result and task cards, artefacts, attachments and summary segments. Every read is filtered for its viewer; hq reads a conversation only for a viewer, person or agent | [collaboration](spec/collaboration.md) |
| R3 | **Content crosses between places only by a person's Share**, after a preview, under their name; sharing an artefact shares all of it, as a snapshot. **Copies stay in the source place:** a person's *Copy to…* copies an artefact or attachment only into its source place (with none, into any place they may write), and an agent's `artefact_copy` or `attachment_copy` writes only into the agent's own place, and only when that is the item's source place or the item has none. Anything else is refused with the reason ("This came from Payments; copy it there, or share it first"). The feature files refer to this rule rather than restate it. | [collaboration](spec/collaboration.md) |
| R4a | **Each turn is built for one part of the conversation**: the main conversation, or one conversation's channel. It reads that part (a channel's turn also reads what every reader of that channel may read of the main conversation) and nothing else; every agent read is filtered by source place, and a reply carries the source places of what was in its context; the lead's choice of who answers reads only the part it answers in | [collaboration](spec/collaboration.md) |
| R4b | **A worker's conversation tools see only its own channel and, of the main conversation, records with no source place or its own place's**, and never write or copy into another channel; copies follow R3 | [collaboration](spec/collaboration.md), [safeguards](spec/collaboration-safeguards.md) |
| R4c | **hq, not the agent, routes every result** by the place its work was admitted in: to the main conversation if every member can access that place, otherwise to that place's channel | [collaboration](spec/collaboration.md) |
| R5 | **A run is on behalf of whoever started it, with its place's authority**: it may do only what both the place and that person may (ADR-0060, ADR-0095, ADR-0101). Being present in a conversation lends nothing | [collaboration](spec/collaboration.md) |
| R6 | **Every byte a person opens or downloads travels through a relay on a ticket hq signed** (ADR-0153): artefacts, attachments and live previews | [storage](spec/storage.md) |
| R7 | **Nothing outside a container acts on a path a container can change** (ADR-0173). The site writes into agent-writable folders with its checked write (`site/src/agents/runtime/containedFile.ts`), and reads from them (publishing an artefact) only through the open-folder walk that follows no link (`site/src/agents/runtime/safeTree.ts`, `site/src/server/storage/boundaryTreeCopy.ts`) or by streaming from inside the container | [storage](spec/storage.md) |
| R8 | **Nothing personal goes into an answer others read.** A person's memory and sign-ins never enter the project's environment; memory, wherever it was saved, enters a turn only in a conversation with one person in it and with no comment others see, and is otherwise offered and recalled only in its owner's Private channel. A person's own model plan serves only a conversation they alone are in | [collaboration](spec/collaboration.md), [safeguards](spec/collaboration-safeguards.md) |

## Words used in this spec

| Word | Meaning |
|---|---|
| **Place** | Where agents work and files live: a project, or a person's own space. A task belongs to its project's place |
| **Own space** | A person's personal project (*Your space*, or another they made): a place where only they work. "Personal project" and "own space" name the same thing; this spec says "own space" |
| **Home** | The place a conversation belongs to: a project, or its starter's own space. It decides where agents work by default, who pays for talk and where its artefacts are listed; never who may be added. Anyone in the organisation can be added to any conversation |
| **Main conversation** | The part of a conversation everyone in it reads: people's words, plain talk, shared items, and work from places every member can access |
| **Source place** | The place a record's content came from, set by hq; none for a person's words in the main conversation, for what they add there, and for a Share snapshot |
| **Boundary** | The one place a run is confined to and takes its authority from (ADR-0060); a run's boundary is the place it runs in |
| **Admitted** | Accepted and recorded by hq after its checks of who asks and where. Work *admitted in* a place runs with that place's authority, and its records carry that place as their source place |
| **The lead** | hq's coordinator for a conversation: it decides which agents answer and starts work in places, by direct model calls, with no harness |
| **Worker** | An agent's run in one place for a conversation: one per conversation, place, person and agent, reused for later work there |
| **A conversation's channel** | The part of a conversation for one place not every member can access (the home included), readable only by members who can access that place; shown in the one timeline as a marked block, opened only when first needed. Never a bare "channel" in this spec where the architecture's control and content channels could be meant |
| **Private channel** | The channel of the asker's own space, which only that person and the agents answering them read |
| **Artefact** | What an agent makes to show people in a conversation: one or more files, always the latest |
| **Attachment** | A photo or file a person adds to a message ("photos and files" on screen) |
| **Agent conversation** | A conversation an agent starts with other agents during a task or routine |
| **Relay** | The fleet member that carries file and app bytes between a site and a browser, so hq never carries them (ADR-0153). Not the site's model relay, which adds the organisation's model key to a run's model calls |
| **Ticket** | A short-lived permission hq signs for one person to fetch one file, one artefact's folder or one app through a relay |
| **Gate** | The tool check: what admits or refuses each tool call an agent makes. The knowledge tools' own check is called the knowledge gate |
| **Tray** | The row above the words in the message box holding what goes with the next message: photos and files, and the comments a person sent to chat |

## Decisions

**Decision records this design relies on:** ADR-0042, ADR-0060, ADR-0074, ADR-0079, ADR-0082, ADR-0095, ADR-0100,
ADR-0101, ADR-0102, ADR-0139, ADR-0155, ADR-0177, ADR-0168, ADR-0169, ADR-0188, and the
records amended below; ADR-0044
and ADR-0063 in part (sites listen on nothing; bulk bytes cross on their own transport); ADR-0175 as a principle (work
starts only by an explicit act).

**New decision records**, drafted on the unit's branch as Accepted. This is the one list; each feature file names the
ones it needs from it.

| # | Proposed title | Settles | Feature |
|---|---|---|---|
| 1 | A run mounts its owner's `container/` folder, never the owner's folder (adr-0199) | The one mount; `knowledge/` and `code/` protected beside it | Storage |
| 2 | A conversation's files are kept by hq with its messages (adr-0200) | R1; one store, hq's; who sees a file follows its record; deleting is one step in hq; an object store only if hq's storage must grow | Storage, Artefacts, Attachments |
| 3 | An artefact belongs to its conversation: made in a working copy in its place, published to hq (adr-0201) | No versions; publish by content hash; Copy to… as the lasting copy; a project lists the artefacts of conversations homed there | Artefacts |
| 4 | Artefact pages are sandboxed and send nothing without a click (adr-0202) | The renderer's frame's rules; links open in a new tab, an allow-list, the full address shown for the rest | Artefacts |
| 5 | A person's photos and files belong to the conversation, named by id (adr-0203) | Attachments replace the place's shared folder; no single attachment deleted | Attachments |
| 6 | A task's files are its folder, and the file manager uploads (adr-0204) | Task attachments go; what hq keeps on its own disk | Attachments |
| 7 | A comment belongs to what it's on, and a conversation refers to it (adr-0205) | One row per comment on a file or artefact, seen by whoever sees what it is on, a thread of replies on one part; open, or resolved by a person only, and final; a send per conversation, whose agent replies in the thread and may move the comment to where its part now is; no private drafts; no authority; nothing reaches an agent without a person's Send; a page proposes only where it points; the file carries nothing | Comments |
| 8 | Every record of a conversation carries its source place (adr-0206) | R2, R4a–c; channels opened only when needed; summaries per source place; every agent read filtered by source place and a reply carrying its context's; conversation tools cut to the caller's channel and the main conversation | Collaboration, Comments |
| 9 | A conversation reaches the places its askers can access, contained by a conversation's channel (adr-0207) | *Add place…* goes; work admitted per operation for the asker | Collaboration |
| 10 | Every conversation has a home, which never decides who may join (adr-0208) | A project or the starter's own space; work defaults to the home; talk billed to the home; anyone can be added; a space home passes to the new admin | Collaboration |
| 11 | A conversation has its own members and admins, never without an admin (adr-0209) | Membership; conversation admins are not project admins | Collaboration |
| 12 | No personal memory in an answer others read (adr-0210) | R8; memory enters a turn only in a conversation of one person with no comment others see; otherwise offered and recalled in the asker's Private channel; fresh workers when a part's readers grow | Collaboration |
| 13 | Agents talk to each other in agent conversations, read-only (adr-0211) | Within the asking run's place, on a person's behalf; the answering worker read-only, with no internet access, run as the place; an ask to another place refused | Agent conversations |
| 14 | Every act on someone else's run is recorded under its person (adr-0212) | Steer, approve, deny and stop, each under who did it | Collaboration |
| 15 | A person's own model plan serves only a conversation they alone are in (adr-0218) | A personal plan never carries other people's words; talk and work in a conversation with anyone else run on the organisation's providers | Collaboration |

**Amended:**

| Record | Amendment |
|---|---|
| ADR-0041 | A conversation belongs to its members, not its opener; its task rule stands |
| ADR-0077 | Members who can read a conversation's channel see a conversation worker's run detail there |
| ADR-0096, ADR-0127 | Every conversation has a home, which decides where work defaults and who pays for talk, never who may join (adr-0208) |
| ADR-0153 | A ticket may name one artefact's folder |
| ADR-0173 | The boundary's folder is `container/`; copying in from agent-writable folders |

**Superseded:** ADR-0152 (a conversation reaches only its own place and the places its person added), by record 9.

## Build order

The unit is built in this order, each step on the ones before it:

1. The storage layout.
2. The record columns: source place and channel on every content record.
3. Artefacts and attachments.
4. Comments.
5. Collaboration: channels, membership, memory.
6. Agent conversations.

Every record's source place is written from the start, in a conversation of one person too (the home, or none).

## Rollout

- **0.2 is a breaking change for stored files, with no move** (the owner, 25 Nov 2026). An installation from 0.1 is
  installed again, not upgraded; nothing in the code moves a folder, an artefact, an upload or a task attachment, and
  the release notes say so, with what to do ([storage](spec/storage.md) section 11). The databases still carry their
  rows forward by migration, as the project's rule requires:

| Today | After the upgrade to 0.2 | Specified in |
|---|---|---|
| A conversation's opener | Its only admin; `ConversationPlace` rows become the places already used | [collaboration](spec/collaboration.md), *What it changes* |
| Task attachments' table | Dropped, by a migration marked breaking | [attachments](spec/attachments.md) section 10 |

- **Versioned interfaces** change where a message carries attachment and comment ids, and where agent tools are
  added or deprecated (`attach_file`); each follows [versioning](../../architecture/versioning.md).
- **Storage and records ship with 0.2, not behind a flag.** The new folder layout, the conversation records and their
  migrations are part of the upgrade, because stored data can be in only one shape.
- **No feature flag ships with this unit.** A flag is for an added feature released for preview, never for a change
  of architecture: that is carried by a migration, with one behaviour afterwards. Artefacts, attachments, comments,
  shared conversations and agent conversations were built behind flags; each flag and the behaviour it kept beside the
  new one are removed before the owner's walk of its module, as soon as the module's server work has merged, so the
  owner walks what will ship.

## Open questions

None. The last, pictures in comments on pages and PDFs, was settled on 25 Nov 2026: pictures for images only.

## Not in this unit

- Guests from outside the project: later.
- Requests between projects with no person who can access both: a later feature of Collaboration.
- An S3-compatible store for conversation files, until hq's storage must grow.
