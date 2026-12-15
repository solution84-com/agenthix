---
created: 2026-12-11
description: How planning across projects is built from the unit's spec, in five phases — the records, the split of who sees tasks from who sees the work, the planning server, the screens, and the documents.
---

# Implementation plan · Planning across projects

**Status:** Draft, 13 December 2026, from the settled [spec](spec.md). It replaces the plan for the earlier design.

## Goal

Build the spec: a parent in any project, milestones any task may have, a roadmap over them, a role that plans without seeing
the work, comments by topic, and an Overview in three questions.

**In scope:** everything in the spec and its four feature files, with every test of access.md section 5; the decision records
below; the concepts, architecture, user guide and QA stories it changes.

**Out of scope**, for the reasons in the spec's *Not in this unit*: products on the roadmap, saved views, a *Won't do* status,
titled discussions, a space's default project, removing the old Program grouping.

## Approach

**Close first, then open.** The danger in this unit is that one check gates both the tasks and the work, in many files. So the
first change to access makes every existing check refuse a Viewer and a Planner, and a test calls every operation, route, room
and tool as each of them. Only then is each place that shows tasks opened, by name. At no commit can a Planner reach the work,
and `PLANNER` can't be given to anyone until that test passes.

**A parent is the column that exists.** `epicId` becomes `parentId` everywhere, what apps are sent included, and the rules that held it to one type and one project go.
What was safe because it stayed in a project (task lists, boards, sprints, the timeline) reads a parent's name through
one function that knows who is asking.

**One module for every figure.** Progress, At risk and counts out of sight are pure functions with their own tests, used by the
pages, the roadmap, the Overview and the agent's tools. The prototype's `rules.ts` and `roadmap.ts` are their reference, and its
`rules.test.ts` gives their first cases.

**The screens are hq's.** The prototype was built on hq's own pages, and the parts it needed are already hq's and stay: the type
pill, *Status*, New task's status, the Add members parts, the four colours. What is left is to feed the real pages from the
server. The prototype itself is on a branch of its own, frozen, read for reference and never merged; this branch was cut
without it, so there is nothing to take out before the pull request.

**No flag.** A migration carries it, and a role's meaning can't be half on.

**Branches.** This unit's branch stands on the branch that collects fixes to hq as it is today, and that one stands on `main`.
- A fault hq has without this unit goes on the fixes branch, and this one is rebased onto it. A fault this unit made is fixed here.
- The fixes branch only gets additions and is never rewritten, since this one stands on it.
- Each lane has its own short branch and lands here as one commit.
- At the close the fixes land on `main` first, through their own pull request, then this unit through its own. Either may be
  undone alone. If a release needs the fixes sooner, they land sooner.

**How it is carried out**
- The lead writes phase 1, and the first three tasks of phase 2, by hand. Lanes do the rest, one agent and one purpose each,
  landing squashed on `feature/planning-experience`.
- Lanes that share a file run one after another: the task page (4.1 to 4.4) is one lane's at a time. The roadmap, the Overview and Members can
  run beside it.
- At most five agents run the app at once. A lane runs the tests of what it changed; the lead runs the migration check, the
  integration and cross-app suites, every flag on, and the image start tests.
- A security review reads phase 2 against access.md before phase 4 starts, and another reads phase 3 against its section 4
  (what shows across projects) before the owner's walk. The usability reviewer checks each screen's refusals
  and failures.
- The owner walks the whole unit once it is built and the regression passes. Then the close, the regroup (one migration, plus the
  second file records.md allows), the screenshot walk on the final images, and the unit's pull request.

## Decision records

| | |
|---|---|
| **Depends on** | adr-0020, adr-0060, adr-0062, adr-0079, adr-0089, adr-0094, adr-0098, adr-0101, adr-0102, adr-0103, adr-0174, adr-0175, adr-0209, adr-0229, ADR-0230: all Accepted |
| **Implements** | adr-0231 (a role opens the tasks or the work), adr-0232 (an open project shows its tasks, nobody joins), adr-0233 (one parent, any project, nothing opens through it), adr-0234 (a run never comments), adr-0235 (a release may break until declared stable) |
| **Revisits** | adr-0099, superseded by adr-0232. adr-0061 (a program groups projects) stands, untouched |

## Key decisions

