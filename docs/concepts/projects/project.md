# Project

A **Project** is the primary unit of work in Agenthix. It is where tasks are created, boards are organised, and agents are assigned work. Everything actionable lives inside a project.

---

## What is a Project?

A project is a scoped coordination zone — a bounded space where people define work, assign it to agents, and track progress. It is also a [place](./places.md): it opens on an Overview of how it is going ([planning.md](../tasks/planning.md#a-projects-overview)), its sections are listed in the panel beside the rail, and a conversation about it is docked beside whatever page is open. It is also one of the two owners of storage, the other being a person ([ADR-0061](../../adr/adr-0061-a-product-and-a-programme-group-work-and-own-nothing.md)): a project's files, workspaces and runs belong to the project, and so do its [knowledge](../knowledge/knowledge.md) pages. Storage is described in [workspace.md](../workspace/workspace.md).

Every project is in exactly one [space](./spaces.md): a team space such as Finance, or a person's own space for their personal projects. A space groups projects and owns nothing; the project stays the trust boundary. A project can name the [products](./product.md) it works on (what is being built), from any of the organisation's product trees, and be filed under a Program (what strategic initiative this contributes to); neither is required, and neither grants anybody anything.

Examples:
- "Manage my personal life" — standalone, no product, no program
- "Shop" — works on the products *Shop* and *Gift cards*
- "Spring launch" — works on *Storefront*, filed under Program: *Spring sale*

---

## Relationships

```mermaid
erDiagram
    Space ||--o{ Project : "groups"
    Project ||--o{ ProjectProduct : "works on products, in order"
    Program ||--o{ Project : "has (optional)"
    Project ||--o{ TaskType : "has, with columns"
    Project ||--o{ Board : "saved views"
    Project ||--o{ Sprint : "one series"
    Project ||--o{ CustomField : "has"
    Project ||--o{ Task : "has"
    Project ||--o{ ProjectMember : "people, each with a role"
    Project ||--o{ ProjectAgent : "assigned agents"
    Project ||--o{ Routine : "has"
    Project ||--o{ Milestone : "has"
    Project }o--|| ExecutionSite : "stored on"
    Task }o--|| TaskType : "is of"
```

| Relationship | Cardinality | Notes |
|---|---|---|
| Project → Space | Many-to-one | Every project is in one space; a personal project in its owner's ([spaces](./spaces.md)) |
| Project → Product | Many-to-many, in order | The products it works on (`ProjectProduct`), from any trees; its tasks name these or products under them ([product.md](./product.md)) |
| Project → Program | Many-to-one (optional) | A project contributes to at most one program |
| Project → TaskType | One-to-many | Every project has **Task**, **Epic** and **Initiative**, made with it, and may define more; each type has its own statuses, each in one task state ([task.md](../tasks/task.md#type-status-and-state)) |
| Project → Board | One-to-many | Saved views of the project's tasks. The task state and execution boards are built in; a board never owns a task ([board.md](../tasks/board.md)) |
| Project → Sprint | One-to-many | One series of numbered time boxes for the project ([board.md](../tasks/board.md#sprints)) |
| Project → CustomField | One-to-many | Single-select fields with options, extra views over the tasks |
| Project → Task | One-to-many | Tasks belong to the project, each of one type and in one of its statuses. A task's parent may be in another project |
| Project → Milestone | One-to-many | What it aims for, with a date if it has one. Tasks of any project may be due for it ([planning.md](../tasks/planning.md#milestones)) |
| Project → ProjectMember | One-to-many | The people added to it, each with a role of `ADMIN`, `MEMBER`, `PLANNER` or `VIEWER` (`ProjectRole`; see [The four roles](#the-four-roles)) |
| Project → ProjectAgent | One-to-many | The agents the project uses; an assignment grants an agent nothing |
| Project → ExecutionSite | Many-to-one | The site whose disk holds the project's storage; chosen at creation |
| Project → Routine | One-to-many | Repeatable runs on a cron schedule: an agent, instructions and a timezone, with no task per round ([routines.md](../tasks/routines.md)) |

---

## Fields

| Field | Type | Purpose |
|---|---|---|
| `name` | string | Display name |
| `slug` | string? (unique) | URL-safe name, generated from `name` |
| `key` | string (unique) | Short prefix for the project's task numbers |
| `description` | string? | What this project is about |
| `spaceId` | string | The [space](./spaces.md) it is in; it decides no access |
| `accessLevel` | `ProjectAccessLevel` | Who sees its tasks without being added: `PRIVATE` (only its people), `SPACE` (everyone in its space) or `OPEN` (everyone in the organisation). A new project starts on `PRIVATE`. See [Who can see its tasks](#who-can-see-its-tasks) |
| `startsOn`, `finishesOn` | date? | Optional calendar days; none means ongoing |
| `closedAt`, `closedById` | datetime?, string? | Set by Close, cleared by Reopen |
| `executionSiteId` | string? | The Execution Site holding the project's storage |
| `productId` | string? | Deprecated: hq writes it as the first product the project works on, and reads nothing from it |
| `programId` | string? | Optional link to a Program |
| `defaultAgentId` | string? | Agent assigned to new tasks by default, and the one a new conversation starts with; the first agent added to a project with none becomes it |
| `leadUserId` | string? | The project's lead, a member shown in its facts; it carries no rights of its own |
| `personalOwnerId` | string? | Set only on a person's [personal project](./personal-projects.md); never changes once set |
| `runTimeLimitMinutes`, `runTurnLimit` | int? | The project's own run limits, which may only tighten the org's; null means the org's |
| `archiveFinishedAfterDays` | int? | Archive finished tasks after this many days; 0 is never, null means the org's default |

The model is `Project` in `hq/schema.prisma`; the project's files themselves are on its site, not in hq's database ([storage-and-placement.md](../../architecture/storage-and-placement.md)).

---

## Components

### Task types and boards
A project defines its **task types**, each with its own statuses, and every status sits in one of four built-in task states (Backlog, To do, In progress, Done). Every project is made with **Task**, **Epic** and **Initiative**. A **board** is a saved view of the project's tasks, never their owner: the task state board and the execution board are built in, and others show one type's statuses or one custom field's options, with an optional filter. **Sprints** belong to the project, one series for every type. See [board.md](../tasks/board.md).

### Tasks
The atomic unit of work. A task has a title, description, type, status (so a task state), priority, a rank in the project's one order, and an optional agent assignment. What an agent is doing with it is its separate **execution state**, set by the system. A task has a **plan**, the days its work is meant to happen, kept apart from its Run at… time and its runs; a task may have a **parent** and be due for a **milestone**, each in any project ([planning.md](../tasks/planning.md)).

### How work starts, and routines
Work starts only by an explicit act: a person's Run or Run at…, an agent's Start or Start all agents in the project's **Workroom**, or an agent's tool in a run a person started. A project's Workroom shows its agents at work; its **Runs** tool is the history ([runs-and-workroom.md](../tasks/runs-and-workroom.md)). A project may also have **routines**, repeatable runs of an agent on a cron schedule ([routines.md](../tasks/routines.md)). Every task in a project is done on behalf of a person, who answers its approvals ([task.md](../tasks/task.md#on-behalf-of)). The organisation sets the maximum depth of work agents start for each other and whether projects may let agents set start times; a project admin may only make the second stricter ([automation.md](../tasks/automation.md#settings)). A project's **Automation** tool holds what is left of those settings; the run time limit and archiving are in its **Settings** tool. **Settings** shows each part as a field only to the people who may change it, and as text to everyone else, who read one line naming the project's admins. A project's admins change its name, key, description, dates, lead, the products it works on, who can see its tasks, its default agent (one of the project's own agents, which new conversations start with), its model access, run time limit and archiving. Filing a project under a program, moving it to another space, and deleting it, are the organisation's admins'. The key is a field only until the project has a task; after that it is fixed text, because task numbers and links are made from it. The Execution Site where its files are kept and its agents run is shown, read only. Each part saves on its own as it is changed.

### The four roles

A project holds two things, and a role opens one or both
([ADR-0231](../../adr/adr-0231-a-project-role-opens-its-tasks-or-its-work.md)):

- its **tasks**: tasks with their comments, milestones, boards, sprints, the timeline and the roadmap;
- its **work**: conversations, files, knowledge, agents, runs and their results.

| | Viewer | Planner | Member | Admin |
|---|---|---|---|---|
| Sees the tasks and comments on them | Yes | Yes | Yes | Yes |
| Adds and changes tasks and milestones | — | Yes | Yes | Yes |
| Sees and does the work, and answers agents' requests | — | — | Yes | Yes |
| Manages its people and settings | — | — | — | Yes |

Each role adds to the one before, and **Member** is what Add members starts on. Someone added in their own right and through a
[team](./teams.md) has the higher of the two. **Nobody raises their own role**, an organisation admin included; they take the
project over instead, which is recorded and told to its people (`hq/src/projects/ownRole.ts`).

Two modules answer, and nothing else in hq reads a project's member rows to decide access: who sees and changes the
tasks is `hq/src/projects/taskAccess.ts`, and who has the work is `hq/src/projects/membership.ts`. To the second, a Viewer and
a Planner are as anyone outside the project, so a place nobody thought of refuses them
([project access](../../architecture/project-access.md)). In a conversation of the project, too, they are as anyone from
outside: in it only if someone adds them, and shown nothing drawn from the project's work.

The people a task can be done on behalf of are the Members and Admins. A task a Planner adds becomes the member's who takes it up
([task.md](../tasks/task.md#on-behalf-of)).

**Losing the work ends at once.** Someone made a Viewer or a Planner, by an admin, through a team or on leaving one, loses
what someone removed loses: the project's conversations that nobody else is in close, live previews and open screens of the
work stop, and those of the open tasks done on their behalf that have an agent or a run wait for someone else (`hq/src/projects/lossOfWork.ts`).

### Who can see its tasks

A project's **access level** says who sees its tasks without being added to it
([ADR-0232](../../adr/adr-0232-an-open-project-shows-its-tasks-and-nobody-joins-by-themselves.md)). The screens ask it as
*Who can see its tasks*:

| Choice | `accessLevel` | Who it reaches |
|---|---|---|
| **Only its people** | `PRIVATE` | Nobody but those added. To anyone else it answers as a project that does not exist, by id or by key, on a screen or in a tool, except that organisation admins see its facts (below) |
| **Everyone in its space** | `SPACE` | The members of the project's [space](./spaces.md#who-can-see-a-projects-tasks) |
| **Everyone in the organisation** | `OPEN` | Everyone in the organisation |

The last two make each of those people a Viewer of it. They are in no list of members, which holds who was added; Members ends
with one row for them as a group. A level never gives the work to anyone, and **nobody joins a project by themselves**: its
admins add people. Someone who was not added sees a line on its Overview saying whom to ask. Changing the level first says how
many people start or stop seeing the tasks (`hq/src/projects/accessPreview.ts`). One check decides "open", `isOpenTo` and its filter
form (`hq/src/projects/openTo.ts`).

### Its people

Anyone added may **leave** a project (`leaveProject`), except its last admin; the open tasks done on their behalf there that have an agent or a run then wait. A project always keeps an admin.

**Who changes a project's people.** Its admins, and the organisation's admins in any project they can see — one open to them, or one they are in — may add, promote, demote and remove others (`mayManageProjectPeople`). A space role gives no right here. A project an org admin cannot see stays out of reach: they see its facts (name, key, space, admins, member count, last activity, whether it is closed) and nothing of its work, and on a person's page it is counted, never named. Their way into any project's work is to **take it over**, which is recorded and told to its people; adding themselves, or raising their own role, is refused ([spaces](./spaces.md#org-admins-are-the-fail-safe), [ADR-0062](../../adr/adr-0062-people-are-members-agents-are-assigned.md)). **Removing** someone takes where the open tasks done on their behalf there go — another member, or left waiting, blocked until someone takes them on — as a required choice with no default; a run in progress finishes first (`removeProjectMember`). Every site holding their home there is told, and ends their conversations there ([membership ending](../../architecture/identity-and-trust.md)).

### Dates, Close and Reopen
A project may have a start day, a finish day, both, or neither (ongoing). They are shown on its cards and in its facts, and start or stop nothing; a finish before the start is refused (`hq/src/projects/projectDates.ts`).

Its admins (for a personal project, its owner) may **Close** it, confirmed in a dialog that lists the runs that will stop (`closeProject`, `hq/src/projects/closeProject.ts`). A closed project is read-only for everyone, its admins included: one cap in `projectStanding` and in the admin checks (`hq/src/projects/membership.ts`) holds every write and every start, and dispatch and the scheduler refuse one too. Closing stops every run in progress there (if a site cannot confirm, the project is not closed), takes waiting tasks out of line and clears their Run at… times, and switches its routines off. Open tasks stay as they are and nothing is deleted. The project leaves active lists, folded under *Closed*, and shows a closed line on every section, naming who closed it to its members. While closed, members may still read it and leave it; a team's change passes it by. Its admins **Reopen** it (`reopenProject`), which writes its teams' people through again; its routines stay off until someone turns them on. An org admin's take-over, Remove's hand-over and a move still work on a closed project. A person's Personal project cannot be closed. Workflow runs and live previews already running are not stopped by Close, though none can start.

### Where a project is made
Only a team space's admins create its projects, from **New project**, which offers the team spaces the person administers and their own space; the creator becomes its first admin (`requireMayCreateProjectIn`, `hq/src/spaces/projectCreateGate.ts`). The dialog shows the site the project will run on, a choice only when there is more than one, starting on the space's default site; with none picked, hq puts it on the space's default. A dialog left open on a space the person has since stopped administering keeps what they typed, says why, and makes nothing there, as hq refuses it. The agent tool `create_project` and applying a workforce template go through the same gate ([MCP tools](../../architecture/mcp/tools.md#creating-a-project)). A project made without a person choosing who can see its tasks starts with only its people: `create_project` takes an optional access (`PRIVATE`, `SPACE` or `OPEN`) and is Private when it is left out, and a workforce template's projects and the Workforce Assembly project are Private; the New project dialog starts on *Only its people* too. Anyone may make a personal project in their own space.

Agents are assigned to a project rather than being members: an assignment says which agents the project uses, and grants the agent nothing ([ADR-0062](../../adr/adr-0062-people-are-members-agents-are-assigned.md)).

### Agents in a project
A project's admins assign agents to it, and so may an organisation admin, to any project but a person's own
(`requireMayAssignAgents`, `hq/src/projects/membership.ts`); assigning reads nothing in the project and shows in
its Members view. A private project stays private to organisation admins: on Manage organisation › Agents, a private
project the admin is not on is shown only as "A private project" — counted, so they see how many projects an
agent works in, but with no name, key or narrowing — and its usage is summed with the others like it into one
line. Assigning from there offers only the projects the admin can see (`getAgentAssignments`,
`hq/src/agents/agentAssignments.ts`; `getAgentUsage`, `hq/src/agents/agentUsageQueries.ts`).

**Removing** an agent takes what happens to its open tasks and routines there as a required choice, with no
default: another agent assigned to the project, or none, when they wait until someone assigns them. When the
agent is the project's default agent, which agent becomes the default — another assigned there, or none — is a
required choice too. Everything moves in the same transaction as the removal; its done tasks keep it, and a run
in progress finishes (`removeAgentFromProject`, `hq/src/projects/agentAssignment.ts`). Every member sees the project's agents in its
**Agents** tool — what each is doing there, its tasks there, and **In this project**, the project's narrowing of
it — while only the project's admins change that narrowing.

---

## Personal projects

Every person also has a **personal project**, named **Personal**, in their own space, shown as **Your space**: private to them, one member, created with their account, and drawn as a project's place with the project Overview and Settings. Its task runs act as the person, in their own storage, instead of as a project. See [personal-projects.md](./personal-projects.md).

---

## What it is not

- **Not a Product** — a project is work; a product is the thing being built. Multiple projects can contribute to one product over its lifetime.
- **Not a Program** — a project is a discrete unit of work; a program is a strategic initiative that may span many projects and products.
- **Not a team** — members belong to a project, not to a product or program. A project's work is only for the people its admins add, whoever can see its tasks. Nor is a space: a space role gives no project's work.

---

## Related

- [planning.md](../tasks/planning.md) — parents, milestones and the roadmap, across projects
- [project access](../../architecture/project-access.md) — how hq holds the two questions, tasks and work, apart
- [spaces.md](./spaces.md) — the space every project is in, who can see a project's tasks, the org admin's take-over, moving a project
- [product.md](./product.md) — what a product is; the products a project works on and its tasks name
- [program.md](./program.md) — what a program is; cross-cutting strategic initiatives
- [personal-projects.md](./personal-projects.md) — each person's own project, whose runs are theirs
- [places.md](./places.md) — a project, or a person's own space, as the place where conversations belong
- [automation.md](../tasks/automation.md) — how work starts, the agent's line, Stop and depth
- [routines.md](../tasks/routines.md) — routines, repeatable runs on a schedule
- [runs-and-workroom.md](../tasks/runs-and-workroom.md) — runs, the Workroom and the Runs history
- [workspace.md](../workspace/workspace.md) — a project's storage, and what an agent sees there
- [ADR-0062](../../adr/adr-0062-people-are-members-agents-are-assigned.md) — people are members, agents are assigned
- [ADR-0231](../../adr/adr-0231-a-project-role-opens-its-tasks-or-its-work.md) — a project role opens its tasks or its work
- [ADR-0232](../../adr/adr-0232-an-open-project-shows-its-tasks-and-nobody-joins-by-themselves.md) — an open project shows its tasks, and nobody joins by themselves
- [ADR-0229](../../adr/adr-0229-a-space-groups-projects-and-owns-nothing.md) — a space groups projects and owns nothing
