# Task

```mermaid
stateDiagram-v2
    [*] --> NotStarted: created
    NotStarted --> Waiting: someone starts it, and its agent is busy
    NotStarted --> Running: someone starts it, and its agent is free
    Waiting --> Running: its agent's turn comes
    Waiting --> NotStarted: stopped, or moved to Done
    Running --> Finished: the run ends
    Running --> Failed: the run fails
    Running --> NeedsYou: a tool approval, a limit, or its person lost access
    Running --> NotStarted: a person stops it
    Failed --> Waiting: run again, agent busy
    Failed --> NotStarted: dismissed
    NeedsYou --> Running: approved, or run again
    NeedsYou --> NotStarted: dismissed
    Finished --> Waiting: run again, agent busy
```

A task is a unit of planned work in a project, usually given to one agent. **Tasks plan; runs carry the plan out.** A task
carries three kinds of fact, each owned by a different party and never worked out from another
([ADR-0174](../../adr/adr-0174-a-tasks-type-and-column-set-its-state.md)):

| | Task state | Execution state | Custom fields |
|---|---|---|---|
| What it says | Where the work stands: **Backlog · To do · In progress · Done**, the state its status sits in | What an agent is doing with it now: **Not started · Waiting · Running · Needs you · Failed · Finished** | Extra ways to sort the project's tasks, such as Severity |
| Who sets it | A person, or an agent with a tool, by moving the task | **The system only**, from the task's latest run: agents have no tool for it | A person, or an agent |
| Changes what the others say | Nothing. A run ending leaves the task where it is | Nothing | Nothing. A field never sets the task state |

The diagram is the execution state. A task can have many runs over its life; each run's own outcome is on that run
([runs and the Workroom](./runs-and-workroom.md)). [automation.md](./automation.md) says how work is started and
why a task waits.

hq owns tasks. It is the single writer of the execution state; the Execution Site runs the agent and reports back with
status frames over the control channel ([control-channel.md](../../architecture/control-channel.md)). A task run is one
`AgentRun` on the site, inside the task's own session ([ADR-0030](../../adr/adr-0030-task-scoped-agent-sessions.md)).

## Type, status and state

A project has one or more **task types** (Task, Bug, Feature request, and so on). **A type is a label**: it decides the word
and the colour shown on a task, and the **statuses** a task of it may have. It never decides what may be done with the
task: any type may run, have subtasks, have a milestone and go into a sprint
([ADR-0233](../../adr/adr-0233-a-task-has-one-parent-in-any-project-and-nothing-opens-through-it.md)).

Each status sits in exactly one of the four task states, so a task's state is the state of its status. Moving a card to
another status changes the state, and only that does ([board.md](./board.md)). The code and the agents' tools call a status
a **column** (`TypeColumn`, `columnId`), since a board of the type has one column for each. On the screens it is *Status*,
and *column* is kept for a board's columns.

- Every project starts with **Task**, **Epic** and **Initiative**, whose statuses start as the four states. None of them can be
  deleted; any other type is the project's own and can be archived once no open task uses it.
- **Backlog is the first task state.** A new task starts in Backlog: wanted, not yet committed to. Moving it to To do is
  deciding to do it.
- Setting a task's state directly (not a status) puts it in its type's **default status** for that state. Changing a
  task's type keeps its state.
- Each state has at least one status, and exactly one of them is its default. A status can be moved to another state from
  its menu, with a dialog that names the tasks it changes.
- A task has one **rank**, a place in the project's single order. Every board sorts by it, dragging a card on any board
  changes it, and it is the order an agent's Start takes ready tasks in. It is never shown as a number.

## What a task holds

Defined in `hq/schema.prisma` (model `Task`) and `core/src/tasks/`:

