---
created: 2026-11-25
description: Any member who may start runs can stop, steer, approve or deny a teammate's task run, and each act is recorded under the person who did it and passes the same checks as if they had started the run. A steer joins the run, which stays on behalf of its starter. Someone else's run means a task's run only; a conversation's worker runs as its person and is never steered by anyone else.
---

# ADR-0212: Every Act on Someone Else's Run Is Recorded Under Its Person

**Date:** 2026-11-25
**Status:** Accepted

## Context

A task is shared on equal footing within its project: anyone who may start runs may approve, deny or stop a run,
whoever it is for, and an approval records who decided it (adr-0095). With several people working on the same tasks
and talking together, teammates also steer each other's runs while they are going. A run is on behalf of its starter
and checked against them (adr-0101), so it must stay clear who changed its course, and what a teammate may touch must
stop short of anything that runs as a person.

## Options considered

- **A steer makes the run the steerer's.** Rejected: the run's approvals and authority would change hands mid-run, and
  its starter would answer for work they no longer direct, or stop answering for work they started.
- **Record only approvals, as today.** Rejected: a steer or a stop changes what a run does as much as an approval, and
  would be unattributed.
- **Let teammates act on any run, a conversation's workers included.** Rejected: a conversation's worker runs as its
  person, in their harness home, and another person's message must never be delivered into it.
- **Teammates act on task runs only, each act recorded under who did it (chosen).**

## Decision

**Someone else's run means a task's run only.** Any member who may start runs in the project may stop, steer, approve
or deny it (adr-0095).

**A steer joins the run; the run stays on behalf of its starter** and checked against them. With no run going, a
message starts a new run on its sender's behalf, as today.

**Every steer, approval, denial and stop is recorded under the person who did it**, shown in the task's conversation,
and passes the same checks as if that person had started the run.

**A conversation's worker is never someone else's to act on.** No other person's steer or approval is delivered into
a run whose runner is a person; members who can read its channel may only stop it. Other members' messages reach a turn
only as their authors' words, information and never a request on the answered person's authority, and never from a
member who cannot access the place the turn acts in; the approval and memory tools are not offered to a turn in a part
more than one person reads. Being present in a
conversation lends no authority. Viewers (adr-0102) do not act on runs.

The design is in the unit's [collaboration spec](../work/2026-11-23-companion-collaboration/spec/collaboration.md),
section 11.

## What this binds

- Every path that acts on a run records the acting person with the act.
- No path delivers another person's steer or approval into a run whose runner is a person, and none hands a turn the
  words of someone outside the place it acts in.
- Undoing it means acts on a shared run that cannot be traced to anyone, or a run that changes hands when steered.

## Consequences

### Positive
- Anyone reading a task's conversation can see who steered, approved or stopped each run, and when.
- A run's person and authority stay fixed for its life, whoever helps.

### Negative
- A teammate who steers a run answers for the steer, not for the run; reading who did what means reading the record.

### Risks
- A shared chat's agent still reads what other members typed in its part; marking those words as their authors'
  narrows what they can make it do for someone else, and does not remove it.
- A message into a task's conversation while a run is going is a steer, even when its sender meant only to talk. The
  task's conversation shows it as a steer, under their name.

## References

- adr-0095 — a run is on behalf of whoever started it; anyone who may start runs may approve or deny; it stands, and
  this record extends its recording to every act
- adr-0101 — a run is bounded by the person it is for
- adr-0102 — viewer is a project role
- adr-0127 — whoever answers an approval passes the asker's checks
