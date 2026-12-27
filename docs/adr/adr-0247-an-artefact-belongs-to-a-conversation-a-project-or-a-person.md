---
created: 2026-12-24
description: A project keeps artefacts and one status update of its own, and a person one status update, in hq's conversation store beside the conversations'. The latest version replaces the one before, and who sees them is the place's own rule.
---

# ADR-0247: An Artefact Belongs to a Conversation, a Project or a Person

**Date:** 2026-12-24
**Status:** Accepted

## Context

An artefact belonged to the conversation it was made in (adr-0201): its people saw it, and it went when the conversation did.
A page about a project, such as how it is going, belongs to nobody's conversation. It should be read by everyone who works in
the project, outlive the talk it came from, and be written again and again, by an agent on a schedule or by a tool a person
connected, which is in no conversation at all.

## Options considered

**A hidden conversation for each project, holding its artefacts.** Rejected: who sees a conversation, its comments, its
sweep and its deletion are all rules about people talking, and each would need an exception.

**Files in the project's storage on its site.** Rejected: they could not be read while the site is away, a page would run
from a place agents write to freely, and a person's own page would need a site of its own.

**The same record, with the conversation made optional.** Rejected: every check that reads an artefact through its
conversation would have to remember the other case, and one that forgot would show it to the wrong people.

## Decision

**A place has artefacts of its own, in a record of their own** (`PlaceArtefact`), of exactly one project or one person. Their
files are in hq's conversation store (adr-0200), sealed and served as a conversation's are, under a folder named for the
place (`project-<id>`, `person-<id>`).

- **Who sees them is the place's rule.** A project's are its work (adr-0231). A person's are theirs alone.
- **A place has at most one status update.** It is such an artefact, marked with the place it is of.
- **A save replaces what was there**, and names the version it started from; an older one is refused. No history is kept.
- **Nothing crosses places unseen.** A copy from a conversation is held to where its content came from, as any copy is.
- **A run reaches its own place alone**, taken from its signed capability and never from what it is told. In a person's own
  space that is their status update, and only while nobody else reads the conversation.
- **Your space keeps no artefacts**, only its person's status update.
- **The routine that writes a status update is an ordinary routine**, marked with the same place, so it has one page, one
  record of runs and one rule about whose behalf it runs on.

A file ticket's `conversation` field now carries the store's folder, which may be a place's. The relay only ever used it as a
folder's name, and an id of one kind never equals the other, so no part reads it differently and the relay protocol stays.
The site protocol gains a minor version for the artefact and status tools a site offers its agents, and the client protocol
one for the operations that read and change a place's artefacts. Both only add.

## What this binds

- Code that walks the conversation store asks which kind of folder it has: the sweep keeps a place's while the place is there.
- A new kind of place that keeps artefacts is a new owner here, with its own answer to who sees them.
- Undoing it means moving each project's artefacts into conversations or losing them.

## Consequences

### Positive
- A project's page stays when conversations go, and an agent outside Agenthix can keep it up to date.
- The rules about a conversation's artefacts did not change.

### Negative
- Two records and two lists of artefacts, joined on the screen.
- A page overwritten by mistake is gone; only a deleted one comes back, for 30 days.

### Risks
- A status update read aloud by an agent in a project's conversation reaches a Viewer who is in it, as
  any of the project's work said in that conversation does. This record adds no check of its own there.

## References

- adr-0200 — hq keeps a conversation's files; the same store now holds a place's
- adr-0201 — an artefact belongs to its conversation, which stays true of those made in one
- adr-0231 — a project's roles open its tasks or its work