| Field | Meaning |
|---|---|
| `projectId`, `number` | The project and a number from its one sequence, shared with its milestones. People see `KEY-number`; the pair is unique. |
| `title`, `description`, `priority`, `labels` | Content. Priority is `LOW`, `MEDIUM` or `HIGH`; the default is `MEDIUM`. The description is written in the one Markdown editor every text field uses. |
| `typeId`, `columnId`, `state`, `rank` | Its type, its status (a column of that type), the state that status sits in (written with it), and its place in the project's order. |
| `sprintId` | At most one sprint of the project ([board.md](./board.md#sprints)). |
| field values | For each of the project's single-select custom fields, one option or none (`TaskFieldValue`). |
| `parentId` | The task it is a subtask of, if any, in any project. See [planning.md](./planning.md#parent-and-subtasks). |
| `products` | The products it names (`TaskProduct`): none, one or several of its project's products or ones under them, its own and never its parent's. A new task in a project that works on exactly one product starts with it. See [product.md](../projects/product.md#a-task-names-its-products). |
| `doneAt` | When it entered a Done state; null otherwise. What [automatic archiving](#archiving-finished-tasks) measures from. |
| `assignedAgentId` | The project's agent that runs it. Null when it has none, or a connected one. |
| `assignedConnectionId`, `assignedUserId`, `assignedViaConnection` | The **connected agent** that does it, when no agent of the project does: the [connection](../auth/connections.md), whose it is, and its name then. All three or none, and never with `assignedAgentId`; the database checks both. |
| `executionState`, `runStateReason`, `runCount` | The execution state, a short text saying why (a failure, what it waits for, what a person must do), and how many runs have started. |
| `scheduleAt` | A **Run at…** time: when it starts, once. See [automation.md](./automation.md#run-at). |
| `onBehalfOfUserId`, `runOnBehalfOfUserId` | The person the work is done for, and the person a run was started by. See [On behalf of](#on-behalf-of). |
| `planStart`, `planFinish` | Its **plan**, the days its work is meant to happen; `planFinish` is its **due date**. See [Plan and timeline](#plan-and-timeline). |
| `milestoneId` | The milestone it is due for, in any project. With none of its own it takes its nearest ancestor's. See [planning.md](./planning.md#milestones). |
| `rewordedById`, `rewordedAt` | Who last changed what it says (its title, description or labels, or the name of its milestone), or wrote what it was moved onto (its parent's words, its milestone's name), without being able to see the project's work, until a member has read it. See [Words a member has read](./automation.md#words-a-member-has-read). |
| `result` | What the latest run that stated one achieved, written when the run's agent calls `set_result`. A run that states none leaves it as it was; each run's own stated result is kept with the run (`RunResult`). It is shown only to people who see the project's work. |
| a thread | A task has at most one **conversation**, the team's thread about it, started on the task's page; a card marks it on the board. See [a task's conversation](../conversations/conversations.md#a-tasks-conversation). |
| `archived` | Hides a task. The `archive_task` and `delete_task` tools refuse a running task. |
| `attachments`, `comments` | Files (`TaskAttachment`) and the discussion (`TaskComment`). See [Comments](#comments). |

A task has at most one session (`AgentSession.taskId` is unique). It is opened on the first run, reused by later runs,
and archived when a run finishes or fails (`hq/src/agents/taskSessionArchive.ts`). It is shared with the task's project:
the people who work in the project act in it on equal footing ([sessions](../agents/sessions.md#a-tasks-session-is-shared)).

## How a task is created and assigned

- **A person**, in the project's UI (`createTask` in `hq/src/projects/actions.ts`): *New task* in a header starts in
  Backlog, unless another status is chosen; a task added from a board's column starts in that column, at the bottom of the
  rank; a subtask is added by its name on its parent's page.
- **An agent**, with the `create_task` platform tool (`createTaskOp` in `hq/src/server/controlplane/taskWriteOps.ts`),
  which is how an agent delegates work to another agent ([ADR-0020](../../adr/adr-0020-task-delegation-over-spawn-agent.md),
  and [delegation](./subtask.md)).
- **A person's own connection** from a tool outside the product ([connections.md](../auth/connections.md)).

Creation goes through `createTask` in `hq/src/projects/taskService.ts`. A task is of the type named, else Task, in the
status or state named, else in its type's Backlog status, and last in the project's order. **Creating a task never starts
it**, whatever its status or agent. An agent may only be assigned if it is assigned to the project
([ADR-0062](../../adr/adr-0062-people-are-members-agents-are-assigned.md)); assigning starts nothing.

**A task has one owner, a person, and at most one agent.** No other person is on it: a part somebody else does is a
[subtask](./subtask.md) with an owner of its own. The agent is one of the project's, or a connected one, which puts itself on a task
through a person's connection and works where that person runs it: nothing in HQ starts it, now or at a time. Every change
goes through `assignTask` (`hq/src/projects/holder/assign.ts`), is a line in the task's Activity, and is refused when a page made it over an
agent it had not shown. A revoked connection, or a person who no longer works in the project, leaves their open tasks with no
agent. An agent that needs a person asks a question and keeps the task.

**Who may do what with a task** follows the project's four roles
([ADR-0231](../../adr/adr-0231-a-project-role-opens-its-tasks-or-its-work.md), [project.md](../projects/project.md#the-four-roles)):

| | Who |
|---|---|
| See it and comment on it | Whoever sees the project's tasks: anyone with a role there, and anyone the project is open to |
| Create, change, move, plan and archive it | A Planner, a Member or an Admin |
| Choose its agent, model, workspace and start time; run it; talk about it; see its runs, result and files | A Member or an Admin |
| Delete it | A Member or an Admin. A Planner too, while it has never run, has nothing waiting to run, has no conversation and no branch, and has no comment they can't read |

A Planner can't move or archive a task where that would change a run that waits to start.

## On behalf of

Every task is done **on behalf of a person**
([ADR-0089](../../adr/adr-0089-every-task-runs-on-behalf-of-a-person.md)), recorded in `Task.onBehalfOfUserId`:

| How the task came about | On behalf of |
|---|---|
| A person created it | That person |
| An agent created it during a run | The person that run was on behalf of, followed up the chain, so it is always a person |
| A task with a Run at… time | The person who set the time, or who asked the agent that did |
| A workforce template confirmed | The person who confirmed it |

Work is never done on behalf of a Viewer or a Planner. **A task one of them added becomes the member's who takes it up**: the
first Member or Admin who gives it an agent, runs it or schedules it, in the same act (`hq/src/projects/takeUp.ts`). Its
approvals go to that member.

A task also records **who last started it** (a person, or an agent and its session, and the connection used if any), so any
automated work reads back to the person responsible.

**Each run has its own person** ([ADR-0095](../../adr/adr-0095-a-run-is-on-behalf-of-whoever-started-it.md)). A run a
person starts, with Run, Run again, an agent's Start or Start all agents, or a message into the task's session, is on their
behalf, and their access is checked before it starts (`Task.runOnBehalfOfUserId`, and the site's run). A run that
starts at a set time is on behalf of whoever set it, and one nobody started, of the task's owner. It keeps that person until it ends. A task an agent creates during a run is on
behalf of that run's person.

- **Approvals go to the run's person.** When a run defers a tool it was not allowed, that person is notified in hq with a
  link to the request, which sits in the task's session. Anyone who may start runs in the project may approve or deny it.
- **Losing access stops the task.** If that person loses access to the project (they are removed from it, made a Viewer or
  a Planner in it, or removed from the organisation), every unfinished task done on their behalf there that has an agent or a run is set to Needs you at once
  with a reason that says so, and the rest stay as they are: no start is made on behalf of someone who can't work there, whenever it
  is asked for. Of those held, a running one is stopped, unless the person is being removed or is leaving, where a run
  in progress is not stopped, though what it asks of HQ from then on is refused as theirs, and the admin may instead hand their open tasks to another member
  (`hq/src/projects/openTaskHandover.ts`). Changing who can see a project's tasks takes the work from nobody. A task is never given to
  another person automatically.
- **Anyone who works in the project may change its owner**
  ([ADR-0248](../../adr/adr-0248-any-member-chooses-a-tasks-owner-and-a-new-owners-access-waits-until-they-have-read-it.md)), to someone
  else who works there; its Activity says who did. When somebody else chose them, a start that nobody made
  themselves waits (`Task.ownerUnread`) until the new owner has read the task, since it would run with their access
  (`hq/src/projects/owner/changeOwner.ts`). A start a person made goes ahead as theirs, and a run under way keeps whose access it has.
- **Choosing an owner releases the hold.** Anyone who works in the project chooses someone who does (a Member or an
  Admin), from the task's page: someone else, or the same person once they work there again, which the project's Overview offers too; the task goes back to Not started, and a person starts it again. That is the only way out
  of the hold: **Run** and **Dismiss** refuse it, because running it again would only stop again.
- Setting a Run at… time makes the work done on behalf of whoever set it, so only the task's person or a project admin may
  ([automation.md](./automation.md#who-can-set-one)).

## Starting a task

A task starts only because someone started it ([ADR-0175](../../adr/adr-0175-work-starts-only-by-an-explicit-act.md)):

1. a person presses **Run** (or **Run again**) on the task, on its page or in a card's ⋯;
2. a person sets **Run at…**, and the time arrives;
3. a person presses an agent's **Start** or **Start all agents** in the project's Workroom, which starts the agent's ready
   tasks in rank order;
4. an agent starts it with its tool, `run_task`, or `create_task` asked to start.

Nothing else starts a task: not its status, its type, its parent, a comment, its agent being assigned, a switch, a schedule
or a limit. A started
task joins its agent's line, and runs when the agent is free. [automation.md](./automation.md) has the rules for each,
what **ready** means, and **Stop**.

## Running: claim, slot, report

`TaskRunner` (`hq/src/agents/TaskRunner.ts`) does three things:

- **Claim.** Becoming Running is one transaction under a database lock on the (agent, project) pair
  (`hq/src/agents/taskSlotClaim.ts`), so a task cannot be started twice however many callers race (Start, a person's
  click, a Run at… time), and two tasks of one agent in one project never run together.
- **One at a time per agent and project, in rank order.** A task asked to start while its agent is running another stays
  Waiting and says it is waiting for that task. When a run ends, the agent's next task in the line starts, in the
  project's rank order. [task-execution-concurrency.md](../agents/task-execution-concurrency.md) has the detail.
- **Dispatch.** A claimed task calls `dispatchTaskRun` (`hq/src/agents/dispatchService.ts`), which builds the run's context
  and sends it to the site that holds the storage the task runs in: the project's, or the person's own for a
  [personal project](../projects/personal-projects.md). It returns when the site acknowledges; it does not wait for the
  run. It refuses a task whose person has lost access.

The site executes the run (`site/src/server/runtime/taskExecution.ts`). It writes no task rows. The run's `run.status`
frames come back to hq, and `taskStatusListener.ts` settles the execution state, one frame at a time per task
(`taskFrameChain.ts`), whatever the agent did to the task during the run:

| Frame | Execution state becomes |
|---|---|
| completed | Finished; the session is archived |
| cancelled by a person | Not started |
| failed | Failed, reason is the error |
| carries a pending tool approval | Needs you, reason "Awaiting tool approval"; the request is recorded on the task and the person is notified |
| cancelled at a time or turn limit | Needs you, reason names the limit |

A run ending **never moves the task**: a person, or an agent with its tool, moves it to Done. Only the run the task
describes may settle it, so a late or duplicate frame from an earlier run changes nothing. A frame from a site that does
not own the task is dropped. Whatever the outcome, the agent's next task in the project then starts. A failed run does
not hold its agent's line: the failure waits under Needs you and the agent takes its next task.

hq stores the run behind the execution state as a run state (`Task.runState`: none, queued, active, blocked, failed) and
writes the execution state in the same write (`hq/src/projects/executionState.ts`), so lists filter on a stored value.
People never see the run state's words, only the execution state's.

If the site cannot be reached when dispatching, the task goes back to Waiting with the reason "site unreachable — held for
reconnect" and is dispatched again when the site reconnects. A revoked site fails its tasks instead. A project that names
no site fails with a reason saying so (`hq/src/agents/taskExecutionReasons.ts`).

## Agents changing their own task

Through platform tools declared once in `core/src/tasks/agentTools.ts` and served by `hq/src/server/controlplane/`:

- `update_task`: title, description, labels, priority, type, status or state, sprint, parent, what it waits on, agent, custom
  field values, its place in the project's order, its plan and milestone, and archiving. An agent decides a task is done by moving it to
  Done; there is no tool for the execution state. Moving a task starts nothing.
- `change_tasks` does the same change to up to 100 tasks of one project at once.
- `create_task`, `run_task`, `set_task_schedule`, `create_routine` and `update_routine`, described in
  [automation.md](./automation.md) and [routines.md](./routines.md).
- `list_tasks`, `list_boards`, `get_board`, `open_board`, `create_board`, `finish_sprint`, `start_sprint` and `rename_sprint`
  ([board.md](./board.md#what-agents-can-do)).
- `get_roadmap`, `list_milestones`, `create_milestone`, `update_milestone`, `delete_milestone` for the roadmap and a
  project's milestones ([planning.md](./planning.md#what-agents-can-do)).
- `set_result`, which is how a run says what it achieved. `get_task_details` gives it to whoever sees the work, so an agent
  reads there what a task it gave another came to.
- `add_comment`, in a conversation only ([Comments](#comments)); `attach_file`, `get_task_details`, `fetch_my_queued_tasks`, `archive_task`, `delete_task`.

Tools are checked against the caller's project and role. See [tool-control.md](../../architecture/tools/tool-control.md).
An agent reads times in the timezone of the person it works for, and a run's prompt states that person's local time.

## Moving a task

`moveTask` (`hq/src/projects/taskStateService.ts`, `taskColumnService.ts`) sets the status and the state that follows it,
or a state (landing on the type's default status), or a type, and places the task after or before another in the rank, all
in one write. It **starts nothing and never changes the execution state**, with two exceptions the system applies: moving a
task into Done takes it out of its agent's line (the work is decided), and stopping a run is a separate act. A person who
moves a task needs the role that changes it. Adding a Backlog task to a sprint moves it to To do, on its type's default
status there.

## Comments

Comments are the conversation about a task among everyone who sees it, people who can't see the project's work included
([ADR-0234](../../adr/adr-0234-a-run-never-comments-a-person-shares-its-result.md)).

- **By topic.** A first comment and its replies, one level deep. A topic is **resolved** when it is settled and can be reopened;
  a reply reopens it. Anyone who may comment may do either.
- **Who comments.** Anyone who sees the task, while its project is not closed. The author edits and removes their own; a
  project's admin may remove anyone's. A first comment that has replies can't be removed.
- **Naming someone.** `@` offers the people added to the project and whoever already wrote on the task. Each is notified once for
  a comment. An agent can't be named: a comment never starts anything.
- **A run never comments.** It states a result, kept with the run. A person may share it: the result goes in their comment box,
  to read and change, and is posted as theirs. *Save to the task*, in a task's conversation, fills the same box.
- **An agent comments only when a person tells it to**, in a conversation. The comment is marked as the agent's, for that person.
- **Which are shown to whom.** Each comment is recorded as open or not (`TaskComment.open`). A person's is open, and so is
  an agent's written for a person. Others, such as the lines hq writes and what agents wrote in runs before this rule,
  are shown only to who sees the project's work.
- **What a run is given.** The comments written since its agent last ran, each with its author and role, as information that
  changes neither the task nor the agent's rules.

## Plan and timeline

A task's **plan** is a start date and a finish date: when its work is meant to happen
([ADR-0098](../../adr/adr-0098-a-task-has-a-plan-apart-from-its-schedule.md)). It is kept apart from the task's
**schedule**, its Run at… time, which starts its agent, and from its **work**, the runs that happened, read from the site.
**Nothing that changes a plan, a parent or a milestone starts, stops or queues a run**
(`hq/src/projects/taskPlanService.ts` touches no execution state, start time or status). People change them through
`updateTaskPlan` and the operations of `hq/src/projects/planning/`. Parents, milestones and the roadmap are in
[planning.md](./planning.md).

The **timeline** is the roadmap's third view, of one project or of every project ([planning.md](./planning.md#the-roadmap)). A drag there
changes a plan through `updateTaskPlan`, as the task's page does. In one project's, `getRoadmapWork`
(`hq/src/projects/planning/roadmapWork.ts`) adds its sprints and, for who sees the work, the Run at… times and the slices of work runs did,
read from the site in one `run.listPage`, one round trip however many tasks; when the site cannot be asked it says so rather than showing
no work.

## Archiving finished tasks

A task that has sat in Done with no run pending for longer than the project's setting is archived: still searchable, off
the board. An hourly sweep does it (`hq/src/projects/finishedArchive/archiveSweep.ts`), measuring from `doneAt`. The
setting is off, 1, 7 or 30 days. The org sets the default each project starts with (1 day out of the box), and a project,
or a person for their own space, may choose freely either way: it is a convenience, not a safety limit. Anyone who can
change a task can still archive it by hand.

## Not built

- **Automatic status advance.** Nothing moves a task to the next status when its run finishes. A person or an agent moves
  it.
- **Routing and deferral.** An earlier design had a model call that decided which tasks to run, defer or escalate. There is no such step.
- **A start held by what a task waits on**, and custom fields other than single select.

## Where in the code

| What | Where |
|---|---|
| Model, in one place | `core/src/tasks/` (`taskModel.ts`, `boardModel.ts`, `executionState.ts`, `rank.ts`, `agentTools.ts`) |
| Schema | `hq/schema.prisma`: `Task`, `TaskType`, `TypeColumn`, `CustomField`, `TaskFieldValue`, `TaskComment`, `CommentMention`, `TaskAttachment` |
| Create, edit | `hq/src/projects/taskService.ts`, `actions.ts` |
| Types, statuses, moving | `hq/src/projects/taskTypeService.ts`, `typeColumnService.ts`, `taskColumnService.ts`, `taskStateService.ts`, `taskPlace.ts` |
| Plan | `hq/src/projects/taskPlanService.ts`, `planSpan.ts`, `planOperations.ts` |
| Parents, milestones, blockers, the roadmap | `hq/src/projects/planning/` ([planning.md](./planning.md#where-in-the-code)) |
| Comments | `hq/src/projects/taskCommentOperations.ts`, `taskMentions.ts`, `taskCommentLive.ts`; `hq/src/notifications/taskMention.ts` |
| Who sees and changes it | `hq/src/projects/taskAccess.ts`, `workFields.ts`, `deletePlannedTask.ts` ([project access](../../architecture/project-access.md)) |
| The execution state | `hq/src/projects/executionState.ts`, `hq/src/agents/taskStatusListener.ts` |
| Who a task is for, loss of access, reassigning | `hq/src/projects/taskOnBehalfOf.ts`, `lossOfAccess.ts`, `onBehalfOfOperations.ts` |
| Claim, serialise, dispatch | `hq/src/agents/TaskRunner.ts`, `taskSlotClaim.ts`, `dispatchService.ts` |
| Stop, Dismiss | `hq/src/projects/stopTask.ts`, `agentStop.ts`, `dismissTaskRun.ts` |
| Archiving | `hq/src/projects/finishedArchive/` |
| Tools agents use | `hq/src/server/controlplane/taskOps.ts`, `taskWriteOps.ts`, `planOps.ts` |
| The run on the site | `site/src/server/runtime/taskExecution.ts` |

## Decisions behind this

[ADR-0174](../../adr/adr-0174-a-tasks-type-and-column-set-its-state.md) (a task's type and status set its state),
[ADR-0175](../../adr/adr-0175-work-starts-only-by-an-explicit-act.md) (work starts only by an explicit act),
[ADR-0020](../../adr/adr-0020-task-delegation-over-spawn-agent.md) (delegation by task),
[ADR-0030](../../adr/adr-0030-task-scoped-agent-sessions.md) (one session per task),
[ADR-0050](../../adr/adr-0050-dispatch-and-status-cross-the-control-channel.md) (dispatch and status cross the channel),
[ADR-0062](../../adr/adr-0062-people-are-members-agents-are-assigned.md),
[ADR-0089](../../adr/adr-0089-every-task-runs-on-behalf-of-a-person.md) (on behalf of a person),
[ADR-0091](../../adr/adr-0091-work-agents-cause-is-bounded-by-its-depth.md) (depth),
[ADR-0095](../../adr/adr-0095-a-run-is-on-behalf-of-whoever-started-it.md) (a run's person),
[ADR-0098](../../adr/adr-0098-a-task-has-a-plan-apart-from-its-schedule.md) (a plan apart from the schedule),
[ADR-0231](../../adr/adr-0231-a-project-role-opens-its-tasks-or-its-work.md) (who sees the tasks, who has the work),
[ADR-0233](../../adr/adr-0233-a-task-has-one-parent-in-any-project-and-nothing-opens-through-it.md) (one parent; a type is a label),
[ADR-0234](../../adr/adr-0234-a-run-never-comments-a-person-shares-its-result.md) (a run never comments).
