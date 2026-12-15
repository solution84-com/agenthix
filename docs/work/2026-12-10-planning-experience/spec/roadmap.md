---
name: Planning across projects — the roadmap, milestones and Overview
description: The roadmap as a view of whatever has a milestone, as cards or as a flow; a milestone's page and its release; and a project's Overview in three questions.
created: 2026-12-11
---

# The roadmap, milestones and a project's Overview

Rules are **RD1…**. Every figure is worked out on the server by one module, `planning/progress.ts`, and filtered by access.md
before it is sent.

## 1. The roadmap

- **RD1. Two places, one view.** `/roadmap`, on the rail, for every project the person can open, or one chosen in its panel; and a
  project's own **Roadmap** (`?tool=roadmap`). What is chosen is in the address.
- **RD2. What is on it:** a section for each milestone, next first, then those with no date, then released ones, folded, newest first.
  All projects shows every milestone of the projects a person can open, and any other their tasks are in. One project shows
  its own milestones, and any its tasks are in.
- **RD3. A section's head:** name, date, whose it is, "65 in projects you can't see" (pressed, who added
  them, as on a task), and its count over a bar. One the person can't
  open has its name and date and is not a link.
- **RD4. A card** is a task with that milestone: title; type, key, At risk; its own status, and its count and bar when it has
  subtasks. Something beneath another card shows inside that one's count, not as a second card. Done cards come last.
- **RD5. Counting.** For someone with a role in the milestone's project, the total is everything in it. For anyone else, and where
  one project looks at another's milestone, it is their own part, and says so.
- **RD6. Drag** a card to another milestone to change it, for who plans that task. The same change is in the card's page, so it
  never needs a drag.
- **RD7. Add milestone:** a name, a date if there is one, and the project, for who plans there.
- **RD8. Flow** draws each milestone's cards by what waits on what, ending at the milestone, with zoom and Fit. Selecting a card
  lights what it waits on and what waits on it; selecting it again opens it. What it waits on elsewhere is dashed. Each is
  drawn as it scrolls into view. The layout is computed, never placed by hand.
- **RD9. States.** Nothing yet: "Nothing has a milestone yet", with Add milestone for who may. Loading and a failed read as any
  page's. On a phone: one card a row, and the project chosen at the top.

## 2. A milestone

- **RD10. Its page** is shaped as a task's (tasks.md T1): name, description and date in place; Progress; what is in it; Activity.
  Its key opens it, as a task's does. Its ⋯ has Copy link and Delete (records.md RM13).
- **RD11. Release**, for who plans its project, asks first: "29 of 76 tasks are done. They stay as they are." Released, it is
  read-only, takes no more tasks, and compares nothing. **Reopen** undoes it. A task put under one that is on it still takes
  its milestone from there, as anything beneath one does, and counts in it.
- **RD12. At risk** (a task not done and due after the milestone's date) always says why, in words: "Instalments at checkout is due
  19 days after Spring sale 2027". No due date or no milestone date: nothing to compare, nothing shown.

## 3. A project's Overview

Three questions, in this order. Anything a person would go to Tasks for stays in Tasks.

- **RD13. On track?** Up to three milestones, next first: the project's own, and any its tasks are in. Each card: name; how many at
  risk; date and how far off; whose it is ("Ours", or the project's name); the share done, "of all of it" for its own and
  "of our part" for another's. The section is left out when there are none.
- **RD14. Needs attention:** one shape for every row, a title, then a pill and the reason, and a button only where there is something
  to press. In order: **Waiting** (an agent asks; **Answer** opens what it asks, with everything it wants to do, in hq's own
  approval), **Failed** (why; **Run again**), **Couldn't start** (no agent; **Assign an agent**), **held** (access.md A10), then
  **Late** and **At risk**. All that wait for a person show; of Late and At risk, enough to make five rows, then "3 more in
  Tasks". Nothing: "Nothing needs you".
- **RD15. Now:** tasks by status, as a bar and in words; then what is running, by whom, for how long.
- **RD16. On the right**, as today: Lead, People and Agents, and in Your space the personal projects. The pin, *Add a description*
  and, in a project with no tasks, *New task* stay. Your space and a personal project have no Lead or People.
- **RD17. A Viewer or Planner** gets only Late and At risk, and no Running rows.
- **RD18.** *Up next* and *Recently finished* go. "Private project · made 2 Nov · on HQ's site" moves to Settings. Someone
  who can see the tasks and wasn't added gets the same page as a Viewer, in place of today's counts and Join.
