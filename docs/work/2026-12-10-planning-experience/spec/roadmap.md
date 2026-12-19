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
  project's own **Roadmap** (`?tool=roadmap`). What is chosen is in the address. The panel beside the rail has All projects, the
  person's pinned and recent projects, and a box that finds any other by name: never a list of every project.
- **RD2. What is on it:** every milestone of the projects looked at, and any other their tasks are in; then **No milestone**; then
  released ones, folded, newest first, those out of sight after the rest by their own date. A milestone with no date comes after those with one.
- **RD2a. A card is a top epic or initiative:** one on the milestone with no other epic or initiative above it on that milestone. What is
  beneath it on the milestone counts inside it. Every other task stays off the roadmap as a card, a project's own types too, so that
  many tasks never bury the big pieces, and people learn to use an epic or an initiative for one. Which a type is comes from its
  kind, not its name. A type still decides nothing about what may be done with a task. Under No milestone are the epics and
  initiatives with no milestone of their own or from above, and none of that kind above them with none either. In one project's
  roadmap, on a milestone of another project, only that project's tasks are looked at; on its own, every task the person sees.
- **RD2b. All projects: Group by Project or Date**, opening on Project. By project: a section for each, in the panel's order, that
  folds, with its milestones next first, then its own No milestone. Milestones out of sight (access.md A14) are in a last section,
  **Projects you can't see**. By date: one list, each milestone naming its project, and one No milestone at the end.
- **RD2c. One project's roadmap** has **This project's milestones**, then **Other projects' milestones** its tasks are in, then No
  milestone, of its own tasks. A group with nothing in it isn't shown. It has no Group by.
- **RD3. A milestone's head:** name, key, date, its project where the section doesn't say it, its count over a bar, and "2 tasks you
  can't see". Out of sight, "Another project" stands for its key. In one project's roadmap the count is split: "this project 1 of 11,
  others 5 of 12", with "none" for a side that has no tasks.
- **RD4. A card:** title; type, key, At risk; its own status, as a pill coloured by the task state it is in (grey for Backlog and To do, blue for In
  progress, green for Done; the word always stays), and its count and bar when it has subtasks. Done cards come last.
- **RD4a. Ungrouped tasks.** The milestone's tasks that are no card and in none are one last card, after the done ones: "Ungrouped tasks",
  then "5 in no epic or initiative", how many are at risk, how many are done over a bar, for those the person sees. It is no task: drawn
  as a small stack, with no type, key or status, and it can't be dragged. It opens the milestone's page at that list (RD10c). The filters don't change it. No milestone has
  the same card in every view, so that the roadmap accounts for every open task the person sees. It opens a list of them, of the project or of the
  projects chosen, at `/milestones/none`, where they are ticked and given a parent as in RD10d. *(Changed 19 December 2026, for 0.2.1: they were
  left to Tasks, and nothing said so.)*
- **RD5. One total.** How many tasks are in a milestone and how many are done is the same for everyone who sees the milestone, on
  every page, whatever is filtered. A task counts once, under its own project. No milestone has a total too, of the tasks looked at: its cards,
  what is beneath them with no milestone, and its ungrouped tasks; by product, of what each group has of it. *(Changed 19 December 2026.)*
- **RD5a. The View panel** holds how the roadmap is looked at: Group by (RD2b), Milestones from, and what cards show. It is the same in
  Cards, Flow and Timeline, but for Flow's key (RD8e), and nothing of it is in a row above them. It is in one of three states:
  - **Docked**: part of the page at its right, full height; the roadmap makes room for it.
  - **Undocked**: the same panel over the roadmap, which keeps its width. A press outside it, or Esc, closes it. **Dock** puts it back.
  - **Closed**: a **View** button at the top with how many filters are on, "View · 2".
  It is closed the first time, and then as the person left it. **Reset** takes every filter off. While it isn't docked, a line
  under the title says what is chosen, "Shop and Grow online sales · High or Medium priority", with **Clear**. With a conversation docked too, both
  are beside the roadmap where there is room, the conversation outermost; where there isn't, the View panel floats, and docks again
  when there is. On a phone it is a full sheet, opened by the button.
- **RD5b. Filters take several values**; Group by is one choice. A card shows when it matches any value of each filter in use. **Status**,
  **Agent** (for who sees the work), **Priority** and **Needs attention** (At risk, Blocked) choose cards, and "2 cards hidden by the
  filters" says how many a milestone has left out. A list stays open while values are ticked, and a long one has a box to find one.
  There is no filter by type. What is chosen is in the address.
