# Board

```mermaid
flowchart LR
    T[("The project's tasks, one rank")]
    T --> S["Task state board: Backlog, To do, In progress, Done, every type"]
    T --> E["Execution board: Not started, Waiting, Running, Needs you, Failed, Finished"]
    T --> Y["A type's board: a column for each of that type's statuses"]
    T --> F["A field's board: the field's options"]
    Y -.->|"drag a card"| C["Sets its status, so its state"]
    F -.->|"drag a card"| V["Sets the field's value only"]
```

A board is a **saved view** of the project's tasks in columns. It holds no task, no state and no sprint: it is a way of
looking, and the same task can be on many boards at once
([ADR-0176](../../adr/adr-0176-a-board-is-a-saved-view.md)). Deleting a board deletes a view and nothing else. Boards are
the project's own, shared by everyone who sees its tasks; there is no per-person view.

Three words keep three kinds of fact apart: a task has a **status** of its type, which sits in a **task state**
(Backlog, To do, In progress, Done), and a run gives it an **execution state** ([task.md](./task.md)). Only a type's
statuses set the task state. A board that groups another way never does.

## Kinds of board

| Kind (`BoardKind`) | Columns | Dragging a card |
|---|---|---|
| **Task state**, built in | Backlog · To do · In progress · Done, across every type | Sets the state: the task lands on its type's default status for it |
| **Execution**, built in | Not started · Waiting · Running · Needs you · Failed · Finished | Not dragged: Run, Stop and Answer are on the card. Shown only to who sees the project's work |
| **Type** (for example Feature request) | One for each of that type's statuses | Sets the task's status, so its state, and its rank |
| **Field** | One custom field's options | Sets that field's value only |

Every project has the two built-in boards without a stored row; they hold nothing of their own. A saved board of any kind
is a stored row (`Board`) with its kind, the type or field it shows, and an optional **filter**. Names are unique in a
project, ignoring case; a project has at most 50 boards. A board of an archived field is hidden and cannot be read.

A **filter** narrows a board to a sprint (the current one, one named, or none), a parent, whose subtasks
it then shows, an agent, and, on a board that
spans types, one type. A drop on a filtered board goes after the visible card above it; the server checks that card is on
the board and answers "someone moved it" if not.

The board's control for changing its columns is **Columns**; a type is listed there only when its columns differ from the
four states. Wherever a task's status shows, it is the status's name only, never the state beside it.

## Rank

