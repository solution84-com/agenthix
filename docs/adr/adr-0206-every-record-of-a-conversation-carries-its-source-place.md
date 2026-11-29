---
created: 2026-11-25
description: Every record of a conversation that can carry content names the place its content came from, set by hq and never by an agent. hq routes each record at write (into the main conversation only if every member can access its source place, otherwise into that place's channel) and filters every read for its viewer; each turn and each conversation tool is cut to one part of the conversation, every agent read is filtered by source place, and a reply carries the source places of what was in its context. Supersedes ADR-0077's content rule only.
---

# ADR-0206: Every Record of a Conversation Carries Its Source Place

**Date:** 2026-11-25
**Status:** Accepted

## Context

A conversation was its opener's, and who could read it was decided once for the whole conversation (adr-0041,
adr-0077). Once several people share a conversation, they can access different places: Sam can reach Payments, Mia
cannot. A result of work in Payments must not reach Mia, through the conversation or through anything built from it (a
summary, a title, a notification, a later answer). Nothing in a message today records which place its content came
from, so no read can tell what to hide.

## Options considered

- **Keep one reading rule per conversation.** Everyone who reads it reads all of it. Rejected: either nobody can be
  added who lacks any place the conversation touched, or work in such a place leaks to them.
- **Let the agent say where its result belongs, or work it out from the content.** Rejected: an agent can be misled and
  content can be reworded, so neither can be the boundary.
- **Route each record once, at write.** Rejected as the only check: membership and access change after a record is
  written (someone joins, someone loses a place), and a record placed correctly then would leak afterwards.
- **Let an agent read the main conversation whole, since everyone in it reads it.** Rejected: a record shows in the
  main conversation by its channel, yet a later joiner may not access its source place, so a turn for them, or a worker
  in another place, would read what its readers cannot.
- **Label a reply only by what its tools read.** Rejected: a plain answer that summarises a place's result from its
  window would carry no place, and show to a member without it.
- **hq names the source place on every record, routes at write and filters at every read, for people and agents alike
  (chosen).**

## Decision

**Every record of a conversation that can carry content names its source place**: messages, result, task and approval
cards, operation lines, comments, artefacts, attachments, Share snapshots and summary segments. hq sets it; for work it
is the place the operation was admitted in, never what an agent says. A person's words in the main conversation have
none: they are the person's own. A record may name several places, and then a viewer needs all of them.

**The one rule.** A record shows in the main conversation only if every member can access its source place; otherwise
it goes into that place's channel, which hq opens the first time it is needed. A member who cannot read it sees one
line in place of an answer to a request they can see, and nothing else of it. **Routing happens at write; filtering at every read is the real check**: no read, on any surface,
returns a record whose source place the viewer cannot access at that moment.

**Each turn is built for one part of the conversation** (the main conversation, or one channel), and summaries are
kept per source place. **Every agent read is filtered by source place:** context, pictures, summaries and tools return
a main-conversation record only if every reader of the part the caller answers in can access all of its source places
now, and a worker's tools return only records with no source place or its own place's. Tools never write into another
channel. **A reply's source places are those of every record hq put in its context and every place its tools read**,
computed by hq.

**Nothing but a record's filter decides what is shown or sent:** a running turn streams only to the sockets entitled
when it started, each part has its own message numbers, and deleting a place deletes every record sourced from it
without ever clearing the label.

**A conversation worker's run detail is content of the channel it answered in**: members who can read that channel
see it; others in the place see only that it is running, with adr-0077's facts.

The design is in the unit's [collaboration spec](../work/2026-11-23-companion-collaboration/spec/collaboration.md),
sections 4 to 6.

## What this binds

- A new kind of conversation record carries a source place, set by hq, or it cannot be written.
- Every new surface that shows a conversation filters per viewer at read and has a leak test.
- No agent argument decides where a record shows, and no agent read skips the source-place filter.
- A reply's label is computed from its context by hq; a context with a place makes a reply of that place.
- A standing worker whose part gains a reader starts a fresh session.
- Undoing it means one reader set per conversation again, so no shared conversation across places.

## Consequences

### Positive
- People with different access can share one conversation, and the everyday case (everyone can access everything)
  looks exactly as it does today.
- A change of access takes effect on the next read, with nothing to migrate.

### Negative
- Every read path, summary and title has to be cut per viewer; a missed surface is a leak.
- The line in place of an answer and a Share's label tell everyone a channel exists, though never its content.
- A worker cannot use a main-conversation result from another place; a person copies or shares it.

### Risks
- A surface added later without the filter. Mitigated by a leak test per surface, required by this record.
- A site that hosts a worker for a conversation can, if compromised, read through its tools that conversation's
  people's own words and shared items (records with no source place). Accepted; it reads no other place's results.

## References

- adr-0077 — its Decision's content rule (a chat's content readable only by its owner) is superseded by this
  record; the five facts others see stand
- adr-0041 — a chat private to its owner, already narrowed by adr-0077
- adr-0060 — authority comes from the boundary; a record's place is where its work was admitted
- adr-0207 — what a conversation reaches, and how content crosses between parts