- **RD5c. Milestones from** shows what is chosen, or All projects, and never lists every project. Its box finds spaces and projects by
  name; before anything is typed it offers the person's spaces and recent projects. A space chosen is all its projects the person sees, with those
  added later. Projects you can't see are offered as one. **Tasks with no milestone**, ticked to start with, shows No milestone for the projects
  chosen. In one project's roadmap it offers This project and those whose milestones its tasks are in.
- **RD6. Drag** a card to another milestone, or to No milestone, to change it, for who plans that task. The same change is in the
  card's page, so it never needs a drag.
- **RD7. Making things**, the same in every view. **+ New**, at the top, offers **Milestone** (a name, a date if there is one, and the
  project), **Epic** and **Initiative** (a name, the project, a milestone and a due date if there are any; **More details** opens New
  task's form with them). Inside one project it is filled in. A project the person plans in is offered, and no other.
- **RD7a. A + beside a milestone's name, and beside No milestone**, opens the box a milestone's page has (RD10b) under its head: a name and Enter
  makes an Epic there, in that milestone's project, or the section's for No milestone; in one project's roadmap, in that project. It shows for whoever could add there, and not on one
  released or out of sight. By date, No milestone has no project of its own, so the box asks for it.
- **RD7b.** An ordinary task isn't offered in + New: it would have no card. What is made shows at once, though the filters would hide it, until the
  page is left.
- **RD8. Flow shows what waits for what**, for each milestone, ending at its finish line (RD8f), with zoom and Fit. No milestone has no end.
  Selecting a card lights what it waits for and what waits for it; selecting it again opens it. Each is drawn as it scrolls into
  view. The layout is computed, never placed by hand.
- **RD8a. A link is drawn between the cards its two ends are in**, however deep they are. People link a task to a task, as everywhere.
  Several between the same two cards are one line with their number, and pressing it lists them. Two cards can wait for each other: a
  line each way. A link inside one card isn't drawn.
- **RD8b. A dashed edge means one thing: from another milestone**, or on none. Where a card waits for something that isn't on this
  milestone, the card that is in stands before it, as any card is drawn: type, key, At risk, status, count and bar. Nothing on it says where it
  is from; a pointer resting on it does, "From another milestone: Instalments live", and so does what a screen reader says. What is on this
  milestone has a solid edge even where it is no card of its own: a task in no epic or initiative that a card waits for is drawn as itself, and a card the
  filters hide stays, faint, and says "Hidden by the filters". What a card holds up that has no card here is a line on it. Out of sight,
  both are a number, with no edge.
- **RD8c. Everything on the milestone leads to it.** What waits for nothing here, and that nothing waits for, is grouped by what it is:
  **Initiatives**, **Epics**, and **Ungrouped tasks**, each a small stack under the rest, at the left, where work starts, with one line to the finish line. The first two say "4 with no links",
  and how many of them are done over a bar. One initiative or epic alone is drawn as itself; a group with nothing isn't there. Under No milestone there is no
  line and no Ungrouped tasks. A task in no epic that is linked is drawn as itself (RD8b) and still counts in Ungrouped tasks, whose own line goes only
  to the milestone.
- **RD8d. Show**, beside the name of Initiatives or Epics, opens the group in its place: a frame with its cards in it, done ones last, and still one
  line to the finish line. It grows to the right, up to three cards wide, and what is below moves down; where the flow is narrower, the finish line moves
  right for it. **Hide** stands where Show stood. Several can be open; they are closed again when the page is left. Ungrouped tasks opens the
  milestone's page, or the list of those with none (RD4a).
- **RD8e. The key**, "From another milestone" beside a dashed box, is the last section of the View panel, in Flow only.
- **RD8f. The finish line is the milestone:** one upright line at the end, as thin as the others and in the text's colour, as tall as what leads to it, with a small flag and the milestone's
  name in the heaviest weight hq has at its top, level with the first row, in no box. Every last card and every group leads to it. It is the same with one card. The name is all it
  says: the date and the count are in the milestone's head. A long name wraps beside the flag. Pressing the name or the line opens the milestone.
- **RD19. Timeline** is the third view, after Cards and Flow, in both places: the same sections, groups, filters, + New and totals, drawn over
  dates. A project has no Timeline of its own beside it: it leaves the project's menu, and its old address opens its roadmap there.
- **RD19a. Rows.** Under its section or group, a milestone (⚑ on its date, a dashed line down through its rows), then its cards, then the
  subtasks of each at every level, of any project the person sees; those they can't are a number. A milestone starts open and everything under it
  closed; ▸ opens one in its place and moves nothing else. Subtasks are read when a row is opened.
- **RD19b. Ungrouped tasks** is a row that opens in place here, under No milestone too, so that a project without epics has a timeline.
- **RD19c. Dates.** A bar from start to due; a ◆ with the date where there is one; and, without both, a lighter bar over its subtasks' dates,
  running to its own ◆. Late is said. With no date, the row stands last among its own and says "No date". Who plans a task drags its bar, its
  ends or its ◆; a ◆ moves that date alone. Week, Month, Quarter, back, Today and on, as before; what shows is in the address. The row of months stays in sight as the
  list is scrolled.
- **RD19d. A + on a row** adds inside it with the box Subtasks has: on a milestone, No milestone or an initiative it starts as an Epic, on
  anything else as a Task. Ungrouped tasks has none.
- **RD19e. In one project's roadmap only:** its sprints as a row on top, and, for who sees the work, the work agents did and the times tasks
  start, on that project's own rows.
- **RD19f.** The name column starts wide enough for an ordinary name; its edge is dragged, or moved by the arrow keys, and its width kept. On a phone the
  same rows stand without the chart, each with its dates in words at its end.
- **RD9. States.** Nothing yet: "Nothing has a milestone yet", with Add milestone for who may. Nothing that matches the filters says
  so, with **Clear filters**. Loading and a failed read as any page's. On a phone: one card a row, and the project chosen at the top.

## 2. A milestone

- **RD10. Its page** is shaped as a task's (tasks.md T1): name, description and date in place; Progress; what is in it; Activity.
  Its key opens it, as a task's does. Its ⋯ has Copy link and Delete (records.md RM13).
- **RD10a. Out of sight** (access.md A14), it opens at an address that doesn't name its project: name, date, released or not, the
  total, the tasks the person sees and "2 tasks you can't see". It says "This milestone is in a project you can't see", and nothing
  on it can be changed.
- **RD10b. Adding to it.** The last row of its Tasks is the box Subtasks has (tasks.md T8 to T10): a name and Enter makes a task due for it;
  beside it, find tasks that exist, several at once, and the full form. A new one starts as an Epic, in the milestone's project if
  the person plans there, else the first they plan in; both can be changed, and stay for the next. One found on another milestone
  says it moves from there. For whoever sees the milestone's project and plans in
  a project of the organisation's. Your space isn't offered, unless the milestone is in it; then only the person's own are (access.md A15).
  None on a released one, or out of sight.
- **RD10c. Two lists.** Its Tasks are **Epics and initiatives**, then **Ungrouped tasks**, "2 in no epic or initiative", each with how many are done, each
  folding, and in the order one list had. One with nothing isn't shown. The box that adds stands once, at the end, and what is added goes
  where its type belongs. The Ungrouped tasks card on the roadmap, and the name of that row on the Timeline, open the page at the second list, unfolded. Out of sight (RD10a), the same two lists.
- **RD10d. Grouping them.** For who plans them, ungrouped tasks, and no others, can be ticked. With any ticked, **Set parent…** opens the box a project's
  Tasks has (tasks.md T22), offering this milestone's epics and initiatives first; those given a parent leave the list. Not on a released milestone.
- **RD11. Release**, for who plans its project, asks first: "29 of 76 tasks are done. They stay as they are." Released, it is
  read-only, takes no more tasks and lets none go, and compares nothing. **Reopen** undoes it. A task put under one that is on it still takes
  its milestone from there, as anything beneath one does, and counts in it.
- **RD12. At risk** (a task not done and due after the milestone's date) always says why, in words: "Instalments at checkout is due
  19 days after Spring sale 2027". No due date or no milestone date: nothing to compare, nothing shown.

## 3. A project's Overview

Three questions, in this order. Anything a person would go to Tasks for stays in Tasks.

- **RD13. On track?** Two groups: **This project's milestones**, then **Other milestones we're part of**, each next first, up to three,
  then Roadmap →. A group with none isn't shown, and nor is the section when both are. Each card: name; how many at risk; key, or
  "Another project" out of sight; date and how far off; the total over a bar; then always **This project** and **Other projects**, each
  its own count or None. A card opens its milestone.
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
