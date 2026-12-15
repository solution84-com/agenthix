# Who sees a project's tasks, and who has its work

A project holds two things. Its **tasks** are the plan: tasks with their comments, milestones, boards, sprints, the timeline and
the roadmap. Its **work** is everything else: conversations, files, knowledge, agents, runs and their results. A role opens one
or both ([the four roles](../concepts/projects/project.md#the-four-roles)), so hq asks two questions, apart, and every place
that shows or changes something of a project asks one of them by name. This page says where each is asked, and what follows
from the answer.

```mermaid
flowchart LR
    A["1 · Anything that shows or<br>changes a project: a page's operation,<br>an HTTP route, a socket room,<br>an agent's tool"]
    A -->|"about its tasks"| T["2 · taskAccess.ts<br>taskStanding"]
    A -->|"about anything else"| W["3 · membership.ts<br>projectStanding"]
    T --> R[("4 · The person's role,<br>and whether the project<br>is open to them")]
    W --> R2[("5 · The person's role alone")]
    T -->|"a Viewer views,<br>a Planner plans"| S1["6 · The tasks' shape:<br>the plan, field by field"]
    W -->|"a Member or an Admin"| S2["7 · The whole shape"]
    W -->|"a Viewer, a Planner,<br>anyone else"| N["8 · Refused, as someone outside is"]
```

**Key.** 2 and 3 are the only two checks. 4: being open to someone makes them a Viewer, and 5 never looks at it. 6 and 7: the two
shapes an answer about a task has. 8: what a place nobody thought of does.

## The two questions

| | Asked of | Viewer, or the project is open to them | Planner | Member, Admin | Anyone else |
|---|---|---|---|---|---|
| **The work**: may they read it, or do it? | `projectStanding` (`hq/src/projects/membership.ts`) | `none` | `none` | `works` | `none` |
| **The tasks**: may they see them, or change them? | `taskStanding` (`hq/src/projects/taskAccess.ts`) | `views` | `plans` | `manages` | `none` |

- **A closed project caps both**: the work at `reads`, the tasks at `views`, its admins included.
- **A personal project is its owner's alone**, whatever its rows say. That is checked first.
- **No organisation role counts** in either. An organisation admin reaches a project's work only by taking it over
  ([identity-and-trust.md](identity-and-trust.md#people-in-hq)).
- **The live demo is the one exception**: its visitors are Viewers of the sample projects and read the work there, so that there is
  something to look at. They can't comment on it
  ([ADR-0186](../adr/adr-0186-a-demo-is-a-setting-of-the-install.md)).
- **A role comes from the person's own row or their teams'**, the higher of them, written into one row
  ([teams](../concepts/projects/teams.md)), so a check never knows about teams.

**A check refuses a Viewer and a Planner unless it is about the tasks.** The check on the work came first and stands in front of
many places. It answers them as it answers someone outside, so a place nobody remembered refuses and nothing leaks; each place
that shows tasks was moved to the other check by name
([ADR-0231](../adr/adr-0231-a-project-role-opens-its-tasks-or-its-work.md)).

**What isn't there and what you can't see answer the same**, in words and in status, so neither says that something exists. Someone
who sees a project's tasks and may not change them is told which role it takes.

## Adding something to a project

1. **Decide which question it is.** Anything new is the work until someone decides that it belongs to the tasks.
2. **Ask the shared check**, never the member table: `requireTasksReader`, `requireTaskReader`, `requireMayPlan`, `requireMayPlanTask`
   or `requireMayComment` for the tasks; `isProjectMember`, `requireMayWorkInProject` and the filters beside them for the work. A
   list across projects has each question as a `where`: `taskProjectsFilter` and `planProjectsFilter`, or `entitledProjectsFilter`. Boards and other lists of
   *their* projects use `addedToProjectsFilter`, so that every open project in the organisation doesn't fill them; the
   roadmap and the search for a task reach every project whose tasks the person sees.
3. **Say it to the tests.** An operation, a query or a tool that a Viewer or a Planner may use goes into the list of what is open
   to them, with its reason (`hq/src/server/__tests__/projectAccess/calls.ts`, `toolCalls.ts`). One that isn't listed has to answer them
   as it answers someone outside, or the test fails.

`hq/src/server/__tests__/projectAccess/` holds the rules against a real database: every operation, query, socket room and agent
tool called as each role; what the open ones answer, searched for anything of the work; and a list of the only files that
may read the member table, each with its reason, none of them to decide access.

## Two shapes of a task

What the tasks' check lets through carries `seesWork`, whether the reader has the work too, and whatever builds an answer about
a task takes it as a required argument. The answer is built field by field (`taskFields` and `plannedTaskFields`,
`hq/src/projects/taskWire.ts`), so a new column reaches nobody until someone puts it in a shape.

| | Everyone who sees the tasks | Only who sees the work |
|---|---|---|
| A task | Title, description, type, status, priority, dates, parent, milestone, sprint, what it waits on, custom fields, labels, its agent's name, who it is for, progress, at risk | Its result, what its agent is doing and why, its place in the line, start time, model, workspace and branch. On the wire `runState` and `executionState` are null to anyone else |
| Comments | Those recorded as open: a person's, and an agent's written for a person | Every other |
| Activity | That it was made, changed, moved, commented on; that a run started or ended | Why a run ended so, approvals, messages into a run |
| Files | The name of a file mentioned in the text | The file |

**Across projects, nothing opens through a parent, a milestone or a blocker**
([ADR-0233](../adr/adr-0233-a-task-has-one-parent-in-any-project-and-nothing-opens-through-it.md)). Whatever follows one asks again,
for the project at the other end. Out of sight it gives a name and a date for a parent or a milestone
(`hq/src/projects/planning/shownPointers.ts`), for a milestone its totals too and a page at an address that names nothing
(`milestoneElsewhere.ts`), and a number for everything else (`progress.ts` beside it). What is shown is in
[planning across projects](../concepts/tasks/planning.md#what-shows-of-a-project-you-cant-see).

## Changing tasks, and what stays the work's

`requireMayPlan` lets a Planner in; two more checks then keep the work out of their reach, before anything is written
(`hq/src/projects/workFields.ts`):

- **`refuseWorkFields`**: a task's agent, model, workspace, start time, and whether it runs, need the work. A call that
  mixes one of them with changes to the plan changes nothing, and names the field.
- **`refuseChangingRuns`**: moving a task to Backlog or Done, or archiving it, is refused where that would take a waiting run
  away or let one go on.

The browser's operations, an agent's tools and a person's own connection all pass here. A tool says what it needs of a project,
`see tasks`, `plan`, `read` or `work`; one that says nothing needs `work` (`ProjectUse`,
`hq/src/server/controlplane/authorize.ts`).

## Held starts

A Planner writes the words an agent acts on, without being able to see what it does with them. So a start that isn't a member
pressing Run is held while nobody who has the work has read them:

```mermaid
sequenceDiagram
    participant P as Planner
    participant HQ as hq
    participant M as Member
    M->>HQ: 1 · Run at 18:00
    P->>HQ: 2 · changes the description at 16:00
    HQ->>HQ: rewordedById, rewordedAt on the task
    Note over HQ: 3 · 18:00: the claim finds unread words
    HQ->>HQ: RUN_BLOCKED, "Waiting for you: … changed what it says"
    HQ-)M: a notification, naming nobody
    M->>HQ: 4 · Review, with the change they were shown
    HQ->>HQ: the mark is cleared; back in the agent's line
```

**Key.** 2: any title or description written by someone who doesn't see the work, a new task's included. 3: every start passes the
claim (`taskSlotClaim.ts`), and the dispatch looks again for words changed after it (`dispatchService.ts`). 4: *Review* names the
change that was read, so words changed again meanwhile are refused (409). Run, a start time and an edit from a page that
showed the change count as reading; an agent working for a member has read nothing for them.

The rule as people meet it is in [how work starts](../concepts/tasks/automation.md#words-a-member-has-read), and who a Planner's task is
then done for in [task.md](../concepts/tasks/task.md#on-behalf-of).

## An agent that plans for a Viewer or a Planner

An agent acts with the rights of the person it works for, in each project it touches.

- **Through a person's own connection, or a run in their own space**, it is that person.
- **In a conversation**, only while nobody else is in it. A reply is marked with the places it came from, and only someone who may
  read every one of them sees it ([conversation-layer.md](conversation-layer.md#people-parts-and-who-reads-what)). What came from a
  project's tasks alone is marked `tasks:<project>`, apart from `project:<project>` for its work
  (`hq/src/conversations/sourcePlaces.ts`), so the person keeps reading the reply while they see the tasks, and loses it with the
  role. In a conversation with others the call is refused, saying they can ask in a chat of their own.
- **A run in a project** is for someone who has its work, and reaches that project alone. Of a parent, milestone or blocker elsewhere
  it is told only that it is there.

A run never comments: `add_comment` is refused in one, naming `set_result`
([ADR-0234](../adr/adr-0234-a-run-never-comments-a-person-shares-its-result.md); [the tools](mcp/tools.md#who-comments-on-a-task)).

## Live updates

A socket room is read like a query, and each kind asks the check of what it carries (`hq/src/server/roomAccess.ts`):

| Room | Carries | Needs |
|---|---|---|
| `plan:<task>` | That an open comment was written or changed | The tasks |
| `board:<board>` | That a task on a board, or a milestone its project's tasks are due for, changed, and nothing of it | The tasks |
| `task:<task>` | A run's output, its requests, and the comments that aren't open | The work |
| `conversation:`, `session:`, `workspace:` | What each is | Their own rules |

A browser asks for a task once, and is put in `plan:` and, with the work, in `task:` too. Every join is checked again once made, when
access may have ended, and on a sweep each minute.

## What ends with a role

Losing the work, by being removed, by leaving, or by being made a Viewer or a Planner, whoever or whatever changed the role,
goes through one function (`hq/src/projects/lossOfWork.ts`). In the same act:

- the project's conversations nobody else is in close, and what waits in them is declined;
- live previews and other live apps the person has open stop at every relay;
- their open screens leave the rooms that carry the work, and voice of theirs there ends;
- their home there is deleted on each site that holds one; a site that is away does it when it connects.

Open tasks done on their behalf that have an agent or a run wait for someone else, until a project admin says who: them again, if they
work there again, in one press. The rest stay as they are, and no start of one is done on behalf of someone who can't work there. Notifications are read through the check of what they name each time, so
they go with the role and come back with it. An address already handed out for a file works until it expires, five minutes at
most, since it is signed and no relay asks hq ([files-and-relays.md](files-and-relays.md)).

Making fewer people see the tasks, by a narrower choice or a move to another space, checks every open screen at once.

## Where in the code

| What | Where |
|---|---|
| Who has the work | `hq/src/projects/membership.ts` |
| Who sees and changes the tasks | `hq/src/projects/taskAccess.ts` |
| Whether a project is open to someone | `hq/src/projects/openTo.ts` |
| A task's fields that are the work's; a Planner's delete | `hq/src/projects/workFields.ts`, `deletePlannedTask.ts` |
| The two shapes | `hq/src/projects/taskWire.ts`; `seesWork` in each read |
| Held starts; who takes a task up | `hq/src/projects/taskWords.ts`, `takeUp.ts`; `hq/src/agents/taskSlotClaim.ts` |
| Nobody raises their own role | `hq/src/projects/ownRole.ts` |
| What ends with the work | `hq/src/projects/lossOfWork.ts`; `hq/src/server/roomAccess.ts`; `hq/src/notifications/readable.ts` |
| What an agent's call needs | `hq/src/server/controlplane/authorize.ts` |
| The tests | `hq/src/server/__tests__/projectAccess/` |

## Decisions behind this

[ADR-0231](../adr/adr-0231-a-project-role-opens-its-tasks-or-its-work.md) (a role opens the tasks or the work),
[ADR-0232](../adr/adr-0232-an-open-project-shows-its-tasks-and-nobody-joins-by-themselves.md) (an open project shows its tasks),
[ADR-0233](../adr/adr-0233-a-task-has-one-parent-in-any-project-and-nothing-opens-through-it.md) (nothing opens through a parent),
[ADR-0234](../adr/adr-0234-a-run-never-comments-a-person-shares-its-result.md) (a run never comments),
[ADR-0101](../adr/adr-0101-a-run-is-bounded-by-the-person-it-is-for.md) (a run is bounded by its person),
[ADR-0079](../adr/adr-0079-access-to-a-boundary-is-access-to-all-of-it.md) (access to the work is access to all of it).
