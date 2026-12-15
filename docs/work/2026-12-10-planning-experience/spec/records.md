---
name: Planning across projects — records and the migration
description: What hq's schema gains for parents in any project, milestones any task may have, the Planner role, the Initiative type, blockers and comments by topic, and the migration that keeps every row.
created: 2026-12-11
---

# Records and the migration

Everything is in `hq/schema.prisma`; the site's schema does not change. Rules are **RM1…**.

## 1. What changes

```mermaid
erDiagram
    Project ||--o{ Task : has
    Project ||--o{ Milestone : has
    Task |o--o{ Task : "parent of (any project)"
    Milestone |o--o{ Task : "due for (any project)"
    Task ||--o{ TaskBlock : "waits on"
    Task ||--o{ TaskComment : has
    TaskComment |o--o{ TaskComment : "replies"
```

Key: a task's parent, its milestone and what it waits on may each be in another project. Everything else stays in one.

| Today | Becomes |
|---|---|
| `Task.epicId`: a task of type Epic, in the same project | **RM1. `Task.parentId`**: any task, any project. The column is renamed, so every value stays |
| `Task.milestoneId`: epics only, same project | **RM2.** Any task, any project. None of its own: its nearest ancestor's |
| `Milestone`: a name and a required date | **RM3.** Gains `number` (its key, such as `STRAT-14`, from the project's one sequence with tasks), `description`, `releasedAt`, `releasedById`; `date` may be empty |
| — | **RM3a. `MilestoneActivity`** (`milestoneId`, `kind`, `userId` or `agentId`, `taskId`, `detail`, `createdAt`): each change of a milestone and each task put on it or taken off, from either side, written with the change; deleted with the milestone. One made before the upgrade starts with none |
| `ProjectRole`: Admin, Member, Viewer | **RM4.** Gains `PLANNER` |
| `TaskTypeKind`: Task, Epic, Custom | **RM5.** Gains `INITIATIVE`; every project has the type. `TaskType.icon` stays and is no longer shown or asked for |
| Blocked by: not recorded | **RM6. `TaskBlock`** (`taskId`, `blockedById`, unique together) |
| `TaskComment`: a comment and its replies | **RM7.** Gains `editedAt`, `resolvedAt`, `resolvedById`. One an agent writes for a person has both its `agentId` and that person's `userId` |
| — | **RM7a. `TaskComment.open`**, false unless set: whether someone who can't see the work may read it. Set only for a comment a person posts and one an agent posts for a person |
| — | **RM8. `CommentMention`** (`commentId`, `userId`): who was named, kept by id, so a changed name still points to them |
| — | **RM9. `Task.rewordedById`, `rewordedAt`**: set when someone who can't see the work changes the title or description; cleared when a member runs or schedules it, presses Review, or edits those words (access.md A10) |

## 2. The rules

- **RM10. One parent, no circle.** `setParent` takes one lock for parent changes, walks up from the new parent, and refuses if
  it meets the task. The lock is needed because two changes at once, each harmless, can close a circle.
- **RM10a. Eight levels at most**, counting the task with no parent as the first. In the same step, under the same lock, hq counts the levels
  above the new parent and those under the task that moves, and refuses more: "Tasks can be 8 levels deep. Put it higher up, or start
  a new task." It holds for making a subtask, adding several (all or none), a change of parent, and the agent's tools. It counts what
  the person can't see too, and says nothing of where those are. One number in one place.
- **RM11. Everything beneath a task** is one recursive query that visits each task once, so even a circle written by hand could
  not loop it.
- **RM12. One number sequence.** `nextPlaceNumber`, under the lock `createTask` takes today, numbers tasks and milestones alike.
  Two made at once are both made, one after the other. Nothing else may choose a number: no index spans the two tables.
- **RM13. Deleting** a parent or a milestone clears it from what pointed to it; those tasks stay, in their projects. A milestone
  with tasks in it says how many before it is deleted. Archiving a parent changes none of its subtasks.
- **RM14. A task's type may change to any type.** Its status carries across by task state, as today.
- **RM15. Every task may run, be scheduled and be in a sprint**, whatever its type. The rules that excluded epics go
  (`epicRules.ts`, `EPIC_NOT_IN_SPRINT`). Only a run someone asked for ever starts (adr-0175), so the upgrade starts nothing.

## 3. The migration

hq only. It keeps every row, and the migration check proves it.

1. **Add** the columns, tables and enum values above; let `Milestone.date` be empty.
2. **Rename** `Task.epicId` to `parentId`.
3. **Fill in:** milestones are numbered after their project's highest task number, by date. Every project gets the Initiative
   type with its statuses; where a project already has a custom type of that name, in any case, that one becomes it, keeps its
   statuses, and is no longer archived. Where Task or Epic was given that name, the new type is called Initiative 2.
   A comment a person wrote becomes open, except one saved from a conversation and the three lines hq writes in a person's
   name: a branch that clashed, a branch that was merged, and who a task is done for. An agent's stays closed.
4. **Tighten:** `Milestone.number` required and unique in its project.

Postgres can't use an enum value in the transaction that adds it, so step 3's types are a second migration file: the one
exception the migration rules allow.

**Access levels are not converted either.** `PRIVATE`, `SPACE` and `OPEN` keep their names in the database; the column's default
becomes `PRIVATE`, as New project already starts.

**Viewers are not converted.** Their rows stay `VIEWER`, which now means less (access.md).

## 4. Older clients and tools

- **The client protocol moves a major, to 2.0.** It adds a task's `parent` and `milestone` (a name and a date; an id and a key
  only where the reader can open it; of a milestone also whether it is released, never the day), `PLANNER`, `INITIATIVE` and comments' new fields. **`epicId` is gone:** a task is read with
  `parent`, and a change or a filter names it as `parentId`. A board's saved filter is renamed by the migration.
- **A task's `runState` and `executionState` may be null:** the reader doesn't see the work (access.md A7).
- **No 1.x shape is kept** ([adr-0235](../../../adr/adr-0235-until-it-is-declared-stable-a-release-may-break-and-the-previous-major-is-not-kept.md)).
  An app on 1.x is refused and told to update, so the roles and types it doesn't know need no stand-ins. The change is marked as
  breaking and ships in 0.2.0, with an app release beside it.
- Milestones by themselves, and joining a project, were never part of the client protocol: only hq's own pages use them, and
  they come with hq. So nothing is kept for an older client there.
- The agent's tools: `create_task`, `update_task` and `list_tasks` take `parent`, by key, in place of `epic`. `add_comment` is refused in a run, naming `set_result` (tasks.md T19), and `get_task_details` gains the latest run's stated
  result, for who may read the work. The site's copy of the tool shapes moves with them.

## 5. Decision records

| | |
|---|---|
| **New** | [adr-0231](../../../adr/adr-0231-a-project-role-opens-its-tasks-or-its-work.md), [adr-0232](../../../adr/adr-0232-an-open-project-shows-its-tasks-and-nobody-joins-by-themselves.md), [adr-0233](../../../adr/adr-0233-a-task-has-one-parent-in-any-project-and-nothing-opens-through-it.md), [adr-0234](../../../adr/adr-0234-a-run-never-comments-a-person-shares-its-result.md) |
| **Replaced** | adr-0099, by adr-0232 |
| **Annotated** | adr-0079, adr-0098, adr-0102, adr-0229: what each of the new ones changes in them, and what stands |
