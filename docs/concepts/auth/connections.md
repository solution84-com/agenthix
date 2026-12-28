# A person's own connections to hq

```mermaid
flowchart LR
    TOOL["A tool outside the product: a person's Claude Code, or any MCP client"] -->|"bearer token, POST /mcp"| H["hq"]
    H --> V{"Token valid? Not revoked, not expired, its person still in the org"}
    V -->|"no"| X["Refused"]
    V -->|"yes"| G["The person's current role and projects, narrowed by the connection's permission groups and project list"]
    G --> OP["A tool call, recorded as done by that person, through that connection"]
```

hq serves an MCP endpoint at `/mcp`, so a tool outside the product can read and change work in hq. Every
caller is **a person's own connection**
([ADR-0090](../../adr/adr-0090-a-connection-to-hq-is-a-persons-own.md)). There is no org-wide key: the one
an admin used to create belonged to no person, so work it created was on behalf of nobody
([ADR-0089](../../adr/adr-0089-every-task-runs-on-behalf-of-a-person.md)). A leftover org-wide key from an
earlier install is ignored. Agents never use this endpoint; they reach their site's own MCP server.

## What a connection is

- **It acts as its person, never as more.** It reaches only the projects that person can reach, with that
  person's role, under the same rules their own chat run is held to. Role and project access are read on
  every call, so a change of role, a revocation or an expiry takes effect on the next call. An admin
  connected this way still acts with an admin's reach, as themselves. A connection never outlives its
  person: removing the person removes it.
- **A person may have several**, each named for what uses it (one per tool, or one per project), up to 25
  active at once.
- **Each is created, listed, renewed and revoked by its person** in **Settings › Devices and connections › Connections**. No one else,
  an admin included, sees or changes another person's connections.

## Permissions

Each connection has six permission groups, each on or off. They only narrow what the person may do, and
the person can change them later on the connection's own page
(`hq/src/shared/connections.ts`, `hq/src/server/controlplane/connectionGroups.ts`):

| Group | Default | What it allows |
|---|---|---|
| **Read** | On | Look at the organisation, agents, teams, projects, boards, tasks and comments, the queue and active runs, products, the git configuration, and workforce templates |
| **Change tasks** | Off | Create, edit, archive and delete tasks; add comments and attach files; plan with parents and milestones; run sprints; ask people questions; read and add events; report on work; read and change *Working with you*. Creating a task never starts it, even asked to start: starting is *Start work*, whichever tool asks |
| **Start work** | Off | Run a task now (`run_task`, or `create_task` asked to start), set a task's start time, create and change routines |
| **Read pages** | Off | Search and read Knowledge, the organisation's included, and read projects' artefacts and status updates |
| **Write pages** | Off | Write a project's Knowledge, artefacts and status update, and never delete one. Turns on *Read pages*; the organisation's Knowledge stays read-only |
| **Manage** | Off | Create boards, projects, teams, agents, products and workforce proposals, and change the organisation, each only where the person's role already allows it |

A connection is offered only the tools its groups cover: the rest are not in its list of tools, and hq tells its tool
which groups are off and where the person turns them on. A call to a tool outside its groups is refused. A tool
meant only for an agent's own run is offered to no connection. A run started through a connection counts
as started by a person, which is why *Start work* is off until the person turns it on.

## Projects

A connection reaches all of its person's projects, or only a list the person chooses. The list can name only
projects whose tasks the person sees. In one where they are a Viewer or a Planner, the connection has that role too: it
reads or plans the tasks, and nothing of the work. A project deleted later stays in the list, so the connection never
widens.

## What an agent behind a connection does

An agent that works outside HQ, such as a person's Claude Code, is known to HQ only through its person's connection:

- **It can be a task's agent**, by putting itself there or by reporting work on a task that has none
  ([task.md](../tasks/task.md)). It says how its work goes with `report_work`: running, needs its person, or stopped. A report never
  moves the task, and one on a task that has another agent is refused. One that says it is running and is then silent for ten
  minutes reads "Last heard from" (`core/src/tasks/agentReport.ts`). HQ can't start or stop it.
- **It asks people questions** with `ask_question`, and reads what they said when it is next active, since HQ can't wake it
  ([ADR-0250](../../adr/adr-0250-a-question-stands-alone-and-agenthix-never-carries-out-its-answer.md)). The reply to a question also
  carries what the person asked wrote for agents about working with them.
- **It keeps a project's pages and events** where its permissions and its person's role allow.

## Expiry and revoking

- A connection lasts 7, 30, 90, 180 or 365 days from creation, 90 by default. The person can **renew** it,
  which counts the same period from now.
- The list shows each connection's name, permissions, projects, last use (recorded at most every five
  minutes) and expiry.
- **Revoking** takes effect at once, and leaves the open tasks it was the agent of with no agent. A revoked connection cannot be renewed; create a new one.
- The token starts with `ahx_conn_` and is shown **once**, when the connection is created. Only its hash is
  stored, so hq cannot show it again.

## Attribution

Everything a connection creates or changes is recorded as done by its person, through that connection. A task
it creates is done on behalf of that person; tasks it starts, start times it sets, routines it sets up and
comments it writes carry the connection too, so any change can be traced to the tool that made it. It is shown as both, "Claude
Code, for Avery", with the connection's name as it was then, so the line still reads right once the connection is renamed or removed.
A change made before this was recorded says only the person.

Signing in to a connection through the browser (OAuth), which some MCP clients expect, is not built; it would
issue the same kind of connection.

## Where in the code

| What | Where |
|---|---|
| Create, list, change, renew, revoke | `hq/src/connections/operations.ts` |
| A task's agent, and its reports | `hq/src/projects/holder/` |
| Questions, events, *Working with you* | `hq/src/questions/`, `hq/src/events/`, `hq/src/workingWithYou/` |
| Checking a token and reading its grant | `hq/src/connections/connectionAuth.ts`, `connectionToken.ts` |
| The endpoint | `hq/src/server/mcp/handler.ts` |
| Which tool needs which group | `hq/src/server/controlplane/connectionGroups.ts` |
| The settings page | `hq/src/connections/pages/ConnectionsPage.tsx` |
| Schema | `hq/schema.prisma`: `PersonConnection` |

## Decisions behind this

[ADR-0090](../../adr/adr-0090-a-connection-to-hq-is-a-persons-own.md) (a connection is a person's own),
[ADR-0089](../../adr/adr-0089-every-task-runs-on-behalf-of-a-person.md) (every task runs on behalf of a
person).
