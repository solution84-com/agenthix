---
title: Sprints and the timeline
description: Plan time-boxed sprints for the whole project, finish them, and see the plan against dates.
sidebar:
  order: 4
---

A **sprint** is a numbered stretch of time that belongs to the project, not to a board. A project has one series of
sprints, each the same length, one after another, and every task type shares it. A task is in at most one sprint, and
putting it in or taking it out never changes its status, with one exception: adding a **Backlog** task to a
sprint moves it to **To do**. Planners, Members and Admins plan sprints; a Viewer reads them.

## Sprints

Open **Sprints** in a project. Until you start them it says **No sprints yet**.

1. Select **Start sprints**.
2. Choose how long **Each sprint lasts** and when **The first begins**, and confirm. Sprint 1 is now in progress.

The page then shows, from the top:

- **The sprint in progress**, with its dates, how many days are left, how its tasks spread across the task states, and
  anything **At work now**. Its **Goal** can be edited (**Edit the goal**).
- **Upcoming** sprints, each saying how many tasks are planned in it, or **Nothing planned yet**. Up to two can be
  planned ahead.
- **Past sprints**, each in one line such as "9 done · 2 moved to Sprint 5".

A sprint's menu has **Rename…**, which keeps its number, and **Sprint length…**, which changes the length of the sprints
still to come. The sprint in progress keeps its dates.

One sprint at most is in progress at a time. Between finishing one and starting the next, none is: the page says
**No sprint is in progress**, and a board filtered to the current sprint shows no tasks until one starts.

### Plan a sprint

Select **Plan sprint** on a sprint. The page shows **Backlog and To do** beside the sprint, as two lists.

- Drag a task from the left to the sprint to plan it in, within the sprint to order it, or back to take it out. Every
  task's **⋯** does the same. A Backlog task dropped into the sprint moves to **To do**.
- Search, filter by **Type** or **Parent**, or turn on **Group by parent** to find what you need.
- Each move is saved as you make it, so there is nothing to save. **Done planning** goes back to **Sprints**.

On a phone, one list shows at a time. You can also add tasks to a sprint from a task's page, from a card's **Sprint**
menu on a board, or by filtering a board to a sprint.

### Finish a sprint

A sprint is finished only when someone finishes it. If its date passes, it stays in progress and shows as overdue.

1. Select **Finish sprint…**.
2. The dialog says how many tasks are done, which stay recorded in the sprint, and asks where the tasks not done go:
   **the next sprint**, or **No sprint**, to plan them again. Nothing is chosen for you. Their status stays
   as it is.
3. Select **Finish sprint**. The sprint is finished and no sprint is in progress. If none was planned, the next one is
   planned now, but it does not start.

If someone else finished the sprint first, you are told **No sprint is in progress**, and nothing is changed.

### Start the next sprint

Starting a sprint is its own step, so you can finish planning it first. Select **Start sprint** on the next sprint in
**Upcoming**. It keeps the dates it was planned with. Only one sprint can be in progress: while one is, there is no
**Start sprint**.

## The timeline

The timeline is a view of the [roadmap](plan-across-projects.md#the-roadmap). Open **Roadmap** in a project, or in the rail for every
project, and select **Timeline**. It has the same milestones, filters, totals and **+ New** as **Cards** and **Flow**, drawn against dates.

- **Week**, **Month** and **Quarter** set the scale. **‹**, **Today** and **›** move through time.
- Each milestone is a row with its **⚑** on its date and a dashed line down through what is under it. Its epics and initiatives
  are next, by their first date.
- Select **▸** beside a row to show what is under it, and **▾** to hide it. Subtasks of every project you can open are there, at every
  level; how many more there are in projects you can't open is said as a number.
- **Ungrouped tasks** holds the tasks in no epic or initiative. It is there under **No milestone** too, so a project with only plain tasks has
  a timeline. Select its name to open the milestone's page at those tasks, or the list of those with no milestone.
- A task's bar runs from its plan **Start** to its due date. **◆** marks one that has only one date. One without both has a
  lighter bar over its subtasks' dates, which runs to its own **◆** if it has one. Past its due date and not done, it says **Late**. With no date
  at all it is last, and says **No date**.
- Drag a bar to move it, an end to change it, or a **◆** to change that date, if you plan in the task's project. That changes
  only the plan: it never starts or stops a run.
- **+** on a row adds inside it: an epic on a milestone or an initiative, a task on anything else. On a task's row it shows when you point at it.
- Drag the edge of the names to make them wider or narrower, or select it and use the arrow keys.

In one project's roadmap the **sprints** are a row on top. Members and Admins also see, on that project's own tasks, the work agents did and
**▶**, the time **Run at…** set, which they can drag.

Select a task's name or its bar to open it. The page's address keeps the view, the scale and where you were, so Back and a link return to it.
On a phone the same rows stand without the chart, each with its dates at its end.
