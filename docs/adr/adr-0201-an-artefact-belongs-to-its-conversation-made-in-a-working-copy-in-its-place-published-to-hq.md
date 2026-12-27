---
created: 2026-11-25
description: An artefact belongs to its conversation, a record hq owns plus the files last published to hq's conversation store. A run makes it in a working copy private to the run, in the place its work runs in, and publishes it to hq as a deliberate step, by content hash; there are no versions, and Copy to… is the only lasting copy. A project lists the artefacts of conversations homed there. A ticket may name one artefact's folder.
---

# ADR-0201: An Artefact Belongs to Its Conversation: Made in a Working Copy in Its Place, Published to hq

**Date:** 2026-11-25
**Status:** Accepted

## Context

An artefact is what an agent makes for a conversation: a page, a diagram, a document. A conversation's files are kept
by hq (adr-0200). An artefact is made by a harness, and a harness always works in a place, so the making and the
keeping happen in different places.

## Options considered

- **A record in hq with its published files on the site of the place its work ran in.** First drafted this way.
  Rejected with keeping conversation files on sites (adr-0200): the conversation's files are hq's.
- **An artefact belongs to the project its work ran in.** Rejected: who sees it would follow the place, not the
  conversation, and lists would mix conversations' drafts into a project's.
- **Keep every published version.** Rejected: a person who wants something lasting copies it into a
  place.
- **The conversation's, made in its place's run, published to hq (chosen).**

## Decision

> **Amended by adr-0247** *(2026-12-24)*: a project, or a person, can have artefacts of its own too. A conversation's stay
> as decided here.

**An artefact belongs to its conversation**: a record hq owns and the files last published for it, kept in hq's
conversation store (adr-0200). Who sees it follows the conversation, and in a place's channel that place.

**A run makes it in a working copy** in its own scratch folder, private to the run, in the
place its work runs in (the home, by default). **Publishing** reads the working copy only as adr-0199's copy-in rule
allows, sends the changed files to hq, which writes them new and removes those the working copy no longer has, and
fails whole. Open viewers refresh once the new set is complete. Reopening fetches the published files back.

**No versions. Copy to…** (or the agent's copy tool) makes ordinary files in a place, and is the only lasting copy.

**A project lists the artefacts of conversations homed there** (adr-0208), for those who can read each conversation.

**A ticket may name one artefact's folder**; hq's relay serves only that folder's files under it.

## What this binds

- Agents never write published files; every change goes through publishing to hq.
- Every list or open of artefacts starts from records; a place's Files never lists them.
- A folder ticket serves nothing outside its artefact.

## Consequences

### Positive
- What people see is exactly what was published, wherever the work ran, and opens whatever state a site is in.

### Negative
- Publishing carries an artefact's files from the site to hq each time it changes.

### Risks
- An agent forgets to publish. Accepted: the card's "updated" time shows freshness.

## References

- adr-0153 — its point that a ticket names one file is amended by this record.
- adr-0199, adr-0202, adr-0200, adr-0208; adr-0155 — renderers.
- The design: [the unit's artefacts spec](../work/2026-11-23-companion-collaboration/spec/artefacts.md).
