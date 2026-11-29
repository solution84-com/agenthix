---
name: Storage — spec (part of the unit's spec)
description: Storage follows its owner. A conversation is hq's, so its records are rows in hq and its files are kept by hq beside them; a project's folder holds one read-write container/ mount, with knowledge and code beside it, protected, never mounted.
created: 2026-11-24
author: leang
---

# Storage

**Status:** Approved by the owner on 25 Nov 2026. Part of [the unit's spec](../spec.md).

## Purpose and outcome

Artefacts and attachments belong to a conversation, not to the place whose folder they happen to land in; a comment
belongs to the file or artefact it is on.
Today an artefact is a loose file an agent writes straight into its place's `artefacts/` folder, and a person's upload
lands in the place's shared `files/` as an ordinary file of the place, and stays when the conversation goes.
Knowledge and each repository's `main` sit outside their owner's folder, only because a run mounts the owner's folder
whole and Docker cannot leave a subfolder out of a bind.

This feature settles where everything is kept, by one rule, **storage follows its owner**, and gives each place's
folder a shape where "what an agent's container can write" and "what only the platform writes" are two halves of one
folder.

**Done when:**

- A conversation's artefacts and attachments, and every comment, are rows in hq's database, each carrying its source
  place.
- Their files are in hq's conversation store, `conversations/<conversation id>/` on hq's own disk, beside the records,
  whatever the home or the source place; no container reaches it.
- Every place's folder is `projects/<id>/` (or, for a person's own space, `users/<id>/`).
- Inside it, `container/` is the only thing mounted, read-write, at the same path inside the container as today.
- `knowledge/` and `code/` sit beside `container/`, never mounted.
- Deleting a conversation removes its rows and its files in hq at once; no site is involved.
- 0.2 is a breaking change for stored files: an installation from 0.1 is installed again, not upgraded, and its files are not moved (section 11).
- Every read the site makes from a folder an agent can write, to copy into a protected place, goes through the checked
  walk or a stream from inside the container; a planted symbolic link or hard link copies nothing.
- No object store: conversation files open, upload and copy through hq's store, the existing tickets and hq's relay.

## Today

| What | Where it is today | Source |
|---|---|---|
| A place's folder | `{storage root}/projects/<id>/` and `users/<id>/`, holding `files/`, `workspaces/`, `tasks/`, `members/` (projects only), `clones/`, `artefacts/` | `site/src/server/storage/paths.ts`, `docs/architecture/storage-and-placement.md` |
| What a run mounts | The owner's whole folder, one bind, at `/projects/<id>` or `/users/<id>`, read-write (read-only for a run whose role only reads); each repository's `main` bound read-only over its workspace | `site/src/agents/runtime/containerRunArgs.ts`, `containerTypes.ts` |
| Knowledge | `{storage root}/knowledge/<projects\|users\|org>/<id>/pages/`, `versions/`, outside the owner's folder because it is mounted whole | `getKnowledgeDir`, `paths.ts`; `site/src/server/knowledge/gate.ts` |
| A repository's `main` | The code space, `{storage root}/code/<projects\|users>/<owner id>/<workspace id>/`; the site's work folder `code/.work/` | `getCodeDir`, `getCodeWorkDir`, `paths.ts`; ADR-0173 |
| Artefacts | One file each, directly in the owner's `artefacts/`, written by agents; no record in hq | `getArtefactsDir`, `paths.ts`; ticket space `artefact` in `core/src/files/refs.ts` |
| Conversation uploads | `files/Shared in conversations/` in the conversation's place, written by the site over the content channel; outlive the conversation | `site/src/server/storage/sharedFileWrite.ts` (`location.shareFile`) |
| Task attachments | hq's own disk, `HQ_STORAGE_ROOT/tasks/<task id>/<id>/`, served by hq's relay; runs cannot read them | `hq/src/server/hqStoragePaths.ts`, `hq/src/projects/uploadTaskAttachment.ts` |
| Deleting a conversation | Permanent; stops its work, ends standing workers' harness sessions site first, and refuses the delete if a site cannot be reached; no file is removed | `hq/src/conversations/work/deleting.ts` |
| Site-only folders | `homes/` (harness homes), `run-staging/` (read-only at `/run/staging`), `git-file-reads/`, `executor/runs/` | `storage-and-placement.md` |

**What changes and why.** Conversation files move out of the agent-writable folder into hq, beside the conversation's
messages, so what was shown or sent stays exactly that, and who gets what follows conversation membership. Instead of moving protected things *out* of the owner's folder, the owner's folder
gains one writable half, `container/`, which is what is mounted; everything beside it is protected by not being mounted.
Knowledge and `code/` come back under their owner, so one owner is one folder again. Task attachments leave hq for the
task's own folder, where runs can use them.

## Design

### 1. Storage follows its owner

Each thing is kept by what owns it, and only there. **A conversation is hq's, so its files are kept by hq with its
messages**, whatever its home and whatever place their content came from. This is the one table of where files live;
the feature files link here.

| Owner | Records | Files |
|---|---|---|
| A place (a project, or a person's own space) | hq's database, as today, now with the comments on its files | The place's folder on its site |
| A conversation: its artefacts, attachments and Share snapshots | Rows in hq: the conversation, messages, artefacts, attachments and the comments on them, each carrying its source place | hq's conversation store: `HQ_STORAGE_ROOT/conversations/<conversation id>/` on hq's own disk, served by hq's relay |
| A task | hq, as today | `container/tasks/<task id>/` in its project's (or a person's own) folder; its attachments included |
| A run's working copy (an artefact's, for one) | none | The run's scratch folder: read-write, private to the run, removed when it ends (section 8) |

