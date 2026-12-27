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
  parent; it is not another kind of record. Subtasks may have subtasks, up to eight levels with the
  top task counted (`TASK_LEVELS_MAX` in `planning/parent.ts`). More are refused, and so is a circle.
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
its number from the same sequence as the project's tasks, so `WEB-9` is either a task or a milestone, never both. Its page is `/milestones/WEB-9`, and `/tasks/WEB-9` leads
there for someone who can see it; to anyone else that key is a task that doesn't exist. Someone who sees a task due for it and not
its project opens it at an address made from its id by a one-way hash (`milestoneAddress.ts`), which names neither its project nor its key,
and closes when the last such task leaves it.

- **Any task may be due for one**, of any type, in any project. A task with none of its own takes its nearest ancestor's.
- **Who may put a task on one.** Whoever plans the task's project, on any milestone they can open, from the task or from the
  milestone's page; taking it off is for either side, as with a parent. A task of a person's own space or personal project
  goes only on milestones of theirs: elsewhere it would count in everyone's total, and nobody could see it.
- **Release** says that it is out. The tasks in it stay as they are. A released milestone is read-only, takes no task put
  on it and lets none go, from its side or the task's, and nothing is compared with its date any more; a task moved under one already in it, or away from it, still goes with its parent.
  **Reopen** undoes the release.
- Deleting one leaves its tasks in their projects, without it. A released one is reopened first.
- It has an **Activity** of its own (`MilestoneActivity`): who made, changed, released or reopened it, and who put tasks on
  it or took them off.

## Operational work

Some work has to be done whatever the plan says: a patch release, a certificate, a backup. It is **operational**: due for no
milestone, and not waiting for one. So what a task is due for is one of three, never two: a milestone, operational, or nothing
yet. hq keeps it as the time it became so (`Task.operationalSince`), and a check in the database refuses a task that has both.

- A task with neither of its own takes the nearest above it that has one, so a patch's bugs are operational because the patch
  is. Its own choice wins: an operational task under an epic on a milestone leaves that milestone's total, and so does what is under
  it. The epic's own count still has it.
- **Who may choose it**: whoever plans the task. Choosing it takes the task's milestone off, under the rules for that, and
  choosing a milestone, or none, ends it.
- **On the roadmap** it is a lane after the milestones: how much is open, since when the oldest, and at most five rows
  (`operationalLane.ts`). A row is the top operational task of each piece of work; what is beneath it is in its own count. It
  has no total of how much is done, since it is never finished.
- **Every piece of it**, open and done, archived since or not, is on a page of its own, `/milestones/operational` (`operationalRead.ts`),
  a row for each as in the lane: what is beneath one is found on its own page, or in Tasks with the Operational filter.

Which work is operational is for people to say: hq holds nothing to it.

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
- The total is the same for everyone who sees the parent, or who is told of the milestone, on every page and whatever is
  filtered (`milestoneTotal` takes no reader). One project reads a milestone's total split into its own tasks and the others'.

## What shows of a project you can't see

| What it is | What a person is shown |
|---|---|
| A task's parent | Its name and date, because that is what the work is for. No key, no link, no project |
| A milestone a task they see is due for | Its name, its date, whether it is released, how many tasks are in it, how many are done and how many are at risk, and a page with those and the tasks they see. No key, project, description or activity |
| Subtasks, and what is in a milestone | How many: "7 in projects you can't see". Whether each is done is in the total; no other state is said |
| A blocker | How many |
| At risk because of one | "A subtask you can't see is due after Go live" |
| Who put them there | The number each person added, with **Remove** for who plans here. What agents added is one group, "An agent"; with no record of who, "Someone" |

So putting a task under another tells the people of its project the parent's name. The field says this before the choice
is made.

## The roadmap

The **roadmap** is a view of the big pieces of a plan. It stores nothing. It is read for every project whose tasks a person
sees, grouped by project, by date or by product, or for one project: its own milestones, the others its tasks are in, then what has no
milestone (`hq/src/projects/planning/roadmapRead.ts`).

- **A card is the topmost epic or initiative on a milestone** (`cardsIn` in `sections.ts`), by what its type is and not its name. What is
  beneath it on that milestone counts in it. The milestone's other tasks are one last card, **Ungrouped tasks**; its page has the same two as
  lists, where ungrouped tasks are given a parent. A type still
  decides nothing about what may be done with a task.
- **No milestone** holds what has none of its own or from above, and isn't operational: its epics and initiatives as cards, then its own **Ungrouped tasks**, which open a
  list of them (`noMilestoneRead.ts`). Its total is those and its cards, among the projects looked at, and what is beneath the cards with none either, in any project; what is archived with no milestone is in neither, but for what a card counts beneath it.
- **Filters** (`roadmapFilter.ts`) choose whose milestones show and which cards, never a total. None tells a person what the card
  itself wouldn't: an agent is asked of only where they see the work, and a blocker they can't see counts the same whatever its state.
  Each takes several values: any of them within one filter, all the filters in use across them. A space chosen in **Milestones from** is kept as the
  space and read as the projects of it the person sees at that moment (`roadmapFrom.ts`), so one added later shows by itself, and a space or
  project they can't see answers as one that doesn't exist.
