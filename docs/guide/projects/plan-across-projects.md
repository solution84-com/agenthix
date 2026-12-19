---
title: Plan across projects
description: Put work from several projects under one task, set the date it is all for, and follow it on the roadmap.
sidebar:
  order: 4
---

One outcome often needs several projects: a new website needs its pages written in one, and the research behind them done in another, all by one
date. You plan it with three things you already know: a **project**, a **task** and a **milestone**. Any project can be used for
planning. There is nothing to set up first. You do it in **HQ**, your organisation's home in Agenthix.

- A task can have **subtasks** in any project. The task they are under is their **parent**.
- A **milestone** is what you are aiming for, with a date if it has one. Tasks of any project can be due for it.
- The **roadmap** shows everything that has a milestone, across your projects or in one.

**Planning together lets nobody into a project.** People see the plan, not the conversations, files and runs behind it. What you see of each
task is what your role in its own project gives you: see [Roles in a project](projects.md#roles-in-a-project).

```mermaid
flowchart LR
    E["1 · Launch the new website<br>Epic, in Website relaunch"] -->|"due for"| M["2 · Go live<br>a milestone of Website relaunch"]
    T["3 · Draft the case-study page<br>Task, in Website relaunch"] -->|"under"| E
    N["4 · Summarise the interview notes<br>Task, in Customer research"] -->|"under"| T
```

Here 1 is due for the milestone, 2, so everything under it is too. 4 is in another project, and still counts in how far 3 and 1 are.
*Epic* and *Task* are types of task: only labels, so any task can have subtasks.

## Break a task down

Open the task. Its **Subtasks** card ends with a box, **Add a subtask**. It is there if you plan in the task's project, which means you are a
**Planner**, a **Member** or an **Admin** of it.

1. Type a name. The box then shows the type and the project the subtask will have; select either to change it. Only projects you
   plan in are offered.
2. Press **Enter**. The subtask is added in **Backlog** (wanted, not yet committed to) with no agent, and the box is ready for the next one, with the same type and
   project.

Beside the box are two more ways:

- **Add existing** finds tasks by name or by key, such as `WEB-4`, in any project you plan in. Tick as many as you like. One that has a parent already
  says where it moves from, such as "moves here from WEB-8".
- **More details** opens the whole **New task** form, with the parent filled in.

Subtasks can have subtasks of their own, up to eight levels, the top task counted. Or work from the other end: open a task and choose its **Parent** in
its details. The field finds any task you can open, by name or key. **Your space** stays apart: a private task can't go under a
project's task, where it would count in everyone's progress, and a project's task can't go under a private one, where others would see its name.

**Remove from** and the parent's key, in a subtask's **⋯**, takes it out from under its parent. It stays as it is in its own project. Whoever plans the
subtask's project can do it, and so can whoever plans the parent's. Deleting a parent leaves its subtasks where they are too.

### How far it is

**Progress** counts everything beneath a task, at every level: "7 of 21 subtasks done". A parent is never finished for you. When
its subtasks are done, a person decides whether it is.

## Set what it is all for

A milestone lives in one project and has a name, a description and, if you like, a date. To make one, select **+ New** on the
[roadmap](#the-roadmap), or ask an agent in a conversation.

Then put work on it: open a task and choose its **Milestone**, or drag its card on the roadmap. You can choose any milestone you can open
that isn't [released](#a-milestones-page); **Your space** stays apart here too, so its tasks and milestones go only
with each other. A task with none of its own takes the one of the task above it, and says so: "From WEB-8". So setting it on the task at the top
is usually enough.

A task that isn't done and is due after its milestone's date is **At risk**, and so is everything it is under. The reason is always
given in words, such as "Draft the case-study page is due 19 days after Go live". You never set it: change a date, and it goes.

### Operational work

Some work has to be done whatever the plan says: a patch release, a certificate, a backup. It belongs to no milestone, and it isn't
waiting to be planned either. Open the task and choose **Operational** in **Milestone**, above the milestones. A task is always one
of three things: due for a milestone, operational, or neither yet. Choosing one leaves the others.

- What is under an operational task is operational too, unless it has a milestone of its own.
- A task under an epic with a milestone can be operational by itself. It then no longer counts toward that milestone.
- A bug or a chore that can wait isn't operational: leave it under its epic.

On the [roadmap](#the-roadmap), **Operational** shows how much is open, how long the oldest has been, and at most five tasks, those
in progress first. **Show all** opens a page with every piece of operational work: **Open**, and **Done** by month, with the tasks that were
archived since. What is under one, such as a patch's bugs, is in its count and has no row of its own there. Search the rows by title or number, and filter by status, agent or priority.

### A milestone's page

Select a milestone's name on the roadmap, or its card on a project's **Overview**, to open its page. It is shaped like a task's: the name, description and date, which you change in place; how
much of it is done; the tasks in it; and its **Activity**, which says who changed what. It has a key like a task's, such as
`WEB-9`, from the same numbers.

- Its tasks are in two lists: **Epics and initiatives**, then **Ungrouped tasks**, those in no epic or initiative. Select a list's name to fold it.
- **Group tasks**: tick ungrouped tasks of projects you plan in, then select **Set parent…** and choose an epic or initiative. This milestone's come
  first, and typing finds any other task. For a new epic, add it with the box below, then choose it.
- **Add a task**, the last row of its tasks, works as [Add a subtask](#break-a-task-down) does: what you add is due for this milestone. You can add
  tasks of any project you plan in, even if you only see this one's. A milestone in **Your space** takes only your own
  private tasks, and no other milestone takes those. A new one starts as an epic.
- **Release** says it is out. It asks first: "29 of 76 tasks are done. They stay as they are." A released milestone can't be changed and
  takes no more tasks and lets none go, and nothing is at risk because of it any more; its page says so at the top, and its date is
  plain text. **Reopen** undoes it.
- **⋯** has **Copy link** and **Delete…**. Deleting one leaves its tasks in their projects, without it. A released one has to be reopened first.

Planners, Members and Admins of its project can release, reopen and delete it; everyone else who sees its tasks can read the page.

**A milestone in a project you can't see** opens too, as long as a task you can see is due for it. Its page shows its name, its date, how much of it is done and
the tasks you can see, in the same two lists, and says that it is in a project you can't see. Nothing on it can be changed.

## Say what waits on what

In a task's details, **Blocked by** names the tasks it waits on, in any project. It is a note for people: it doesn't stop anyone, and it
doesn't hold a run.

## The roadmap

Select **Roadmap** in the rail. Its panel has **All projects**, the projects you pinned or opened last, and **Find a project**, which
finds any other by its name. The same view of one project is the project's own **Roadmap** section. On a phone, choose the project
at the top of the page.

**Group by**, in the [View panel](#choose-how-you-look-at-it), draws every project's roadmap in one of three ways:

- **Project**: a group for each project, with its milestones, the next one first, and then what has **No milestone**.
- **Date**: one list of every milestone, and one **No milestone** at the end.
- **Product**: a group for each product the cards are for, and **No product** for the rest: see [Read the roadmap by product](products.md#read-the-roadmap-by-product).

One project's roadmap has **This project's milestones**, then **Other projects' milestones** that its tasks are in, then its own with
**No milestone**. Released milestones are folded at the foot, newest first, ten at a time; those you can't open come last.

Under each milestone is a **card** for each epic and initiative. What is beneath one counts in its card, and has no card of its own. The
milestone's tasks in no epic or initiative are one last card, **Ungrouped tasks**: select it to see them on the milestone's page, where you can
[group them](#a-milestones-page). So an epic or an initiative of the big things you want to see here.

**[Operational](#operational-work)** comes next, where there is any: a few of its open tasks, and the way to the rest.

**No milestone** has the same: a card for each epic and initiative with none, then **Ungrouped tasks**, which opens a list of the tasks in no epic, initiative
or milestone. Tick those you plan there and select **Set parent…** to put them in an epic. So every task you can see is counted somewhere on the roadmap.

A card says its status in a colour: blue in progress, green done, grey before that. A status of your own takes the colour of the
state it is in.

The count beside **No milestone** is of the tasks you can see that have none, with everything beneath its cards, also in projects you can't see. It is no measure of progress: finished tasks leave it once they are archived.
The count beside a milestone is the same for everyone, on every page and whatever you filter. In one project's roadmap it also says how
much of it is that project's: "this project 1 of 11, others 5 of 12".

- **+ New** makes a milestone, an epic or an initiative, in a project you plan in. On a phone it is in the top bar's **⋯**.
- **+** beside a milestone, or beside **No milestone**, adds an epic right there: type its name and press **Enter**. Beside **Operational** it adds a task.
- **Drag a card** to another milestone, to **Operational** or to **No milestone**, in **Cards**, to change what it is due for, if you plan in that task's
  project. Or change **Milestone** on the task's page, as you do on a phone.

### Choose how you look at it

Select **View** to open the View panel. It is the same in **Cards**, **Flow** and **Timeline**.

- **Docked**, it is at the right of the page and stays while you work. **Undock** puts it over the roadmap, where a press outside it or
  **Esc** closes it. It opens the way you left it. Where there isn't room beside the roadmap, it goes over it, and docks again when there is. On a phone it fills
  the screen.
- **Milestones from** chooses whose milestones show. Type in the box to find projects and spaces, and tick as many as you like. A space
  is all its projects that you can see, with any added later. With nothing chosen, all projects show.
- **Tasks with no milestone** and **Operational work**: untick one to leave it out.
- **Status**, **Agent**, **Priority**, **Needs attention** (at risk, or blocked) and **Product** narrow the cards. **Product** takes in the products under the one you tick. Tick several in one, and a card that matches
  any of them shows; use two filters, and a card has to match both. You can choose an agent only for projects whose work you can see. Each milestone says how
  many cards are hidden.

**Reset** takes every filter off. While the panel isn't docked, the **View** button says how many filters are on, and a line under the title says what
you chose, with **Clear**. It is also in the page's address, so a link shows the same thing to someone else, as far as they can see it.

### What waits for what

**Flow**, beside **Cards**, draws what has to be done first at the left and ends at the milestone's **finish line** at the right: a thin line with a flag and the milestone's name, which everything leads to. Select the line or the name to open the milestone. You link two tasks with
**Blocked by**; Flow joins the cards those tasks are in, however deep they are.

- Several links between the same two cards are one line with their number. Select the number to see them, the first 20 where there are more.
- Two cards can wait for each other, through different tasks. Then there is a line each way.
- A **dashed edge** means one thing: that card is from another milestone, operational, or on none, and a card here waits for it. Point at it to see
  which milestone. The same is in the **Key**, last in the View panel. What a card here holds up elsewhere is written on it.
- A task in no epic that a card waits for is drawn as itself. So is a card your filters hide: it is faint and says **Hidden by the filters**.
- What has no links is under the rest, at the left, in groups: **Initiatives**, **Epics** and **Ungrouped tasks**, each with one line to the finish line and
  how many are done, and how many are at risk. Select **Show**, beside the name, to open a group where it stands, and **Hide**, in the same place, to close it. **Ungrouped tasks** opens the
  milestone's page, or their own list under **No milestone**, where nothing has a line. One epic or initiative alone is drawn as itself.

Select a card to light up what it waits for and what waits for it, and select it again to open it. **−**, **+** and **Fit**, at the foot,
change the size. A link between two tasks under the same card isn't drawn: open the card's task, and its **Subtasks** say which one waits for which,
such as "Waits for WEB-4".

### When it all is

**Timeline**, beside **Flow**, draws the same milestones and cards against dates, and opens each down to its smallest subtask. See
[the timeline](sprints-and-timeline.md#the-timeline).

## What you see of a project you can't open

A plan shows you how much there is, never what it is:

| You see | Where |
|---|---|
| A parent's or a milestone's name and date | On the task that is under it or due for it, because that is what the task is for |
| How many tasks are in a milestone, how many are done and how many are at risk | On the roadmap, a project's Overview and the milestone's own page, the same numbers as everyone else. **Another project** stands in place of its key |
| "7 in projects you can't see", or "2 tasks you can't see" | In place of the subtasks, or of the tasks in a milestone, that you can't open. They are in the total all the same, so everyone who sees the plan reads the same number |
| "1 in a project you can't see" | Under **Blocked by** |

Select the number on a task, or on a milestone whose project you can see, to see who added them and how many each. If you plan in the project of that task or milestone, **Remove** takes off what one
person added. Those tasks stay as they are in their own project. You couldn't put them back, so HQ asks first.

It works the other way round too. When you choose a parent or a milestone in another project, the field says what that tells
others: "People in Customer research will see its name and date."

## Let someone plan with you

Give them the **Planner** role in the project: they add and change its tasks and milestones, and see none of its conversations, files or
runs. To let them only follow along, make them a **Viewer**, or let everyone in the space or the organisation
[see the project's tasks](projects.md#who-can-see-a-projects-tasks).

An agent can plan for you as well. Ask in a conversation, such as "put the interview tasks under Draft the case-study page". It can change only what you
could. Where you are a Planner or a Viewer, ask in a conversation that has nobody else in it.
