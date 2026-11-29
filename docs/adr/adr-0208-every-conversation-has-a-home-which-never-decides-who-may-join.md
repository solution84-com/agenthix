---
created: 2026-11-25
description: Every conversation has a home, a project or its starter's own space. The home decides where agents work by default, who pays for talk (attributed to the person each turn answers; work is paid by the place it runs in) and where its artefacts are listed, and never who may join: anyone in the organisation can be added to any conversation. A space home passes to the longest-standing admin's space when its owner stops being a member.
---

# ADR-0208: Every Conversation Has a Home, Which Never Decides Who May Join

**Date:** 2026-11-25
**Status:** Accepted

## Context

People want to talk with anyone in the organisation without first picking a project. Today a conversation's home
decides who may be added (ADR-0096, ADR-0127). A conversation with no home would give agents no default place to work,
so they would keep asking where; and once people talk across projects, a home that limits who may join excludes people
for no reason the conversation itself needs, since every record already carries its source place and every read is filtered
per viewer (adr-0206).

## Options considered

- **A home, or none, fixed when the conversation starts**, the home still deciding who may be added. First drafted
  this way. Rejected: with no home, every request for work needs a place named or inferred, and
  the lead asking "In Storefront?" again and again is hard to predict.
- **No homes at all; the lead infers a place per request.** Rejected for the same reason, and talk would have no
  budget to be billed to but the organisation's.
- **Every conversation has a home that also limits who may join.** Rejected: it brings back picking a project before
  talking to someone outside it.
- **Every conversation has a home, which decides defaults and billing, never membership (chosen).**

## Decision

**Every conversation has a home: a project, or its starter's own space.** A task's conversation has its task's
project; an agent conversation the asking run's place (adr-0211). The home decides three things:

- **Where agents work by default.** Work with no place named runs in the home for the asker, if they can access it,
  otherwise in the asker's own space; a request naming another place runs there (adr-0207).
- **Who pays for talk.** The home's billing profile pays for the lead's and agents' reply turns, each attributed to
  the person whose message it answers. Work is paid by the place it runs in.
- **Where its artefacts are listed** (adr-0201).

**It never decides who may join.** Anyone in the organisation can be added to any conversation. Work from a place some
member can't access, the home included, goes into that place's channel (adr-0206, adr-0207).

**An admin may change the home**, to a project they may work in (not as a viewer) or to their own space; a task's and
an agent conversation's home is fixed. **A space home passes** to the longest-standing admin's own space, in the same
step, whenever its owner stops being a member for any reason, and a conversation whose home is deleted takes that
admin's space too. Nothing moves, since a conversation's files are hq's (adr-0200): past work keeps its source places.

## What this binds

- Every path that creates a conversation records a home; nothing creates one without.
- No check on adding a member reads the home.
- Every talk turn is billed to the home and attributed to its asker; every worker to the place it runs in.
- No conversation's home is the space of someone who is not in it.
- Undoing it means either conversations with no default place, or homes that exclude people again.

## Consequences

### Positive
- Agents know where to work without asking; people reason about one place per conversation.
- Anyone can be brought into a conversation, and sees only what their access allows.

### Negative
- A home can now have a channel of its own, when some member can't access it.
- A member who can't access the home spends its budget on talk.

### Risks
- Talk in a space home others read must not run on its owner's personal model access (adr-0139). adr-0218 rules it
  out: a person's own model plan serves only a conversation they alone are in.

## References

- ADR-0096, ADR-0127 — their Decision sections are superseded by this record in part, as each is marked.
- adr-0206, adr-0207, adr-0209 — source places, reach, membership.
- adr-0141 — every call costed to a billing profile; adr-0139 — model access.
- The design: [the unit's collaboration spec](../work/2026-11-23-companion-collaboration/spec/collaboration.md),
  section 3.