| Decision | Why |
|---|---|
| `projectStanding` answers `none` for Viewer and Planner, and tasks get a check of their own | The other way round, a new answer that callers test with `!== 'none'`, lets them into everything nobody looked at |
| Rename `epicId`, not a new table for parents | One parent is then a fact of the database, and every row is kept |
| A lock around parent changes | Two changes at once, each harmless, can make a circle |
| Open shows the tasks, and Join goes | Anyone could otherwise give themselves the work, whatever role they were given |
| A start no member pressed is held after a Planner's rewording | The words are the agent's instructions; a member should have seen them before an agent acts on them with the project's files |
| `add_comment` refused in a run, not advised against | A result may hold the work, and Viewers now read comments |
| Viewers are not turned into Members | It would give people the right to change work that nobody gave them |
| Decided against: a parent that opens its subtasks to its project | It was the earlier design, and what made it hard to follow |
| Decided against: working out a parent's status from its subtasks | Finishing the parts is not finishing the whole |

## Work breakdown

### Phase 1 — The records
**Delivers:** the schema of records.md, every row kept, with hq behaving as it does today.
**Starts when:** the spec is accepted.
**Execution plan:** none — by hand, by the lead

- [x] 1.1 The prototype frozen on its own branch; this branch cut without it, with the changes to hq's own screens the owner accepted
- [x] 1.2 The schema: RM1 to RM9
- [x] 1.3 The migration and its second file; the migration check on a populated copy (custom types named Initiative, same-day milestones, an archived epic with a task, each kind of comment)
- [x] 1.4 One number sequence for tasks and milestones, and opening a milestone by its key (RM12)
- [x] 1.5 Core types, the client protocol's minor, and what an earlier client is sent (records.md section 4)
- [x] 1.6 The four new records; adr-0099 superseded; adr-0079, adr-0098, adr-0102 and adr-0229 annotated

### Phase 2 — Who sees the tasks, who sees the work
**Delivers:** Viewer and Planner as the spec has them; AS1 to AS15 pass, but AS7, AS8 and AS9, which need phase 3.
**Starts when:** phase 1 is merged.
**Execution plan:** none — 2.1 to 2.3 by hand, in that order, 2.1a before 2.2; then one lane

- [x] 2.1 AS1's test: every operation, route, room and tool, called as a Viewer and a Planner, against an empty list of what they may use
- [x] 2.1a A Viewer or Planner in a project's conversation is as anyone outside it, proven by tests; Join goes (A1a, A6a)
- [x] 2.2 Close: the shared checks answer `none` for both; every direct read of the member table moved to them, with its repository test (A1, A2)
- [x] 2.3 `taskStanding`, `seesTasks`, `taskProjectsFilter`, `requireMayPlan`; the role order for teams; everyone an open project reaches as a Viewer (A5, A6a)
- [x] 2.4 Open the tasks' reads, by name: projects, tasks, boards, sprints, the timeline, Activity, comments (A3, A7)
- [x] 2.5 The two shapes of a task, its Activity and its comments (A7)
- [x] 2.6 Open planning changes; what each field of a task needs; deleting (A4, A4a); a connection that plans may add a task
- [x] 2.7 The agent's tools and a person's connection: what each tool needs (A4, A13)
- [x] 2.8 The `plan:` room; what a changed role loses, for both roles and through teams; notifications and pins (A6, A8, A9)
- [x] 2.9 Holding a start after a rewording, with Review; a Planner's task becoming the member's who takes it up (A10)
- [x] 2.9a The demo: its visitors still read the work, and can't comment; its guide page (A6b)
- [x] 2.10 Comments and a task's text as a run reads them (A11, A12)
- [x] 2.11 An agent plans for a Viewer or a Planner in a conversation only they are in (A13, T20)

### Phase 3 — Planning on the server
**Delivers:** every read and change of tasks.md and roadmap.md, tested; AS7, AS8 and AS9 pass.
**Starts when:** 2.1 to 2.6 are merged.
**Execution plan:** none — lanes (parents and figures; milestones and roadmap; comments)

