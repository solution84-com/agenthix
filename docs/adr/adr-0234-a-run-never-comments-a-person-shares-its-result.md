---
created: 2026-12-13
description: A task's comments are written by people, or by an agent a person asked. What a run achieved is stated on the run, for who sees the work, and reaches the comments only when a person shares it.
---

# ADR-0234: A Run Never Comments; a Person Shares Its Result

**Date:** 2026-12-13
**Status:** Accepted

## Context

Agents posted comments from their runs: progress, results, and what a delegated task came to. Comments are now read by people
who can't see a project's work (adr-0231), and a run's account of what it did is the work.

## Options considered

**Tell agents to leave the work out of comments.** Rejected: an instruction is not a boundary.

**Two kinds of comments, one for members only.** Rejected: people would have to choose where to write each time, and answers
would land where the question can't be read.

**Show comments to members only.** Rejected: talking about a task is what planning together is.

## Decision

**A run writes no comment.** It states what it achieved as its result, kept with the run, for who sees the work. An agent given
the result of a task it delegated reads it there.

**A person may share a result as a comment:** it goes in their comment box, to read and change, and is posted as theirs.

**An agent comments only when a person tells it to, in a conversation,** as that person's, with their rights, and marked as
written by the agent for them.

## What this binds

- A comment is shown to a Viewer or a Planner only if it was recorded as a person's, or an agent's for a person.
- What hq itself has to say about a run goes to the run.
- Nothing moves from the work to the tasks except by a person's act.
- Undoing it means deciding, for every comment a run wrote, who may read it.

## Consequences

### Positive
- Comments read as a conversation between people.
- What leaves the work was read by the person who shared it.

### Negative
- A result worth telling others takes a press.

## References

- adr-0020 — an agent delegates by making a task; where its result is read is set here
- adr-0231 — who sees the tasks, and who sees the work

> **Acted on.** *(annotated 2026-12-15)* By the unit of work
> [`2026-12-10-planning-experience`](../work/2026-12-10-planning-experience/plan.md): `add_comment` refused in a run, a run's stated result read with its task, and *Share as a comment* for a person.
