---
created: 2026-12-13
description: A task may sit under any one other task, of any type, in any project, to any depth. Its type is a label. A parent gives nobody access to anything, in either direction.
---

# ADR-0233: A Task Has One Parent, in Any Project, and Nothing Opens Through It

**Date:** 2026-12-13
**Status:** Accepted

## Context

A task could belong to an epic of its own project, one level deep, and only an epic could have a milestone (adr-0098). Work that
several projects share had no place to come together. Any way of joining work across projects also has to say what it lets
people see.

## Options considered

**Programs: places of their own that hold shared outcomes, linked to projects by agreement, the link opening what is
contributed.** Designed in full, and rejected: people had to learn new places, links and who-sees-what rules before planning
anything.

**Levels fixed by type: an initiative holds epics, an epic holds tasks.** Rejected: each organisation breaks work down its own
way, and a rule tied to a type is one more to learn.

**Several parents.** Rejected: a total would count work twice, and "what is this for" would have no one answer.

**A parent that lets its project see the subtasks.** Rejected: access would change as a side effect of planning, in projects
whose admins did nothing.

## Decision

**A task has at most one parent: any task, of any type, in any project.** Only a circle is refused. A task with subtasks is an
ordinary task: it has its own status, agent and runs, and is done when a person says so.

**A type is a label.** It decides the word, the colour and the statuses offered, and no rule.

**Nothing opens through a parent, or through a milestone.** A person sees a task because of their role where it lives. Of what
they can't see, they are told how many; of a parent or a milestone, its name and date, because those say what the work is for.

## What this binds

- Any list, count, card or tool that follows a parent or a milestone asks who is looking, for each task.
- A total counts everything beneath, for everyone who sees the parent, and says how much of it they can't see.
- No rule may ask a task's type to decide what may be done with it.
- Undoing it means choosing which shapes of plan to refuse, with plans already made.

## Consequences

### Positive
- One idea, a task under a task, covers a checklist and a company's year.
- A project's access is what its own admins set.

### Negative
- Someone planning across projects needs a role in each to see the parts by name.

### Risks
- A count says that work exists in a project a person can't see. Accepted: a total that left it out would be wrong, and it names
  nothing.
- Someone who plans a milestone's project can work out when a subtask they can't see is due, by moving the milestone's date and
  reading what is at risk. Accepted: at risk would be wrong without it, and each move is in the milestone's Activity.

## References

- adr-0098 — an epic and a milestone as first recorded; its plan apart from a schedule stands
- adr-0174 — a type and its columns set a task's state, unchanged
- adr-0231 — the roles
