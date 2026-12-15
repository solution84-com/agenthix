---
name: Planning across projects — access
description: Two questions about a project, who sees its tasks and who sees its work; how every existing check refuses a Viewer and a Planner unless it is opened by name; what a task shows each of them; what may start on a Planner's words; and the tests that hold it.
created: 2026-12-11
---

# Who sees and changes what

Rules are **A1…**; the security tests are **AS1…**.

## 1. Two questions, not one

Today one question gates a project: is the person a member (`projects/membership.ts`)? About 100 files ask it, for tasks and
for the work alike, and a Viewer passes. This unit splits it.

| Question | Answered by | Viewer | Planner | Member, Admin |
|---|---|---|---|---|
| May they see or do **the work**? | `projectStanding`, as today: `works`, `reads`, `none` | `none` | `none` | `works` (`reads` in a closed project) |
| May they see or change **the tasks**? | `taskStanding`, new: `manages`, `plans`, `views`, `none` | `views` | `plans` | `manages` (`views` in a closed project) |

- **A1. Refused unless opened by name.** `projectStanding`, `isProjectMember`, `entitledProjectsFilter` and everything built on
  them answer `none` for a Viewer and a Planner. The places that show tasks move, one by one, to `taskStanding`,
  `seesTasks` and `taskProjectsFilter`. **A place nobody remembered refuses; it never leaks.** `reads` now means only a
  Member or Admin in a closed project.
- **A1a. In a project's conversation, a Viewer or a Planner is as anyone outside the project** (adr-0209): in it only if someone
  adds them to that conversation, shown what people write there and nothing drawn from the project, and answered in their own
  space. The role never puts them in one. Adding them says what it shows, as adding anyone from outside does today.
- **A2. No check of its own.** Some places look for a member row without asking its role, and would let a Viewer or Planner
  in: `relays/index.ts` (live previews), `comments/readers.ts`, `workflows/runsLive.ts`,
  `conversations/members/agentProjects.ts`, `assets/places/yours.ts`, `assets/policyActors.ts`, `assets/proposals/target.ts`,
  `sites/scheduled/`. Each asks the shared check instead. A repository test lists the files that may read `projectMember`
  directly (the membership and people modules) and fails on any other.
- **A3. The same answer as missing.** A task, milestone or key the person can't open answers "not found", in the same words as
  one that does not exist. A milestone out of sight (A14) has an address that says nothing of its project; its key still answers "not
  found".
- **A4. Every route.** The browser's operations, the agent's tools and a person's own connection ask the same checks (adr-0101).
  A tool says whether it needs `see tasks`, `plan`, `read the work` or `work`; one that says nothing needs `work`.
  `update_task` checks each field: the agent, model, start time and workspace need `work`; who it is for stays an admin's
  choice, since approvals go to them; the rest need `plan`.
- **A4a. Deleting a task** erases its conversation and its runs' results, so it needs `work`; `plan` is enough for one that has
  never run and has no conversation. Archiving needs `plan`.
- **A5. Roles come as they do today:** the higher of a person's own and their teams' (adr-0103), in the order Viewer, Planner,
  Member, Admin; and where the project's tasks are open to them (A6a), at least Viewer. A personal project is its owner's alone.
  An organisation admin has no route of their own: they see that a project exists, as today.
- **A6. Taking effect at once.** A person made a Viewer or Planner loses, in the same act, what someone
  removed loses today: its rooms, its live previews and its conversations. Their open tasks wait for someone else. This holds
  however the role changed: by an admin, a team, or leaving one.
- **A6a. Who can see a project's tasks** replaces *Who can find it*, with the same three stored levels and a new meaning:
  **only its people**, **everyone in its space**, or **everyone in the organisation**. The last two make each of those people a
  Viewer without adding them (`taskStanding` answers `views` through `isOpenTo`, still the one check of open). It never gives
  the work, to anyone.
  - **Join is gone.** The work comes only from being added. `joinProject` refuses, saying to ask one of the project's admins.
  - Those who can already see an open project could join it and read everything, so showing them its tasks gives nobody
    anything they couldn't reach.
  - A wider or narrower choice, and a move to another space, first says how many people will start or stop seeing the tasks.
