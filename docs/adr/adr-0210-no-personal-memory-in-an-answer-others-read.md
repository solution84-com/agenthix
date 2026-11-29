---
created: 2026-11-25
description: Where more than one person reads a conversation or a conversation's channel, no turn or worker receives the asker's memory, wherever it was saved. A strong match is offered only in the asker's Private channel, and enters the conversation only when they share it; recall answers there too. A person's memory and sign-ins never enter a project's environment.
---

# ADR-0210: No Personal Memory in an Answer Others Read

**Date:** 2026-11-25
**Status:** Accepted

## Context

A memory is a person's, saved by an agent where it works (adr-0188), and is recalled into a turn for that person.
In a conversation only that person reads, the answer is theirs, so using a memory in it reveals nothing. In a shared
conversation, the answer is read by everyone in that part: whatever the agent remembered about the asker shapes words
that others read, and can repeat it outright. The same holds for a memory saved while working in another project,
which the people in this conversation may have no access to.

## Options considered

- **Recall as today, into the shared answer.** Rejected: the asker's memory reaches people they never told.
- **Use the memory in the answer without showing it.** Rejected: an answer shaped by a memory reveals it; there is no
  way to use it that others cannot read back.
- **Keep memory out of what others read, and offer a match only to its owner (chosen).**
- **Test who reads the part the turn answers in, at that moment.** Rejected: a comment reply is shown to the whole
  place, a place's channel can gain a reader through a project's membership, and a reused worker keeps what it held.

## Decision

**Nothing personal goes into an answer others read.** A person's memory enters a turn or a worker only in a
conversation with one person in it, and only when the turn carries no comment on something others see; everywhere else
none does, whichever place it was saved in. A place's channel with one reader today is not such a place: a reader can
be added tomorrow. Recall, asked directly, answers only in the
asker's Private channel. Saving still works and is acknowledged only there.

**A match is offered, privately.** hq still looks for a strong match, and shows the asker a short note in their
Private channel. It enters the conversation only if they choose to use it, as their own share under their name; the
agent uses it from the next answer.

**A conversation with one person in it works as today.** When it becomes shared, earlier answers stay as they were,
since they were that person's own; from then on this rule applies, its standing workers start fresh sessions and the
memory staged for them is cleared. The memory tools are not offered to a turn in a part more than one person reads.

**A person's memory and sign-ins never enter a project's environment**; a run whose runner is the project receives
neither.

The design is in the unit's [collaboration spec](../work/2026-11-23-companion-collaboration/spec/collaboration.md),
sections 2 and 9.

## What this binds

- Every path that puts memory into a turn or a run first checks that the conversation has one person in it and that
  the turn replies nowhere others read (a comment's thread included).
- A part whose readers grow from one never keeps a worker session or staged memory from before.
- Nothing makes a memory visible to others except its owner's share.
- Undoing it means a shared answer can carry what an agent remembered about one of its readers.

## Consequences

### Positive
- People can share a conversation without what agents remember about them reaching each other.
- The asker still sees a useful memory, and decides whether others do.

### Negative
- Answers in a shared conversation are less personal than in one's own, unless the asker shares.
- One small model call writes the private note when a match clears the bar.

### Risks
- A person may share a memory without reading it closely. The share names it as theirs, from memory.

## References

- adr-0188 — memory is a person's, saved by an agent where it works; it stands, and this record limits where it is
  recalled
- adr-0206 — each turn is built for one part of the conversation
- adr-0139 — a person's own model access serves only their own place
- adr-0079 — access to a boundary is access to all of it