- **Product** (`productIds`) keeps the cards that name a chosen product or one under it
  ([products](../projects/product.md)). It offers the products the cards there name, in the order their trees draw them,
  and is not shown where no card names one. A card says its products after its status.
- **Group by product**, on the all-projects roadmap only (`roadmapByProduct.ts`), puts a card under each product its topmost
  epic or initiative names itself, never one above or under it, so a card naming two products is in both; **No product**
  holds the rest, with every milestone that has no card. Nothing adds one group to another, and each milestone's total is
  its own whatever the group. One project's roadmap has no Group by.
- **The View panel** (`components/roadmap/view/`) holds the filters and Group by, the same in every view: docked beside the roadmap, over it, or
  closed. What is chosen is in the address; where the panel is, in the person's browser.

**Flow** draws the same cards by what waits for what. People link a task to a task; a link is lifted to the cards its two ends
are in (`links.ts`, `flow.ts`), and each end is asked about by itself: with one out of sight it is a number on the other's card,
and with both it is nothing. What a card waits for that has no card beside it is read as a card too, with where it is: on this
milestone, hidden by the filters, on another milestone or on none. Only the last two have a dashed edge. Cards with no link are grouped by what
they are, under the rest in the first column, and a group opens in its place (`flowGroups.ts`). Its layout is worked out and never stored (`flowLayout.ts`): columns ending at the milestone's finish line, as tall as all that leads to it, and a line back for
each that closes a round, since two cards may wait for each other through different tasks.

**Timeline** draws the same groups, milestones, filters and totals over dates. The roadmap's read gives each card its own days and
those of everything beneath it, worked out from the tasks the person sees and no other, so no bar tells of a day they can't
see (`rowDates.ts`). What is under a row is read when it is opened, 200 at a time (`timelineRows.ts`), each task judged by itself. The rows and
the chart are `ui/src/timeline/`, and the screens `components/timeline/`.

## A project's Overview

Home and a project's Overview are drawn from the same lists (`hq/src/projects/work/`), Home over all the person's projects
and an Overview for one. A list with nothing in it isn't shown.

| Part | What it shows |
|---|---|
| Four counts | **Need you**, **Running now**, **Late** and **Due this week**; with a sprint running, an Overview has the sprint in the place of Due this week. Pressing one goes to its list |
| **Questions** | What an agent asks, and requests for an okay. What holds up work comes first. Home has the person's own; an Overview has theirs, then those waiting for others, then *Answered* |
| **Issues** | What stopped and needs a person, each with what settles it: a run that failed or reached its limit, a task that couldn't start, changed words a member has to read, a person who lost access |
| **Now** | Every task in progress, and what was done today: what waits for the reader first, then failed, running, in line, the rest |
| **Next** | Tasks not started, by due date, late ones first. With a sprint running an Overview lists the sprint's, and marks a late or dated one outside it "Not in this sprint". Home lists dated tasks only |
| Milestones | An Overview: the project's own, then the others its tasks are in, up to three each. Home: each project's next |

Which list a kind of need belongs to is one table, `needPlaces.ts`, whose test fails when a new kind has no place in it. A late
task still in Backlog isn't counted as late: nobody has planned it yet.

Someone who doesn't see the project's work is shown its tasks and dates, and nothing that runs, failed or waits.

## What agents can do

Agents plan with the same rules, for the person they work for: `create_task` and `update_task` take `parent`, `blockedBy` and
`milestoneId`, by key or id; `get_roadmap`, `list_milestones` and the other milestone tools read and change milestones. `get_roadmap` takes `productIds`
and, for every project's roadmap, `groupBy: product`; `list_tasks` takes a `productId`, the tasks naming it or a product
under it. A run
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
| The roadmap and the Overview | `hq/src/projects/planning/roadmapRead.ts`, `sections.ts`, `roadmapFilter.ts`, `roadmapByProduct.ts`, `links.ts`, `flow.ts`, `flowLayout.ts`, `rowDates.ts`, `timelineRows.ts`, `roadmapWork.ts`, `overviewRead.ts`; the screens in `components/` |
| A milestone out of sight | `hq/src/projects/planning/milestoneAddress.ts`, `milestoneElsewhere.ts` |
| Tools agents use | `hq/src/server/controlplane/planOps.ts`, `roadmapOp.ts`, `planBoundary.ts` |

## Decisions behind this

[ADR-0233](../../adr/adr-0233-a-task-has-one-parent-in-any-project-and-nothing-opens-through-it.md) (one parent, any project,
nothing opens through it),
[ADR-0231](../../adr/adr-0231-a-project-role-opens-its-tasks-or-its-work.md) (a role opens the tasks or the work),
[ADR-0098](../../adr/adr-0098-a-task-has-a-plan-apart-from-its-schedule.md) (a plan apart from the schedule).