- [x] 3.1 Setting and clearing a parent, with the lock; adding several; what shows across projects; taking off what is out of sight (RM10, A14 to A17)
- [x] 3.1a The client protocol at 2.0 (records.md section 4): `epicId` gone from it, the tools, the filters and saved boards, for `parent`; an agent's state null to who doesn't see the work; peers on different majors refused, and what was kept for 1.x taken out; `versioning.md` (adr-0235)
- [x] 3.2 `planning/progress.ts`: progress, At risk with its words, counts out of sight, "our part" (T6, RD5, RD12)
- [x] 3.3 Any type runs, is scheduled and is in a sprint; the epic rules go; a test that the upgrade starts nothing (RM15)
- [x] 3.4 Milestones on any task and from a parent; a milestone's page, release and reopen (RM2, RD10, RD11)
- [x] 3.5 Blocked by (RM6)
- [x] 3.6 The roadmap's read, for all and for one project, with released ones a page at a time (RD2 to RD5)
- [x] 3.7 Comments: edit, remove, resolve, mentions and their notification (T13 to T17)
- [x] 3.8 `add_comment` refused in a run and written for a person in a conversation; the run's instructions; the stated result in `get_task_details`, before the refusal; hq's own lines to the run; Save to the task (T18 to T20)
- [x] 3.9 Lists, boards, filters and the timeline by parent and by Status (T22)
- [x] 3.10 The agent's tools: `parent`, milestones, the roadmap; the site's copy of their shapes
- [x] 3.11 The Overview's read (RD13 to RD17); planning data in the demo seed

### Phase 4 — The screens
**Delivers:** every screen of the spec, on a wide screen and a phone, with its empty, loading, failed and refused states.
**Starts when:** what a screen reads is merged, and phase 2 has passed its security review.
**Execution plan:** none — lanes. Each starts by listing what its screen has today, and its report says where each went: kept, or
changed by which rule

- [x] 4.1 The task page: no header bar, actions on the right, details, progress, subtasks (T1 to T7)
- [x] 4.2 Quick add, More details, Add existing (T8 to T10)
- [x] 4.3 Comments by topic, @, resolve, Share as a comment (T12 to T18)
- [x] 4.4 New task: type, project, parent, milestone (T11)
- [x] 4.5 The roadmap: the rail, its panel, cards, drag, Add milestone; a project's Roadmap (RD1 to RD7, RD9)
- [x] 4.6 Flow (RD8)
- [x] 4.7 A milestone's page (RD10, RD11)
- [x] 4.8 The Overview (RD13 to RD18)
- [x] 4.9 Members: the four roles, their words, where one is chosen, and the row for everyone else; teams and invitations
- [x] 4.9a Who can see its tasks: Settings, New project, its two confirms, moving space; the line in place of Join, and the project cards' *You can join* (A6a)
- [x] 4.10 What a Viewer and a Planner see everywhere else: the menu, the rail, Home, search
- [x] 4.11 Status filter, Parent column and filter; the icon choice out of a type's settings (T22, T23)

### Phase 5 — The documents
**Delivers:** the documents describe what was built.
**Starts when:** phase 4 is merged.
**Execution plan:** none — by hand

- [x] 5.1 Concepts: tasks, subtasks (today: "there is no sub-task entity"), milestones, roles; the architecture of access
- [x] 5.2 User guide: planning across projects, the roadmap, subtasks, comments, the four roles and which to give
- [x] 5.3 What an administrator must know first: a Viewer no longer reads the work, what to do; an open project's tasks are seen by those it is open to, and nobody joins by themselves; releases may break until the platform is declared stable, in the README too
- [x] 5.4 QA stories and scenarios, and their tags on the tests

### Phase 6 — The owner's review, round by round
**Delivers:** the screens as the owner settles them on the built pages, one page at a time.
**Starts when:** phase 5 is merged and the owner has walked a page.
**Execution plan:** none — lanes

