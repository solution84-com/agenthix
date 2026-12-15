---
name: Planning across projects — spec
description: Planning across projects with what people already know — projects, tasks and milestones. A task may have a parent in any project, a type is a label, a role says who sees the tasks and who sees the work, and the roadmap is a view of whatever has a milestone.
created: 2026-12-10
---

# Planning across projects — spec

**Status:** Draft, 13 December 2026. The experience is settled: the owner walked it in a clickable prototype over seven
rounds and accepted it. This replaces the earlier design (programs, links between places, approvals), which proved too
complicated to use. The feature files hold the technical design, written against hq's code.

| # | Feature | File |
|---|---|---|
| 1 | Who sees and changes what | [spec/access.md](spec/access.md) |
| 2 | Records and the migration | [spec/records.md](spec/records.md) |
| 3 | Tasks: the page, subtasks, comments | [spec/tasks.md](spec/tasks.md) |
| 4 | The roadmap, milestones and a project's Overview | [spec/roadmap.md](spec/roadmap.md) |

## Purpose and outcome

An organisation's plans cross its projects: one outcome needs work from several teams, for one date. Today hq plans well
inside one project, and has nowhere to plan across them.

Done when:

- A task can have **subtasks in any project**, up to eight levels, and its page says how far they all are.
- A **roadmap** shows everything that has a milestone, from every project a person can open, or from one.
- Someone can **plan in a project without seeing its work**: its conversations, files, agents' runs and results.
- A project's **Overview** answers three questions: are we on track, what needs someone, what is happening now.
- A person who knows only *project*, *task* and *milestone* can use all of it. No new kind of place, no link to set up and
  no approval to wait for.

## The model

```mermaid
flowchart LR
    subgraph L["1 · Leadership (a project)"]
        M["2 · Milestone<br/>Spring sale 2027"]
    end
    subgraph G["3 · Grow online sales (a project)"]
        I["4 · GROW-12 Pay in three<br/>type: Initiative"]
        C["GROW-31 Agreement<br/>type: Contract"]
    end
    subgraph S["5 · Fernhill Shop (a project)"]
        E["6 · SHOP-52 Instalments<br/>type: Epic"]
        T["SHOP-53 …<br/>type: Task"]
    end
    I -->|milestone| M
    C -->|parent| I
    E -->|parent| I
    T -->|parent| E
```

Key: 1, 3 and 5 are ordinary projects; one of them happens to be used for planning. 2, a milestone lives in one project
and tasks from others may be due for it. 4 and 6, a parent is an ordinary task, whatever its type and wherever it lives.

| Concept | Rule |
|---|---|
| **Project** | Where everything lives. Any project may be used for planning; nothing marks one that is |
| **Task** | Lives in one project and has its key (`SHOP-52`). Has its own status, agent, runs, due date and comments, **whether or not it has subtasks** |
| **Parent** | A task has at most one: any task, of any type, in any project the person can open. Only a circle is refused. A parent is done only when a person says so, never because its subtasks are |
| **Type** | A label the project chooses. It decides the word and colour of the pill, and the statuses offered; never what may be a parent, run or have a milestone. Initiative, Epic and Task are built in |
| **Milestone** | Lives in one project: a name, a description, a date if it has one, released or not. A task has one of its own, or its parent's |
| **At risk** | Worked out, never set: a task not done, due after its milestone's date; and whatever it is under |
| **Progress** | Tasks done of all tasks beneath, at every level, each counted once. The task itself is not in its own count |
| **Role** | What a person may do in one project: Viewer, Planner, Member or Admin (below) |

**A parent connects work; a role opens it.** Having a subtask in a project never lets anyone into it, in either direction.

### Who sees and changes what

| In a project | Viewer | Planner | Member | Admin |
|---|---|---|---|---|
| Sees tasks, milestones, boards, sprints, the timeline and the roadmap | Yes | Yes | Yes | Yes |
| Comments on tasks | Yes | Yes | Yes | Yes |
| Adds and changes tasks and milestones | — | Yes | Yes | Yes |
| Sees and does the work: conversations, files, agents, runs, results | — | — | Yes | Yes |
| Manages people and settings | — | — | — | Yes |

Each role adds to the one before. **Member is the default** when adding someone. Their words, wherever a role is chosen and
nowhere else:

