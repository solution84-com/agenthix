---
created: 2026-11-25
description: A conversation has no list of added places. Work is admitted per operation in a place the asking person can access, on their behalf and with that place's authority, and its results are contained by that place's channel; a main-conversation turn may start such work but never reads the place itself. Content crosses from a channel only by a person's Share, and copies stay in their source place. Supersedes ADR-0152.
---

# ADR-0207: A Conversation Reaches the Places Its Askers Can Access, Contained by a Conversation's Channel

**Date:** 2026-11-25
**Status:** Accepted

## Context

adr-0152 bounded a conversation's reach to its own place and the places its person added, by a deliberate act, so
that one project's knowledge could not reach another's work unasked. That works for a conversation with one person.
With several people, a list of added places has no single owner: whose access does it check, and what do the others
see of work in a place they cannot access? adr-0152 also set aside a structural form, keeping one place's results
apart from another's within a conversation, as the next step if places ever needed keeping apart. Shared
conversations are that case.

## Options considered

- **Keep *Add place…* (adr-0152).** Rejected: with several people the added list has no one owner, and adding a place
  to a shared conversation would show its results to members who cannot access it.
- **A conversation reaches the union of its members' access.** Rejected: authority is never a union (adr-0060); one
  member's access would serve another's request.
- **One view of every channel, or messages to some members only.** Rejected: each widens who reads a part beyond the
  one rule, and makes it hard to tell who reads what.
- **Each request reaches the places its asker can access, and a channel contains the result (chosen).** This is
  adr-0152's structural form, taken now.

## Decision

**The act that brings a place into a conversation is a person asking for work there.** Work is admitted per
operation, on behalf of the person whose message it answers, with the authority of the place it runs in, and only in a
place that person can access (adr-0095, adr-0060, adr-0101). It is checked at admission and again before any
continuation; nothing is unioned across places, and no agent widens the reach.

**A main-conversation turn hands off, never reads.** Asked for work in a place not every member can access, it may
start the work there for the asker, but may not search or read that place itself. The result goes into that place's
channel by the rule of adr-0206, so only members who can access the place read it.

**Content crosses from a channel only by a person's Share**, after a preview naming who will see it, under their name;
agents have no Share. **Copies stay in their source place:** a person's *Copy to…* and an agent's copy tools write only
into the item's source place (or, for an item with none, where the copier may write), and anything else is refused
with the reason.

**What belongs to no place stays reachable:** every conversation still reaches the organisation's own knowledge and the
platform guide, as under adr-0152.

The design is in the unit's [collaboration spec](../work/2026-11-23-companion-collaboration/spec/collaboration.md),
sections 5 and 6, and its rule R3.

## What this binds

- No conversation keeps a list of reachable places; reach is checked per operation against the asker.
- Every path that starts work from a conversation admits it for one person in one place.
- Share is the only path from a channel into the main conversation, and it is a person's act.
- Undoing it means bringing back a conversation-level list of places, and an owner for it.

## Consequences

### Positive
- Nobody plans which places a conversation may reach; asking is enough, and containment follows.
- What one place's work finds reaches members who cannot access that place only by a visible, named act.

### Negative
- A main-conversation answer cannot draw on a place some members lack, even when the asker could; the asker reads it
  in that place's channel or shares it.

### Risks
- A person shares something they did not mean to. The preview names who will see it, including those without access.

## References

- adr-0152 — superseded by this record
- adr-0060, adr-0101 — authority comes from the boundary, bounded by its person
- adr-0095 — a run is on behalf of whoever started it
- adr-0206 — every record carries its source place, and the one rule that routes it
- adr-0096 — a conversation's home, as amended by adr-0208
