# Planning across projects

```mermaid
flowchart LR
    subgraph W["1 · Website relaunch (a project)"]
        M["2 · Milestone WEB-9<br>Go live"]
        E["3 · WEB-8 Launch the new website<br>type: Epic"]
        T["WEB-4 Draft the case-study page<br>type: Task"]
    end
    subgraph R["4 · Customer research (a project)"]
        N["5 · RES-2 Summarise the interview notes<br>type: Task"]
    end
    E -->|"milestone"| M
    T -->|"parent"| E
    N -->|"parent"| T
```

**Key.** 1 and 4: ordinary projects; any may be used for planning, and nothing marks one that is. 2: a milestone lives in one
project, and tasks of others may be due for it. 3: a parent is an ordinary task, whatever its type. 5: a task is under one in
another project, so it counts in both tasks above it, and is due for *Go live* because they are.

An organisation's plans cross its projects: one outcome needs work from several teams, for one date. Planning it takes
three words people already know: *project*, *task* and *milestone*. There is no other kind of place, no link to set up and
no approval to wait for.

**A parent connects work; a role opens it.** Putting a task under another lets nobody into anything, in either direction
([ADR-0233](../../adr/adr-0233-a-task-has-one-parent-in-any-project-and-nothing-opens-through-it.md)). What a person sees
of each task is what their role gives them in the project it lives in
([who sees a project's tasks](../projects/project.md#the-four-roles)).

## Parent and subtasks

- A task has **at most one parent**: any task, of any type, in any project. A **subtask** is simply a task that has a
  parent; it is not another kind of record. Subtasks may have subtasks, to any depth.
- **Only a circle is refused**: a task can't go under itself or under something already beneath it.
- **A parent is a task like any other.** It has its own status, agent, runs and due date. It is done when a person, or an
  agent with its tool, moves it to Done, never because its subtasks are.
- **Who may set one.** Whoever plans the task's own project, under any task they can open: it changes their task, so they
  need no role beyond seeing the other side. **Either side may take it off**: who plans the subtask's project, or who
  plans the parent's. Nothing is deleted.
- **A closed project takes nothing new from other projects**, under its tasks or on its milestones. What is there stays, and may
  be taken off.
- Deleting a parent leaves its subtasks in their projects, under nothing. Archiving one changes none of them.

hq keeps it in `Task.parentId`. Every change takes one database lock, since two changes made at once, each harmless, could
close a circle between them (`hq/src/projects/planning/parent.ts`).

## Milestones

A **milestone** (`Milestone`) is something a project aims for: a name, a description, and a date if it has one. It takes
its number from the same sequence as the project's tasks, so `WEB-9` is either a task or a milestone, never both.

- **Any task may be due for one**, of any type, in any project. A task with none of its own takes its nearest ancestor's.
- **Who may put a task on one.** Whoever plans the task's project, on any milestone they can open; taking it off is for
  either side, as with a parent.
- **Release** says that it is out. The tasks in it stay as they are. A released milestone is read-only, takes no task put
  on it, and nothing is compared with its date any more; a task that goes under one already in it still inherits it.
  **Reopen** undoes the release.
- Deleting one leaves its tasks in their projects, without it. A released one is reopened first.
- It has an **Activity** of its own (`MilestoneActivity`): who made, changed, released or reopened it, and who put tasks on
  it or took them off.

## What a task waits on

**Blocked by** names the tasks this one waits on, in any project (`TaskBlock`). It is information and nothing more: no run
is held, started or stopped because of it. A task can't wait on itself or on one that already waits on it.

## Progress and At risk

Every figure is worked out on the server, in one place (`hq/src/projects/planning/progress.ts`), and nobody sets one.

- **Progress** of a task is the number of tasks done of all those beneath it, at every level, each counted once. The task
  itself is not in its own count. A milestone's is the same over everything due for it.
- **At risk** means that a task which isn't done is due after its milestone's date. Whatever it is under is at risk too, and
  the reason is given in words: "Draft the case-study page is due 19 days after Go live". With no due date, no milestone date or a
  released milestone there is nothing to compare.
- A task archived once done still counts as done, since hq archives finished work by itself. One archived unfinished is in
  no figure.
- The total is the same for everyone who sees the parent, or has a role in the milestone's project. To anyone else a
  milestone shows only their own part, and says so.

## What shows of a project you can't see

| What it is | What a person is shown |
|---|---|
| A task's parent or milestone | Its name and date, because that is what the work is for. No key, no link, no project |
| Subtasks, and what is in a milestone | How many: "7 in projects you can't see". Whether each is done is in the total; no other state is said |
| A blocker | How many |
| At risk because of one | "A subtask you can't see is due after Go live" |
| Who put them there | The number each person added, with **Remove** for who plans here. What agents added is one group, "An agent"; with no record of who, "Someone" |

So putting a task under another tells the people of its project the parent's name. The field says this before the choice
is made.

## The roadmap

The **roadmap** is a view of whatever has a milestone: a section for each, next first, then those with no date, then the
released ones. It stores nothing. It is read for every project whose tasks a person sees, or for one
(`hq/src/projects/planning/roadmapRead.ts`). A card is a task with that milestone; what is beneath another card
is in that one's count, not a card of its own. **Flow** draws the same cards by what waits on what.

## A project's Overview

It answers three questions (`hq/src/projects/planning/overviewRead.ts`):

| Question | What it shows |
|---|---|
| **On track?** | Up to three milestones, next first: the project's own, and any its tasks are in |
| **Needs attention** | What waits for a person, what failed, what couldn't start for want of an agent, what is held for a member to read; then what is late or at risk, up to five rows in all |
| **Now** | The project's tasks by state, and what is running |

Someone who doesn't see the project's work is shown only what is late or at risk, and nothing that runs.

## What agents can do

Agents plan with the same rules, for the person they work for: `create_task` and `update_task` take `parent`, `blockedBy` and
`milestoneId`, by key or id; `get_roadmap`, `list_milestones` and the other milestone tools read and change milestones. A run
in a project changes nothing outside that project, and is told of something elsewhere only that it is there
([the tools](../../architecture/mcp/tools.md#what-the-board-and-milestone-tools-do)).

## Where in the code

| What | Where |
|---|---|
| Schema | `hq/schema.prisma`: `Task.parentId`, `Task.milestoneId`, `TaskBlock`, `Milestone`, `MilestoneActivity` |
| Setting and clearing a parent; finding one | `hq/src/projects/planning/parent.ts`, `parentOperations.ts`, `findTasks.ts` |
| Milestones | `hq/src/projects/planning/milestones.ts`, `milestoneOperations.ts`, `milestoneReads.ts` |
| What a task waits on | `hq/src/projects/planning/blockers.ts` |
| Every figure, and what is out of sight | `hq/src/projects/planning/progress.ts`, `planRead.ts`, `addedOutOfSight.ts` |
| A parent and a milestone as a reader is shown them | `hq/src/projects/planning/pointers.ts`, `shownPointers.ts` |
| The roadmap and the Overview | `hq/src/projects/planning/roadmapRead.ts`, `flow.ts`, `overviewRead.ts` |
| Tools agents use | `hq/src/server/controlplane/planOps.ts`, `roadmapOp.ts`, `planBoundary.ts` |

## Decisions behind this

[ADR-0233](../../adr/adr-0233-a-task-has-one-parent-in-any-project-and-nothing-opens-through-it.md) (one parent, any project,
nothing opens through it),
[ADR-0231](../../adr/adr-0231-a-project-role-opens-its-tasks-or-its-work.md) (a role opens the tasks or the work),
[ADR-0098](../../adr/adr-0098-a-task-has-a-plan-apart-from-its-schedule.md) (a plan apart from the schedule).
