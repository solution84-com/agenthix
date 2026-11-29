---
name: Attachments — spec (part of the unit's spec)
description: A photo or file a person adds to a message belongs to the conversation, kept by hq with its messages; and a task's files are its folder, with Upload in the file manager, so task attachments go.
created: 2026-11-24
author: leang
---

# Attachments

**Status:** Approved by the owner on 25 Nov 2026. Part of [the unit's spec](../spec.md).

## Purpose and outcome

A person adds a photo or file to a message so an agent can see what they mean. Today the file is written into the
conversation's place as an ordinary file of the place, read by everyone in it and changed like any other. The
message points at it by name, so the message can end up pointing at other bytes, or nothing; and it outlives the
conversation that gave it meaning. Tasks keep a second, separate store of attachments on hq's own disk that a run
cannot read.

This part makes an **attachment** what it is: the person's input to a conversation, kept exactly as sent, for the life
of the conversation. It also removes the second store: a task's files are its folder, and the file manager can upload
into any folder a person may work in.

Done when:

- A photo or file added to a message is a `ConversationAttachment` record in hq and a file in hq's conversation store,
  beside it; the message names it by id, and it opens, downloads and takes comments like any
  file.
- Nothing an agent can write can change or remove an attachment; its bytes are those that were sent.
- Deleting a conversation removes its attachments (the confirmation names them); archiving keeps them; no single
  attachment can be deleted.
- An agent copies an attachment into a folder `to` in its own place with `attachment_copy(id, to)`, from any place the
  conversation's lead starts a worker in, keeping the file's name; it reaches only attachments of its own channel and
  the main conversation, and never copies into another channel.
- Copy to… puts a lasting copy in a place's Files. Both follow the unit's rule
  [R3](../spec.md#rules-every-feature-follows) and refuse any other place with the reason.
- A task has one place for its files, `container/tasks/<task>/`; Upload and drop work in any folder a person may work
  in; the `TaskAttachment` table
  and `attach_file` are gone (the tool after its deprecation).
- Two limits, both today's: in the message box, photos (PNG, JPEG, GIF, WebP), PDFs and text files, 10 MB each, six
  per message; through Upload in the file manager, any file type, 10 MB each.

## Today

From the code:

| Today | Where |
|---|---|
| The browser sends the file as a data URL to a Wasp action; hq checks who may speak in the conversation and work in its place, reads the file's kind from its bytes, cleans its name and size, and asks the site to write it | `hq/src/conversations/shared/shareFileAction.ts`, `shareFile.ts`, `onSite.ts` |
| The site (`location.shareFile`) writes it into the place's files, `files/Shared in conversations/<name>`, as a new file; a taken name gets a number (`shot (2).png`) | `site/src/server/storage/sharedFileWrite.ts`, `core/src/storage/sharedFiles.ts` |
| The message keeps `{ name, kind, mime, size }`, the file's name in that folder, not an id | `core/src/storage/sharedFiles.ts` (`SharedFile`, `sharedFilesOf`) |
| Each turn names every shared file in words, and gives the newest four pictures, read back by name, to a model that takes images | `hq/src/conversations/shared/forLead.ts`, `coordinator/turnPictures.ts` (`TURN_PICTURES_MAX = 4`) |
| It is an ordinary file of the place: everyone who can read the place reads it, and agents work on it like any file | the place's `files/` |
| Deleting a conversation leaves the folder as it is | `hq/src/conversations/work/deleting.ts` |
| A task's attachments are `TaskAttachment` rows with the file on hq's own disk under `tasks/<task id>/<uuid>/<name>`; any type, 10 MB; a label | `hq/schema.prisma`, `hq/src/server/hqStoragePaths.ts`, `hq/src/projects/uploadTaskAttachment.ts` |
| A task's attachment is named `attachments/<task key>/<file>` in comments, replies and chips | `hq/src/shared/taskReferences.ts`, `hq/src/files/openTaskAttachment.ts` |
| An agent attaches text only (`attach_file`), and a run cannot read a person's attachment: it sees names | `hq/src/server/controlplane/taskOps.ts` (`attachFileOp`) |
| Deleting a task removes its attachment folder from hq's disk | `hq/src/projects/taskAttachmentFiles.ts` |

What changes, and why: the file is the conversation's, not the place's, so it is kept apart from what agents write; the
message names it by id so it cannot point somewhere else; and a task has one folder, because a run already works there.

## Design

### 1. What an attachment is

| | Attachment | Artefact | File in the place |
|---|---|---|---|
| Made by | A person, in the message box | The conversation's agent | Anyone who works in the place |
| Belongs to | The conversation | The conversation | The place |
| Changes after it is made | Never: it is what was sent | Yes: always the latest | Yes |
| Content kept | hq's conversation store, beside its messages | The same | The place's `container/` |
| Seen by | Whoever can read the conversation (or the conversation's channel it was added in) | The same | Everyone in the place |
| When the conversation is deleted | Deleted with it | Deleted with it | Stays |

Copy to… copies an attachment into a place's Files under [R3](../spec.md#rules-every-feature-follows); the copy is an
ordinary file and belongs to that place.

### 2. The record

`ConversationAttachment`, a row in hq's database (the conversation's other records are in [Storage](storage.md) section
2):

| Field | Holds |
|---|---|
| `id` | Minted by hq: a timestamp and random part, `20261124T101200456Z-3f2e1d0c`, so a folder listing sorts by time |
| `conversationId` | The conversation; deleting it deletes the row |
| `sourcePlace` | The place of the conversation's channel the person was talking in when they added it; none when added in the main conversation, as for a person's message ([Collaboration](collaboration.md) section 4). For an attachment this one field is also its channel |
| `name`, `kind`, `type`, `size` | The cleaned name, `image` or `file`, the type read from the bytes, the byte count |
| `fingerprint` | The SHA-256 of the bytes, taken by hq from what it checked; a comment on an attachment records it |
| `addedBy`, `addedAt` | The person and the time |
| `messageId` | The message that carries it; empty until that message is admitted (the record is written before its message) |
| `deletedAt`, `removedAt` | Empty, or when the organisation's retention setting moved it to Recently deleted, and when its file was then removed |

The record is the truth: a file with no record is never shown, and a record is shown only once its message exists and
only to someone who may read that message.

### 3. Where the file is

```mermaid
flowchart TB
  subgraph hq["hq"]
    R["1 · ConversationAttachment row"]
    H["2 · conversations/&lt;conversation id&gt;/attachments/&lt;id&gt;/&lt;name&gt;<br/>hq's conversation store: no container reaches it"]
  end
  subgraph site["A place's site"]
    C["3 · projects/&lt;place&gt;/container/<br/>the one read-write mount"]
  end
  R -.->|names| H
  H -->|"attachment_copy / Copy to…"| C
```

1. The record says what the attachment is and who may see it.
2. The file is kept in hq's conversation store, where [Storage](storage.md) section 1, the one table of where files
   live, says, whatever the home or the channel it was added in; hq writes it, and no agent can touch it. One folder per
   attachment, named by its id, so two files with one name never meet. hq's relay serves it under a ticket.
3. A copy that an agent or a person made is an ordinary file in the place, and the place's.

### 4. How one is added

```mermaid
sequenceDiagram
  participant B as 1 · Browser
  participant Q as 2 · hq
  participant S as 3 · hq's conversation store
  B->>B: pick, paste, drop or take a photo: kind and size checked, shown in the tray
  Note over B: Send
  B->>Q: upload each file, with the conversation and the channel
  Q->>Q: may this person speak here? kind from the bytes, name cleaned, size, fingerprint
  Q->>S: stream the bytes: write the file into the attachment's own folder
  S-->>Q: written
  Q->>Q: write the record (no message yet)
  Q-->>B: the id
  B->>Q: send the message carrying the ids
  Q->>Q: admit the message and link its attachments, in one step
```

1. **The tray, as today.** A person picks, pastes, drops or takes a photo. The browser checks kind and size and shows
   it. Nothing leaves the browser until Send.
2. **On Send, each file is uploaded the way a file is uploaded into a place**, one stream per file (not a data URL in
   an action): hq checks, writes the file into its store with an exclusive create, and writes the record. hq works the kind out from the file's
   bytes, never from its name or the browser's type (`sniffSharedContent`), cleans the name to one plain segment ending
   in the extension its content gives it (`cleanSharedName`), and refuses anything but the listed kinds, a file over
   10 MB, an empty file, and a seventh in one message.
3. **Who may add one:** someone who may speak in the conversation (`requireConversationSpeaker`). They no longer need to
   be able to work in the place, because the file does not go into the place's Files. In a place's channel they must
   also be allowed to read that place.
4. **The message carries the ids.** Its body holds `attachments: [{ id }]`; the name, kind, type and size are read from
   the record, so there is one source of truth. If sending fails, the uploaded attachments stay with the unsent message
   and are reused when the person sends again: they are not uploaded twice. An uploaded attachment whose message is
   never sent is removed after 24 hours by hq's daily job, with its file; until then only its
   adder can see it. (The 24 hours is a default the architecture may tune.)
5. **A failure at any step leaves nothing shown.** If the file cannot be written, hq writes no record and tells the
   person. If the record cannot be written after the file was, hq removes the file; a file left behind is removed by
   hq's daily job ([Storage](storage.md) section 6).

### 5. How it is read

- **A person opens or downloads it** in the file viewer like any file: hq checks the person may read the conversation
  (and, for a place's channel, that place), signs a ticket, and hq's relay carries the bytes from hq's store
  (ADR-0153). The download is always
  an attachment-disposition octet stream, as every download is (`docs/architecture/files-and-relays.md`).
- **The viewer's ⋯ menu:** Open, Copy to…, Download, Message…; comments are behind *Comments · n* in the bar (below). There is no Delete.
- **Comments.** An attachment opens in the full-screen view, so it takes comments. The comment points at it as
  `{ "attachment": "<id>" }`, its source place is the attachment's, it is seen by whoever can read the part of the
  conversation the attachment is in, it is sent only to that conversation, and it records the attachment's fingerprint. An
  attachment never changes, so a comment on one is never *Part changed* and is never moved by an agent's reply; it
  goes when the attachment's file is removed, by the retention setting or with its conversation ([Comments](comments.md)
  section 5).

### 6. What the model and the agent get

- **The turn names every attachment by id and name** (`attachment 20261124T101200456Z-3f2e1d0c: checkout-bug.png, a
  picture`), so the agent can ask for it whatever the model sees.
- **Pictures go to the model with the turn, as today: the newest four** (`TURN_PICTURES_MAX`). hq reads each from its
  store by the record, checks its bytes again, and gives it to a model the catalogue says takes images;
  a text-only model is told, and the message is marked as not seen, as today. A turn for a place's channel gets that
  channel's attachments and those of the main conversation every reader of that channel may see; a main-conversation
  turn gets the main conversation's ([Collaboration: safeguards](collaboration-safeguards.md) section 1).
- **`attachment_copy(id, to)`** copies an attachment into a folder in the agent's own place, when real work needs the
  file (a script over a table, a PDF read with the agent's own tools).
  - `to` is required, with no default: a destination folder inside the agent's own place, under `container/`. The copy
    keeps the attachment's name; the site writes it with its checked write, and a taken name gets a number (`shot
    (2).png`), never an overwrite.
  - It works from any place the conversation's lead starts a worker in. The worker is on the site of its place; hq
    reads the file from its store and streams it to that site, which writes it.
  - hq checks the caller is working for that conversation, that it may read its place, and that the attachment belongs
    to the **caller's own channel or, with no source place or its own place's, the main conversation**. Any other id is answered exactly as an
    unknown id, and nothing is copied into another channel.
  - The destination follows [R3](../spec.md#rules-every-feature-follows); otherwise the copy is refused: "This came
    from Payments; copy it there, or share it first".
  - The copy is the place's file from then on, under what a project shares: it is read by everyone in the place and
    stays when the conversation goes.
- Agents have no tool to change or delete an attachment, and none to list another channel's.

### 7. Copy to…

A person copies an attachment into a place's Files when it should outlast the conversation. **Copy to <place>…** follows
[R3](../spec.md#rules-every-feature-follows): for one added in a place's channel, that place; for one added in the main
conversation, any place the person may write (with a home, typically the home). The folder picker opens over those
places, with no default folder: the person picks one. hq checks they may work in the destination, and the site writes
the copy with its checked write; a taken name gets a number. It is a person's act, under their name, and the picker
names the file and the destination before it copies. A copy kept in a place is that place's file, read by everyone in it
([Collaboration](collaboration.md) section 2). The attachment stays in the conversation.

### 8. Clearing

- **Kept for the life of the conversation.** No expiry of its own, and no deleting a single attachment once its message
  is sent.
- **No automatic pruning** unless an organisation admin turns on the retention setting ([Storage](storage.md) section 6;
  off by default). For conversations with no activity for the chosen time it moves their attachments to Recently deleted
  for 30 days, with Restore, as for any delete; then hq's daily job removes the files, each record
  stays, and the message shows "Removed under the organisation's retention policy".
- **Deleting the conversation** deletes its attachment rows with it, and hq removes the conversation's folder from its
  store, retrying until it is gone ([Storage](storage.md) section 6). The confirmation names the
  attachments and offers **Archive** instead. Copies made by an agent or a person are the place's files and stay.
- **Archiving keeps everything.** Copies made with Copy to… are ordinary files and are never affected.
- A person erased from the organisation (ADR-0100) is erased as the conversation's other records are. An attachment is
  the conversation's, so in a conversation that remains its file stays, shown as "added by a former member".

### 9. Today's uploads

Nothing is moved: `files/Shared in conversations/` is not carried into 0.2, which is a breaking change for stored
files; an installation from 0.1 is installed again ([Storage](storage.md) section 11).

### 10. Tasks: no attachments, just the task's folder

A task already has a folder, `container/tasks/<task>/`, where its runs work and which is the task page's Files tab. It
becomes the only place for a task's files.

| | Today | After |
|---|---|---|
| Where a task's files are | Two places: attachments on hq's disk, working files in the task's folder | One: the task's folder |
| A person adds a file | Attach, on the task page: hq's disk, any type, 10 MB | **Upload** in the Files tab, into the folder they are looking at; or drop files on it |
| An agent hands over a file | `attach_file`, text only | It writes the file in the task's folder with its own tools and names it in a message, where it shows as a chip. Any type |
| A run reads a person's file | It cannot | Directly, in its folder |
| A person opens or downloads one | hq's relay from hq's disk | The viewer, from the site, like every file in a place |
| The task is deleted | hq removes its attachment folder | The site removes the task's folder, as today |
| Labels | A label on an attachment | Gone: the folder or the file's name says it |

**Upload in the file manager** is for any folder of a place a person may work in: a task's folder, the place's Files, a
workspace.

- hq checks who may write there (`assertLocationAccess(…, 'work')`), then streams the file to the site, which writes it
  with its checked write, because agents can write these folders (ADR-0173). A taken name gets a number, never an
  overwrite.
- The limits are today's for task attachments: any file type, up to 10 MB each, a name that is one plain segment
  (`attachmentFileNameProblem`). Several files may be dropped at once; each is checked and written on its own, and one
  failing does not stop the others.
- It is not an agent-facing change: agents already write these folders directly.

**Today's task attachments are not moved**: an installation from 0.1 is installed again, and the `TaskAttachment`
table is dropped by a migration marked breaking ([versioning](../../../architecture/versioning.md#stored-data)).

**`attach_file` is deprecated** (the deprecation mark of `docs/architecture/versioning.md`). While it lives it writes
the file into `container/tasks/<task>/attachments/` through the site's checked write, with no row, and answers the
file's new reference. `get_task_details` lists no attachments: its `attachments` field is kept, empty and marked
deprecated, for one minor release.

What hq keeps on its own disk after this: every conversation's files (its conversation store), and what no run needs
(pictures, covers, the voice cache, the Library's skill sources). Task attachments are no longer among them.

## Screens

The high-fidelity screens are drawn separately; this names them and the states each must show.

- **Message box**: The tray above the words: a photo as a thumbnail, any other file as a chip, each with a remove mark;
  Add (photo or file, Take a photo on a phone); sending with no words. *States:* Empty; one to six; a seventh refused;
  wrong kind or over 10 MB refused when added, saying which and why; uploading (progress on each); one upload failed
  (that file says so, with Try again and Remove; the message is not sent); sent, with the unsent message keeping its
  attachments after a failure.
- **A message with photos and files**: Thumbnails and chips under the person's words. *States:* An attachment hq's relay
  can't serve right now ("Can't be reached right now"); a text-only model ("Not seen by <model>", as today); in a channel the
  person cannot read, nothing.
- **The file viewer on an attachment**: The file, its name, who added it and when, with the ⋯ menu: Open, Copy to
  <place>…, Download, Message <agent>… *States:* An image, a PDF and a text file; a comment on it; a failure to load
  saying so, with Try again.
- **Copy to…**: A folder picker over the attachment's source place (or, for one with no source place, the places the
  person may write), the file's name and the destination, Copy. *States:* Another place refused: "This came from
  Payments; copy it there, or share it first"; name taken ("copied as shot (2).png"); no place the person may work in (the
  item is absent); site not connected; done, with Open in <place>.
- **Delete the conversation**: The confirmation naming its messages, artefacts and the photos and files added to it,
  saying what stays, with Archive instead and Delete. *States:* As today, plus the attachments' names; for a channel the
  person cannot read, counted, not named.
- **The task page's Files tab**: The task's folder, **Upload** and a drop area, Download in the viewer; no Attach, no
  labels. *States:* Uploading each file; one failed; a name numbered; a folder the person may only read (Upload absent);
  a site not connected.
- **The file manager** (a place's Files, a workspace): **Upload** and drop on the folder shown. *States:* As above;
  dropping on a subfolder uploads there.

On a phone the tray scrolls sideways, **Take a photo** opens the camera, the viewer takes the whole screen, and Upload
opens the system picker (drop is a desktop gesture).

## What it changes

| Module | Change |
|---|---|
| `core` | `ConversationAttachment` types and the attachment id; `attachments: [{ id }]` on a person's message body, `shared` kept readable and deprecated; the site method for writing a file from hq's store into a place (shared with [Artefacts](artefacts.md)); `location.shareFile` and `SHARED_FOLDER` deprecated, then removed; a task-folder upload method on the site |
| `hq` | The `ConversationAttachment` table and its migration; the upload route and its checks; the message admission linking attachments; turn pictures and `forLead` read by record; `attachment_copy` and its channel check; Copy to…; deletion removing the rows and the files; hq's daily job for unsent uploads; the attachment's place in hq's conversation store, its file route and ticket; the viewer's attachment address and its ⋯ menu; the upload route and Upload in the file manager; `TaskAttachment`, `uploadTaskAttachment`, `getTaskAttachments`, `TaskAttachments.tsx`, `taskAttachmentFiles.ts` and the attachment relay route removed; `erasePerson` and the demo guard's upload limits moved to the new upload route; `attach_file` and `get_task_details` as above |
| `site` | Writing a copied attachment into a place with its checked write; the task-folder checked upload; the check that a task folder's removal covers `attachments/` |
| `ui` | None: the tray, chips, Upload and the drop target are hq's own components (the Fleet Console has no file manager), so they stay in `hq` |
| `relay`, `host` | None: the relay already carries every file's bytes under a ticket (ADR-0153) |
| `console`, `console-web` | Nothing new |

**Records and migrations.** One new table, one migration that adds it with no rows to carry. The `TaskAttachment` table
is dropped by a migration marked breaking, its footer saying that 0.1 installations are installed again and their
files are not moved ([Storage](storage.md) section 11).

**Versioned interfaces** (`docs/architecture/versioning.md`):

- The message body gains `attachments`: the client protocol moves a minor. A client on the earlier minor is sent the
  earlier shape (name, kind, type, size) beside the ids so it still shows the message; it cannot open the file, and
  says so.
- The site protocol moves a minor for the new methods; `location.shareFile` is marked `@deprecated` and stays for the
  deprecation period.
- `attach_file` is marked deprecated; `get_task_details`'s `attachments` is empty and marked deprecated.

**No flag.** As [the unit's Rollout](../spec.md#rollout) says, the record, hq's conversation store and the streamed
upload ship with 0.2, not behind a flag, and so does everything people see and the new agent tool: the message box's
photos and files stored as attachments, the Photos and files list, Copy to…, `attachment_copy` and the file manager's
Upload, in a task's own files and in any other folder a person may work in. The attachments flag they were built
behind was removed before the owner's walk.

## Security rules

Each is testable.

1. **Nothing an agent can write reaches an attachment.** It is kept in hq's conversation store, which no container
   reaches; no agent tool writes, replaces or deletes one.
2. **The record is the truth.** A file with no record, or a record with no message, is never shown to anyone but its
   adder.
3. **A file's kind comes from its bytes.** A file that is not a listed kind is refused whatever its name or type; a
   picture is checked again when it is read for the model.
4. **A name is one plain segment** and is written under a folder named by id: no `..`, no separator, no control
   character, no way to reach another attachment.
5. **Reading needs reading the conversation, and for a place's channel, that place.** An attachment added in a place's
   channel is not listed, opened, ticketed, commented on or copied for someone who cannot read that channel.
6. **Every tool is scoped to the caller's channel.** `attachment_copy` reaches only attachments of the caller's own
   channel and, of the main conversation, those with no source place or its own place's; any other id is refused as an
   unknown id; nothing is copied into another channel; a worker's turn gets only those pictures.
7. **Where a file is kept decides nothing.** Every attachment sits in hq's store; who may list, open, ticket or copy one
   is decided by its record, as rule 5 says.
8. **`to` is required: a destination folder in the agent's place, under `container/`; the file keeps its name.** A
   `to` outside it, absolute, with `..`, or through a link is refused; the site writes with its checked write; a taken
   name is numbered, never overwritten. The destination follows [R3](../spec.md#rules-every-feature-follows).
9. **Upload into a place needs work access to that folder**, checked by hq; the site writes with its checked write
   (resolve once, open once, confirm the open file), refuses a link or a file with more than one hard link in the
   path, and never overwrites.
10. **The size limit is enforced three times:** the browser, hq as it streams, and the site as it writes; a stream that
    ends short or runs long writes nothing.
11. **Copy to… is a person's act** with the file's name and destination shown first; it is never done by an agent. It
    follows [R3](../spec.md#rules-every-feature-follows); any other destination is refused.
12. **A conversation's deletion cannot leave a reachable file:** rows go first, so a folder still waiting for removal
    has no record and is never served.

## Decisions

Relied on:

- ADR-0042 — HQ is the organisation's own: records are rows in hq.
- ADR-0153 — Relays carry every file byte and hq only signs tickets: how attachments open and download.
- ADR-0173 — Nothing outside a container acts on a path a container can change: the checked write into a place.
- ADR-0079 — Access to a boundary is access to all of it: a place's channel and its files.
- ADR-0060 and ADR-0095 — Authority comes from the boundary; a run is on behalf of whoever started it: `attachment_copy`
  writes into the place the worker is in, for the person it runs for.
- ADR-0100 — Leaving deactivates; erasing is separate.

New decision records, from [the unit's list](../spec.md#decisions): 2, *A conversation's files are kept by hq with its
messages* (adr-0200); 5, *A person's photos and files belong to the conversation, named by id*; 6, *A task's
files are its folder, and the file manager uploads*.

## Not in this unit

- Deleting a single attachment, an expiry of its own, and retention that is on by default.
- Attachments from outside the conversation's people (a guest; a link), and a person erasing one of their own
  attachments.
- Editing, annotating or replacing an attachment: it is what was sent; a comment is the way to talk about a part of it.
- Uploading folders, and uploads larger than 10 MB.
- Attachments on a task's conversation beyond what a conversation has: they are conversation attachments like any
  other; the task's folder is for the task's files.
- Labels on files.
