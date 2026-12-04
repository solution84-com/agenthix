# Project

A **Project** is the primary unit of work in Agenthix. It is where tasks are created, boards are organised, and agents are assigned work. Everything actionable lives inside a project.

---

## What is a Project?

A project is a scoped coordination zone — a bounded space where people define work, assign it to agents, and track progress. It is also a [place](./places.md): it opens on an Overview of its facts and sections, which are tabs across the screen, and a conversation about it is docked beside whatever page is open. It is also one of the two owners of storage, the other being a person ([ADR-0061](../../adr/adr-0061-a-product-and-a-programme-group-work-and-own-nothing.md)): a project's files, workspaces and runs belong to the project, and so do its [knowledge](../knowledge/knowledge.md) pages. Storage is described in [workspace.md](../workspace/workspace.md).

Every project is in exactly one [space](./spaces.md): a team space such as Finance, or a person's own space for their personal projects. A space groups projects and owns nothing; the project stays the trust boundary. Projects can optionally be filed under a Product (what is being built) and/or a Programme (what strategic initiative this contributes to), but neither is required, and filing grants nobody anything.

Examples:
- "Manage my personal life" — standalone, no product, no programme
- "Auth overhaul" — linked to Product: *Agenthix Site*
- "Enterprise SSO" — linked to Product: *Agenthix Site* + Programme: *Enterprise Readiness*

---

## Relationships

```mermaid
erDiagram
    Space ||--o{ Project : "groups"
    Product ||--o{ Project : "has (optional)"
    Program ||--o{ Project : "has (optional)"
    Project ||--o{ TaskType : "has, with columns"
    Project ||--o{ Board : "saved views"
    Project ||--o{ Sprint : "one series"
    Project ||--o{ CustomField : "has"
    Project ||--o{ Task : "has"
    Project ||--o{ ProjectMember : "people"
    Project ||--o{ ProjectAgent : "assigned agents"
    Project ||--o{ Routine : "has"
    Project ||--o{ Milestone : "has"
    Project }o--|| ExecutionSite : "stored on"
    Task }o--|| TaskType : "is of"
```

