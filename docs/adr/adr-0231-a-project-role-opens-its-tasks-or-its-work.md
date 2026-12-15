---
created: 2026-12-13
description: A project's tasks and its work are two things to have access to. Viewer sees the tasks, Planner also changes them, Member and Admin have the work. Every check refuses a Viewer and a Planner unless it is about the tasks.
---

# ADR-0231: A Project Role Opens Its Tasks or Its Work

**Date:** 2026-12-13
**Status:** Accepted

## Context

Planning across projects needs people to see and change tasks in projects whose work is not theirs. A project's roles
(adr-0102) had one reading: whoever is in the project reads everything in it, its conversations, files, agents' runs and
results included. So asking someone to plan meant opening the work to them, or leaving them out. One check, "is this person a
member", stood in front of both, in about a hundred places.

## Options considered

**A setting on each person: may they see the work.** Rejected: a role and a switch that together decide one thing, and every
list of people has to show both.

**Let a role say more, and leave each existing check to leave out the new role.** Rejected: a check nobody remembered would
show a Planner the work, silently.

**Keep a role that reads the work and changes nothing.** Rejected: the people who need that are rare, and sharing one thing on
purpose serves them better than reading everything.

## Decision

A project holds **tasks** (with their comments, milestones, boards, sprints and roadmap) and **work** (conversations, files,
agents, runs and results). Four roles, each adding to the one before:

- **Viewer** sees the tasks and comments on them.
- **Planner** adds and changes tasks and milestones.
- **Member** has the work: sees it, does it, starts agents.
- **Admin** manages people and settings.

**A check refuses a Viewer and a Planner unless it is a check about the tasks.** The existing check answers "not in it" for
both, and what shows tasks asks a check of its own.

**Nobody who can't see the work starts it.** A task whose words one of them changed starts only once a member has seen them,
and is done on behalf of the member who takes it up.

**Someone who loses the work leaves held only the tasks that would go on in their name:** the open ones with an agent or a run. An
admin chooses who each is for, or keeps it for them if they can work there again. The rest stay as they are, since nothing starts
them without a member.

## What this binds

- Anything new in a project is the work, refused to a Viewer and a Planner, until someone decides it belongs to the tasks.
- A task has two shapes on the wire. A new field is in the work's until someone puts it in the other.
- No code reads a project's member rows to decide access except the one module that answers these two questions.
- Undoing it means giving every Planner the work, or taking planning away from them.

## Consequences

### Positive
- A person can plan in a project without being shown its work.
- Something forgotten refuses, and somebody says so; it does not leak.

### Negative
- Someone who was a Viewer to read files and runs loses them, and has to be made a Member.

### Risks
- A Planner's and a Viewer's words reach the agent that runs the task. Accepted: they are people of one organisation, a member
  has seen a task's words before an agent acts on them, and comments reach it as other people's words.

## References

- adr-0102 — whether someone may work is decided per project; this changes what its Viewer is, and adds Planner
- adr-0079 — access to a boundary is access to all of it, which is now a Member's and an Admin's
- adr-0232 — who sees a project's tasks without being added
- adr-0089 — every task is done for a person; this narrows which are blocked when they lose access

> **Acted on.** *(annotated 2026-12-15)* By the unit of work
> [`2026-12-10-planning-experience`](../work/2026-12-10-planning-experience/plan.md): the Viewer and Planner roles, `taskStanding` beside the work's own check, and a start held after a Planner's rewording.
