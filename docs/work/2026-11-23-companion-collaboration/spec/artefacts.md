---
name: Artefacts — spec (part of the unit's spec)
description: What an agent makes to show a person in a conversation — kept as one or more files, published from a working copy, opened in the file viewer, always the latest, cleared with its conversation.
created: 2026-11-24
author: leang
---

# Artefacts

**Status:** Approved by the owner on 25 Nov 2026. Part of [the unit's spec](../spec.md).

## Purpose and outcome

An agent often makes something for a person to look at while they talk: a board of layouts, a plan, a diagram, a table
of options. Today that is one flat file in a place's `artefacts/` folder, with no record of which conversation made it,
drawn as code when it is HTML, never refreshed while the agent works, and, like any file of the place, read by
everyone in it.

An **artefact** is what an agent makes to show people in a conversation. It belongs to that conversation, opens in the
file viewer like any file, always shows the latest, and goes when its conversation goes. A person who wants a lasting
copy keeps it in the Files of the place it came from.

Done when:

- An agent creates an artefact, edits it in a working copy with its own file tools, publishes it, and a card for it
  appears in the conversation. Publishing again refreshes every open viewer without a reload, and the header reads
  "Updated just now".
- An artefact of the kinds Page, Diagram, Document, Code, Data, Image, PDF and Other opens in the file viewer, drawn by
  the renderer for its kind. A Page with several files (`index.html`, `style.css`, `images/logo.png`) loads all of
  them under one ticket.
- A page's scripts run, and nothing it does sends data out without a click: no background requests, form posts,
  pop-ups or self-navigation. A link the person clicks opens in a new tab: straight through for the organisation's hq
  and an allow-list (GitHub by default), and for anything else only after the full address is shown and confirmed.
- A person who cannot read the conversation cannot list, open or be given a ticket for its artefacts; the place's Files
  tool never lists them.
- Deleting an artefact moves it to Recently deleted for 30 days, with Restore; after that hq's daily job removes its
  files and its record. Deleting a conversation removes all its artefacts.
- *Copy to…* copies an artefact's files into a place's Files as ordinary files, and `artefact_copy(id, to)` into a
  destination folder `to` under the agent's own `container/`, always in a new folder named after the artefact's title
  (numbered when the name is taken), the files inside keeping their names and nothing overwritten; both
  follow the unit's rule [R3](../spec.md#rules-every-feature-follows) and refuse any other place with the reason. The
  artefact stays.
- Today's artefacts are not carried into 0.2: an installation from 0.1 is installed again (section 10).

## Today

An agent has two ways to show something ([the file-sharing concepts](../../../concepts/file-sharing/file-sharing.md),
[Workspace](../../../concepts/workspace/workspace.md)).

| | An artefact file | A shown part |
|---|---|---|
| Made by | A worker, in a place | The lead, in hq |
| Kept | One file directly in the place's `artefacts/` folder on its site (`getArtefactsDir`, `site/src/server/storage/paths.ts`); hq keeps no copy and no record | Inside the message, in hq (`hq/src/shared/conversations/shownParts.ts`, the `:::shown` block) |
| Link to its conversation | None beyond the link in the reply, `[title](artefacts/<file name>)` | It is part of the reply |
| Versions | None; it is an ordinary file of the place, changed in place like any other | None |
| Who sees it | Everyone with access to the place, from every conversation (ADR-0079) | Whoever can read the conversation |
| Kinds | Any file; HTML is drawn as code | Markdown only |
| Listed | The place's Artefacts tool, newest first, all conversations mixed (`hq/src/storage/pages/ArtefactsTool.tsx`, `listArtefacts` in `hq/src/storage/ownerFolderQueries.ts`) | Only in its message |
| Kept for good | A person asks an agent to move it into `files/` | Never |

The worker is told to write artefacts in its prompt (`ARTEFACTS_DESCRIPTION`,
`site/src/agents/runtime/locationResolver.ts`). The link in the reply becomes a chip that is read against the
conversation's own place (`hq/src/conversations/components/conversationFiles.tsx`), so an artefact a worker wrote in
another place of the conversation may not resolve from the chat. Opening one follows ADR-0153: hq checks the place's
access rule, asks the site about the file, signs a five-minute ticket for one file, and the relay carries the bytes.
Each open is logged as a `FileOpened` row, the only record an artefact leaves in hq.

**What changes and why.** The artefact becomes a record hq owns, tied to its conversation, so access follows the
conversation instead of the place; its files move into hq beside the conversation, where no agent can write, so what people see is
exactly what was published; and publishing becomes a deliberate step, so people see a finished state and viewers can be
refreshed. The shown part is unchanged: short tables and diagrams stay inline in the reply, because an artefact is for
substantial content the agent means to iterate on.

## Design

### 1. What an artefact is, and how it differs from a file

| | A file | An artefact |
|---|---|---|
| What it is | The place's permanent work: documents, code, data | A conversation's work in progress, made for people to look at |
| Belongs to | The place | The conversation that made it |
| Where | The place's folder on its site: `container/files/`, `container/workspaces/` … | Content: hq's conversation store, beside its messages (section 3). Record: a row in hq's database |
| Who changes it | Agents, directly | Content: agents, in a working copy, then published. Record: only the platform |
| Who sees it | Everyone in the place, in Files | Whoever can read its conversation (or, in a place's channel, that channel). hq checks before listing or opening. Files never lists artefacts |
| Comments | On the file: seen by everyone in the place | On the artefact: seen by whoever can read its conversation (or, in a place's channel, that channel) |
| Lifetime | Until someone deletes it | With its conversation |

An artefact has **no versions**: what is published is the truth, and there is always one latest. Copy to… is the only
way to make a lasting copy. A lost working copy costs nothing, because `artefact_open` fetches the published files back.

### 2. Kinds

An artefact's **kind** says how it is drawn and what a person can comment on. It is decided from the entry file by
core's one function, `chooseFileKind` (`core/src/files/kind.ts`, ADR-0155), which gains two rules: a `.mmd` or
`.mermaid` entry is a Diagram, and an `.html` entry is a Page, which the viewer offers as Page or Code. The agent does
not choose it. It is shown on the card.

| Kind | From | A comment points at |
|---|---|---|
| Page | HTML (newly drawn), one file or several | An element, or an area |
| Diagram | Mermaid (newly drawn) | A box or an arrow |
| Document | Markdown | A block or some words |
| Code | Source files | Lines |
| Data | JSON, CSV | A key, a cell or a row |
| Image | PNG, JPEG, SVG … | An area |
| PDF | PDF | Some text, or an area |
| Other | Anything else | The whole file |

Agents use the simplest kind that does the job: Markdown for writing, Mermaid for diagrams, CSV for data, and HTML only
for things that must look or behave a certain way. The renderers for HTML pages and Mermaid are new; the others exist
(ADR-0155). Commenting itself is specified in [Comments](comments.md).

### 3. The record, and where the content lives

**The record** is a row in hq's database, beside the conversation's messages:

| `ConversationArtefact` field | Holds |
|---|---|
| id | `20261123T101500123Z-9c8d7e6f`: the time it was made, then a random part. Sorts by creation; never reused |
| conversation | The conversation it belongs to |
| channel | The place whose channel it shows in; empty for the main conversation |
| source place | The place its work was admitted in, set by hq; none for a Share snapshot ([Collaboration](collaboration.md) section 4). It may differ from the channel: work in a place every member can access shows in the main conversation and keeps its place. A run in another place that publishes to it adds its own place, so an artefact can name several |
| title, kind, entry | What the card says; the kind; the file the viewer opens first (for example `index.html`) |
| made by | The agent, and the place it was working in |
| first shown, updated | When it first appeared in the conversation; when it was last published |
| deleted at | Empty, or when it entered Recently deleted |
| removed at | Empty, or when its files were removed after Recently deleted under the organisation's retention setting |

The record is the truth about what exists: a folder in hq's store with no record is never listed, opened or ticketed.

**The content** is the artefact's files, in their original format, kept by hq in its conversation store beside the
conversation's messages, whatever the home or the source place ([Storage](storage.md) section 1, the one table of where
files live). **An artefact belongs to its conversation**: who sees it follows the conversation (and, in a place's
channel, that place), as for a message.

```mermaid
flowchart LR
  subgraph site["The site of the place its work runs in (1)"]
    W["The run's working copy<br/>private to the run"]
  end
  subgraph hq["hq (2)"]
    R["ConversationArtefact rows<br/>and the conversation's other records"]
    C["conversations/&lt;conversation id&gt;/artefacts/&lt;artefact id&gt;/<br/>index.html, style.css, images/…"]
  end
  W -- "artefact_show: published, written new by hq" --> C
  R -. "describes" .-> C
```

No container reaches hq's store, so agents cannot write it; only hq writes it. It is counted and warned about like the
rest of hq's disk, and it opens whatever state a site is in.

### 4. The working copy and publishing

The agent never writes the published files. It edits a **working copy** with its own file tools and then **publishes**.
A harness always works in a place, so an artefact is made by a run in the place its work runs in (the home, by
default). The working copy is in the **run's scratch folder**: read-write, private to that run, removed when the run ends, and
not in the project's shared folder, so other agents in the project never see a private conversation's drafts. It is
the one stated exception to a container's single storage bind ([Storage](storage.md) section 8).

Each tool call goes **hq, then site, then container**: hq receives the call and checks its scope, asks the site, and
the site acts in the run's container, writing by its checked write and reading by streaming from inside (or by the
open-folder walk). Publishing streams the files
from the site to hq, which writes them new into its store.

| Tool | What it does |
|---|---|
| `artefact_new(title, entry)` | Writes the record (its kind from the entry, section 2) and gives the agent an empty working folder |
| `artefact_open(id)` | Fetches the published files into a working folder, to carry on from them |
| `artefact_show(id)` | Publishes: copies the files that changed (by content hash) into the conversation's store in hq. The first time, it puts the card in the conversation; after that it refreshes everyone viewing it and updates "last updated" |
| `artefact_list()` | Lists this conversation's artefacts: id, title, kind, last updated |
| `artefact_copy(id, to)` | Copies the artefact's files into the folder `to` in the agent's own place as ordinary files, keeping their names, as Copy to… does for a person, under [R3](../spec.md#rules-every-feature-follows); otherwise refused: "This came from Payments; copy it there, or share it first" |
| `artefact_delete(id)` | Marks the record deleted: Recently deleted, 30 days. The files stay until hq's daily job removes them |

Rules every tool follows:

- **Scoped to one conversation, the worker's own channel and the main conversation.** A call is limited to the
  conversation the agent is working for, from any place the conversation's lead starts a worker in. `artefact_list`,
  `artefact_open` and `artefact_copy` reach the artefacts of the worker's own channel and, of the main conversation,
  those with no source place or the worker's own place's
  ([Collaboration: safeguards](collaboration-safeguards.md) section 1); `artefact_new`, `artefact_show` and `artefact_delete` act only on the worker's own
  channel, which is the main conversation when its place needs no channel. hq checks this on every call. Reaching an
  artefact of another channel, or writing or copying one into another channel, is refused.
- **`to` is required, with no default.** It names a destination folder inside the agent's own place under
  `container/`. The site makes a new folder there named after the artefact's title, with one exclusive create (a taken
  name gets a number, `Storefront 2.0 Launch (2)`), and the artefact's files go inside it keeping their names (and their
  folders, for a page of several files), written with its checked write (`site/src/agents/runtime/containedFile.ts`):
  nothing is overwritten or merged. The tool's answer names the folder made. A `to` that is outside the place, or reaches it through `..` or a link, is refused.
- **Copy-in reads only through the open-folder walk.** `artefact_show` reads the working copy, a folder the agent can
  write. The site reads it only through the walk that opens one folder at a time and follows no link
  (`site/src/agents/runtime/safeTree.ts`, `site/src/server/storage/boundaryTreeCopy.ts`; ADR-0173: no symbolic links,
  no files with more than one hard link, nothing outside the folder), or streams the files out of the container, and
  hq writes them new into its store. A link planted in a working copy therefore cannot pull in a credential or
  another project's file. `artefact_open`, `artefact_copy` and Copy to… read hq's store and the site writes into
  agent-writable space with the checked write. Path count and size are capped; over the cap the call fails and names
  the cap.
- **Publishing is idempotent.** It copies only files whose content hash differs and removes published files the working
  copy no longer has, so the published folder is exactly the working copy at the moment of the call. A failed call
  leaves the previous published state untouched.
- **A deleted artefact cannot be shown or opened** until it is restored.
- **A lost working copy costs nothing**: `artefact_open` fetches it again.

`artefact_new`'s record and its published files are written by hq. If the run's site cannot be reached, the call fails
and no record is left behind that points at nothing.

The prompt stops describing an `artefacts/` folder and instead tells the agent to make something worth iterating on an
artefact, to show it with `artefact_show`, and to leave short tables and diagrams inline in the reply.

### 5. How it is drawn

```mermaid
sequenceDiagram
  participant A as Agent (1)
  participant H as hq (2)
  participant S as Site (3)
  participant R as Relay (4)
  participant V as Viewer (5)
  A->>H: artefact_show
  H->>S: publish from the run's container
  S->>S: read changed files by walk or stream
  S-->>H: the files, and hq writes them new (record updated)
  H-->>V: updated (open viewers)
  V->>H: open (asks for a ticket)
  H->>H: may this person read the conversation?
  H-->>V: ticket for the artefact
  V->>R: index.html, style.css ... (under the ticket)
  R->>H: the artefact's files, from hq's store
  H-->>V: the bytes
```

1. **A single-file artefact opens exactly as a file does today**: one ticket for one file, carried by the relay, drawn
   by the renderer for its kind (ADR-0153, ADR-0155).
2. **A multi-file page opens through one ticket for the whole artefact.** hq signs it after checking the person can read
   the conversation (and, for a place's channel, that place). The viewer loads
   `<files address>/a/<ticket>/index.html`, and the page's own `style.css` and `images/logo.png` load under the same
   ticket. hq's relay serves only that artefact's files from hq's store: no `../`, no other artefact, no file outside the
   folder. hq records every ticket it signs, as it does for a file.
3. **Sandboxed.** The page runs in the renderer's frame (a sandboxed frame on the files address), never with the
   person's hq sign-in. Scripts run; the page loads only its own files, plus the board stylesheet and libraries such as
   Mermaid that the viewer provides. The renderer's frame is sandboxed without same-origin access, top-level
   navigation, pop-ups or forms, with a policy that allows requests only to the page's own address.
4. **Links work; nothing leaves silently.** A link the person clicks opens in a new tab: straight away for the
   organisation's own hq and for an allow-list (GitHub by default; an organisation can extend it), and for anywhere else
   after the full address is shown first ("Leaving Agenthix: open https://…?"). The page cannot send anything without a
   click: no background requests, form posts or navigating itself. **One stated limit:** in Safari, and in every
   browser on an iPhone or iPad, the browser itself does not stop a page asking it to open a connection to a host
   the page names, so there this part of the rule rests on the platform (the relay removes such requests from a
   page's HTML, and the platform's script refuses them from the page's scripts) and is best effort. It is accepted
   because a page holds only what its agent put in it and what a person types into it, and an agent that was
   talked into leaking has its own ways out today. Both this rule and that limit are revisited when agents' own
   internet access is limited.
5. **Comments mode is added by the platform as it serves the page.** The agent's files are never touched. What a comment
   made from inside a page can say is in [Comments](comments.md).
6. **Instant updates.** When the agent publishes, hq tells every open viewer of that artefact, which asks for a fresh
   ticket and reloads; the header says "Updated just now". The viewer never shows a mixture of old and new files: it
   switches only when the new set is complete.
7. **Order.** The conversation's list shows last updated first. Stepping (‹ 1 of 3 ›) follows the order artefacts were
   first shown, so the numbers do not jump while a person steps.

### 6. In the conversation

What the agent shows is an **artefact card** in the message list: title, kind, "updated just now". Publishing again
refreshes the card in place rather than adding a new one. A project file the agent only mentions stays a plain chip and
opens as that file. A person reaches the conversation's artefacts from the list in the conversation (Artefacts, with a
count); a project's Artefacts tool lists the artefacts of the conversations homed in that project (its tasks'
conversations included) that the person can read, each naming the conversation that made it. **Your artefacts** lists the same across every place:
every artefact the person may see; it lives in the side bar beside *Your tasks*. Files does not list artefacts.

**An artefact always opens in a view of its own, full screen**, from its card, a conversation's list, a place's
Artefacts tool or Your artefacts:

- **No app navigation.** A top bar with Close, the title, where it was made and when it last changed, and the
  artefact's actions in one row: *Comments · n*, Copy to…, Share…, **Chat** and ⋯. The rest of the window is the artefact.
- **A layer with its own address.** It opens over where the person was, and the address changes to the artefact's.
  Close, Esc and the browser's Back all return exactly where they were, scroll kept. A link to it opens the same view;
  opened from a link, Close goes to the artefact's conversation. Reloading keeps it open.
- **Chat opens the chat panel pinned to the artefact's conversation**: the same panel as elsewhere, without its
  conversation switcher, its header naming the conversation, its message box addressing that conversation. To talk
  about something else, the person closes the artefact. Closed, nothing stays on the right; a count on Chat shows
  messages written meanwhile.
- **Comments and Chat are two modes of the one right panel**, side by side in the bar: pressing one shows its panel,
  pressing it again closes it, and never both at once ([Comments](comments.md) section 6).
- **Open or closed by where it came from**: opened from a conversation (its card or its list), the panel starts open,
  as the person left it last time; from a place's Artefacts tool or Your artefacts, it starts closed.
- Only people who can read the conversation (or, in a place's channel, that channel) ever see an artefact listed or
  open it; a member widens it on purpose with Copy to…, by adding the person, or with Share.

**A file opened to look at uses the same view.** A file opened from somewhere other than where it lives (a chip or an
attachment in a conversation, a task, a link in a page) opens in this same full-screen view, with the same bar: Close,
the title with where it lives and when it changed, the actions in one row, Chat at the end. Only the actions differ:
a file has *Comments · n*, Download, Chat and ⋯ (Copy link, Show in Files, Mention). This replaces today's file viewer, which
opened inside the app between the menu and the chat. Browsing stays as it is: in the Files tool and a workspace, a file
still opens in place beside its folder tree.

**A badge says which one is open.** Beside the title, one badge carries the category and the kind, with the same icon
the card or chip uses in the conversation: *✦ Artefact · Page* or *▤ File · Markdown*. Beside it, where it belongs, in
words that differ: an artefact is *made in* its conversation ("made in Launch plan · 2 min ago"), a file is *in* its
folder ("in Storefront › plans · 2 h ago"); each is a link, to the conversation or to the folder in Files. Never colour
alone.

**Chat opens the conversation the person came from, pinned, or asks which one when there isn't one.** The view always
points at one conversation; the panel looks the same for both, its header naming it:

| Opened from | Chat opens |
|---|---|
| An artefact, from anywhere | The conversation that made it |
| A file's chip or attachment in a conversation | That conversation |
| A file in a task (its description, its files) | The task's conversation |
| A file linked from an artefact's page | That artefact's conversation |
| A file with no conversation behind it | *Talk about pricing.md in…*: the person's recent conversations, or *New conversation*, which starts with the file mentioned |

### 7. Clearing

| Action | What happens |
|---|---|
| Delete an artefact | Any member of the conversation who can read it and may post there (not a viewer) may delete it, and restore it. The record is marked deleted; the files stay. It sits in **Recently deleted** for 30 days, with Restore (clearing the mark). hq's daily job then removes the files, and the row |
| Delete a conversation | Permanent. hq removes the conversation's rows (messages, artefacts, attachments, the comments on its artefacts and attachments, and its record of comments sent to it) and then its `conversations/<conversation id>/` folder from its store, retrying until it is gone. The confirmation names the artefacts and offers Archive instead. Only a conversation admin may delete it |
| Archive a conversation | Keeps its artefacts; unarchiving brings them back |
| Retention | None by default. An organisation admin can turn on a retention setting (off by default) that, for conversations with no activity for a chosen time, removes their attachments and, if ticked, their artefacts. Each first goes to Recently deleted for 30 days, with Restore, as for any delete; then hq's daily job removes its files, and the record stays to say "Removed under the organisation's retention policy" ([Storage](storage.md) section 6) |
| Copies made with Copy to… | Ordinary files; never affected by any of the above |

A folder in hq's store with no record is removed by hq's daily job ([Storage](storage.md) section 6).

Recently deleted is only a date on the row. hq's daily job removes files first and the row last, so a failure part-way
leaves a record that still says what remains.

### 8. Copy to…

**Copy to…** turns an artefact into permanent files, under [R3](../spec.md#rules-every-feature-follows): into the
place its work was admitted in, or, for a Share snapshot, any place the person may write (with a home, typically the
home). From the ⋯ menu on an artefact, a person chooses a folder there; there is no default folder, the person picks
one. The dialog names the folder and lists the files it will copy ("3 files:
index.html, style.css, images/logo.png") and says they go in a new folder named after the artefact. Every artefact gets
its own folder, one file or several (the owner, 28 Nov): the site makes the folder, numbered when its name is taken, and
copies the current published files into it with its checked write; the done words name the folder. The artefact stays in the conversation. The copy belongs to the place and from then on is
an ordinary file. For an agent, the matching tool is `artefact_copy`, under the same rule.

### 9. Sharing from a place's channel

An artefact made in a place's channel is visible only to people who can read that place. **Share** is the only way its
content reaches the main conversation. Sharing an artefact shares all of it, as an explicit choice to expose its data:

- Share makes a **snapshot** of every file in the artefact, owned by the main conversation, with a note of
  the place and channel it came from. It does not follow later changes; sharing again replaces the snapshot.
- The preview names every file it copies in one line ("Shares all 4 files: index.html, style.css, data.json,
  old-draft.png"), and warns when the files are more than the page displays.
- The snapshot has no source place, and becomes an ordinary artefact of the main conversation, kept in hq's store like
  every artefact, with no link back that can be opened by people who cannot read the place.

### 10. Today's artefacts

Nothing is moved: 0.2 is a breaking change for stored files, and an installation from 0.1 is installed again
([Storage](storage.md) section 11). The `artefacts/` folder no longer exists in a place, and the prompt no longer
produces `[title](artefacts/<file name>)` links.

## Screens

The high-fidelity screens drawn for this feature are *See what the agent made*. What each shows:

**An artefact open.** The artefact's own full-screen view (section 6): its top bar carries Close, the title, the kind,
the badge (*✦ Artefact · Page*), "made in Launch plan · Updated just now", ‹ 1 of 3 ›, then *Comments · n*, Copy to…, Share…, Chat and ⋯. With Chat on, the
pinned chat panel is on the right (with *Comments · n* on, the comments panel instead; never both); with it off, the artefact takes the full width, and Chat shows a count of messages
written meanwhile. A Page artefact shows only the page, with no switch to its code: its source is several files, and
people work through agents, not in source. A Diagram artefact, one source file, has a **Diagram · Source** switch. Other
kinds open as their renderer draws them. A board can have its own menu (two columns, steps, a phone width), which is pages and styles inside the one
artefact.

**The artefact card.** In a message: title, kind, number of screens or files, "updated just now". Pressing it opens the
viewer. It is what the agent showed; a mentioned project file stays a plain chip.

**The conversation's artefacts.** A list, last updated first, each with its kind and when it changed, and ⋯. Below it,
*Recently deleted (n)* collapsed: each row says "Deleted today · gone in 30 days" with Restore.

**The ⋯ menu.** Open, **Files (n)**, Copy to <place>…, Download, Delete. *Files (n)* lists the artefact's files
(`index.html`, `style.css`, `images/logo.png`…); opening one shows it in the same full-screen view, badged as a file
(*File · CSS*), with Back to the artefact.

**Copy to…** A dialog: the title; the destination folder (a folder picker, with nothing chosen until the person
picks); the list of files; Cancel and Copy. It says the artefact stays in the conversation.

**Your artefacts.** In the side bar beside *Your tasks*. Every artefact the person may see in every place, grouped and named as the place's tool below,
with the place named too. Opening one gives the full-screen view with the chat panel closed.

**The place's Artefacts tool.** The artefacts of the conversations homed in the project that the person can read, grouped Today · This week · Older, each naming its
conversation ("Conversation "Checkout redesign" · updated just now", "Task QR-12's conversation · 2 h ago").

**Deleting or archiving a conversation.** The confirmation names the artefacts and the number of photos and files added
to the conversation, says what stays in Files, and offers Cancel, Archive instead and Delete.

**Share preview.** The one-line list of every file, as in section 9.

States and failures:

| Situation | What the person sees |
|---|---|
| The agent publishes while a viewer is open | The viewer reloads when the new set is complete; "Updated just now" |
| hq's relay cannot serve the files | The card and list still show; the viewer says the files cannot be reached, and retrying is offered |
| The record exists and the files are missing | The card says "this artefact's files are missing" |
| A page tries to send data or navigate itself | Blocked; nothing is shown beyond the page's own behaviour |
| A link in a page points outside the allow-list | "Leaving Agenthix: open https://…?" with the full address, Cancel and Open |
| A deleted artefact's link is followed | "Deleted" with Restore, for someone who may restore it |
| The retention setting removed its files | "Removed under the organisation's retention policy" |
| Copy to… names a place other than the artefact's source place | Refused: "This came from Payments; copy it there, or share it first" |
| Copy to… hits a taken name | The new folder gets a number; the dialog afterwards says so |

On a phone the view is the whole screen with Back at the top left; Chat opens the pinned conversation as a sheet from
the bottom; the list and menu open as sheets, and ‹ 1 of 3 › stays in the header.

## What it changes

| Module | Change |
|---|---|
| **hq** | `ConversationArtefact` record and its queries; the artefact tools' hq side (new, show, open, list, copy, delete) with the channel scope check; tickets that name an artefact's folder; instant-update events to viewers; Recently deleted and the daily job; the Artefacts tool rebuilt on records; the card and list in the conversation; Copy to…; deleting and archiving a conversation reach artefacts; Share's snapshot; the artefacts' place in hq's conversation store, served by hq's relay. Today's `useArtefactLinks` and the chip's resolution against the conversation's own place go |
| **site** | The run's scratch folder; publishing reads the working copy through the open-folder walk or a stream from inside the container and sends it to hq; fetch and copy by the checked write; the agents' prompt and tool surface stop describing `artefacts/` and gain the artefact tools |
| **core** | The ticket shape (a ticket may name an artefact's folder), the file-space for artefacts, `chooseFileKind`'s two new rules (`.mmd`/`.mermaid`, an `.html` entry), tool and event types, the protocol messages hq and site exchange for publish, fetch, copy and delete |
| **ui** | The renderers for Page and Diagram (with Comments mode on every renderer); the card, list and Copy to… pieces only if hq and the Cloud web app share them (otherwise they stay in hq) |
| **relay** | hq's relay serves an artefact's folder from hq's store under one ticket; never serves outside it |
| **host, console, console-web** | No change |
| **docs** | Concepts rewritten: [file sharing](../../../concepts/file-sharing/file-sharing.md) and [Workspace](../../../concepts/workspace/workspace.md); architecture ([files-and-relays](../../../architecture/files-and-relays.md), [storage-and-placement](../../../architecture/storage-and-placement.md)); the user guide; the QA contract |

**Records and migrations.** New table for `ConversationArtefact`, added by a migration that keeps data (nothing is
backfilled; today's artefacts are not carried, section 10).

**Versioned interfaces** ([versioning](../../../architecture/versioning.md)): the ticket gains an artefact-folder form
and the relay's protocol version moves; hq and the site exchange new messages, so the site protocol version moves; the
client receives a new "artefact updated" event, so the client protocol version moves; the agents' tool list gains six
tools, and the prompt text changes. The old `artefacts/<file name>` link form goes with the breaking change for stored files.

**No flag.** As [the unit's Rollout](../spec.md#rollout) says, the record and hq's conversation store ship with 0.2, not
behind a flag, and so do the artefact tools, the cards, the full-screen view (for a file opened to look at too, in
place of the file viewer over the main area) and the Artefacts lists. The artefacts flag they were built behind was
removed before the owner's walk. Today's `artefacts/` folder is gone at 0.2.

## Security rules

Each is testable.

1. **Access follows the conversation.** hq lists, opens, signs a ticket for, or copies an artefact only after checking
   that the person can read its conversation (and, for a place's channel, that place). A person without access gets
   nothing, including from the place's Artefacts tool.
2. **Tools are scoped to the worker's channel.** `artefact_list`, `artefact_open` and `artefact_copy` reach only the
   artefacts of the calling worker's own channel and, of the main conversation, those with no source place or its
   own place's; `artefact_new`, `artefact_show` and
   `artefact_delete` act only in its own channel. A call naming an artefact of another channel or another conversation
   is refused, and nothing is written or copied into another channel.
3. **Published files are never written by an agent.** They are in hq's conversation store, which no container
   reaches; only hq writes it, from bytes it received.
4. **Copy-in goes through the open-folder walk.** A working copy containing a symbolic link, a file with more than one
   hard link, a `..` path or a file over the cap makes `artefact_show` fail and publish nothing.
5. **`to` stays inside the place.** `artefact_copy` refuses a `to` that is not a folder in the agent's place under
   `container/`, including through links; the files keep their names; nothing is overwritten.
6. **A ticket serves only its artefact.** A ticket for an artefact's folder serves that folder's files and nothing else;
   `..`, another artefact's id or an absolute path is refused. Tickets are short-lived, bound to one person, and
   recorded.
7. **A page cannot send anything out silently.** The renderer's frame has no same-origin access, top-level navigation,
   pop-ups or forms; requests are allowed only to the page's own address. A test page that tries each of fetch, form
   post, WebRTC, pop-up and self-navigation reaches nothing.
8. **Clicked links are the person's choice.** A link opens in a new tab, straight for the organisation's hq and the
   allow-list, and for any other address only after the full address is shown and the person confirms.
9. **The record is the truth.** A file in hq's store with no record is never shown; a record with no file says its files are
   missing.
10. **Where an artefact is kept decides nothing.** Who may list, open, copy or get a ticket for it follows its record
    (its conversation and channel), as for a message.
11. **Share is a person's act.** The snapshot copies every file of the artefact, the preview names every file, and
    nothing crosses without that confirmation.
12. **Deletion leaves nothing reachable.** Deleting a conversation removes its rows first, then its artefacts' files from
    hq's store, retried until gone.
13. **Artefact content is untrusted.** Its text is never run by hq, never put in the agent's prompt as instructions, and
    a page's content cannot call hq's API.
14. **Copy to… and `artefact_copy` follow [R3](../spec.md#rules-every-feature-follows).** Any other destination is
    refused with the reason.

## Decisions

Relies on:

- ADR-0153, *Relays carry every file byte and hq only signs tickets*: an artefact's bytes go site, relay, browser; hq
  signs tickets and never serves them.
- ADR-0155, *A file is drawn only by a renderer behind one boundary*: artefacts are drawn by renderers; active kinds in
  a sandboxed frame on the files address.
- ADR-0173, *Nothing outside a container acts on a path a container can change*: copy-in reads through the checked walk.
- ADR-0060, *Authority comes from the boundary*, and ADR-0095, *A run is on behalf of whoever started it*: whose access
  a worker's publish and copy carry.

Amends ADR-0153 (a ticket may name one artefact's folder).

New decision records, from [the unit's list](../spec.md#decisions): 2, *A conversation's files are kept by hq with its
messages* (adr-0200); 3, *An artefact belongs to its conversation: made in a working copy in its place, published to
hq* (adr-0201); 4, *Artefact pages are sandboxed and send nothing without a click*.

## Not in this unit

- Versions of an artefact, and pruning by size or count.
- Commenting on a live app: its own feature, later.
- An agent's screen or terminal as an artefact.
- An object store (S3 or similar) for conversation files, added if hq's storage must grow.
- Guests viewing artefacts from outside the project.
- Changing the shown part (`:::shown`) or how the lead writes inline tables and diagrams.
