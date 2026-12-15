---
name: Planning across projects — tasks
description: A task's page for every type, its progress and subtasks, adding one by its name, New task, comments by topic, and what happens to a run's result.
created: 2026-12-13
---

# Tasks

Rules are **T1…**. Every read and change goes through access.md; failures follow the `handling-errors` skill.

## 1. The page

- **T1. One page for every type**, in hq's `TaskPage`. No header bar: the key is in the breadcrumb; **Run**, **Talk** and **⋯** sit at
  the top of the details, pinned while the page scrolls. On a phone they are in the top bar's ⋯.
- **T1a. Today's actions stay** (spec.md, *What people see*): **Run ▾** still gives way to **Stop** and **Steer**, **Run again**,
  **Review** or **Answer** by the state of the task's run, **Run at…** stays under it, and ⋯ keeps its items.
- **T2. In order:** title, description, **Now**, Progress, Subtasks, then the tabs **Comments**, **Activity**, **Runs**, **Files**. Title
  and description are edited in place.
  - **Now** is today's: the run that is going, an approval or a question waiting, what it asked other agents, why it failed.
  - **Files** is today's: the task's own folder, with Upload. A task in Your space has no folder, so no Files tab.
- **T3. Details**, each changed in place: *Who*, the agent and its model; *Plan*, type, status, sprint, parent, milestone, blocked by;
  *When*, due, with At risk under it and why, and when it starts; *Fields*, the project's custom fields, when it has any; *About*,
  priority, who it is for (an admin's to change), workspace, who created it. Model, start time and workspace show only to who sees
  the work (access.md A7). For someone who may not change one, it is greyed with the reason: "Planners and members change it", "Members choose
  the agent", "Admins choose who it is for".
- **T4. Parent** is a search over tasks the person can open, by name or key. **Milestone** lists those not released; empty, it says
  whose it takes ("From GROW-12"). Both say what others will see where the projects differ (access.md A17).
- **T5. Viewer:** the same page with nothing to change but comments. **Planner:** changes the plan. Neither has Run, Talk, Now,
  Runs or Files.

## 2. Progress and subtasks

- **T6. Progress** is a card of its own, only where there are subtasks: "7 of 21 subtasks done", a bar, and at the right "7 in
  projects you can't see" when there are any. The total is the same for everyone. Pressing
  that number says who added them and how many, with **Remove** for who plans here (access.md A16).
- **T7. Subtasks** lists one level. Each row: the title; under it the type, key, project and At risk; then its **own status**; its
  count over a bar, if it has subtasks; its due date; ⋯ with **Remove from GROW-12**. Each has its own place whatever the row
  has. On a phone the status, count and date go to a second line.
- **T8. Quick add** is the card's last row, for who plans here: one box, "Add a subtask". **While it is in use** it shows the type and
  the project, already filled in. Enter adds the task: in Backlog, with no agent, for the person adding it until
  a member takes it up (access.md A10). The row appears
  marked, and the box is empty, focused, and keeps the type and project.
  - The project shows its tile and key, since names can share a letter. Only projects the person plans in are offered.
  - Beside it, always: **Add existing** and **More details**, icons with a tooltip and a name for a screen reader.
  - A failed add keeps the typed name and says why, by the box.
- **T9. More details** opens New task's own form in a dialog, with the parent settled and the name, type and project carried over.
- **T10. Add existing** searches tasks by name or key, in any project the person plans in, and takes several. One that has a
  parent says "moves here from GROW-9" before it is chosen. One that would make a circle isn't offered.
- **T11. New task** starts as Task, in Backlog. Project, parent and milestone join what its details have
  today, and **Create more** stays. A Planner isn't offered what needs the work: the agent, model, start time, workspace and files.

## 3. Comments

- **T12. By topic.** A first comment and its replies, one level. Open topics first, newest on top; resolved ones after, folded to a
  line: what it said, who, how many replies.
- **T13. One reply box a topic**, at its end. No reply to a reply: **@** names a person. More than three replies show the last two
  and "Show 9 earlier replies".
- **T14. @** offers the people added to the project, and whoever already wrote on the task. Naming someone notifies them, once for each comment, with a link that opens
  the topic unfolded. An agent can't be named: a comment never starts anything.
- **T15. Resolve** and **Reopen** are for anyone who may comment. A reply to a resolved topic reopens it.
- **T16. A topic's ⋯:** Copy link; **Make it a subtask**, which opens More details with what was said (for who plans); and for its
  author **Edit** and **Remove**. An edited one says "edited". A first comment that has replies can't be removed. A project's
  admin may remove anyone's.
- **T17. Who writes:** anyone who can see the project's tasks.

## 4. Runs and what they say

- **T18. A run's result stays with the run**, in Runs, for who sees the work. **Share as a comment** puts it in the comment box, for a
  member to read, change and post as their own. Nothing is posted until they do. *Save to the
  task*, in a task's conversation, does the same: it fills the box and posts nothing.
- **T19. A run never comments.** In a run, `add_comment` is refused: "State what this run achieved with set_result. A person shares
  it if others should see it." The agent's instructions say the same. A task an agent delegated gives its result back through
  the run's result, which `get_task_details` gives whoever asked for the work (it doesn't today), not through a comment. What hq
  itself writes on a task during a run, such as why one agent couldn't ask another, goes to the run.
- **T20. An agent comments when a person tells it to**, in a conversation. It shows as "Juniper, for Shopper", with that person's
  rights. Through a person's own connection it is the person's comment, as today.
- **T21. Comments agents wrote before this** stay, and only who sees the work sees them.

## 5. Lists and boards

- **T22.** Task lists, boards, filters and the timeline use **Parent** where they had Epic. The list's Parent column shows by
  default. One **Status** filter replaces Column and Task state: each type's statuses, under Backlog, To do, In progress, Done.
  Scorecards, Talk about tasks, selecting several, ordering by hand, Fields and Sort stay.
- **T23.** A type shows as its pill everywhere. The icon choice leaves a type's settings.