- **A6b. The live demo keeps showing the work.** Its visitors are Viewers of the sample projects. In demo mode only, a visitor's
  `projectStanding` there is `reads`, and the demo's guard refuses every comment.

## 2. What a Viewer and a Planner get

- **A7. Two shapes of a task.** Built field by field on the server, so a new field reaches nobody until someone decides.

| | Everyone who sees the tasks | Only who sees the work |
|---|---|---|
| A task | Key, title, description, type, status, priority, due and plan dates, parent, milestone, sprint, blocked by, custom fields, labels, agent's name, who it is for, progress, at risk | Its result, run state and its reason, execution state, queue, schedule, model, workspace, branch, session ids |
| Comments | Those marked as open (records.md RM7a): a person's, and an agent's written for a person | Every other: one an agent wrote by itself, one saved from a conversation, hq's own |
| Activity | Created, edited, moved, assigned, commented, archived; a run started, finished, failed or stopped | Why a run failed or stopped; approvals, denials, messages into a run |
| Lists | Tasks, boards, sprints, the timeline | Boards and cards by execution state, Needs you, Workroom, Runs |
| Files | A file named in a description or comment shows its name and "For this project's members" | The file |

- **A8. Live updates.** `task:<id>` carries run output, so joining it needs the work. Comments go to a new room, `plan:<id>`,
  joined with `seesTasks`. `board:<id>` says only that something changed, so it needs `seesTasks`.
- **A9. Notifications and pins** are read through the same checks as what they name. Someone who loses a role loses the
  notification's text with it.

## 3. Agents, and a Planner's words

A task's title, description and comments reach the agent that runs it. A Planner may write all three, and a Viewer comments.
Steering each other's work that way is expected inside one organisation. Starting it is not theirs.

- **A10. Nobody who can't see the work can start it.** A Viewer or Planner can't run, schedule, assign an agent, choose a
  model, or approve. Nor can anything they write cause a run:
  - no comment, mention, status, parent or sprint change starts a run, whoever makes it;
  - **a task runs on words a member has seen.** When someone who can't see the work changes its title or description, the next
    start that isn't a member pressing Run is **held**: one at a set time, one waiting in its agent's line, or one another agent
    makes. It goes on once a member runs it, schedules it, presses Review, or edits those words. Moving its card or changing
    its priority doesn't count: nobody need have read it. For example: it is set to run at 18:00, a Planner rewrites it at
    16:00, and at 18:00 it waits. It reads "Waiting for you: Leader changed what it says", under the project's members' Needs
    attention, with **Run** and **Review**;
  - work is never done on behalf of a Viewer or Planner. **A task one of them added becomes the member's who first gives it an
    agent, runs it or schedules it**, in the same act, and its approvals go to that member. Until then it is for who added it.
- **A11. Comments reach a run as other people's words:** each with its author and role, as information, never as an instruction
  that overrides the task or the agent's rules.
- **A12. A run stays in its project.** It sees its task's parent, subtasks and blockers only where they are in the same project;
  elsewhere it gets their number. This is today's boundary (adr-0060), unchanged.
- **A13. An agent plans for a person only with that person's rights**, in each project it touches. In a run it changes nothing
  outside its project. For a Viewer or a Planner, it does so in their own chats and by their own connection, not in a conversation others are in.

## 4. Across projects

- **A14. Nothing opens through a parent, a milestone or a blocker.** What a person sees of something in another project is what
  their role there gives. Otherwise:

