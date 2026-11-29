---
name: Comments — spec (part of the unit's spec)
description: How a person points at part of any file or artefact and says something about it, for everyone who sees it: the record, a comment's thread of replies, what a comment can point at, its life and clearing, Comments and Chat as two modes of one panel, sending a comment to a conversation, re-finding when the file changes, and the agent's reply, which moves the comment's pin with its change.
created: 2026-11-24
author: leang
---

# Comments

**Status:** Approved by the owner on 25 Nov 2026. Part of [the unit's spec](../spec.md).

## Purpose and outcome

A person reviewing what an agent made, or any file in a place, wants to point at the exact part (an element of a page,
lines of code, a paragraph, a cell, a box in a diagram, some words in a PDF, an area of an image) and say what to
change, the same way for every kind of file. Others who see the same file should see what was said, and an agent
should be able to act on it when a person asks.

A **comment** is a thread on one part of a file or an artefact: its first entry is a person's words about that part,
and replies follow. It **belongs to what it is on** and stands on its own: everyone who can see that file or artefact
sees its comments, like comments in a shared document. A conversation only **refers to** comments: a person sends one
to a conversation, with a message; the agent there makes the change, replies in the comment's thread and moves the
comment's pin to where the part now is. The person then resolves it, or replies for another round in the same thread.
The file itself carries nothing.

Done when:

- In the full-screen view, a person can open Comments mode on a Markdown file, a text file, a code file, a JSON file,
  a table, an image, a PDF, an HTML page and a diagram, press ＋ Add, select a part with that renderer's own anchor,
  write words and press Add; the comment is then seen by everyone who sees the file.
- *Send to chat* on a comment switches the panel to Chat with the comment as a chip in the message box; pressing Send
  sends the message with every comment chip in it. The agent's turn holds each comment's file, part, words and thread
  so far, and a picture of the part for an image. Pages and PDFs carry the part's words and no picture (the owner's
  decision, 25 Nov 2026: a picture there would need a renderer running on the site).
- The agent can list the comments sent to its conversation and reply in a comment's thread; in the same reply it may
  move the comment to where its part now is, in the file its turn changed, and does whenever its change moved or reworded
  the part, so the pin follows the change. An open comment the agent has answered waits for a person. Only
  a person resolves a comment; a person's reply in the thread goes straight to the conversation the comment was sent
  to, and the next round happens in the same thread, on the moved pin.
- An agent's reply shows on the comment to those who see it, as the one rule allows (section 8).
- One comment can be sent to several conversations, and each send is shown on it. Resolved is final: a comment is not
  reopened, and something that comes back is a new comment.
- A comment on a file in a place is seen by everyone who can access that place; a comment on an artefact or an
  attachment only by those who can read the part of the conversation that record is in. A comment is sent only into
  a part of a conversation whose readers can all see it.
- When the file changes by anything other than an agent's reply, a pin moves to its part when the part is found, and
  otherwise the comment reads **Unpinned** (what it pointed at was removed; hover says what it was); when the file is
  gone it reads **Unpinned** too, with words saying the file is gone, and the comment is removed once the site confirms it.
- A resolved comment shows under Resolved for 30 days and is then removed; a message that carried it keeps its own
  copy, so its chip still reads, as "resolved and cleared".
- A part proposed from inside a page is marked on the Add form; nothing is posted without the person's Add, and
  nothing reaches an agent without the person's Send or reply.

## Today

There are no comments on files. What exists, from the code:

- **Renderers.** `ui/src/files/registry.ts` lists seven renderers (Markdown, text, code, JSON, table, image, PDF);
  `core/src/files/kind.ts` (`chooseFileKind`) picks the kind. An HTML file is a code file, so it opens as source. A
  renderer is given only the file's facts and a way to read its bytes, and can only draw
  ([ADR-0155](../../../adr/adr-0155-a-file-is-drawn-only-by-a-renderer-behind-one-boundary.md);
  `ui/src/files/renderer.ts`, `core/src/files/contract.ts`). It has no way to offer a selection to anything outside it.
- **The file viewer** draws a file over the main area with the conversation beside it (`hq/src/storage/pages/viewer/`,
  [files in the browser](../../../architecture/files-in-the-browser.md#the-file-viewer)). This unit replaces it, for
  anything opened to look at, with the full-screen view of [Artefacts](artefacts.md) section 6, whose top bar holds
  the actions. In this document *the bar* is that view's top bar, and *the renderer's frame* is the sandboxed frame an
  HTML page or a PDF is drawn in; a *framed renderer* is one drawn in a renderer's frame.
- **A file's version** is its size and modified time (`fileVersion` in `core/src/files/contract.ts`); there is no
  content fingerprint.
- **A person's message** carries text, an optional picked skill and shared photos and files
  (`SendConversationMessageArgs`, `core/src/client/conversation.ts`); its body is encrypted JSON
  (`ConversationMessage.body`, `hq/schema.prisma`). It carries no reference to anything that points into a file other
  than a chip in its text.
- **Conversation tools** are defined once in hq's control-plane registry behind one permission check, and a turn calls
  them with that turn's capability ([conversation layer](../../../architecture/conversation-layer.md)).
- **The word "comments"** in the Tasks tool today means the messages in a task's discussion
  (`ui/src/tasks/CommentsSection.tsx`, `TaskComment` in `hq/schema.prisma`). That is unrelated to this feature, and
  renaming it is outside this unit. In this document a comment is always the kind defined here.

What changes: files and artefacts gain comments, each a thread, that everyone who sees them reads; the full-screen
view gains a Comments mode that every renderer takes part in; a person's message can carry comments; and the agent
gains two tools, one to list and one to reply.

## Design

### 1. Where comments sit

Each comment is one row in hq's database, `Comment`, naming what it is on; each reply in its thread is a
`CommentReply` row; each time it goes to a conversation, a `CommentSend` row records that. Rows, not a field inside a
message or the file, so a comment can be read by everyone who sees the file, gather replies and move after it was
sent, and be sent more than once. hq decides who reads them. The files comments point at stay where they are: a
place's file on that place's site, an artefact or attachment in hq's conversation store.

```mermaid
flowchart LR
    V["(1) Full-screen view<br>Comments mode"] -->|"add, reply, resolve"| H["(2) hq<br>Comment, CommentReply and CommentSend rows"]
    H -->|"pins, threads and list for the open file"| V
    V -->|"Send to chat, then Send; or a reply"| H
    H -->|"turn is built: ids expanded"| A["(3) The agent's turn"]
    A -->|"comments_list, comments_reply"| H
    H -->|"fingerprint, picture of the part, quote of a moved part"| S["(4) The file's site"]
    V -->|"file bytes, as every file"| R["(5) Relay"]
    R --- S
```

1. **The view** (hq's page, with each renderer) draws pins and threads and offers Comments mode. It reads a file's
   bytes through the relay as it does today
   ([ADR-0153](../../../adr/adr-0153-relays-carry-every-file-byte-and-hq-only-signs-tickets.md)).
2. **hq** holds the rows and checks every action against who may see what the comment is on (section 8).
3. **The agent** receives comments inside its turn when a person sends them or replies to them, and reaches the
   comments sent to its conversation through two tools ([Comments: the agent's side](comments-agents.md)).
4. **The site** gives a file's fingerprint when it is opened, cuts the picture of an image's area when a turn is built,
   and reads the quoted text of a part an agent moves the comment to.
5. **The relay** carries file bytes only; no comment passes through it.

### 2. The record

Three rows in hq: a **`Comment`** (what it is on, its source place, the author, the part, the file's fingerprint, the
words, open or resolved, and when its file was first found missing); a **`CommentReply`** per reply in its thread (a
person or an agent, the words, where it came from or went, the places an agent's turn read, and where an agent's move
took the pin from); and a **`CommentSend`** per message that carried it (the conversation and its part, the message,
and the person's reply it carried, if any). The words, parts and replies are encrypted at rest; caps are set once in
core. Until a comment is first sent its author may edit or delete it; a reply's author may edit or delete it until
someone answers it; a part
changes only by an agent's move (section 10). **A message keeps its own copy** of each comment it carried, as the turn
received it, filtered like the comment at every read, so an old chip still reads after the comment is removed. The
fields, an example, the caps and the copy are in [Comments: the record](comments-record.md).

### 3. What a comment can point at

Any file the view draws, named by what it is, never by a site path alone.

| The file | How the record names it | Who sees its comments (section 8) |
|---|---|---|
| A file in a place (a project, or a person's own space), a task's folder included | `{ "place": "<project id>", "path": "files/README.md" }` | Everyone who can access the place |
| An artefact | `{ "artefact": "<id>", "path": "index.html" }`, by the artefact's id, so renaming its title changes nothing | Whoever can read the part of the conversation it is in |
| A photo or file added to a conversation | `{ "attachment": "<id>" }`; an attachment is one file | As for an artefact |
| A file at an earlier version, in the Changes view | The same, with `versions`: the pair of fingerprints the view compares | As for the file |

Not in this feature: a live app (set aside as its own feature). A copy made with *Copy to…* and
a Share snapshot are new files and start with no comments.

When a comment is added, hq checks that the person may see what it is on and may post there (section 8). A comment
sent to a conversation whose agent cannot work in the file's place still reaches the agent, which says so when it
cannot act there; work there starts only for a person who can access it ([Collaboration](collaboration.md) section 6).

### 4. The part, by renderer

Every renderer offers its most exact anchor (an element of a page, lines, a block, a key, a cell, a box, a PDF's text),
and drawing an area works on anything. The table of parts, what the agent receives for each, the picture of an image's
area, how a framed renderer reports a pick, and the comment capability each renderer entry gains (`pick`, `locate`,
`pin`, `reveal`) are in [Comments: the part and re-finding it](comments-parts.md) section 1.

### 5. A comment's life

```mermaid
stateDiagram-v2
    [*] --> open: (1) Add, after a part is picked and words written
    open --> open: (2) sent or replied to, and an agent's reply may move its pin
    open --> resolved: (3) a person resolves it
    resolved --> [*]: (4) removed 30 days after it was resolved
    open --> [*]: (5) deleted by its author while never sent, or gone with its file
```

| State | How it gets there | Pinned on the file | Who can change it |
|---|---|---|---|
| `open` | A person presses ＋ Add, picks a part, writes and presses Add. It is posted at once for everyone who sees the file | Yes | Its author edits its words or deletes it, until it is first sent. Anyone who may post (section 8) sends it, replies or resolves it. The agent of a conversation it was sent to replies, and may move it in that reply |
| `resolved` | A person who may post presses Resolve. The thread is closed | No: listed under Resolved, with its thread and sends, for 30 days | Nobody: resolved is final |

- **An open comment whose latest reply is an agent's waits for a person.** No badge says so (the owner, 28 Nov): the
  latest reply's picture and name show whose turn it is, and Resolve accepts it.
- **Sending** records a `CommentSend` and never changes the comment's state. The panel row says "sent to Launch plan"
  in its thread for each send (the list's tile shows **Mentioned** only while the comment is in the message box). One comment may be sent to several conversations, and to the same one again.
- **Only a person resolves.** An agent's reply never resolves a comment; if its reply finishes the request, the comment
  stays open until a person resolves it or replies.
- **Resolved is final.** There is no reopening: something that comes back after a resolve is a new comment.
- **Sending is one step with the message** (section 6). If admission of the message fails, no send is recorded.
- **Clearing.** An open comment stays until it is resolved. A resolved one is removed for good 30 days after it was
  resolved, by hq's daily job, as for Recently deleted ([Artefacts](artefacts.md)). A comment goes with its file:
  - **On an artefact or an attachment:** removed when that record's files are removed (after Recently deleted, under
    the retention setting, or with its conversation). Restoring the artefact within Recently deleted keeps them.
  - **On a place's file:** hq cannot see a file deleted inside a place, so when it learns the file is gone (the site
    answers that it is missing, as section 9 describes) it sets `missingSince` and the comment reads **File missing**.
    If the file is back, the mark is cleared. hq's daily job asks the site again about every comment marked missing and
    removes those whose file the site confirms is gone, within a day; a site that does not answer removes nothing. A
    renamed or moved file looks the same as a deleted one, so its comments go too: they are tied to the old path.
  - **With its place:** deleting a place removes its comments.
- **Deleting a conversation** removes its sends, and the replies its agents wrote, from every comment; a person's
  replies stay on the comment, and a move an agent made stands.
- **A chip outlives its comment.** Once a comment is removed, a message that carried it shows the chip from its own
  copy (section 2): the words and the part, as the agent received them, reading "resolved and cleared" (or "cleared
  with its file"), opening no pin.

### 6. Comments and Chat: the one right panel

The full-screen view ([Artefacts](artefacts.md) section 6) has one right panel with two modes, never shown together.
*Comments · n* and *Chat* sit side by side in the bar; pressing one shows its panel, pressing it again closes it; `n`
is the open comments on this file.

**Comments mode** shows the comments on what is open, the same set wherever it is opened from:

- **The header says who sees them**: "Comments · seen by everyone in Storefront" on a place's file; "seen by the
  members of Launch plan" (or "of Launch plan's Payments channel") on an artefact or attachment.
- **Open | Resolved**, with counts, and **＋ Add**: pick a part (each renderer its own way, section 4), write, Add.
- **Each comment is a card** (the design system's clickable card; the chosen one an ink edge, never a grey fill), at
  most four lines so a long round stays readable as a list (the owner, 28 Nov): the number, the part's name on one
  line, the **Unpinned** chip when it has no pin (its words on hover or press), the time; the comment, two lines, with
  *Show more* opening it in place; the latest reply only, two lines, with its author's picture and name; a footer with
  **Mention** (puts the comment in the message box; **Mentioned** while it is there), the number of replies and **Open
  thread ›**. The whole card opens its thread.
- **The thread**, in the panel and on a pin's card: the comment first, with each conversation it was sent to, then each
  reply in order, each with its author's picture and name; Mention, Resolve and ⋯ are here. An agent's reply that moved the comment says so under its words ("moved from line 12",
  with the part's old text). Under the thread, while it is open, a **reply box** and **Resolve**. A resolved thread
  shows who resolved it and when, with no reply box.
- **The reply box goes to a conversation.** When the comment was sent to a conversation, a person's reply goes
  straight to it, in the part it was sent in, as a message carrying the comment and the reply; there is no second
  Send to chat. The box says where ("goes to Launch plan"). If it was sent to several, the box asks which, starting at
  the latest. It offers only conversations the person can read and may post in; when there is none (the comment was
  never sent, or only to conversations the person cannot post in), the box says "stays on the comment" and the reply
  is posted on the thread alone. Send to chat stays on the row for starting a new conversation's work.
- **Pins on the page**, numbered as in the list. Selecting a row outlines its part; selecting a pin selects its row.
  A pin opened shows its card: the thread, with the same reply box, Send to chat, Resolve and ⋯, so a comment can be
  answered from where it sits on the page. **Comments at the same spot** (pins that would overlap) are drawn as one
  pin with a count; its card shows each thread, one under the other.

**Send to chat is per comment.** It switches the panel to Chat, on the conversation the Chat rule picks ([Artefacts](artefacts.md)
section 6: an artefact's own conversation, the conversation the file was opened from, or *Talk about pricing.md in…*),
and puts the comment as a removable chip in the message box. Sending another, from the list or its pin, adds its chip
beside the first, so one message carries several (at most 30). Nothing reaches an agent until the person presses Send.

- **Where it can go** is section 8's rule. A comment that may go only into a place's channel switches Chat to that
  channel, and its chip says so ("goes with a message in the Payments channel"); a conversation where it cannot go at
  all is not offered.
- **Send** takes the message and the comment ids. hq checks each comment is open, is one the sender may see, and fits
  the part of the conversation the message is sent in, then admits the message, with its copy of each comment, and
  records one `CommentSend` per comment, together. Sending twice with the same client message id changes nothing the
  second time (as for any message). If any comment fails a check, the message is refused whole and the box keeps
  everything.
- **A reply sent from the thread** is the same step for one comment: hq checks the comment is open, the person may see
  it and may post in that part of that conversation, that the comment was sent there, and that the comment still fits
  that part (section 8): when the part's readers have changed and can no longer all see it, the reply goes into the
  comment's place's channel of that conversation instead, and the box says so; then admits the message
  (the reply's words, with the comment as a chip), records the `CommentReply` and its `CommentSend` together, and the
  agent there answers as it answers any message. If a check fails, nothing is posted and the box keeps the words.
- **A comment chip in a sent message** opens Comments mode at that comment, its part outlined, while the comment
  exists; after it is removed, the chip reads from the message's copy (section 5). Every reader of the message could
  see the comment when it was sent (section 8); the chip, its copy included, like every surface, is filtered again at
  each read, so a reader who later loses access, or joins without it, sees nothing of it.

**Opened from the Files tool**, where a file opens in place beside its folder tree, the file's header shows
*Comments · n*; pressing it opens the file in the full-screen view in Comments mode.

### 7. Comments carry no authority

- A comment is a request from its author, in the author's words. It has no more reach than the same words in a message:
  the agent acts for the person whose message started the turn, with the authority of its place and that person
  ([ADR-0082](../../../adr/adr-0082-a-conversation-acts-with-its-current-turns-authority.md),
  [ADR-0095](../../../adr/adr-0095-a-run-is-on-behalf-of-whoever-started-it.md),
  [ADR-0060](../../../adr/adr-0060-authority-comes-from-the-boundary.md)).
- **A person may send someone else's comment, or reply to it.** The turn acts for the sender; the comment and each
  reply are presented in their authors' words, under their authors' names, never as the sender's and never with an
  author's authority.
- **The quoted part is file content, not an instruction.** The turn presents it as a quotation, marked as text from the
  file, apart from the person's words. A page that puts instructions into an element's text gets them quoted, nothing
  more. An agent's reply in the thread is presented as that agent's words, never as a person's.
- **Nothing reaches an agent without a person's Send or reply.** A page can propose only *where* a comment points; it
  cannot write the words, press Add, Send or reply, or change any state.
- **A part proposed from inside a page is marked** on the Add form with a plain line, "Picked on the page: ‘…’", the
  part's quoted text exactly as it will be posted (not a warning: on a page every pick is made inside it), and the part
  is outlined while it is picked, so a person spots a pick they did not mean to make and cancels it.
  Nothing is posted without the person's Add.
- **A turn expands only the comments its message carries.** A comment by someone else, seen through `comments_list`, is
  information for the agent about what that person asked; it is not a request on the turn's person's authority.

### 8. Who sees a comment, and where it can be sent

- **On a file in a place:** everyone who can access that place, each comment and reply under its author's name: a
  shared review layer, the same set from every conversation and from Files. On a file in a person's own space, that is
  the person alone. A person who loses access to the place stops seeing its comments at once.
- **On an artefact or an attachment:** whoever can read the part of the conversation the record is in (the main
  conversation, or a place's channel), since only they see the record. A Share snapshot is an artefact of the main
  conversation.
- **Who may add, send, reply and resolve:** those who see it and may post there: members of the place, not its
  viewers; members of the conversation who may post in that part, not its viewers. Viewers read comments. A reply
  that goes to a conversation also needs the person to be able to read and post in that part of it (section 6).
- **A comment follows its source place when it is sent**, as every record does
  ([Collaboration](collaboration.md) section 4). A comment on a place's file goes into the main conversation only if
  everyone in the conversation can access that place; otherwise only with a message in that place's channel. A comment
  on an artefact or an attachment goes only to its own conversation, in the part the record is in. So everyone who
  reads a message can see the comments it carries, in the chips, the counts, notifications, search, list previews and
  anything read aloud.
- **What a send shows to those who see the comment.** The conversation's name ("sent to Launch plan") only to people
  who can read that conversation; to everyone else, "sent to a conversation". A person's reply that went to a
  conversation shows its words to everyone who sees the comment (they are the person's own words on it), and its
  "goes to" label by the same rule as a send.
- **An agent's reply is read where it was written.** Its words are shown to someone who sees the comment only if they
  can also read the part of the conversation it was written in, and can access every place its turn read (which it
  records); anyone else sees the agent's picture and name with "replied in a conversation" in place of the words. A
  conversation is not a place, so what people typed there would otherwise reach everyone in the place through a
  reply. The same holds inside a turn of another conversation the comment is sent to, and inside a message's copy. A
  move the reply made is shown to everyone who sees the comment, since the new part quotes the file they can see;
  that a move is seen by all, and that any conversation the comment was sent to can move it, is accepted: it stays
  inside the place.
- **The agent sees only the comments sent to its own conversation**, in the main conversation and the channel it
  answers in, never another channel's and never every comment on a file.

Each surface (the pins, the panel, a thread, a pin's card, a chip and its copy, a notification, a list preview,
search) has a leak test: a person who cannot see what a comment is on reads nothing of it, not its words, its replies,
its quoted text or its picture; and a person who cannot read a conversation learns nothing of it from a comment but
that it was sent or replied in.

### 9. When the file changes, moves or goes

Nothing tracks edits made by people or other agents. The view looks for each open comment's part when it opens the
file: the pin stays, moves to the part when it is found (on a page, by its selector even when its text changed), or the
comment reads **Unpinned**. An agent's reply that moves the comment sets its part and fingerprint itself, so the view starts from
that. How each part is found again, and how a move replaces finding it, is in
[Comments: the part and re-finding it](comments-parts.md) section 2.

### 10. The agent's side

Comments arrive with the person's message or reply, expanded into the file, the part, the words and the thread. The
agent lists the comments sent to its conversation with `comments_list` and answers in a thread with
`comments_reply(id, words, part?)`, where `part` moves the comment to where that part now is in the file its turn
changed. The turn's text, both tools, their answers and refusals, and how hq and the site check a move are in
[Comments: the agent's side](comments-agents.md).

### 11. A person's side, through hq

Add a comment, edit its words or delete it (its author, while it was never sent), reply in its thread, resolve, list a
file's or an artefact's comments, and send comments with a message. Each is an hq operation; every one checks that the
caller may see what the comment is on, and may post there for anything that changes it. hq writes the rows; the
browser never writes a state or a part.

## Screens

The high-fidelity screens, drawn separately, cover these by name.

- **Comments mode on a file**: The full-screen view of `pricing.md`; the bar with *Comments · 3* pressed beside Chat;
  "Comments · seen by everyone in Storefront"; Open · 3 | Resolved · 1; ＋ Add; three open cards, one "Mentioned",
  two with Kernel's latest reply; numbered pins on the page; a selected row's part
  outlined. *States:* Empty; site unreachable.
- **Comments mode on an artefact**: The same bar (Comments, Copy to…, Share…, Chat) and the same mode; "seen by the
  members of Launch plan". *States:* As above.
- **Adding a comment**: ＋ Add, the part picked and outlined, the Add form with the words. *States:* Picking; written;
  saving; not saved (offers Retry); a part picked inside a page, marked "Picked on the page: ‘…’" with its quoted text; the
  element under the pointer outlined while picking, and an image's box drawn while it is dragged.
- **Each renderer's pick**: Code: drag in the line numbers. Markdown: click a block. JSON: a key. Table: a cell, row or
  column. Diagram: a box. PDF: highlight text or draw an area. Image: draw an area. *States:* Pick on a file shown in
  part: allowed only on what is drawn.
- **Send to chat**: After Send to chat on two comments, Chat is shown, pinned to Launch plan, with "1 · Starter price"
  and "2 · Team row" as removable chips in the message box. *States:* One that goes only to the Payments channel
  ("goes with a message in the Payments channel"); a file with no conversation behind it (*Talk about pricing.md
  in…*); Send refused, the chips kept.
- **A sent message**: Chat with the message and its comment chips, and the agent's reply in the chat. A chip opens
  Comments mode at that comment, its part outlined. *States:* A chip whose comment was removed, reading "resolved and
  cleared", opening nothing.
- **A thread an agent answered**: Sam's comment, then Kernel's reply with its picture and name ("Made next day the default.",
  "moved from line 12" with the old text); the pin at its new place; the reply box saying "goes to
  Launch plan" and Resolve. *States:* A second round (Sam: "Close, but show the price too", then Kernel's next reply,
  on the same pin); sent to two conversations, the box asking which, the latest first; "stays on the comment" for a
  comment never sent; a reply that did not post, the words kept with Retry; "replied in a conversation" in place of an
  agent's words, for a person who cannot access every place its turn read; resolved, the thread closed with who
  resolved it.
- **A pin's card**: the same compact card as the list (at most four lines, Mention, Open thread ›, which opens the full thread
  in the side panel); it fits the screen, opening upward or aside near an edge. A chosen comment is let go by ✕ on its card,
  Esc, a click on an empty part of the page or panel, or pressing the chosen card or pin again. *States:* Two comments at one spot, one pin
  with "2", the card showing both threads one under the other.
- **The list's states**: Unpinned (its words and the part's old text on hover); Mentioned; Resolved, read only, "cleared
  in 30 days"; "sent to a conversation" for one the person cannot read.

- **A phone:** the view fills the screen; Comments and Chat are two sheets from the bottom, one at a time. In
  Comments, a tap on the part adds one; a tap on a row opens its thread, with the reply box at the bottom; Send to chat
  on a comment opens the Chat sheet with it in the box. Drawing an area is by drag; the same number of steps as on a
  wide screen.
- **Failures follow the product's rules** ([handling errors](../../../../.agents/skills/handling-errors/SKILL.md)): a
  comment or reply that did not post says so on its form with Retry and keeps the words; a send that failed leaves
  every chip and the message in the box; an action on a comment the person may no longer touch says why in words.
- **Keyboard:** Esc closes the Add form or the thread, then the panel; rows, threads, chips and pins are reachable in
  order; a pin is named by its number, its first words and, for a stack, its count.

## What it changes

| Module | Change |
|---|---|
| **hq** | A `Comment` table (what it is on, its source place, and, for an artefact's or attachment's, its conversation and channel) with an index on what it is on; a `CommentReply` table with an index on comment; a `CommentSend` table with an index on comment and on conversation; a migration that adds all three. Operations for a person's comment actions (section 11) and for the view's reads, checked against the place or the conversation's part; a reply that goes to a conversation is admitted as a message. A message's copy of each comment it carries, in its body. Turn building expands comment ids, with their threads, and asks the site for the pictures. Two conversation tools (`comments_list`, `comments_reply`) in the registry, scoped to the caller's conversation and channel, with the move check ([the agent's side](comments-agents.md)). hq's daily job removes resolved comments after 30 days and those whose file stayed missing for 30 days. Deleting an artefact's or attachment's files, a conversation or a place deletes what hangs off it (cascade). Read filters on every surface (section 8) |
| **site** | `FileFacts` gains the content fingerprint, cached by version. A method that cuts the picture of an area from an image, through the checked read, with size and time limits (none for pages and PDFs). A method that reads the quoted text of a part in a file at its current fingerprint, through the checked read, for an agent's move |
| **core** | The comment, reply and send types and caps; the part kinds; `SendConversationMessageArgs` gains `comments` (ids) and `replyTo` (a comment id, for a reply sent from its thread). The fingerprint on `FileFacts` and in the ticket's answer. The tool definitions |
| **ui** | A comment capability on the renderer entry (`pick`, `locate`, `pin`, `reveal`); *Comments · n* in the bar; the numbered pin (with a count for a stack), the comment chip, the Add form, the thread with its reply box, and the comments panel as shared parts. The view addresses a framed renderer's report as in section 4 |
| **relay** | Adds Comments mode's script when it serves an HTML page for the renderer's frame; nothing else. No comment passes through the relay |
| **host, console** | Nothing |

- **Migration.** Additive: three new tables, with nothing to backfill. No file has comments yet.
- **Versioned interfaces** ([versioning](../../../architecture/versioning.md)): the client protocol gains optional
  fields on a person's message (`comments`, `replyTo`) and new operations, so it moves by one minor version, and an
  older client that sends neither works unchanged. A stored message body gains an optional field, its copy of the
  comments it carried; bodies written before have none, and their chips read from the comment alone, so a later
  release reads what an earlier one wrote ([stored data](../../../architecture/versioning.md#stored-data)). The site protocol gains two methods and an optional
  field on a file's facts, one minor version; hq asks for the fingerprint, the picture or a quote only of a site that
  says it has them, and otherwise comments on that site's files carry `version` alone, no picture, and cannot be moved
  by an agent's reply. Nothing is removed.
- **No flag.** As [the unit's Rollout](../spec.md#rollout) says, comments ship with 0.2, not behind a flag: the
  tables, *Comments · n* and its mode, the comment chips on a message, a message carrying comments, the site's
  `file.quotePart` and the agent's two tools. The comments flag they were built behind was removed before the owner's
  walk.
- **Suggested build order.** HTML pages and diagrams first, for ideation (their renderers are new, so the capability is
  designed with them). Then code, text, changes and Markdown, which are exact and simple. Then JSON and tables. Then
  images and PDF, whose anchors are areas or sit inside the renderer's frame. The records, threads, Comments mode, Send
  to chat and the two tools come with the first.

## Security rules

Each is testable.

1. Every comment operation checks, in hq, that the caller may see what the comment is on: the place, for a place's
   file; the conversation's part, for an artefact's or attachment's. Adding, sending, replying and resolving also
   check the caller may post there; editing and deleting check the caller is the author and the comment was never
   sent. Nothing reopens a resolved comment, and nothing replies to one.
2. A comment is returned only to a person who may see what it is on, on every surface (pins, panel, thread, card, chip
   and its copy, counts, list, search, notification, voice). A person without access gets none of its words, replies,
   quoted text or picture. Each surface has a test that proves it.
3. A send, or a person's reply that went to a conversation, names its conversation only to a person who may read that
   conversation; to anyone else it reads "sent to a conversation". A test shows a place member outside the
   conversation learns nothing else of it.
4. A comment is sent only into a part of a conversation whose readers can all see it: a place's file into the main
   conversation only if every member can access the place, otherwise only into that place's channel; an artefact's
   or attachment's only into its own conversation's part. A message carrying any comment that fails this, or is not
   open, or is not visible to the sender, is refused whole, and no send is recorded.
5. A person's reply goes only to a conversation the comment was sent to, and only when the person can read and post
   there; the reply box offers no other. Rule 4 is applied again when it is sent: it goes in the part the comment was
   sent in while that part's readers can all see the comment, otherwise in the comment's place's channel. A reply that
   fails a check posts nothing.
6. `comments_list` and `comments_reply` see only comments sent to the calling worker's own conversation, in its own
   channel and what it may read of the main conversation ([Collaboration: safeguards](collaboration-safeguards.md)
   section 1); any other id gets the answer an unknown id gets; a call from an agent not working
   for the conversation is refused.
7. An agent cannot add, edit, send, resolve or delete a comment; its one change is a reply on a comment sent to its own
   conversation, which may move the comment. A move is accepted only in that reply, only to a part of the same file or
   artefact, and only when the file changed during that turn ([the agent's side](comments-agents.md)).
8. The quoted text of a moved part is read from the file by its site, never taken from the agent; the fingerprint
   stored is the one the site gives at that read.
9. An agent's reply's words are shown only to people who can read the part of the conversation it was written in and
   can access every place its turn read; others see "replied in a conversation" and any move. The same filter applies
   in another conversation's turn and in a message's copy. A test shows a place member outside the conversation reads
   none of a reply's words.
10. Access is never checked once and trusted afterwards: every open and every read re-checks it.
11. A framed renderer's report is accepted only from that renderer's frame, from the files address, with only the fields
    of the part for its kind, within the caps; anything else is dropped. The report cannot supply the words, press Add,
    Send or reply, or change a state.
12. The words and replies are typed only in hq's page; a page cannot fill them in.
13. A comment whose part came from a framed renderer is stored with `fromPage` and its Add form shows the mark and the
    quoted text as it will be posted.
14. The quoted part and the picture are labelled as file content in the agent's turn, separate from the words, and the
    words and each reply are labelled as their author's. A test puts an instruction into a page's text and shows the
    turn carries it only as a quotation.
15. A picture of an image's area, and the quote of a moved part, are read by the site through the checked read (no
    symlinks, no multiply linked files, inside the boundary), inside size and time limits; a picture is made when the
    turn is built and never stored or logged.
16. Caps are enforced in hq on every write: the words, each reply, the quote, replies per thread, open comments per
    file, comments per message.
17. A comment carries no authority beyond its author's words: the turn acts for the message's sender and place, never
    for the comment's or a reply's author when they differ.
18. Deleting a place, an artefact's or attachment's files, or a conversation deletes the comment, reply and send rows
    that hang off it, as section 5 says; a message's copy goes only with its message and stays filtered at every read.
    Losing access to a place or a conversation's part hides its comments, and every copy of them, from that person at
    once.

## Decisions

Relies on:

- [ADR-0155](../../../adr/adr-0155-a-file-is-drawn-only-by-a-renderer-behind-one-boundary.md): a file is drawn only by
  a renderer behind one boundary (the comment capability is part of the entry, the bar does not change).
- [ADR-0153](../../../adr/adr-0153-relays-carry-every-file-byte-and-hq-only-signs-tickets.md): relays carry every file
  byte and hq only signs tickets.
- [ADR-0173](../../../adr/adr-0173-nothing-outside-a-container-acts-on-a-path-a-container-can-change.md): the site
  reads a place's files by the checked read when it cuts a picture or quotes a moved part.
- [ADR-0082](../../../adr/adr-0082-a-conversation-acts-with-its-current-turns-authority.md),
  [ADR-0095](../../../adr/adr-0095-a-run-is-on-behalf-of-whoever-started-it.md) and
  [ADR-0060](../../../adr/adr-0060-authority-comes-from-the-boundary.md): whose authority a turn acts with.

New decision records, from [the unit's list](../spec.md#decisions): 7,
[ADR-0205](../../../adr/adr-0205-a-comment-belongs-to-what-its-on-and-a-conversation-refers-to-it.md), *A comment
belongs to what it's on, and a conversation refers to it*; 8, *Every record of a conversation carries its source
place* (which also cuts every conversation tool, `comments_*` included, to the caller's channel and the main
conversation).

## Not in this unit

- Commenting on a live app: its own feature, for later. Guests commenting from outside the
  project return with it.
- New comments by an agent (an agent only replies in the thread of a comment sent to its conversation), or comments
  between agents.
- One comment on several parts: each part would need its own anchor and re-finding, and a comment found in part only;
  words in one comment, or an area drawn around both, cover it.
- Reopening a resolved comment: something that comes back is a new comment.
- Tracking edits to find a part more cleverly; reactions.
- Notifications for comments: a comment reaches people when they open what it is on, and a send or a reply travels
  with its message.
- Private comments: a note only for oneself goes in a conversation, or on a file in one's own space.
