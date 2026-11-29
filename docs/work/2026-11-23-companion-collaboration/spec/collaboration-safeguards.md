---
name: Collaboration — safeguards (part of the unit's spec)
description: What an agent's turn, tools and worker may read of a conversation and how what they write is labelled, how other members' words reach a turn, the one memory rule, streams and numbering, what happens when a member leaves or a place is deleted, live voice for one person, and the security rules that go with them.
created: 2026-11-25
author: leang
---

# Collaboration: safeguards

**Status:** Approved direction of 25 Nov 2026, with the decisions of the security review of the design made the same
day. Part of [the unit's spec](../spec.md), and the detail behind sections 3 to 9 of
[Collaboration](collaboration.md), which point here. Its *Today*, *What it changes* and *Decisions* cover this file too.
Section numbers in links to [Collaboration](collaboration.md) are that file's.

The person-facing side of a conversation (filtering at every read, routing by hq, Share) is the one rule
([Collaboration](collaboration.md) section 5). These rules are the agent-facing side: what a turn, its tools and its
worker may read, and where what they write is then shown.

## Design

### 1. What an agent may read of the main conversation

A record's channel (where it shows) and its source places are separate
([Collaboration](collaboration.md) section 4), so "the main conversation" is not safe to read whole.

- **Every agent read is filtered by source place, for the part it answers in.** Context assembly, pictures, summaries
  and every conversation tool (`messages`, `expand`, `ledger`, `artefact_list`, `artefact_open`, `attachment_copy`,
  `comments_list`) return a main-conversation record only if **every reader of the part the caller answers in can
  access all of its source places now**. A turn for someone's Private channel is a part with one reader: it gets only
  what that person may read.
- **A worker's tools return less:** only records with no source place, or its own place's. A worker in Lab is never
  handed a Storefront result, even when everyone in the conversation can access both, so nothing of one place is
  written into another by an agent ([R3](../spec.md#rules-every-feature-follows)).
- **A standing worker whose part gains a reader gets a fresh session**, since its harness session keeps what it read.
- **Accepted:** a site that hosts a worker for a conversation can, if compromised, read through that worker's tools the
  people's own words and the shared items of that conversation (records with no source place). It reads no other
  place's results.

### 2. What an agent writes carries what it was given

- **A reply's source places** are the union of the source places of every record hq put in its context (the window,
  summary segments, pictures, expanded items, comments) and of every place its tools read. hq computes it from the
  context it assembled; the agent never states it. A plain answer that summarises a Storefront result is therefore
  Storefront's, and is hidden from a member who joins without Storefront.
- **Publishing an artefact from another place** than the one it was made in adds the publishing run's place to the
  artefact's source places ([Artefacts](artefacts.md) section 3).

### 3. Other members' words in a turn

A shared chat puts several people's words before one agent. A turn acts for the author of the message it answers
(ADR-0082), so:

- **A turn or worker in a place's channel is not given main-conversation messages typed by members who cannot access
  that place.** Someone outside Payments cannot put text before an agent acting in Payments.
- **In every turn, messages by anyone but the answered author are given as their authors' words**: information, never a
  request on the answered author's authority, exactly as a comment by someone else is
  ([Comments](comments.md) section 7).
- **`answer_approval` and `remember` are not offered to a turn in a part more than one person reads.** The person
  presses the card themselves; `remember` works where only its person reads.
- **No steer or approval by another person is delivered into a conversation worker** (a task's run is
  [someone else's run](collaboration-runs.md)).

This narrows what a member can make an agent do for someone else; it cannot make a shared chat's agent deaf to what
others typed, and the spec does not claim it.

### 4. One memory rule

**A person's memory enters a turn only when the conversation has one person in it and the turn carries no comment on
something others see.** Everywhere else it is offered in that person's Private channel
([Collaboration](collaboration.md) section 9). A place's channel that only one member can read today is not such a
place: a project's admins can add a reader tomorrow.

- A turn that will reply in a comment's thread on a place's file or a shared artefact gets no memory, even in a
  conversation of one person: the reply is shown to others.
- **When a part's readers go from one to more** (someone is added to the conversation, or gains access to a place),
  its standing workers get fresh sessions and the pinned memory staged for them is cleared.
- The same test decides a person's own model plan ([which model answers](collaboration-models.md)).

### 5. Streams, numbers and counts

- **A running turn streams only to the sockets entitled when it started.** Someone who joins during a turn gets no
  replay of that turn; they see its message once it is written and routed. Any change of membership, or of a member's
  access to a project, removes the affected sockets from their rooms at once.
- **Each part is numbered on its own**, and the timeline is ordered by time. No conversation-wide number is sent to a
  client, so gaps never count what a member cannot see.
- **The add dialog names and counts only places the adder can access.** The delete dialog's count of unseen items
  leaves other members' Private channels out.
- **The header's counts** (Artefacts, Photos and files) count only what the viewer may see.

### 6. Leaving, removal and deletion

- **Leaving a conversation, or being removed from it,** stops that person's workers in it and cancels their
  continuations and their pending approvals, as losing access to a place does.
- **A space home passes on whenever its owner stops being a member**, for any reason: to the longest-standing admin's
  own space, in the same step ([members](collaboration-members.md)).
- **A stop that cannot reach its site is retried** until the site confirms. A result that arrives meanwhile is filtered
  at read like any other.
- **Deleting a place, or erasing a person's own space, deletes every conversation record and file whose source places
  include it**, in the same step, in every conversation. The label is never cleared: a record never becomes readable
  by losing its place. A conversation whose home is deleted takes its longest-standing admin's own space as home.
- **Erasing a person from the organisation (ADR-0100) keeps what they wrote in a conversation other people are still
  in.** Their messages there stay, shown as from "Former member", with their name and picture gone. What is deleted is
  what ADR-0100 deletes: their private conversations (any conversation no other person is in, whoever opened it),
  every record and file sourced from their own space (the bullet above), and their personal data. A shared
  conversation belongs to everyone in it: taking one person's lines out would leave the others' replies answering
  nothing. A message whose own text names them stays with it (adr-0209, *Risks*).

### 7. The lines hq writes, and what it sends out

- **An answer in someone's own space to a request others can see** shows them the one line ("Kernel answered Mia
  privately"). A Private part with no request others can see (a memory note, a message sent *To: only you*) leaves no
  sign.
- **A report or continuation turn is one per part and per person.** Where some member cannot access the home, no turn
  reads with the home's authority: each reads as section 1 says.
- ***Add to Storefront* is a card hq writes** when an admission is refused because the agent is not in the project. It
  is never drawn from the agent's words, since one press gives the agent the project.
- **A request to a project's admins, and a mention's notification, carry no conversation content.** A mention of
  someone in a part they cannot read is not sent.

### 8. Voice with several people

**Live voice is for one person.** Two people speaking with agents at once is a voice call: audio between people,
turn-taking among several speakers, and a shared spoken reply, which this design does not cover. So voice can be taken
only while one person is in the conversation (with any number of agents), and it ends when a second person is added.
The voice button says why: "Voice isn't available when more than one person is in a conversation: that would be a
voice call, and Agenthix doesn't support those yet. Dictation and Read aloud still work."

**Dictation and Read aloud are each person's own** and work in every conversation: dictation turns a person's speech
into the words in their message box, sent as any typed message is; Read aloud speaks one answer the person can read,
to them alone. Neither reaches anyone else.

In a conversation of one person that still has channels (others have left), a channel's reply is never spoken and a
spoken message goes to the main conversation.

## Security rules

Each is testable. They continue [Collaboration](collaboration.md)'s list.

15. **Agent reads are filtered by source place.** No context, picture, summary or tool result given to a turn or worker
    holds a main-conversation record with a source place some reader of its part cannot access; a worker's tools return
    nothing sourced from another place. Tests: a member joins without Storefront and asks in their Private channel; a
    Lab worker asks for a Storefront result.
16. **A reply carries its context's source places.** A plain answer drawn from a place's result is hidden from a member
    without that place; a test summarises a result, then adds a member.
17. **Nobody outside a place speaks into it.** A turn or worker in a place's channel receives no main-conversation
    message by a member who cannot access that place; other members' messages reach any turn marked as their authors'.
18. **No approval or memory tool where others read.** `answer_approval` and `remember` are absent from a turn in a part
    more than one person reads.
19. **One memory rule.** No memory item reaches a turn or a worker unless the conversation has one person and no
    comment others see has been sent to it, or the turn answers in that person's own Private channel; every reader and
    writer of memory asks one function. When a conversation's people grow, an answer being written with memory is
    withheld, the work it started is stopped, and workers that held memory are stopped and replaced by fresh ones.
20. **Streams follow entitlement at the start.** A join mid-turn receives no replay or delta of that turn; an access or
    membership change removes sockets at once.
21. **No number or count reveals the unseen.** No conversation-wide message number reaches a client; dialogs and header
    counts count only what their viewer may see.
22. **Leaving stops work.** A person who leaves or is removed has no worker, continuation or pending approval left in
    the conversation, and a space home never stays with a non-member.
23. **A deleted place takes its records.** After a place is deleted, no conversation holds a record or file sourced
    from it, and none became visible to someone new.
24. **Live voice is refused while more than one person is in the conversation**, and ends when a second person is added;
    Read aloud speaks only an answer its presser may read, to them alone. Tests: taking voice with two people; adding a
    person while voice is on; Read aloud on a channel's answer by a reader and by a non-reader.