| Relationship | Cardinality | Notes |
|---|---|---|
| Project → Space | Many-to-one | Every project is in one space; a personal project in its owner's ([spaces](./spaces.md)) |
| Project → Product | Many-to-one (optional) | A project contributes to at most one product |
| Project → Programme | Many-to-one (optional) | A project contributes to at most one programme |
| Project → TaskType | One-to-many | Every project has **Task** and **Epic**, made with it, and may define more; each type has its own columns, each in one task state ([task.md](../tasks/task.md#type-column-and-state)) |
| Project → Board | One-to-many | Saved views of the project's tasks. The task state and execution boards are built in; a board never owns a task ([board.md](../tasks/board.md)) |
| Project → Sprint | One-to-many | One series of numbered time boxes for the project ([board.md](../tasks/board.md#sprints)) |
| Project → CustomField | One-to-many | Single-select fields with options, extra views over the tasks |
| Project → Task | One-to-many | Tasks belong to the project, each of one type and in one of its columns |
| Project → Milestone | One-to-many | Dated goals its epics can belong to ([task.md](../tasks/task.md#plan-epics-and-milestones)) |
| Project → ProjectMember | One-to-many | People, each with a role of `ADMIN`, `MEMBER` or `VIEWER` (`ProjectRole`; a Viewer reads and changes nothing) |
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
| `accessLevel` | `ProjectAccessLevel` | `PRIVATE` (shown only to its members), `SPACE` (open to its space) or `OPEN` (open to the organisation). New project starts on Private; a project an agent's tool makes is open to the organisation |
| `startsOn`, `finishesOn` | date? | Optional calendar days; none means ongoing |
| `closedAt`, `closedById` | datetime?, string? | Set by Close, cleared by Reopen |
| `executionSiteId` | string? | The Execution Site holding the project's storage |
| `productId` | string? | Optional link to a Product |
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
A project defines its **task types**, each with its own columns, and every column sits in one of four built-in task states (Backlog, To do, In progress, Done). Every project is made with **Task** and **Epic**. A **board** is a saved view of the project's tasks, never their owner: the task state board and the execution board are built in, and others show one type's columns or one custom field's options, with an optional filter. **Sprints** belong to the project, one series for every type. See [board.md](../tasks/board.md).

### Tasks
The atomic unit of work. A task has a title, description, type, column (so a task state), priority, a rank in the project's one order, and an optional agent assignment. What an agent is doing with it is its separate **execution state**, set by the system. A task has a **plan**, the days its work is meant to happen, kept apart from its Run at… time and its runs; a task may belong to an **epic**, and an epic may belong to a **milestone** ([task.md](../tasks/task.md#plan-epics-and-milestones)).

### How work starts, and routines
Work starts only by an explicit act: a person's Run or Run at…, an agent's Start or Start all agents in the project's **Workroom**, or an agent's tool in a run a person started. A project's Workroom shows its agents at work; its **Runs** tool is the history ([runs-and-workroom.md](../tasks/runs-and-workroom.md)). A project may also have **routines**, repeatable runs of an agent on a cron schedule ([routines.md](../tasks/routines.md)). Every task in a project is done on behalf of a person, who answers its approvals ([task.md](../tasks/task.md#on-behalf-of)). The organisation sets the maximum depth of work agents start for each other and whether projects may let agents set start times; a project admin may only make the second stricter ([automation.md](../tasks/automation.md#settings)). A project's **Automation** tool holds what is left of those settings; the run time limit and archiving are in its **Settings** tool. **Settings** shows each part as a field only to the people who may change it, and as text to everyone else, who read one line naming the project's admins. A project's admins change its name, key, description, dates, lead, its access level, its default agent (one of the project's own agents, which new conversations start with), its model access, run time limit and archiving. Filing a project under a product or programme, moving it to another space, and deleting it, are the organisation's admins'. The key is a field only until the project has a task; after that it is fixed text, because task numbers and links are made from it. The Execution Site where its files are kept and its agents run is shown, read only. Each part saves on its own as it is changed.

### Members
A project's members are people, and **membership is the gate**: reading a project's work needs a member row, whether the project is open or private ([ADR-0099](../../adr/adr-0099-an-open-project-is-open-to-join.md)), and acting in it — talking to its agents, starting, stopping or changing its work, commenting, approving its agents' requests — needs that row's role to be Member or Admin ([ADR-0102](../../adr/adr-0102-viewer-is-a-project-role.md)). A Viewer reads everything a member reads and changes nothing; nothing is done on a Viewer's behalf. The member list is everyone who reads the project, and every list or count of a project's people reads it; the people a task can be done on behalf of are its Members and Admins. The checks are `isProjectMember` and `mayWorkInProject` (`hq/src/projects/membership.ts`); a project admin also administers the project itself.

A project's **access level** decides only who may see what it is and who may join it. It is private, open to its space, or open to the organisation; open to the space works exactly as open to the organisation does, for the members of the project's space only ([spaces](./spaces.md#the-three-access-levels)). One check decides it, `isOpenTo` and its filter form (`hq/src/projects/openTo.ts`):

- A project **open** to a person is listed to them (`visibleProjectsFilter`). They may **join** it in one step, as a Member (`joinProject`, `hq/src/projects/memberActions.ts`); until then they read its **preview** — description, lead, product, site, the day it was made, its people and agents, its open tasks, how many are running and when it last ran — and none of its work (`getProjectPreview`, `hq/src/projects/projectPreview.ts`).
- A **private** project is shown only to its members; to anyone else it answers as a project that does not exist, by id or by key, on a screen or in a tool, except that organisation admins see its facts (below). A project key given to a tool resolves only for someone the project is visible to (`withProjectId`, `hq/src/server/controlplane/projectKey.ts`), and a task key only for a member (`taskIdFor`, `taskKey.ts`). Its admins decide who is on it.

Anyone may **leave** a project (`leaveProject`), except its last admin; the open tasks done on their behalf there then wait. A project always keeps an admin.

**Who changes a project's people.** Its admins, and the organisation's admins in any project they can see — one open to them, or one they are in — may add, promote, demote and remove (`mayManageProjectPeople`). A space role gives no right here. A project an org admin cannot see stays out of reach: they see its facts (name, key, space, admins, member count, last activity, whether it is closed) and nothing of its work, and on a person's page it is counted, never named. Their way in is to **take it over**, which is recorded and told to its members; adding themselves there is refused ([spaces](./spaces.md#org-admins-are-the-fail-safe), [ADR-0062](../../adr/adr-0062-people-are-members-agents-are-assigned.md)). **Removing** someone takes where the open tasks done on their behalf there go — another member, or left waiting, blocked until someone takes them on — as a required choice with no default; a run in progress finishes first (`removeProjectMember`). Every site holding their home there is told, and ends their conversations there ([membership ending](../../architecture/identity-and-trust.md)).

### Dates, Close and Reopen
A project may have a start day, a finish day, both, or neither (ongoing). They are shown on its cards and in its facts, and start or stop nothing; a finish before the start is refused (`hq/src/projects/projectDates.ts`).

Its admins (for a personal project, its owner) may **Close** it, confirmed in a dialog that lists the runs that will stop (`closeProject`, `hq/src/projects/closeProject.ts`). A closed project is read-only for everyone, its admins included: one cap in `projectStanding` and in the admin checks (`hq/src/projects/membership.ts`) holds every write and every start, and dispatch and the scheduler refuse one too. Closing stops every run in progress there (if a site cannot confirm, the project is not closed), takes waiting tasks out of line and clears their Run at… times, and switches its routines off. Open tasks stay as they are and nothing is deleted. The project leaves active lists, folded under *Closed*, and shows a closed line on every section, naming who closed it to its members. While closed, members may still read it and leave it; a team's change passes it by. Its admins **Reopen** it (`reopenProject`), which writes its teams' people through again; its routines stay off until someone turns them on. An org admin's take-over, Remove's hand-over and a move still work on a closed project. A person's Personal project cannot be closed. Workflow runs and live previews already running are not stopped by Close, though none can start.

### Where a project is made
Only a team space's admins create its projects, from **New project**, which offers the team spaces the person administers and their own space; the creator becomes its first admin (`requireMayCreateProjectIn`, `hq/src/spaces/projectCreateGate.ts`). The dialog shows the site the project will run on, a choice only when there is more than one, starting on the space's default site; with none picked, hq puts it on the space's default. A dialog left open on a space the person has since stopped administering keeps what they typed, says why, and makes nothing there, as hq refuses it. The agent tool `create_project` and applying a workforce template go through the same gate ([MCP tools](../../architecture/mcp/tools.md#creating-a-project)). A project made without a person choosing who may find it starts Private: `create_project` takes an optional access (`PRIVATE`, `SPACE` or `OPEN`) and is Private when it is left out, and a workforce template's projects and the Workforce Assembly project are Private; the New project dialog preselects Private too. Anyone may make a personal project in their own space.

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
- **Not a Programme** — a project is a discrete unit of work; a programme is a strategic initiative that may span many projects and products.
- **Not a team** — members belong to a project, not to a product or programme. Anyone a project is open to may join it; a private project admits only the people its admins add. Nor is a space: a space role gives nothing inside a project.

---

## Related

- [spaces.md](./spaces.md) — the space every project is in, access levels, the org admin's take-over, moving a project
- [product.md](./product.md) — what a product is; why projects reference one
- [program.md](./program.md) — what a program is; cross-cutting strategic initiatives
- [personal-projects.md](./personal-projects.md) — each person's own project, whose runs are theirs
- [places.md](./places.md) — a project, or a person's own space, as the place where conversations belong
- [automation.md](../tasks/automation.md) — how work starts, the agent's line, Stop and depth
- [routines.md](../tasks/routines.md) — routines, repeatable runs on a schedule
- [runs-and-workroom.md](../tasks/runs-and-workroom.md) — runs, the Workroom and the Runs history
- [workspace.md](../workspace/workspace.md) — a project's storage, and what an agent sees there
- [ADR-0062](../../adr/adr-0062-people-are-members-agents-are-assigned.md) — people are members, agents are assigned
- [ADR-0099](../../adr/adr-0099-an-open-project-is-open-to-join.md) — an open project is open to join; membership is the only gate
- [ADR-0229](../../adr/adr-0229-a-space-groups-projects-and-owns-nothing.md) — a space groups projects and owns nothing