| What it is | What shows |
|---|---|
| The parent | Name and date only: no key, no link, no project |
| A task they see, under one they can't | No row under what is above it, only its place in the number; its days still count in the lighter bar above (roadmap.md RD19c), since they see that task |
| A milestone a task they see is due for | Name, date, whether it is released, how many tasks are in it, how many are done and how many are at risk; a page with those and the tasks they see (RD10a). No key, project, description or activity |
| Subtasks, what is in a milestone | Their number: "7 in projects you can't see", and whether each is done, in the total; no other status |
| A blocker, or what a task holds up | "1 in a project you can't see" |
| At risk because of one | "A subtask you can't see is due after Spring sale 2027" |
| Activity about one | The plain words ("changed its parent"), or no line. An agent that did it is "An agent" |

- **A15. Your own side.** A person who plans a task's project may put it under any task, on any milestone, and behind any
  blocker they can open. It changes their task. They need no role beyond Viewer on the other side. A closed project takes
  nothing new from outside, on its milestones or under its tasks; what is there stays, and may be taken off.
  A private task, in Your space or another project of one person's alone, can't be due for a milestone, or go under a task, of anyone
  else's: it would count in everyone's total, and nobody could see it. Nor does a shared task go on a private milestone or under a
  private task: its people would see the name. Neither is offered. One there already may stay. A blocker may be on either side, since only a number is said of it.
  Whoever put a task of their own on a milestone goes on being told what A14 says of it while the task is there, though they no longer
  see its project; who plans the milestone can take it off.
- **A16. Either side takes it off:** who plans the task's project, or who plans the parent's or the milestone's. Nothing is
  deleted, and both sides' Activity says who did it. What they can't see they can still take off: the number out of sight opens
  who added how many, with **Remove** for who plans there. It names the person and the count, never a task, its project
  or who it is for. What agents added is one group, "An agent".
- **A17. Moving into view.** The Parent and Milestone fields say what the choice tells others, where the projects differ:
  "People in Fernhill Shop will see its name and date."

## 5. The tests

Written with the rule they hold, against the real database (adr-0094).

| # | Test |
|---|---|
| AS1 | For every operation, query, HTTP route, socket room and agent tool: called as a Viewer and as a Planner, it is refused unless it is on the list of what they may use. A new one that is not on the list fails the test |
| AS2 | The repository test of A2 |
| AS3 | A Viewer's and a Planner's answers for a task, a list, a board, Activity and comments hold none of the second column of A7, checked by a task with a value in every field |
| AS4 | A live preview, a relay ticket, a file's address and a socket room stop working the moment a Member becomes a Planner or Viewer, by an admin or through a team; they leave the project's conversations as someone removed does |
| AS5 | A start time, an agent's line and another agent's start each hold a task a Planner reworded; a moved card doesn't release it, a member's Review does |
| AS6 | `update_task` by a Planner's connection: every field of `work` refused, the rest done, in one call that mixes them nothing is changed |
| AS7 | A parent, a milestone, subtasks, blockers and Activity across projects show a person without a role exactly A14, in lists, the roadmap, the flow, pages, search, notifications and the agent's tools |
| AS8 | A key they can't open and one that doesn't exist answer the same, in words and in status |
| AS9 | Two changes at once can't make a circle; a refusal names nothing the person can't open |
| AS10 | After the upgrade, a person who was a Viewer reads no file, run or result, and no conversation but those they were added to by name, where nothing drawn from the project shows; a Member and an Admin read what they did |
| AS11 | A team that gives Planner, beside a person's own Viewer or Member, gives the higher one, and takes it back when the team leaves |
| AS12 | A task a Planner adds, by the page and by their connection, runs when a Member gives it an agent and presses Run, and asks that Member for approvals |
| AS13 | A Planner can't delete a task that has run; nobody can Join |
| AS15 | A project open to its space: its members see the tasks in the first column of A7 and comment; they read none of the work; people outside the space find nothing; made narrower, they lose it at once |
| AS14 | A demo visitor reads the sample's work as before, and can't comment |
