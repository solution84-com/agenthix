---
created: 2026-12-13
description: A project's level says who sees its tasks without being added — only its people, its space, or the organisation — and makes them its Viewers. Nobody gives themselves the work; a person is added to it.
---

# ADR-0232: An Open Project Shows Its Tasks, and Nobody Joins by Themselves

**Date:** 2026-12-13
**Status:** Accepted

## Context

An open project let anyone it was open to join it, as a Member, in one step (adr-0099), because a person was either in a
project or not, and a tool could not show without also acting. Both have changed: a role may now open the tasks alone
(adr-0231). Join would let a person told they can't see the work press a button and have it.

## Options considered

**Keep Join, and say beside each role that it only holds in a private project.** Rejected: a role with a footnote that undoes
it is not one people can rely on.

**Join as a Viewer.** Rejected: a step that gives what could simply be there.

**Make every project private.** Rejected: people could not find what others are doing, which planning across projects needs.

**Let a person ask to be added.** Not now: the page names the project's admins, and nothing is lost by adding it later.

## Decision

**A project's level says who can see its tasks:** only its people, everyone in its space, or everyone in the organisation. The
last two make each of those people a Viewer of it, without adding them. It never gives the work.

**Nobody joins a project by themselves.** Its admins add people. A new project starts with only its people.

## What this binds

- "Open" is still one check in hq, and now answers one question: does this person see the tasks.
- No level, and nothing a person does to their own membership, gives the work.
- The member list is who was added. Who else sees the tasks is said beside it as a group, never as names.
- Undoing it brings back a way into the work that no admin decides.

## Consequences

### Positive
- What a project's admins chose for a person is what that person has.
- Any team can see what its work is for, where the project that plans it is open.

### Negative
- Someone who finds work they want to do has to ask.

### Risks
- A project opened to the organisation lets everyone in it comment on its tasks. Accepted: they can start nothing, and the
  change says how many people it reaches before it is made.

## References

- adr-0099 — replaced by this record
- adr-0229 — the three levels, whose names stay and whose meaning this sets
- adr-0231 — what a Viewer sees

> **Acted on.** *(annotated 2026-12-15)* By the unit of work
> [`2026-12-10-planning-experience`](../work/2026-12-10-planning-experience/plan.md): an open project shows its tasks through `taskStanding`, Join is gone, and Settings say who can see a project's tasks.
