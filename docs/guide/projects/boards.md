---
title: Boards
description: Look at a project's tasks in columns, filter and save the view, and drag tasks to change their status and order.
sidebar:
  order: 3
---

A **board** is a way of looking at a project's tasks, laid out in columns. A board never owns a task: the same task
shows on every board that fits it, and moving a card on a board moves the task itself. Anyone who can see the project's
tasks can open its boards. A **Planner**, a **Member** and an **Admin** can move cards and save boards; a **Viewer** looks.

## The Boards list

Open **Boards** in a project. It lists the two built-in boards, then every board the project has saved. Each shows how its
tasks spread across its columns, and, to Members and Admins, how many need a person. **New board** makes a saved board. **Boards** in the rail
lists the boards of all your projects.

The built-in boards are:

- **Task state**: every task of every type, in the columns **Backlog**, **To do**, **In progress** and **Done**.
- **Execution**: the tasks by what the system says is happening with them. See below. Only Members and Admins have it.

## A board

![A board's tasks, grouped under its columns](https://github.com/solution84-com/agenthix/releases/download/v0.3.0-rc.1/project-board.png)

Open a board to see its cards in columns, with a count at the top of each. A card is calm: the task's key,
its title, a ring with how many of its subtasks are done when it has any, and, when it has an agent, the agent's picture at the left of the foot with its ring (see [Tasks](tasks.md#the-tasks-list))
and a **⋯** menu at the right, shown when you hover over the card. On a board that mixes types, the type shows as a
word before the key. A card doesn't show the task's priority: its place in the column says what comes first. A Viewer and a Planner see no ring and no run on a card.

- **Drag a card** to another column to move the task, or up and down in a column to change its rank. The order is the
  project's one order, the same on every board.
- **The card's ⋯** has **Open**, one run action that fits the task (**Run**, **Stop** or **Run again**, for Members and
  Admins), **Move to** another column, and **Sprint** to put it in a sprint or take it out. On a phone, where nothing is
  dragged, it also has **Move up** and **Move down**.
- **New task** starts a task in the column you add it from, at the bottom of the project's order.

### Choose the columns

The **Columns** menu chooses what the columns are:

- **Task state**: all types, by state.
- **A type's own columns**: one for each of its statuses. Listed only for types whose statuses differ from the four states,
  such as **Bug**.
- **A custom field**: a column for each of the field's options. A task can be
  on several such boards, and moving it between the columns sets only that field.
- **Execution state**: **Not started**, **Waiting**, **Running**, **Needs you**, **Failed** and **Finished**. It is
  read-only (marked **Read-only**): the system moves the cards as runs start and end, and you can't drag them. A task with no
  agent isn't on it until one has run it, and a connected agent's sits where that agent last said it was.

Only a type's statuses change a task's state. A custom field is an extra view and never does.

### Filter

Below the title, filters narrow the cards on the board:

- **Sprint**: **Any sprint**, **Current sprint** (the sprint in progress, which follows to the next one once it starts;
  none while no sprint is in progress), an upcoming sprint,
  **Not in a sprint**, or a past sprint under **Past sprints**.
- **Parent**, which finds a task by name or key and shows its subtasks here; **Agent**; and on a board that spans types, **Type**.

### Save a board

A filter or column choice you make is only for you, until you keep it: **Save as board** names it and adds it to the
project's boards. Saved boards belong to the project, so everyone who sees its tasks sees them. A saved board's
**⋯** menu has **Rename…**, **Duplicate** and **Delete…**; the built-in ones are fixed. Deleting a
board only removes the view. Its tasks are untouched.

**Talk about this board**, for Members and Admins, opens a conversation with an agent about the board, which can add tasks and put them in order.

## Sprint boards

A sprint board is simply a board filtered to the current sprint: choose **Sprint** › **Current sprint**, then **Save as
board**. See [Sprints and the timeline](sprints-and-timeline.md).