A task has **one rank, project-wide**. Every board sorts by it, and dragging a card on any board changes it, so putting
work in order on one board orders it on all of them. It is the order an agent's Start takes its ready tasks in
([automation.md](./automation.md#an-agents-line-and-start)). Reordering inside a column changes only the rank; a drop on
an empty column keeps the rank. A rank is a text value compared by code unit (`core/src/tasks/rank.ts`) and is never shown.

## Custom fields

A **custom field** is something a project defines to sort its tasks another way: a name and options, each with a colour.
Only **single select** is built; a task has one option or none in each field, so it can be on many boards. A field never
sets the task state. Fields and task types are defined per project, in Settings, by anyone who may work in it, and can be
shared as a Library task template ([task-templates.md](../library/task-templates.md)).

## Backlog

Backlog is the first task state, so the project's Backlog is every task whose status sits in Backlog, across types. It has
a view of its own, and starts nothing. A task added from a board's column starts in that column; *New task* in a header
starts in Backlog unless another status is chosen.

## Sprints

A **sprint** belongs to the **project**, not to a board: a numbered time box in the project's one series, with one cadence
for every type. A task is in at most one sprint, and a sprint board is any board filtered to the current sprint. A sprint
can be renamed; its number stays, shown beside the name ("Sprint 12 · Pricing push").

- The **current sprint** is the one **in progress**: started and not finished (`startedAt` set, `finishedAt` not). At
  most one is, and between a finish and the next start none is. The others not finished are **planned**, the next being
  the lowest-numbered; up to two can be planned ahead. A sprint is finished only explicitly: it stays in progress,
  shown as overdue, after its date.
- **Start sprint** (`startProjectSprint`) starts a planned sprint, the next by default, and only while none is in
  progress; its dates stay as planned. Starting the series starts Sprint 1. Two starts at once start one.
- **Adding a Backlog task to a sprint commits to it**: the task moves to To do, on its type's default status there. Any
  other state is kept. Taking a task out of a sprint keeps its state. A task of any type may be in a sprint.
- **Finish sprint** (`finishProjectSprint` in `hq/src/projects/sprintTurn.ts`) finishes the sprint in progress
  and starts none. It keeps the sprint's done tasks recorded in it, plans the next sprint if none is planned (not
  started), and sends its unfinished tasks where
  whoever finishes it says: `next` (the next sprint) or `none` (no sprint). **The destination is required, with no
  default**, in hq's action and in the agents' `finish_sprint` alike; with nothing unfinished, none is asked. Their state
  and status stay either way. With none in progress a finish is refused ("No sprint is in
  progress. Nothing was changed."), so a repeated finish changes nothing, and two at once finish it once. A finish from a page names the
  sprint the person was looking at (`sprintId`), so it never finishes one started since.
- A sprint's last day is its `finishDate`, and the next sprint starts the day after. The series' length is its newest
  sprint's; changing it re-lays the sprints planned ahead and leaves the one in progress alone.
- While none is in progress, a filter to the current sprint keeps no task, and `list_tasks` with `sprintId: "current"`
  lists none.
- A sprint's counts include archived tasks, so a past sprint's record does not shrink when finished tasks are archived.
  Past sprints stay readable, each with the tasks it holds.

## Archiving

A saved board no longer used is deleted, which removes the view only. A task no longer wanted is archived (by hand, or by
the done-task sweep, [task.md](./task.md#archiving-finished-tasks)): off every board, still searchable. Saving or changing a board,
and moving its cards, needs someone who plans in the project: a Planner, a Member or an Admin. An execution board takes a
Member or an Admin. A Viewer reads the boards and changes nothing
([ADR-0231](../../adr/adr-0231-a-project-role-opens-its-tasks-or-its-work.md)).

## What the Boards tool reads

| Operation | What it gives |
|---|---|
| `getBoardViews` | The project's boards, the two built in first, with each one's spread across its columns |
| `getBoardView` | One board: its columns and the tasks in them, in rank order, with the sprint, parent, agent and field facts a card shows |
| `getProjectSprints`, `getSprintPlanning` | The project's sprints, and the lists the Plan Sprint screen drags between |
| `getTaskTypes` | The project's types with their statuses |

"Needs a person" on a card is the one rule in `core/src/tasks/executionState.ts`: a task asking for an okay or an answer, or
a failed run of an open task. Cards show an agent's avatar with a ring for the run (Waiting a thin dotted ring, Running a
turning ring, Needs you a full ring with a dot, Failed a full ring with a !; Not started and Finished none). Someone who doesn't see the project's work is shown none of it: no
ring, no run and no count of what needs a person.

## What agents can do

Agents use `list_boards` (boards, types with their columns, fields with their options, and sprints, each with its id),
`get_board`, `open_board` (shows a board to the person as a card in a conversation), `create_board`, `finish_sprint`,
`start_sprint`, `rename_sprint`, and `update_task` or `change_tasks` with a type, status, state, sprint, parent, agent, field values or a
place in the order (`core/src/tasks/agentTools.ts`, `hq/src/server/controlplane/boardOps.ts`, `taskWriteOps.ts`). A type's
statuses, each with its state, are put into the context of a task run, so the agent knows the steps its task goes through.
Moving a card is changing the task, and starts nothing.

## Where in the code

| What | Where |
|---|---|
| Model | `core/src/tasks/boardModel.ts`, `taskModel.ts`, `defaults.ts` |
| Schema | `hq/schema.prisma`: `Board` (`view`, `typeId`, `fieldId`, `filter`), `Sprint`, `CustomField`, `FieldOption`, `TaskFieldValue`, `TaskType`, `TypeColumn` |
| Saved views and reads | `hq/src/projects/boardViewService.ts`, `boardViewRules.ts`, `boardViewOperations.ts`, `boardService.ts` |
| Drops | `hq/src/projects/boardDropService.ts` |
| Custom fields | `hq/src/projects/fieldService.ts`, `fieldOperations.ts` |
| Sprints | `hq/src/projects/projectSprintService.ts`, `sprintSeries.ts`, `sprintOperations.ts`, `sprintPlanningView.ts` |
| Screens | `hq/src/projects/boards/`, `hq/src/projects/sprints/` |
| Tools for agents | `hq/src/server/controlplane/boardOps.ts`, `taskWriteOps.ts` |

## Decisions behind this

[ADR-0176](../../adr/adr-0176-a-board-is-a-saved-view.md) (a board is a saved view),
[ADR-0174](../../adr/adr-0174-a-tasks-type-and-column-set-its-state.md) (type and status set the state),
[ADR-0062](../../adr/adr-0062-people-are-members-agents-are-assigned.md) (who may act on a board's project),
[ADR-0231](../../adr/adr-0231-a-project-role-opens-its-tasks-or-its-work.md) (who sees and changes it).