- [x] 6.1 One total for everyone who sees a milestone, by project, and what is told of one out of sight (RD5, A3, A14)
- [x] 6.2 The roadmap's reads: sections by project, date and one project's groups; No milestone; filters; Ungrouped tasks (RD2 to RD5a)
- [x] 6.3 What waits for what, lifted to the cards, both ways, with what has no card (RD8a to RD8c)
- [x] 6.4 The roadmap's screens: groups, filters, heads, cards, on a phone too (RD2 to RD6, RD9)
- [x] 6.5 Flow's screens (RD8 to RD8c)
- [x] 6.6 A milestone's page out of sight (RD10a)
- [x] 6.7 "Waits for" in a task's Subtasks (T22a)
- [x] 6.8 The Overview's On track in two groups (RD13)
- [x] 6.9 The guide, the concepts, the changelog and the QA contract for what changed
- [x] 6.10 Adding tasks from a milestone's page (RD10b)
- [x] 6.11 Comments: the order, and a small reply box that closes when left empty (T12, T13)
- [x] 6.12 The top of a task's page: its type, key and At risk under the title; no Now until there is something to say (T2)
- [x] 6.13 Code workspace: opt-in, None to start with, only where the project has one (T3a); space under the last field of New task and of any form or panel built like it
- [x] 6.14 The task lists: Parent not shown to start with, and one order under a name (T22, T22b)
- [x] 6.15 Boards: no priority dot on a card (T22c)
- [x] 6.16 The timeline as one list, with milestones on top and Group by (T22d)
- [x] 6.17 + New on the roadmap, and a + on each milestone and on No milestone (RD7 to RD7b)
- [x] 6.18 What the access review found; and eight levels of tasks at most (RM10a)
- [x] 6.19 One box for a new topic, a reply and an edit (T13)
- [x] 6.20 The timeline as the roadmap's third view, in place of a project's own (RD19 to RD19f)
- [x] 6.21 The View panel, docked, undocked or closed; filters of several values; projects found, not listed (RD1, RD5a to RD5c)
- [x] 6.22 Private plans and shared ones stay apart, both ways: parents and milestones (A15)
- [x] 6.23 Flow: everything leads to the milestone, what has no links in groups that open, and a dashed edge for another milestone alone, and the finish line (RD4a, RD8 to RD8f)
- [x] 6.24 A milestone's page in two lists, with ungrouped tasks ticked and given a parent (RD10c, RD10d)
- [x] 6.25 What someone may not change: one line with their role and the role to ask for; plain text in place of greyed fields (T5a)
- [x] 6.26 The same everywhere: nothing greyed for a role, a closed project or a released milestone; the organisation admins named where a project has none (T5b)

## Deviations