**Where a file is kept decides nothing about who sees it.** Who sees a conversation's file follows its record, as for
its messages: the conversation's readers, and for a file of a place's channel, only those who can access that place
([Collaboration](collaboration.md) section 5). A task's conversation is no different. Content from a restricted place
already reaches hq as messages; an artefact from that work is a larger one, kept and filtered the same way.

### 2. A conversation's records

| Record | Holds | Status |
|---|---|---|
| `Conversation`, `ConversationMessage` | The conversation, its home, its messages, each with its source place | Exist; messages gain the source place ([Collaboration](collaboration.md)) |
| `ConversationArtefact` | id, conversation, channel (its place, if any), source place (which may differ from its channel), title, kind, entry file, made by (agent, place), first shown, updated, deleted at, removed by retention | New ([Artefacts](artefacts.md)) |
| `ConversationAttachment` | id, conversation, source place (one field with its channel: the place of the channel it was added in, none in the main conversation), name, kind, type, size, fingerprint, added by, when, message, deleted and removed by retention | New ([Attachments](attachments.md)) |
| `Comment` | id, what it is on (a place's file, an artefact or an attachment), source place, and for an artefact's or attachment's, its conversation and channel; by, when, the part, the file's fingerprint (and, in the Changes view, the pair of fingerprints compared), the words, state (open or resolved), resolved by and when, and when its file was first found missing. A comment on a place's file is the place's, kept here beside the conversation records it can be sent to | New ([Comments](comments.md)) |
| `CommentReply` | comment, by (a person or an agent), when, the words, the conversation and channel it came from or went to, the places an agent's turn read, and, for a reply that moved the comment, the part and fingerprint it moved from | New ([Comments](comments.md)) |
| `CommentSend` | comment, conversation, channel, message, sent by, when, and the person's reply it carried, if any | New ([Comments](comments.md)) |
| `TaskAttachment` | | Goes: a task's files are its folder |

**The record is the truth.** A file in hq's conversation store with no record is never listed, opened or given a
ticket; a record whose file is missing says so. Comments have no files.

### 3. A conversation's files on disk

```text
HQ_STORAGE_ROOT/conversations/<conversation id>/      hq's conversation store: never mounted, written only by hq
├── artefacts/<artefact id>/                          index.html, style.css, images/…   (as published)
└── attachments/<attachment id>/checkout-bug.png
```

- **One folder per conversation**, so removing a conversation is one folder. Items are folders keyed by immutable id;
  names are display labels.
- **Written only by hq**, always as new files created from bytes it holds, never by renaming or hard-linking a file an
  agent made, so no agent keeps a handle on what was published or sent.
- **Sealed at rest** with hq's data key, as message bodies are, so a backup of hq carries ciphertext. Paths are built
  from ids alone, never from a name a person or an agent gave.
- **Disk** is hq's own storage, beside its database, counted and warned about like the rest; it needs room and backups
  for every conversation's files. No pruning by default (section 6).
- **When a site is disconnected**, a conversation's files still open: they are hq's.

### 4. How conversation files are reached

**Browsers open them like every file** (ADR-0153, unchanged): hq checks the person may read the conversation (and, for
a place's channel, that place), signs a ticket, and hq's relay carries the bytes from hq's conversation store. Of hq's storage the relay is given only that store and
the upload folders it already serves, each read-only. The ticket carries the key for the files it names, so the relay can open
what a ticket names and nothing else; it verifies the ticket itself, and refuses a path outside the named folder. A ticket may name one artefact's folder so a multi-file page's relative files load under it
([Artefacts](artefacts.md) §5).

**Uploads** are streamed, one stream per file, the path the file manager's Upload also takes
([Attachments](attachments.md) section 4): hq checks the person and the file, writes it into
`conversations/<conversation id>/attachments/<attachment id>/` with an exclusive create, and then writes the record.
Today's `location.shareFile` is marked deprecated.

**Agents reach them only through tools** ([Artefacts](artefacts.md) §4, [Attachments](attachments.md)): `artefact_new`,
`artefact_open`, `artefact_show`, `artefact_list`, `artefact_copy(id, to)`, `artefact_delete`, `attachment_copy(id,
to)`. Each is scoped by hq to the conversation the worker serves: it reads the worker's own channel and what it
may read of the main conversation ([Collaboration: safeguards](collaboration-safeguards.md) section 1), and never
writes or copies into another channel; copies follow the unit's rule
[R3](../spec.md#rules-every-feature-follows). Each call goes hq, then site, then container: hq receives the tool call
and checks it, asks the site, and the site acts in the run's container, writing by its checked write and reading by
streaming from inside. Publishing streams the working copy's files from the site to hq, which writes them new into its
store; fetching and copying stream them from hq's store to the site, which writes them with its checked write. `to` is required: a destination folder inside the agent's own place under `container/`, where the
site makes a new folder named after the artefact (numbered when taken) for an artefact's copy, the files keeping their names, written by
the site's checked write; a taken name gets a number, never an overwrite. These copies
travel between hq and the worker's site over its content channel; no browser is involved, so ADR-0153 does not apply
to them. Pictures go to the model straight from hq, as today.

### 5. One store: hq's

A conversation is hq's concern, so its files sit with its records, and who gets what is decided by conversation
membership in one place. There is no object store (S3 or similar): hq's own disk is enough for an organisation of the
size the product serves. If hq's storage must grow, an S3-compatible store can be added behind hq's store later, by a
decision record of its own; nothing else changes, since every read and write already goes through hq. hq's own disk
also keeps what no run needs (pictures, covers, the voice cache, library skill sources).

### 6. Deleting and keeping

| Action | What happens |
|---|---|
| Delete an artefact | `deleted at` is set; the files stay. It sits in **Recently deleted** for 30 days with Restore (clearing the date). While marked, no ticket is signed for it and agents' `artefact_list` leaves it out. hq's daily job then removes its folder, files first and row last, so a failure part-way leaves a record of what remains |
| Delete an attachment | Not possible on its own once sent; it goes with its conversation |
| Archive a conversation | Keeps everything; unarchiving brings it back |
| Delete a place, or erase a person's own space | Every conversation record and file whose source places include it is deleted in the same step, in every conversation; the label is never cleared ([Collaboration: safeguards](collaboration-safeguards.md) section 6) |
| Delete a conversation | Permanent, by a conversation admin, confirmed ([Collaboration](collaboration.md)). hq removes the rows, so the files are unreachable at once, then removes `conversations/<conversation id>/` from its store, retrying until it is gone |
| Delete a task | The site removes `container/tasks/<task id>/`, its attachments included, as today |
| Retention | No pruning by default. An organisation admin can turn on a retention setting (off by default) and choose a time: for every conversation with no activity for that time, it moves its attachments and, if the admin ticked it, its artefacts to **Recently deleted** for 30 days, with Restore, as for any delete. Then hq's daily job removes their files; the records stay, marked removed, and the conversation shows "Removed under the organisation's retention policy" where each was. The conversation and its messages stay |

**What changes from today.** A site that cannot be reached no longer blocks deleting a conversation: its files are
hq's. Its work is stopped as today; ending its standing workers' harness sessions on a site that cannot be reached is
retried when the site next connects, rather than refusing the delete.

**Removal is hq's alone.** Rows go first, so a file waiting to be removed is never served. Every sweep (Recently
deleted, retention, unsent uploads) is hq's daily job, which also removes any folder in its store with no record that
is more than a day old (a file is written before its record; the day is a default the architecture may tune). No site
removes or keeps conversation files.

### 7. The project folder

Everything a place holds is one folder. **Under `container/` is what a container gets, read-write; everything beside it
is protected, written only by the platform.**

```text
{storage root}/projects/<project id>/          never mounted itself; created and owned by the site
├── container/                                  THE one mount, at /projects/<project id>
│   ├── files/                                  the place's documents; AGENTS.md, .agents/
│   ├── workspaces/<workspace id>/              a repository's main bound in read-only from code/
│   ├── tasks/<task id>/                        the task's folder
│   ├── members/<person id>/                    each member's agenda and drafts
│   └── clones/<copy id>/                       branches' working copies
├── knowledge/                                  protected: pages/, versions/, changed only through the knowledge gate
└── code/<workspace id>/                        protected: each repository's main
```

**A person's own space**, `users/<person id>/`, has the same shape, without `members/`. It keeps `tasks/` for the
space's own tasks, as today. Its mount is `/users/<person id>`.

**Outside every owner** the site keeps its own folders, unchanged: `homes/`, `run-staging/`, `git-file-reads/` and
`executor/runs/`. Its work folder for building a repository before putting it in place (today `code/.work/`) also
stays outside every owner, on the same disk.

**A new folder's place is a security decision.** A folder added later beside `container/` is protected by default;
inside it, writable by every container of the owner. Where it goes decides whether agents may write it.

### 8. What's mounted

```mermaid
flowchart LR
    subgraph P["(1) projects/&lt;id&gt;/ on the site: never mounted"]
        C["(2) container/<br/>read-write"]
        K["(3) knowledge/"]
        G["(4) code/&lt;ws&gt;/"]
    end
    subgraph X["(5) an agent's container"]
        M["/projects/&lt;id&gt;<br/>files, workspaces, tasks, members, clones"]
        W["/projects/&lt;id&gt;/workspaces/&lt;ws&gt;<br/>read-only"]
    end
    C -->|"(6) the one bind"| M
    G -->|"(7) read-only bind, as today"| W
```

- **(6) One bind per container**: the owner's `container/` at `/projects/<id>` (or `/users/<id>`), read-write, or
  read-only for a run whose role only reads, as today, and for a worker answering in an agent conversation
  ([Agent conversations](agent-conversations.md)). **(7)** Each repository's `main` is still bound read-only from
  `code/<ws>/` over its workspace.
- **The run's scratch folder is the one exception** to one storage bind: a read-write folder private to the run, for its
  working copies, removed when the run ends. It holds nothing of the owner's and no other run sees it.
- **The path inside the container is unchanged.** Agents see `/projects/<id>/files` and the rest as today, so a
  harness's sessions, filed by working directory, still resume (ADR-0074). They no longer see `artefacts/`; their
  prompt describes the artefact tools instead.
- **Mounts are per folder, never per item.** Adding a workspace, a task or a member's folder
  never changes a container's mounts; only a workspace becoming or ceasing to be a repository does, as today.
- **(3) and (4) are never mounted** into any agent's container. Knowledge is reached only through the knowledge
  tools and the knowledge gate. Conversation files are on no site at all; agents reach them only through the tools in
  section 4.
- **The mount set is a function of the owner alone** (ADR-0074), apart from run staging and the run's scratch: every
  container of the owner gets the same storage binds.

### 9. Why it is safe, in ADR-0173's terms

ADR-0173: nothing outside a container acts on a path that runs through a folder any container can write.

1. **`projects/<id>/` is in no container**, so no container can write it, rename in it or plant a symbolic link in it.
   Every path to `knowledge/` and `code/` runs only through folders no container can change, so the
   site may mount, read, write and run git on them.
2. **The bind's source is clean.** `projects/<id>/container` runs through nothing a container writes. Inside the
   container, `container/` is the mount point itself, which cannot be moved or replaced from inside: this is the place
   ADR-0173's "boundary's own folder, mounted whole" holds, one level down.
3. **A symbolic link planted inside `container/`**, say `files/k -> ../knowledge`, leads nowhere inside a container,
   because `knowledge/` is not mounted, and the site never follows it outside (rules below).
4. **Inside `container/`, every site operation is a checked one**: reads and writes by the checked primitives
   (`site/src/agents/runtime/containedFile.ts`), copies and removals by the walk that opens one folder at a time without
   following a link (`site/src/agents/runtime/safeTree.ts`, `site/src/server/storage/boundaryTreeCopy.ts`,
   `locationRemove.ts`). The walk's root is the owner's `container/`, reached from `projects/<id>/`.
5. **Git still runs only in `code/`**, a site-only folder; a workspace becoming a repository is copied out of
   `container/` by the walk first, as ADR-0173 says today.

### 10. The copy-in rule

Wherever the site takes files **from** a folder an agent can write **into** a protected place, the source is
untrusted.

| Operation | Reads from (agent-writable) | Writes to |
|---|---|---|
| `artefact_show` | The run's working copy (its scratch folder) | `conversations/<id>/artefacts/<artefact id>/` in hq's store, written new by hq |
| `artefact_open` | hq's store | The run's working copy: a checked write into agent-writable space |
| `artefact_copy`, `attachment_copy`, Copy to… | hq's store | `container/…`, by the checked write |

The rules:

- **Read only through the checked walk, or by streaming from inside the container.** The walk opens every folder
  without following a link and refuses any symbolic link and any file with more than one hard link, wherever its other
  name is. A stream runs inside the run's own container, where a link can reach only what the container already sees,
  and its output is then held to the same path rules.
- **Every path in a copy is untrusted.** Each is normalised; relative; no `..`, no absolute path, no drive letter, no
  NUL; every part a plain name; within the length limit; and each copy has a per-file size cap and a per-request count
  cap, set in `@agenthix/core` beside the existing upload caps.
- **Refuse whole.** A copy that meets a refused entry publishes or writes nothing, and says which entry and why.
- **Write new.** Into hq's store, hq writes new files from the bytes it received; into a protected folder, the site
  writes new files from the bytes it read. Neither renames, moves or hard-links a source file into place.

### 11. Installations from 0.1: installed again

The owner decided on 25 Nov 2026 not to move stored files into the new shape: 0.2 is a breaking change for stored
files, declared as [versioning](../../../architecture/versioning.md#stored-data) requires, and an installation from
0.1 is installed again, not upgraded. Nothing in the code moves a folder, an artefact, an upload or a task attachment.
The release notes say so before 0.2 ships, with what to do: install fresh, and copy any files worth keeping in by hand.

- **The databases still carry their rows forward.** Every schema change in this unit is a migration that keeps data,
  as the project's rule and the migration check require; only files on disk are not moved.
- **No old path is read as a new one.** With nothing moved, no stored message names a path from 0.1, so the code holds
  no reading of old paths.

## Screens

The high-fidelity screens are being drawn separately; storage adds no screen of its own.

- **A conversation's artefacts list**: Recently deleted, with Restore and "gone in N days" ([Artefacts](artefacts.md)).
  *States:* Empty; a file missing (record with no file), the list still shown from the records.
- **Delete a conversation** (confirmation): Names its artefacts and photos and files the admin can see, counts the rest,
  offers Archive instead. *States:* Deleting while a site is offline succeeds; nothing extra is said to the person.
- **Opening a conversation file**: Nothing new: the file viewer, as for any file. *States:* File missing (record with no
  file); hq's relay not answering (ADR-0153).
- **Files of a place**: a task's Files tab shows `attachments/`.
  *States:* As today.
- **Manage › Settings** (organisation): The retention setting, off by default. *States:* Off; on with its time without
  activity, and whether artefacts are removed too.

On a phone, the same lists and confirmations stack; nothing in storage needs a wider screen.

## What it changes

| Module | Change |
|---|---|
| **hq** | The three new conversation records; the conversation store, `HQ_STORAGE_ROOT/conversations/`, with its write, read and remove paths; deleting a conversation without waiting on any site; Recently deleted and the daily job; the retention setting; dropping `TaskAttachment` and the task-attachment upload |
| **site** | The new layout in `paths.ts` (the only place it is written down), `ownerDir`'s halves, `getKnowledgeDir` (a place's; the organisation's stays) and `getCodeDir` under the owner; the one `container/` bind in `containerRunArgs.ts` and the run's scratch folder; the copy-in walk and stream (publishing streams a working copy to hq); writing a file from hq into `container/` by the checked write; the prompt stops describing `artefacts/` |
| **core** | File refs: a conversation space for artefacts (by folder) and attachments, `artefact` space deprecated; the content-channel messages for publishing a working copy to hq and copying a conversation file into a place; the copy-in path and cap checks |
| **relay** | hq's relay serves `conversations/` from hq's storage, under tickets |
| **console, console-web** | Nothing new |
| **ui** | Nothing new beyond the Artefacts and Attachments lists; the Recently deleted row uses the existing list components |
| **host** | Nothing new: erasing a site already removes its storage (`host/src/lifecycle/erase.ts`) |
| **docs** | `storage-and-placement.md` (layout, knowledge, what lives in hq), `files-and-relays.md` (spaces), the file-sharing and workspace concepts, ADR-0173's decision marked superseded in part by record 1, the knowledge spec's locations, the user guide |

**Records and migrations.** hq: new tables, then `TaskAttachment` dropped by a migration marked breaking
([versioning](../../../architecture/versioning.md#stored-data)). The site's stored layout is a breaking change for
stored files, with no move (section 11), said in the changelog.

**Versioned interfaces.** File tickets gain the conversation space, so the relay protocol and the site protocol move;
new content-channel methods move the site protocol; the `artefact` space and `location.shareFile` are marked
deprecated before removal. The agents' tool list changes with [Artefacts](artefacts.md) and
[Attachments](attachments.md).

**Flags** ([feature flags](../../../architecture/feature-flags.md)). As [the unit's Rollout](../spec.md#rollout) says,
storage ships with 0.2 and is not behind a flag: the layout, the conversation records and hq's conversation store,
since stored files can be in only one shape. What people see over it, and the agents' new tools, ship with it: no flag.

## Security rules

Each is testable.

1. **Protected folders are never mounted.** No agent's container has `knowledge/`, `code/` (except each `main`
   read-only over its workspace), hq's storage or the owner's folder itself among its binds. A container the site
   runs for part of the work (the commit helper, a workflow step) is given `container/`, or a site-only
   folder it alone works on (the commit helper's `code/<ws>/`), never the owner's folder. A test inspects every
   container's binds.
2. **One bind per owner.** An agent's container has exactly one storage bind, its owner's `container/`, plus the
   read-only `main` binds, run staging and the run's scratch folder (private to the run, removed when it ends); adding
   a task, workspace or member folder changes none.
3. **The bind's source runs through no agent-writable folder.** A test replaces entries inside `container/` with
   symbolic links before a container starts and proves the mount and every site operation reach nothing outside.
4. **Only hq writes its conversation store.** No container reaches it; files there are created new from bytes hq
   received, never renamed or hard-linked from a source.
5. **Copy-in refuses links.** A working copy containing a symbolic link, a file
   with a second hard link, `..`, an absolute path, an oversized file or too many files publishes or writes nothing.
6. **`to` stays inside the agent's place**: a destination folder under `container/`, through no link; files keep
   their names and nothing is overwritten; the destination follows [R3](../spec.md#rules-every-feature-follows).
7. **The record is the truth.** No ticket is signed for a file without a live record; a deleted conversation's or a
   Recently deleted artefact's files cannot be opened.
8. **Where a file is kept decides nothing.** Every list, open, ticket and copy of a conversation file is decided by its
   record and the viewer's or caller's access, as for its messages; a file of a place's channel reaches no one who
   cannot access that place.
9. **Deletion leaves nothing reachable.** Rows go first; hq removes the files, retrying until they are gone, and removes
   any folder in its store with no record. Deleting a place removes every conversation file sourced from it.
10. **A read-only run cannot write.** A run whose role only reads, and a worker answering in an agent conversation,
    has `container/` mounted read-only; a write from it fails.
11. **Conversation files are sealed at rest.** No file in hq's conversation store is readable without hq's data key; a
    backup holds ciphertext. A test reads the store's bytes directly.
12. **hq's relay reaches only what a ticket names.** Of hq's storage it is given the conversation store and the
    upload folders it already serves, each read-only, and nothing else; a forged or expired ticket, and a path
    outside the ticket's named folder, open nothing.

## Decisions

Relies on:

- ADR-0173, *Nothing outside a container acts on a path a container can change*: the rule stands; this is how it is
  met without moving protected things out of the owner's folder.
- ADR-0074, *A container is keyed on its boundary and its runner*: one boundary per container, the mount set a function
  of the owner, container paths by id.
- ADR-0153, *Relays carry every file byte, and hq only signs tickets*: conversation files open as every file does.
- ADR-0079, *Access to a boundary is access to all of it*: everything under `container/` is the whole project's.

Amends ADR-0173: its decision read the boundary's folder mounted whole, `main` "never in the boundary's folder", and
"never a path below a boundary's folder"; they now read `container/`, with the container path staying `/projects/<id>`
(ADR-0074).

New decision records, from [the unit's list](../spec.md#decisions): 1, *A run mounts its owner's `container/` folder,
never the owner's folder* (adr-0199); 2, *A conversation's files are kept by hq with its messages* (adr-0200).

## Not in this unit

- An object store (S3-compatible) for conversation files, until hq's storage must grow.
- Moving a place's storage to another site.
- Pruning by size or count, and versions of artefacts.
- A per-conversation or per-place quota.
- Guests' access to conversation files.
