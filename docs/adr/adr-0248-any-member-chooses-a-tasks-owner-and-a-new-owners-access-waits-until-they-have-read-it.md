---
created: 2026-12-25
description: Anyone who works in a project may change who owns a task. A start nobody made themselves runs with the owner's access, so when somebody else chose that owner, it waits until they have read the task.
---

# ADR-0248: Any Member Chooses a Task's Owner, and a New Owner's Access Waits Until They Have Read It

**Date:** 2026-12-25
**Status:** Accepted

## Context

A task has one owner: the person it is done on behalf of (adr-0089). Only a project's admin could change them, because a run
that nobody started has the owner's access (adr-0095). Naming a person was therefore deciding what an agent may do as them.

Work changes hands between people every day, and few of them are admins. Asking an admin each time made the owner go out of
date, and a second field, whom the task was assigned to, grew up beside it to say who really had it.

## Options considered

**Keep it an admin's.** Rejected: the owner is then wrong most of the time, and two fields answer one question.

**Any member, with nothing more.** Rejected: a member could name a colleague with more access and let the next start use it.

**The new owner accepts or declines.** Rejected: a task would sit with nobody meanwhile, and most tasks never run at all.

**Any member, and the new owner's access waits for them.** Chosen.

## Decision

**Whoever works in a project may choose any of its tasks' owner, from those who work there.** Each change is a line in the
task's Activity, naming both people. A change made without having seen somebody else's is refused.

**When somebody else chose them, a start that would run with the new owner's access is held until they have read the task.**

- It applies to a start nobody made themselves: an agent's, one in line whose starter has left, a start time nobody is known
  to have set. One a person made runs with that person's access, whoever owns the task, and goes ahead.
- **Only the owner clears it**, in person: Review, their own Run, a start time they set, or approving its request. A tool working for
  them doesn't, nor does another member's Review of words a Planner changed (adr-0231).
- Someone who takes a task themselves has nothing more to read.
- It is asked twice, as the start is claimed and as it is dispatched, since the owner can change between the two.
- A run under way keeps the person whose access it started with.

This replaces two points of adr-0089: that only an admin gives a blocked task to someone else, and that its owner is an
admin's to choose. A task is still never given to another person automatically.

## What this binds

- **Every write of a task's owner goes through `hq/src/projects/owner/changeOwner.ts`**, or marks the task unread by the same rule.
- **Every new way of starting a run says whose start it is.** One that can't is nobody's, and is held as above.
- Undoing it means asking an admin again, or letting a start use the access of someone who doesn't know they own the task.

## Consequences

### Positive
- The owner can be kept right by the people doing the work, so one field says who has a task.
- Nobody's access is used by work they haven't seen.

### Negative
- A task that agents start by themselves stops once after its owner changes, until the new one looks.

### Risks
- An owner may press Review without reading. The press is theirs, and the Activity says who made them the owner.

## References

- adr-0089 — every task runs on behalf of a person
- adr-0095 — a run is on behalf of whoever started it
- adr-0231 — a project's roles open its tasks or its work
