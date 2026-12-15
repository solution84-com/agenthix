---
title: Plan across projects
description: Put work from several projects under one task, set the date it is all for, and follow it on the roadmap, without opening any project's work.
sidebar:
  order: 4
---

One outcome often needs work from several projects: a new website that needs the design, the research and the report team, all by one
date. You plan it with three things you already know: a **project**, a **task** and a **milestone**. Any project can be used for
planning. There is nothing to set up first.

- A task can have **subtasks** in any project. The task they are under is their **parent**.
- A **milestone** is what you are aiming for, with a date if it has one. Tasks of any project can be due for it.
- The **roadmap** shows everything that has a milestone, across your projects or in one.

**Planning together doesn't open anyone's work.** Putting a task under another lets nobody into a project. What you see of each
task is what your role in its own project gives you: see [Roles in a project](projects.md#roles-in-a-project).

```mermaid
flowchart LR
    E["1 · Launch the new website<br>Epic, in Website relaunch"] -->|"due for"| M["2 · Go live<br>a milestone of Website relaunch"]
    T["3 · Draft the case-study page<br>Task, in Website relaunch"] -->|"under"| E
    N["4 · Summarise the interview notes<br>Task, in Customer research"] -->|"under"| T
```

Here 1 is due for the milestone, 2, so everything under it is too. 4 is in another project, and still counts in how far 3 and 1 are.

## Break a task down

Open the task. Its **Subtasks** card ends with a box, **Add a subtask**.

1. Type a name. The box then shows the type and the project the subtask will have; select either to change it. Only projects you
   plan in are offered.
2. Press **Enter**. The subtask is added in **Backlog** with no agent, and the box is ready for the next one, with the same type and
   project.

Beside the box are two more ways:

- **Add existing** finds tasks by name or key in any project you plan in. Tick as many as you like. One that has a parent already
  says where it moves from, such as "moves here from WEB-8".
- **More details** opens the whole **New task** form, with the parent filled in.

Subtasks can have subtasks of their own, as deep as you need. Or work from the other end: open a task and choose its **Parent** in
its details. The field finds any task you can open, by name or key.

**Remove from** *key*, in a subtask's **⋯**, takes it out from under its parent. It stays as it is in its own project. Whoever plans the
subtask's project can do it, and so can whoever plans the parent's. Deleting a parent leaves its subtasks where they are too.

### How far it is

**Progress** counts everything beneath a task, at every level: "7 of 21 subtasks done". A parent is never finished for you. When
its subtasks are done, a person decides whether it is.

## Set what it is all for

A milestone lives in one project and has a name, a description and, if you like, a date. To make one, select **Add milestone** on the
roadmap, or ask an agent in a conversation.

Then put work on it: open a task and choose its **Milestone**, or drag its card on the roadmap. You can choose any milestone you can open
that isn't released. A task with none of its own takes its parent's, and says so: "From WEB-8". So setting it on the task at the top
is usually enough.

A task that isn't done and is due after its milestone's date is **At risk**, and so is everything it is under. The reason is always
given in words, such as "Draft the case-study page is due 19 days after Go live". You never set it: change a date, and it goes.

### A milestone's page

Select a milestone's name to open its page. It is shaped like a task's: the name, description and date, which you change in place; how
much of it is done; the tasks in it; and its **Activity**, which says who changed what.

- **Release** says it is out. It asks first: "29 of 76 tasks are done. They stay as they are." A released milestone can't be changed and
  takes no more tasks. **Reopen** undoes it.
- **⋯** has **Copy link** and **Delete…**. Deleting one leaves its tasks in their projects, without it.

Planners, Members and Admins of its project can do these; everyone else who sees its tasks can read the page.

## Say what waits on what

In a task's details, **Blocked by** names the tasks it waits on, in any project. It is a note for people: it doesn't stop anyone, and it
doesn't hold a run.

## The roadmap

Select **Roadmap** in the rail. Its panel lists **All projects**, then each project you can open. The same view of one project is the
project's own **Roadmap** section.

There is a section for each milestone, the next one first, then those with no date. Released ones are folded at the foot. A section's heading
shows its date, whose it is and how much of it is done. Under it is a card for each task with that milestone. What is beneath a card
counts in that card, and doesn't show as a second one.

- **Drag a card** to another milestone to change it, where you plan that task's project. On a phone, change it on the task's page.
- **Add milestone** makes one in a project you plan in.
- **Cards** and **Flow** choose how it is drawn. **Flow** draws what waits on what, ending at the milestone. Select a card to light up what it waits on
  and what waits on it, and select it again to open it. **Zoom** and **Fit** help with a large one.

When a milestone belongs to a project you can't open, you see only your own part of it, marked **your part** (**our part** on one project's roadmap).

## What you see of a project you can't open

A plan shows you how much there is, never what it is:

| You see | Where |
|---|---|
| A parent's or a milestone's name and date | On the task that is under it or due for it, because that is what the task is for |
| "7 in projects you can't see" | In place of the subtasks, or of the tasks in a milestone, that you can't open. They are in the total all the same, so everyone who sees the plan reads the same number |
| "1 in a project you can't see" | Under **Blocked by** |

Select the number to see who added them and how many. If you plan there, **Remove** takes off what one person added. They stay as they are in
their own project, and you couldn't put them back, so HQ asks first.

It works the other way round too. When you choose a parent or a milestone in another project, the field says what that tells
others: "People in Customer research will see its name and date."

## Let someone plan with you

Give them the **Planner** role in the project: they add and change its tasks and milestones, and see none of its conversations, files or
runs. To let them only follow along, make them a **Viewer**, or let everyone in the space or the organisation
[see the project's tasks](projects.md#who-can-see-a-projects-tasks).

An agent can plan for you as well. Ask in a conversation, such as "put the interview tasks under Draft the case-study page". It can change only what you
could. Where you are a Planner or a Viewer, ask in a conversation that has nobody else in it.