- **Viewer**: Sees tasks and comments on them
- **Planner**: Adds and changes tasks, but can't see the work
- **Member**: Plans and does the work, with agents
- **Admin**: Everything, and manages people and settings

What is out of sight is said as a number, never by name: "7 in projects you can't see". The one exception is upward: a
task's **parent** and **milestone** show their name and date to whoever can see the task, because that is what the work is
for. Making a task a subtask therefore tells its project's people the parent's name.

**This narrows today's Viewer**, who reads the work too. Anyone who is a Viewer keeps the tasks and loses the conversations,
files and runs. The release notes say so first, with what to do: make them a Member where they need the work.

### A project's two settings

| Setting | Choices |
|---|---|
| **Who can see its tasks** | Only its people; everyone in its space; everyone in the organisation. The last two make those people Viewers without adding them |
| **Active or closed** | As today: a closed project is read-only and can be reopened |

A new project starts with only its people. There is no Join: the work is only for people someone added. What was *open to join*
becomes *its tasks are open to see*.

## What people see

**What a screen has today stays, unless a rule in this spec changes it.** The prototype these screens were settled on left out what
its sample data didn't have, so it is not the list of what to build. This holds for every screen here: the task page, New task, the
lists and boards, Members, Settings, a milestone, the Overview.

- **The rail** gains **Roadmap**. Its panel lists *All projects*, then each project the person can open.
- **A project's menu** gains **Roadmap**, first under Work. A Viewer or Planner has Overview, Roadmap, Tasks, Boards, Sprints
  and Timeline, and nothing else.
- **A task's page** is the same for every type: title and description, Now, progress, subtasks, then Comments, Activity, Runs and
  Files; its details and actions on the right. It has no header bar.
- **Subtasks** are added by typing a name and pressing Enter.
- **Comments** are by topic, each with one reply box, resolved when settled.
- **A milestone's page** is shaped as a task's, with what is in it and **Release**.
- **Settings › Access** and **New project** ask *Who can see its tasks*, as three cards, with the line "Its conversations, files and
  runs are only for its Members and Admins". **Members** ends with a row for everyone else who can see it ("Everyone in the
  organisation · Viewer"). Someone who wasn't added sees a line on its Overview: "You can see its tasks. To do the work, ask one of
  its admins to add you", where *one of its admins* opens their names.
- **Words:** *Status*, never *Column*, except for a board's columns. A type is a word in a pill, never an icon: Epic purple,
  Initiative blue, every other type grey.

## What was decided, and why

| | Decision | Why |
|---|---|---|
| D1 | Everything is a project: no programs, links or approvals | The earlier model needed explaining before it could be used |
| D2 | One parent, any task, any project, eight levels at most | Each organisation breaks work down its own way |
| D3 | A type is a label | A rule tied to a type is a rule someone has to learn |
| D4 | A task with subtasks is a task: its own status, agent and runs, counted in totals | Finishing the parts does not finish the whole; a person decides that |
| D5 | Access comes only from a role where a task lives | One question, one answer; nothing opens as a side effect |
| D6 | Planner, and a Viewer who sees tasks only | Planning together should not mean opening the work |
| D7 | One total for everyone in the parent's or the milestone's project, and how much of it they can't see | Two people looking at one plan must read the same number |
| D8 | Comments only, by topic. No separate discussions | One place to talk about a task |
| D9 | A run never comments. A member may share its result as a comment | A result may hold the work; sharing it is a person's choice |
| D10 | A new task starts as Task, in Backlog, and both can be changed while creating it. A subtask of an initiative starts as Epic | The common case first |
| D11 | Nobody who can't see the work can start it; a member who takes up a Planner's task answers for it | A Planner writes what is wanted. Whoever runs it has read it, and can see what it did |
| D12 | Who can see the tasks, in place of open to join | A button that gives anyone the work made the roles untrue |

## Not in this unit

- Products on the roadmap and saved views. A drawing of what waits for what inside one task: its Subtasks say it in words.
- A *Won't do* status. Discussions that are not about a task. A default project for a space.
- A role that reads the work and changes nothing. Today's Viewer was one. The live demo keeps it for its visitors (access.md A6b).
- The old grouping named *Program* (a label over projects, adr-0061): left as it is.
- Sharing a file or an artefact with people who can't see the work. A run's result can be shared as a comment.
- Estimates and a critical path. At risk comes from dates people set.