| Phase | What changed, and why |
|---|---|
| 2 | A Planner may not move or archive a task with a run waiting, since that would change the run; the refusal names the role it takes, not the run |
| 2 | An address of a file already handed out works for up to five minutes after the role is lost, as it does today after someone is removed: it is signed, and no relay asks hq. Opening a file is refused at once (AS4) |
| 2 | An agent plans for a Viewer or a Planner only in a conversation nobody else is in. In a shared one, adr-0206 marks the reply with the asker's own space, so nobody else could read it; sharing it needs that rule changed |
| 2 | A task a Planner adds counts as words no member has read, until one takes it up |
| 4 | On the timeline a task stands in its own type's lane, its subtasks under it once it is opened, and the sprints over every lane |
| 4 | In Flow, what waits on nothing and nothing waits on stands as cards beneath the flow |
| 5 | 0.2 is installed fresh, as was decided before this unit for how files are stored, so an upgrade from 0.1 carries nothing; this unit's own migrations keep every row |
| 4 | Nobody raises their own role, an organisation admin included: they take the project over, which is recorded and tells its people (found by the security review) |
| 4 | An invitation still adds people to projects as Members, and says so: a choice of role there needs a record of its own |
| 4 | A closed project takes nothing new from other projects, on its milestones or under its tasks (found by the security review) |
| 3 | A milestone has an Activity of its own (`MilestoneActivity`, RM3a): reading it from its tasks' left out its name, date, description and earlier releases |
| 3 | The upgrade clears the start time of a task that was made an epic and takes one out of an agent's line: hq kept both and never ran them, and now it would |
| 3 | Either side takes a subtask off even where the other project is closed |
| 3 | An archived task counts as done if it was done, and is in no figure if it wasn't: hq archives finished work by itself |
| 1 | An undated milestone can't be in the migration check's rows: before this migration every milestone has a date |
| 1 | Comments hq wrote in a person's name stay closed for all three kinds of line, not only a branch's clash: access.md A7 keeps hq's own to who sees the work |
| 1 | Two tasks made at once are both made. One used to be refused: the old isolation would have let a task and a milestone take one number |
| 1 | Who does the work is tested as "Admin or Member", by name, wherever hq asked "not a Viewer", so `PLANNER` opens nothing before phase 2 opens it |
| 3 | `epicId` is removed, not deprecated, an agent's state may be null, and the client protocol moves to 2.0 with nothing kept for 1.x: adr-0235, decided 2026-12-13. The mobile app needs a release beside this one |
| 1 | Nothing is kept for an older app about milestones or joining: neither was ever in the client protocol |
| 6 | The roadmap by project, No milestone, its filters, cards for epics and initiatives only, one total and what Flow draws were settled by the owner on the built page, 14 December. "Filters beyond one project" had been left out of this unit and is in it again |
| 6 | Someone who can't see a milestone's project is told its total and what is done, and can open it: adr-0233 corrected, with the owner's yes |
| 6 | Losing the work holds only a task with an agent or a run: adr-0231, in place of that point of adr-0089, with the owner's yes |
| 6 | The timeline has no lane for each type: with subtasks under their parents, the lanes moved tasks about as parents were opened (found by the owner on the built page) |
| 6 | Reopening a topic without a reply doesn't count as its latest activity: nothing stores when it was reopened, and a column for it alone wasn't worth a migration |
| 6 | On a phone the timeline was at first still the list by week; it became the roadmap's rows without the chart once the timeline was a view of the roadmap (RD19f) |
| 6 | Tasks nest eight levels at most, decided by the owner after the access review showed a chain of 1,500 stopping hq. Before, any depth: adr-0233 corrected |
| 6 | The timeline is a view of the roadmap and no page of its own, decided by the owner on the built page: the same plan by date, now across projects too. 6.16's list, ◆ and milestones carry over |
| 6 | The roadmap's filters are in a View panel that docks at the right, as the owner agreed at the design stage. The build had put them in a row on top, which the owner refused. They also take several values, and projects are found by name, so that 100 projects work. Tasks and Boards keep their own row, one value each: they are looked at a project at a time |
| 6 | A private task can't go under a shared one, decided by the owner, as it can't be due for a shared milestone: it would count in a total everyone sees. Nor does a shared task go under a private one or on a private milestone, whose name its people would see |
| 6 | In Flow, what has no links is no longer folded out of the picture: it counts in the milestone, so it leads to it, in groups. A dashed edge had meant both "ungrouped" and "from elsewhere", and now means only another milestone. Decided by the owner on the built page, 15 December |
| 6 | The Ungrouped tasks card opens the milestone's page at a list of its own, where they can be given a parent: before, they were mixed in with the epics. A page for them alone was refused as more than is needed |
| 6 | The milestone in Flow is a finish line with its name at the top, not a box: the box grew as tall as everything leading to it. Groups start at the left, where they are seen: beside the milestone, a long chain put them off the screen. Decided by the owner, 15 December |
| 6 | What a person may not change is said once, at the top, with the role to ask for and who gives it, and shown as plain text: each greyed field had only a tooltip saying why, which the owner didn't find. Decided by the owner, 15 December |
| 6 | Nothing is greyed for a role anywhere, not only on a task's page; and everyone may see who the organisation's admins are. Decided by the owner, 15 December |

## Closing note (2026-12-15)

**Accepted** by the owner on the built pages, 15 December 2026, after twelve rounds of review on a running copy.

**Open items:** the close's triage found 81; 45 were closed in the unit or no longer true, and 36 deferred, each as its
own issue, none critical. Those for planned work are in the maintainers' planning; the bugs, debt and chores about this
repository's code are raised here once the unit is on `main`. One of them is the site's container tests on a Mac's Docker
Desktop (12 of 166 fail there, the same with the site as on `main`; servers run Linux). Nothing this unit left blocks a release.

**QA:** no audit ran at the close; by the owner's rule it runs once, before the release. The stories and scenarios
written in the unit (to SC-2490) await it.

**Proved at the close**, on the regrouped branch: the full regression with every flag on and the upgrade test, 48 of 49
steps passing and about 30,000 tests, the one failure above; the browser and cross-app suites both ways; the install test;
the model checks of the agent's words on the baseline model, eight runs each. The screenshot walk was left out by the
owner: they walked every changed screen themselves.

**Decision records:** adr-0231 to adr-0235 annotated as acted on, adr-0235 with 0.2.0 as its one fresh-install exception (owner, 15 Dec); adr-0099 was superseded by adr-0232 in phase 1.
