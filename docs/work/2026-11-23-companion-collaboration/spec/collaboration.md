---
name: Collaboration — spec (part of the unit's spec)
description: Several people and their agents in one project — what a project shares and what stays a person's, shared conversations with a conversation's channels opened only when needed, and helping with someone else's run.
created: 2026-11-24
author: leang
---

# Collaboration

**Status:** Approved by the owner on 25 Nov 2026. Part of [the unit's spec](../spec.md).

## Purpose and outcome

People in a project want to work with their teammates and their agents on the same things: talk together with an
agent, pick up each other's work, and let agents ask each other for input while they work, while what is personal to
each of them stays theirs. Today a conversation is one person's alone, and nothing
says plainly what a project shares.

The hard part is that people in one conversation can access different places. The design keeps the everyday case
exactly as simple as a chat, and makes the rare case (work in a place not everyone can access) obvious and safe
without anyone planning for it.

Done when:

- Sam starts a conversation in Storefront and adds Mia; both read and post, and with only the main conversation it
  looks exactly like today: one timeline, nothing marked, the message box says "Message…".
- Sam asks for work in Payments, which Mia cannot access. Every result of that work lands in the Payments channel and
  shows to Sam right after his request, in a block marked "🔒 Payments only · you and Kernel". Mia sees Sam's own
  request (a person's words in the main conversation are theirs), one line in place of the answer ("Kernel answered in
  Payments. Only people who can access Payments see it."), and the label of anything later shared from it, and nothing
  of the work itself, on every surface listed in
  [Security rules](#security-rules) 10.
- Sam shares a result from Payments after a preview; Mia then sees it in the main conversation, under Sam's name,
  marked with where it came from.
- Every conversation has a home: a project, or its starter's own space. Anyone in the organisation can be added to any
  conversation; Sam's talk in a Storefront conversation is billed to Storefront, and Kernel's work in Payments to Payments.
- In a Storefront conversation where Sam and Mia had work done, adding Leo, who cannot access Storefront, warns the
  adder first; Leo sees "Earlier messages from Storefront aren't shown to you" where they were, and new Storefront work
  shows to Sam and Mia as "Storefront only" blocks.
- In a conversation more than one person reads, no turn and no worker receives the asker's personal memory; a strong
  match is offered in the asker's Private channel with *Use it here* and *Not now*.
- A conversation with members of its own always has an admin (a task's conversation follows its project); only admins
  remove people or delete; a project admin who is not in it has no say.
- With Kernel and Scout in a conversation, Sam's messages on *Automatic* are answered by each agent on its own model;
  Mia picks a model, and both agents answer her on it where the lists allow; every answer shows the model that wrote it.
- Any member who may start runs can stop, steer, approve or deny a teammate's task run (task runs only), and each act is
  recorded under their name.

## Today

| What | Today | Where |
|---|---|---|
| Who reads a conversation | A personal or project conversation: its opener alone, administrators included. A task's conversation: its project's members | `hq/src/conversations/readingRule.ts`; ADR-0041, ADR-0077, ADR-0127 |
| Its home and places | One home (`PERSON`, `PROJECT` or `TASK`), fixed at start; the person adds other places with *Add place…*, the lead may only suggest one | `Conversation`, `ConversationPlace` in `hq/schema.prisma`; `hq/src/conversations/places.ts`, `placesSuggest.ts`; ADR-0096, ADR-0152 |
| Its agents | One agent for the conversation's life | `Conversation.agentId` |
| Its model | One model for the conversation, fixed at its first turn and changed only by the person picking another; handed-off work takes it | `Conversation.talkingModel`; [models](../../../concepts/models/models.md#choosing-a-model-as-a-person); ADR-0139 |
| A message | Seq-numbered, encrypted body, author, kind; no record of which place its content came from | `ConversationMessage` |
| A worker | Standing, one per conversation × boundary × person × workspace | `slotKey`, `hq/src/conversations/work/workers/standingWorker.ts` |
| Who a run is for, and its authority | Whoever started it, else the task's person (ADR-0095); confined by its boundary and checked against that person (ADR-0060, ADR-0101) | `hq/src/server/controlplane/runOnBehalfOf` |
| A person's sign-ins | Only in a harness home of a runner that is that person; a task's run in a shared project runs as the project, never as a person | `runnerBoundaryMismatch`, `core/src/protocol/capability.ts`; `docs/architecture/storage-and-placement.md`; ADR-0139 |
| A person's memory | Reached only by a turn or run for that person in that person's own home; a project's task runs get none | `hq/src/memory/principal.ts`, `runMemory.ts`; [memory](../../../concepts/memory/memory.md) |
| Someone else's run | Any member who may start runs may approve, deny or stop it (ADR-0095); an approval records who decided it | `hq/src/agents/manifestActions.ts`; `site/src/server/runtime/transcriptRows.ts` |
| What screens receive | One Socket.io room per conversation, joined after the reading rule | `CONVERSATION_SOCKET`, `hq/src/shared/conversations/protocol.ts` |

**What changes and why.** "A conversation is its opener's" cannot hold once people talk together. The rule moves from
*who owns the conversation* to *who can access the place each piece of content came from*. The explicit *Add place…*
step goes too: with several people, the act that brings a place in is a person asking for work there, checked against
that person, and the containment is the place's channel.

## Design

### 1. Words

The unit's [Words](../spec.md#words-used-in-this-spec) hold the rest (place, own space, source place, worker, agent
conversation, boundary, admitted, relay, ticket, gate, tray).

| Word | Means |
|---|---|
| **Home** | The place a conversation belongs to: a project, or its starter's own space. It decides where agents work by default, who pays for talk and where its artefacts are listed; never who may be added (section 3) |
| **Main conversation** | What everyone in the conversation reads: people's words, plain talk, shared items, and work from places every member can access |
| **A conversation's channel** | The part of a conversation for one place not every member can access (the home included), readable only by members who can access that place; opened only when first needed. Its readers see its messages in the one timeline, marked "Payments only"; it is never named on screen. Always "a conversation's channel" in documents, never a bare "channel" (the architecture's control and content channels are different things) |
| **Private channel** | The channel of the asker's own space, which only that person and the agents answering them read; marked "Only you" |
| **The lead** | hq's side of a conversation: it decides which agents answer (on a light model), runs each answering agent's reply turn as today, and starts workers in places. In a conversation with one agent it behaves exactly as today |
| **Task's conversation** | A task's discussion ("QR-12 · Conversation"); unchanged by this design except section 11 |

### 2. What a project shares

**The rule:** a person's own memory and sign-ins never enter the project's environment. Everything else in it is the
project's: its members' agents may read all of it (ADR-0079); people see what hq shows them.

| What | Where it lives | Other members, through hq | The project's agents |
|---|---|---|---|
| A conversation's messages | hq's database | Members of the conversation; content from a place only to those who can access it | Only agents working for that conversation, in that channel |
| A conversation's artefacts and attachments, and the comments on them | Rows in hq; files in hq's conversation store, beside its messages ([Storage](storage.md) section 1) | As its messages | Only through the conversation tools: their own channel and the main conversation |
| A comment on a file in a place | A row in hq naming the file; the file carries nothing | Everyone who can access the place; a send names its conversation only to that conversation's readers | Only the comments sent to the agent's own conversation, through `comments_*` |
| A copy an agent took into a place (`attachment_copy`, `artefact_copy`) | That place's `container/` | As any file there | Yes |
| Files, workspaces, task folders, branches | `container/` | Yes | Yes |
| A member's agenda and drafts | `container/members/<person>/` | Yes, as today | Yes |
| Task runs: who started them, what they did, steers, approvals, stops | The site, through hq | Everyone who may start runs | Through the task tools |
| A conversation worker's run detail (opened from a result) | The site, through hq | Members of the conversation who can read the channel it answered in; others in the place see only that it is running (ADR-0077's facts) | No |
| What agents remember about a person | hq | No (section 9) | Only that person's own runs and turns, where they alone read the answer |
| A person's sign-ins | Their harness home, beside storage: `homes/users/<person>/<project>/` | No | Only runs whose runner is that person |

**How a person is told.** The first time someone adds a file in a project conversation, the message box's tray says
once per person per project (a flag in hq): *Your messages and files stay in this conversation. If Kernel copies a
file into Storefront to work on it, Storefront's agents can read that copy. For something only for you, use your own
space.* with *Got it*. The project's settings page says the same under who can see what.

### 3. Every conversation has a home

**Every conversation has a home: a project, or its starter's own space.** A task's conversation has its task's project;
an agent conversation, the asking run's place. The home decides three things, and nothing else:

| The home decides | How |
|---|---|
| Where agents work by default | Work with no place named runs in the home, for the asker, if they can access it; otherwise in the asker's own space, where its results are marked "Only you". A request naming another place runs there (section 6) |
| Who pays for talk | The home's billing profile pays for the lead's and the agents' reply turns, each attributed to the person whose message it answers. Work is paid by the place it runs in |
| Where its artefacts are listed | A project's Artefacts list shows the artefacts of conversations homed there ([Artefacts](artefacts.md) section 6) |

- **It never decides who may join.** Anyone in the organisation can be added to any conversation, and any agent in it.
  Each member sees only work from places they can access (section 5): when some member can't access the home, the
  home's work goes into the home's channel like any other place's, and they see one line in place of each answer to a
  request they can see.
- **When the owner of a space home stops being a member**, for any reason, the home becomes the longest-standing
  admin's own space in the same step ([members](collaboration-members.md)). Nothing moves: a conversation's files are
  kept by hq ([Storage](storage.md) section 1). What was "Only you" for the person who left stays theirs.
- **An admin may change the home**, to a project they may work in (a member's role, not a viewer's) or to their own
  space, from ⋯. A task's conversation and an agent conversation keep the home they have. Nothing moves: past
  work keeps its source places, and only where work runs by default, who pays for talk from then on and where its
  artefacts are listed change. Adding someone to a conversation homed in a person's space offers it in the dialog:
  *Work here stays private to whoever asks. Move this conversation to a project to share the work?*
- **Starting a conversation**, ＋ opens the message box at once, with *With* filled in: the agent the person talked to
  last, or, from inside a project, that project's agent, with a quiet line "From Storefront", meaning the home will be
  Storefront. *Where* shows only once an agent is in *With*, set to the person's own space unless started from inside a
  project. A conversation of people only never shows it: its home is its starter's own space, and matters only once an
  agent joins.
- **The agent picker shows each agent's projects**, naming only those the viewer can access ("no project of yours"
  otherwise), so people pick an agent knowing where it works.
- The organisation's knowledge and the platform guide stay reachable from every conversation, as today: they belong to
  no place.

**An agent asked for work in a project it isn't in** says so in the conversation, with the way in, so the person never
leaves it: *"I can't access Storefront. Add me to Storefront?"* The offer is a card hq writes from the refused admission, never
from the agent's words ([safeguards](collaboration-safeguards.md) section 7). When an agent already in Storefront could do it, the
agent offers that first: *"I'm not in Storefront. Ledger is: I can bring Ledger in, or you can add me."* with *Bring
Ledger in* (the lead brings it into the conversation) beside the way in below.

- **To someone who may add agents to that project** (its admins, and the organisation's admins, as today): *Add to
  Storefront*. Pressed, the agent joins the project and the work starts there at once.
- **To anyone else:** *Ask a Storefront admin*. The project's admins get the request as a notification with *Add to
  Storefront* and *Not now*; the conversation shows "Waiting for a Storefront admin", and the work starts when one adds
  the agent. *Not now* tells the asker, in the conversation.
- **Either way the work runs for the person who asked**, admitted in Storefront only if they can access it (section 5),
  and its result lands by the one rule. Joining a project gives the agent the project; it gives the asker nothing.

**Where each record lands**, in a Storefront conversation with Sam and Mia, where only Sam can access Payments:

| Record | Where it lands |
|---|---|
| Sam's message in the main conversation | Main conversation, no source place |
| The lead's plain answer | Main conversation, with the source places of what was in its context: none after plain talk, Storefront after a Storefront result (section 4) |
| A result of work in Storefront | Main conversation, source place Storefront (once Leo, who can't access Storefront, is a member: the Storefront channel) |
| A result of work in Payments | The Payments channel; the line in place of the answer for those who can't read it |
| A photo Sam adds, in the main conversation or the Payments channel | That part; its file in hq's conversation store |
| Work with no place named | In Storefront, the home |
| Mia's work with no place named, in a conversation homed in Sam's own space | In Mia's own space, marked "Only you" for her; Sam sees "Kernel answered Mia privately" |
| Sam shares a Payments result | Main conversation, no source place, labelled; the snapshot in hq's conversation store |
| Leo, who cannot access Storefront, is added | Warned first; earlier Storefront records hidden from Leo; new Storefront work in the Storefront channel |

### 4. Every record carries its source place

Every record that can carry content names its **source place** and the channel it was written in (a comment on a
place's file names only its place, since it is not written in a conversation): messages, result and
task cards, approval cards, operation lines, comments (they quote file text), artefacts, attachments, Share snapshots,
and summary segments.

- **A person's message:** the place of the channel it was typed in; in the main conversation, none, whatever it
  mentions or quotes. A person's words are theirs, and they are accountable for what they type in the main
  conversation.
- **An agent's reply:** the source places of every record hq put in its context, and every place its tools read,
  computed by hq ([safeguards](collaboration-safeguards.md) section 2); a turn in the main conversation reads only
  places everyone can access (section 6).
- **A result, card, artefact or attachment from work:** the place the operation was **admitted in**, set by hq at
  admission, never by the agent.
- **A Share snapshot:** none (it now belongs to the main conversation), with a label naming where it came from.
- **A person's attachment:** as their message: the place of the conversation's channel it was added in; none in the
  main conversation.
- **A comment:** the quoted file's place; for a comment on an artefact or an attachment, that record's own source
  place, which may be none. A comment belongs to what it is on, not to a conversation: on a place's file it is seen by
  everyone who can access the place, and on an artefact or attachment it shows where that record shows. It enters a
  conversation only when a person sends it with a message, and by the rule below: into the main conversation only if
  everyone in it can access its source place, otherwise into that place's channel ([Comments](comments.md) section 8).

A record may name several source places. Wherever this spec says a viewer (or every member) can access a record's
source place, it means all of them. A record's **channel** (where it shows) and its source place are separate fields:
an artefact from work in a place every member can access shows in the main conversation yet keeps that place as its
source place. For an attachment they are one field, since a person adds it in the channel they are in.

### 5. The one rule

**A record shows in the main conversation only if everyone in the conversation can access its source place; otherwise
it goes into that place's channel.** It is enforced twice:

1. **Routing, at write.** hq places each result, artefact and attachment by the boundary its operation was admitted in.
   The first time work needs a place not every member can access, hq opens that place's channel (a `ConversationChannel`
   row). The request is carried into the channel for the turn that answers it ("check last week's refunds (from
   Storefront)"), and is not shown twice. The agent never chooses where a result goes.
2. **Filtering, at every read.** Every read is filtered per viewer by the records' source places, at the moment of
   reading. This is the real check: it is what hides earlier Storefront messages from Leo after Leo joins a
   Storefront conversation.

**Accepted traces.** Two things tell a member who cannot read a place's channel that it exists: one line in place of
the answer to a request they can see ("Kernel answered in Payments. Only people who can access Payments see it."), and
a Share's label ("Sam shared from Payments"). They never carry its content: that is by design, so nobody wonders where
the answer went. Nothing else in the channel leaves a trace for them: messages sent to Payments only, and answers to
those, show nothing. An answer in someone's own space to a request others can see shows the same kind of line ("Kernel
answered Mia privately"); a Private part with no such request leaves no sign.

```mermaid
flowchart TD
    A["1 · Work finishes, or a record is written"] --> B{"2 · Source place set?"}
    B -->|"No: plain talk"| M["5 · Main conversation"]
    B -->|"Yes"| C{"3 · Can every member access it now?"}
    C -->|"Yes"| M
    C -->|"No"| D{"4 · Channel for that place open?"}
    D -->|"No"| E["6 · hq opens it"]
    D -->|"Yes"| F["7 · That place's channel"]
    E --> F
    M --> R["8 · Every read: shown to a viewer only if they can access the source place"]
    F --> R
```

**One timeline.** Each member sees one timeline: the main conversation and every part of it they can read, in order.
Messages from a place's channel show as a marked block ("🔒 Payments only · you and Kernel"); the Private channel's as
"Only you". There are no tabs or pills, and nothing on screen is called a channel.

- **Who your message goes to.** A member who can read more than one part sees it in the message box: *To: everyone*,
  *To: Payments only* (one entry for each place's channel they can read), *To: only you*. Replying in a block (its
  *Reply in Payments*, or replying to any message in it) sets it to that block's part. It stays where you last sent
  until you change it, so a slip sends to fewer people, never more. A member who can read only the main conversation
  sees no choice: the message box is as today.
- **Each part is still stored, read and answered on its own**: what is sent to Payments only is a message of the
  Payments channel, and the turn that answers it is built for that channel (section 6). The timeline only puts the
  parts a reader may see side by side.
- A conversation's channel stays for the life of the conversation. If every member can access a place, the home
  included, no channel is opened for it.

**Share** copies a message or artefact from a place's channel into the main conversation, after a preview, under the
sharer's name ("Sam shared from Payments · …"). The preview says who will see it: *Everyone in this conversation will
see it, including Mia, who can't access Payments, and anyone who joins later. Shared under your name.* with *Cancel*,
*Edit first* and *Share*. Sharing an artefact shares all of it, as a snapshot ([artefacts](artefacts.md) section 9).
Share is the only way content crosses. *Copy to…* follows the unit's rule [R3](../spec.md#rules-every-feature-follows):
into the item's source place only. There is no whisper: a message goes to everyone, to the readers of one place's channel, or only to you, never to
members picked by name.

### 6. How a turn and its tools are cut to one channel

- **Each turn is built for one part of the conversation**: the main conversation or one conversation's channel. The
  lead's window, summary, pictures, memory and knowledge reach are cut to that part. A turn in the main
  conversation reaches only places every member can access now; a turn in a place's channel reads that channel and
  what its readers may all read of the main conversation, never another place's channel or anyone's Private channel.
- **A worker serves one part.** Work started from a channel runs in a worker session of that channel's own, never the
  session that serves the main conversation's work in the same place, so nothing a turn in a Private channel found
  reaches another part through a worker. What that work writes is another matter: work a person asks for from their
  Private channel in a place they can work in writes to that place's files and branch as any work of theirs does,
  under their name. The cut is on the conversation's records, not on what a person has their agent write where they
  may write.
- **Every agent read is filtered by source place**, and a worker's tools return only records with no source place or
  its own place's; other members' words reach a turn as their authors', and never from outside the place it acts in:
  [safeguards](collaboration-safeguards.md) sections 1 and 3.
- **A main-conversation turn hands off, never reads.** Asked for work in a place not everyone can access, it may start
  the work there (admitted for the asker, below) but may not search or read that place itself. The result routes by
  section 5.
- **Work is admitted per operation.** It runs on behalf of the person whose message it answers, with the authority of
  the place it runs in, and only in a place that person can access (ADR-0095, ADR-0060, ADR-0101). Checked at
  admission and again before any continuation. Nothing is unioned across places.
- **Conversation tools are scoped to the caller's channel.** `artefact_*`, `attachment_copy`, `comments_*`, `messages`,
  `expand` and `ledger` see only the calling turn's or worker's own channel and what it may read of the main
  conversation (`comments_*` only the comments sent there, never every comment on a file), and never write
  or copy into another channel. Copies follow [R3](../spec.md#rules-every-feature-follows). A worker that needs a
  main-conversation item from another place says so and asks a person, who copies it into its source place (*Copy to…*)
  or shares it.
- **Summaries are kept per source place**, so an answer never draws on a place its readers cannot access. A channel's
  summary is redone when someone joins or loses access to it. Each part has its own message numbers
  ([safeguards](collaboration-safeguards.md) section 5).
- **The title** is generated from main-conversation content only, and is redone if its source becomes unreadable to a
  member.
- **Workers.** A standing worker is one per conversation × place × person × agent (× workspace, as today; an agent
  conversation's answering worker runs as its place, [agent conversations](agent-conversations.md)), reused for
  follow-ups in that channel and never shared with the person's other conversations; it starts a fresh session when
  its part gains a reader. A worker runs as its person, in their harness home; no other person's steer or
  approval is delivered into it.

### 7. When agents answer

- **A mention goes straight to the agent named**, and the lead stays out. Several mentions, several agents.
- **Without a mention, the lead decides**, on a light model that reads only the part of the conversation it answers in:
  none, one or several of the conversation's agents, handing the floor to each in turn. "Mia, what do you think?" gets
  none; "Can someone check why checkout is slow?" gets Kernel. It stays silent unless a message asks agents for
  something; unsure, it asks in one line ("Want me to look into that?").
- **The lead may bring another agent of the same place in** when a request needs it.
- **Where only one person can read the conversation or the conversation's channel**, every message goes to the agent, as
  today.
- **A setting per conversation:** *Agents answer only when mentioned*, off by default.
- Each answer is a turn acting as the author of the message it answers (ADR-0082, ADR-0127); two people asking get two
  turns.

**Which model answers**, and where a person's own plan may serve: [Collaboration: which model answers](collaboration-models.md).

### 8. Joining and losing access

- **Adding someone** shows what they will not see before confirming, whatever the home: *Leo can't access
  Storefront. Leo won't see the 3 earlier messages from Storefront, and new work there will be shown only to people
  who can access it.* with *Cancel* and *Add Leo*. It names and counts only places the adder can access.
- **Adding someone to a conversation only you read**, where an answer used your memory, says so first: *Mia will see
  the earlier messages, including answers that used what Kernel remembers about you.* with *Cancel* and *Add Mia*.
- **The newcomer** sees one line where unreadable earlier messages were (*Earlier messages from Storefront aren't
  shown to you*), and everything else. From then on new work in that place goes into its channel, and main turns stop
  reaching it.
- **A main turn's window and summary** exclude, from that moment, every record whose source place not every member can
  access now, so the next answer Leo reads cannot draw on Storefront.
- **Losing access to a place**, the home included, hides its blocks from that moment, with a line saying why, and stops
  any run working for that person there. They stay a member; their past messages stay, attributed to them.
- **Leaving or being removed from the conversation** stops that person's workers in it and cancels their continuations
  and pending approvals. **Leaving the organisation** removes them from every conversation; being erased keeps their
  words where others still are, as "Former member" ([safeguards](collaboration-safeguards.md) section 6).
- **Streams, an unreachable site and a deleted place**: [safeguards](collaboration-safeguards.md) sections 5 and 6.
- What someone already saw cannot be unseen; nothing pretends otherwise.

### 9. Personal memory in a shared conversation

- **Nothing personal goes into an answer others read.** A person's memory enters a turn only when the conversation has
  one person in it and no comment on something others see has been sent to it
  ([safeguards](collaboration-safeguards.md) section 4). Everywhere else the asker's memory is not written into the
  turn; a `recall` answers only in the asker's Private channel (below). A person saves a memory there too:
  `remember` is not offered in a part more than one person reads.
- **The probe still runs, privately, in hq.** When a memory clears the high bar, hq writes a short note
  in the asker's Private channel, beside the main answer: the memory's own title and words, cut short (no model writes
  it, so it can say nothing the memory does not), with *Use it here* and *Not now*. One note at most for a turn, and a
  memory is offered once in a conversation.
- **When someone joins,** an answer still being written with the first person's memory is withheld: nothing of it is
  written, and the work it started is stopped under the person it was for.
- **Use it here** shares it: it enters the conversation as the person's own share ("Sam shared from memory: …") and the
  agent uses it from the next answer. There is no "use it without showing it": the answer would reveal it.
- **Asked directly** ("remember what I told you about X?"), recall answers in the Private channel. A memory saved while
  working in another project is still the person's, so it too is offered and recalled only in their Private channel,
  never in that project's channel of this conversation.
- **A conversation you alone are in** works as today: memory goes straight into the answer, until a comment on
  something others see is sent to it. From then on that conversation uses no memory: the comment stays in every later
  turn, and an agent can still reply in its thread.
- **When it becomes shared**, memory already used in earlier answers stays in those answers, which were your own; from
  then on the shared rule applies, its workers start fresh sessions and the memory staged for them is cleared.

### 10. Agent conversations

Agents asking each other during a task or a routine, on behalf of the person behind the run, are specified in
[Agent conversations](agent-conversations.md). Every rule above applies to them.

### 11. Someone else's run

Stop, steer, approve and deny on a teammate's task run, each recorded under the person who did it:
[Collaboration: someone else's run](collaboration-runs.md).

### 12. Membership

Members and admins, what each can do, the header every conversation shares, the conversation's picture, and
membership by kind of conversation: [Collaboration: members and the header](collaboration-members.md).

## Screens

The high-fidelity screens are being drawn separately; each below is named as there.

- **A conversation, every day**: The header as section 12 says: the conversation's picture, its title, "Storefront ·
  Mia, Kernel and Scout" and ⋯; the model picker with *Automatic*; one timeline, nothing marked. *States:* A direct
  chat with an agent, and with a person; people only, no agent; unchanged failure handling of today's conversation.
- **Work in a place not everyone can read**: The answer right after the request, in a block marked "🔒 Payments only ·
  you and Kernel", with *Reply in Payments* and *Share…*; the message box's *To:* choice. *States:* Work refused (asker
  lacks access): said in words, no channel opened; replying in the block sets *To: Payments only*.
- **As someone who can't read it**: The request, then one line in place of the answer; shared items; no *To:* choice.
  *States:* Losing access: the blocks gone at once, a line saying why.
- **Share**: Preview dialog; for an artefact, every file in one line. *States:* Share failed: the dialog stays, with the
  reason, nothing posted.
- **New conversation**: The message box at once, *With* filled in (the last agent; from inside a project, its agent and
  "From Storefront"); *Where* only once an agent is in *With*, set to *Your space*; the agent picker naming each agent's
  projects. *States:* People only (no *Where*); an agent in no project of yours.
- **An agent not in the project**: The agent's message "I can't access Storefront. Add me to Storefront?" with *Add to
  Storefront*, or *Ask a Storefront admin* for someone who may not add agents there; *Bring Ledger in* when an agent
  already there could do it. *States:* Waiting for a Storefront
  admin; an admin chose *Not now*; added, and the work started; the asker can't access Storefront (no action, the
  reason given).
- **Adding someone**: The warning of what they won't see; to a conversation only you read, the memory warning.
  *States:* Add refused (they left the organisation meanwhile): said in the dialog.
- **As a newcomer**: "Earlier messages from Storefront aren't shown to you".
- **Only you**: Memory note with *Use it here* / *Not now*, in a block marked "Only you". *States:* Shown to no one
  else, with no sign of it.
- **Members**: People and agents with roles; promote, remove, leave. *States:* Last admin leaving: says who becomes
  admin.
- **Delete a conversation**: Named items plus a count of unseen ones (never other members' Private parts). *States:* Deleted at once, files included.
- **The chat's right nav**: Pinned projects as today; a pinned project lists every conversation you are in that worked
  in it (by its records' source places), its home or not, newest first. *States:* A conversation that worked in two
  projects shows under both.
- **Conversations tab**: Every conversation that worked in the project, by the same rule. *My conversations* (default:
  only yours) and *My agent conversations* (on your behalf: question, who asks whom, from which task or routine,
  exchanges against the cap, state; a count when one needs a look).
  *States:* Empty states for each filter.
- **Someone else's run** (a task's run only): Task header with Stop and Steer; approval with Approve and Deny; recorded
  acts in the task's conversation. *States:* Approve refused (checks fail): the reason, nothing changed.

**On a phone** the timeline is the same, the *To:* choice sits in the message box, and every dialog is a full-height
sheet. The listing filters are a two-way switch at the top of the tab.

## What it changes

| Module | Change |
|---|---|
| **hq** | The reading rule rewritten around membership and source places; `ConversationMember`, `ConversationChannel`, conversation agents; source place and channel on every content record; routing at admission; per-channel turn assembly, summaries, titles and tool scopes; the lead's answering decision on a light model and mentions; the memory rules of section 9; the model picker's *Automatic* and each person's own pick (section 7); every conversation's home and talk billed to it, attributed to its asker; membership and admin-only delete; recorded steer, approve, deny and stop; *My conversations* / *My agent conversations*; every surface of rule 10 filtered per viewer. `ConversationPlace`, *Add place…* and `suggest_place` replaced |
| **site** | Nothing for conversation files, which are hq's ([Storage](storage.md)); workers as section 6 says |
| **core** | Protocol types for channels, source places, membership; the capability names the run's person |
| **ui** | Only pieces hq and the Cloud web app share (the marked block and the *To:* choice, if shared); otherwise in hq |
| **relay** | hq's relay serves every conversation's files from hq's conversation store |
| **host, console, console-web** | Nothing new |
| **docs** | Concepts rewritten: [conversations](../../../concepts/conversations/conversations.md), [memory](../../../concepts/memory/memory.md); architecture: [conversation layer](../../../architecture/conversation-layer.md); the user guide; the QA contract |

**Records and migrations** (each keeps the data): add `ConversationMember` and backfill each existing conversation's
opener as its only admin (a task's conversation and an agent conversation derive theirs, section 12, and get none);
add the source place and channel columns and backfill them from the home, or from the operation's admitted boundary for
work records; carry `ConversationPlace` rows forward as the places already used, then deprecate the table; add
`ConversationChannel`. Every conversation already has a home today, so none is backfilled. The worker slot key gains
the agent. Each person's pick is kept on their member row; the
opener's is backfilled from `Conversation.talkingModel`, then that column is deprecated.

**Versioned interfaces** ([versioning](../../../architecture/versioning.md)): the client protocol moves (per-channel
rooms and events, the merged timeline and *To:*, membership, Share, the memory note); the site protocol moves (read-only answering runs); places' operations are marked deprecated before they are removed.

**No flag.** As [the unit's Rollout](../spec.md#rollout) says, shared conversations, their records and their migrations
ship with 0.2, not behind a flag: every conversation is a shared conversation, one person's until someone is added.

## Security rules

Each is testable.

1. **Personal stays personal.** A person's memory and sign-ins never enter `container/`; no run whose runner is the
   project receives either.
2. **Read-time filtering is the real check.** No read returns a record whose source place the viewer cannot access
   now; the line in place of an answer and a Share's label are the only signs that a place's channel exists. A test adds a member without
   access and checks every surface in rule 10.
3. **hq routes.** Every result, artefact and attachment goes where the one rule (section 5) puts it, by the place its
   operation was admitted in; an agent's argument naming another channel is ignored. The line in place of an answer is
   written by hq.
4. **One channel per turn.** A turn's context, summary, pictures, memory and knowledge reach contain nothing from
   another channel; a main-conversation turn reaches only places every member can access.
5. **Tools see their channel and the main conversation.** Conversation tools called from one channel cannot list, open
   or copy anything of another place's channel, and cannot write or copy into one. `artefact_copy` and
   `attachment_copy` follow [R3](../spec.md#rules-every-feature-follows).
6. **Share is a person's act.** Nothing crosses from a channel to the main conversation except by a member's confirmed
   Share, recorded under their name; agents have no Share tool.
7. **Admission per operation.** Work starts only in a place the message's author can access, with that place's
   authority, checked against that author; re-checked before a continuation.
8. **No personal memory where others read.** A turn or worker receives a memory item, or a `recall` result, only in a
   conversation with one person in it and with no comment others see, whichever project the memory was saved in; the
   probe's note and every recall otherwise reach only the asker's Private channel (rule 19).
9. **Nobody else directs a person's worker.** No other person's steer or approval is delivered into a run whose
   runner is a person; other members' messages reach its turn only as their authors' words, and never from a member
   who cannot access the place it works in (rule 17).
10. **Every surface is filtered.** Leak tests for each: notifications and their first line; list and inbox previews;
    unread counts; search; voice (spoken text, and what a voice turn reads); titles; summaries and
    segments; the socket room's streamed text, replay, steps and operation lines; the work bar and its helper lines;
    approval cards; *View results* and *Show its runs*; `messages`, `expand` and `ledger`; the header's counts; a
    join or an access change in the middle of a turn. A Private channel leaves no sign for anyone else beyond the
    line for a request they can see (section 5).
11. **Every act on someone else's run is recorded** with the person who did it, and passes the same checks as if they
    had started the run.
12. **Membership holds.** Only admins remove or delete; a conversation with `ConversationMember` rows is never left
    without an admin; agents are never admins; a project admin outside it has no access to it.
13. **Losing access acts at once.** Losing a place, the home included, hides it and stops their runs there; leaving
    the organisation removes them from every conversation.
14. **Deleting never names the unseen**, and removes the conversation's records and files in hq at once.

Rules 15 to 24, from the security review of the design: [safeguards](collaboration-safeguards.md).

## Decisions

Relies on:

- ADR-0060, *Authority comes from the boundary, never a union*; ADR-0101, *A run is bounded by the person it is for*;
  ADR-0095, *A run is on behalf of whoever started it*: every operation's authority and person.
- ADR-0079, *Access to a boundary is access to all of it*: why the project is the trust boundary.
- ADR-0082, *A conversation acts with its current turn's authority*: each answer acts as its message's author.
- ADR-0139, *One resolver chooses every model and voice call*: a person's own model access serves only their own place.
- ADR-0153, *Relays carry every file byte*: a conversation's files, kept by hq, open through hq's relay.
- ADR-0188, *Memory is a person's, saved by an agent where it works*.

Amends ADR-0041 (a conversation belongs to its members; its task rule stands), ADR-0077 (members who can read a
conversation's channel see a conversation worker's run detail there), and ADR-0096 and ADR-0127 (every conversation has a home, which never decides who may join).
Supersedes ADR-0152 (*Add place…*).

New decision records, from [the unit's list](../spec.md#decisions): 8, *Every record of a conversation carries its
source place*; 9, *A conversation reaches the places its askers can access, contained by a conversation's channel*;
10, *Every conversation has a home, which never decides who may join* (adr-0208); 11, *A conversation has its own members and admins, never without an admin*; 12,
*No personal memory in an answer others read*; 14,
*Every act on someone else's run is recorded under its person*.

## Not in this unit

- Guests from outside the project: a future opportunity, returning with commenting on a live app.
- Requests between projects with no person who can access both.
- Messages to members picked by name.
- An agent joining an open project by itself when work needs it; today a person adds it.
