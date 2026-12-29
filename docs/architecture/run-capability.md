# The run capability

Part of [Identity and Trust](identity-and-trust.md).

**What a run may do is decided by hq and carried in the capability.** hq signs one for every dispatch
(`resolveCapabilityClaims`, `hq/src/server/identity/capabilityService.ts`). Its claims
(`CapabilityClaims`, `core/src/protocol/capability.ts`):

- **who and where**: the agent, the session, the task if any, the project if the run is in one, the
  workspace if any, the site;
- **`startedBy`**: what started the run (`person`, `schedule` or `agent`; `pulse`, which hq no longer sends, is read as not a person). It is signed so hq can read
  it inside a tool call, where it decides what the run may do: only a run a person started may set a
  start time or a routine, or call `run_task`, and a missing or unknown value is never read as a person
  (`parseRunStartedBy`);
- **`onBehalfOfUserId`**: the person a run in a task is for: the sender of a message into the task's
  conversation, whoever pressed Run or set its time, or else the task's owner when it started; absent for a
  chat, whose person is its own;
- **`role`**: set only for a chat in the person's own storage, as a marker of that kind of run (personal git access
  reads it). It authorises nothing: hq reads the person's current role at each call;
- **`permissions`**: the tools allowed, the bash command patterns allowed, the tools never allowed, and
  whether approval is bypassed (`bypassed`: the gate does not check the run's calls against its permissions,
  and the tools never allowed are only those the workspace's guardrail leaves out, platform tools included;
  see [tools/tool-control.md](tools/tool-control.md)). They are the agent's own, narrowed by the boundary's
  override for that agent, the strictest level winning, and then by the workspace's `allowedTools` guardrail.
  Permissions are what the run may attempt, not authority: what a platform tool may do is decided by the
  person the run is for (below);
- **`runner`**, below.
- **`answering`**, set only for an answering run in an agent conversation, where one agent answers another's question
  ([conversation layer](conversation-layer.md#agent-conversations)). hq derives it from the session row at every mint and
  renewal, so it cannot lapse while the run goes on. The site enforces it from the verified claim, never from the dispatch:
  the place's `container/` is bound read-only, the container is on a network with no way out, no person's harness home is
  mounted, and the gate refuses every tool the claim does not name; hq refuses every operation not named on its data path too
  (`core/src/protocol/answeringRun.ts`). It runs as its project, in a shared project only.

**A run may do in hq only what both its boundary and the person it is for may do**
([ADR-0060](../adr/adr-0060-authority-comes-from-the-boundary.md), [ADR-0101](../adr/adr-0101-a-run-is-bounded-by-the-person-it-is-for.md)): an
intersection, never a union.

- **The boundary confines it.** A run in a project reaches that project and no other, and uses the
  project's credentials; a run in a person's own storage uses that person's. A task in a person's personal
  project is a run in their own storage, confined to that personal project.
- **The person bounds it.** Every run is on behalf of one person
  ([ADR-0095](../adr/adr-0095-a-run-is-on-behalf-of-whoever-started-it.md)): whoever started it, or, for a task run nobody
  started, the task's owner as it started; either is signed into the capability as `onBehalfOfUserId`, and stays
  the run's person until it ends; for a chat, its own person (`personOfRun`, `hq/src/server/controlplane/runOnBehalfOf.ts`). Each control-plane
  operation checks that person as its browser twin checks the signed-in person: still in the organisation,
  their organisation role as it is at that call, their membership of the project the entity is in, and the
  same role floors (`actingPerson`, `runPerson.ts`; `requireProjectEntitlement`, `requireRoleFloor`,
  `authorize.ts`). A changed role, a person removed from the project, or a person who has left applies from
  the run's next call. Where the browser asks that a person has the project's work — a Member or Admin of it — for an
  act that starts or changes it (running a task, choosing its agent, a schedule or a routine), or that they plan in it for a
  change to its tasks, the call's person needs it too, and nothing stricter.
- **The tools that act on the whole organisation** (`ORG_ESCAPING_TOOLS`) reach beyond any project, so only
  a chat in a person's own storage may use them, with that person's role; a run in a project is refused them
  whatever its person may do.
- **A run on behalf of no one** — a task run whose task is gone, a session that is neither a task's nor a
  chat — is refused every operation but its boundary's own runtime support (its repository's credential).
- **The agent's permissions never enter into it.** Bypassed widens nothing here.

**Renewed while the run lasts**, from when it is dispatched, its waits for a turn or a machine included. The site renews a
capability before it expires, through
`POST /api/v1/capabilities/renew` with its machine credential (`site/src/server/hq/capabilityRenewClient.ts`).
hq recomputes the claims from current data, so a permission change reaches a running run within one
lifetime, and refuses if the runner or site would change.

## The runner claim

The runner says **who the run is for**, which decides whose harness home is mounted into its container
([ADR-0074](../adr/adr-0074-a-container-is-keyed-on-its-boundary-and-its-runner.md)). It is one of
`person` or `project`, derived by hq (`resolveRunner`, `hq/src/server/identity/capabilityRunner.ts`):
a chat runs as the person who sent it, a task as its project, and anything in a person's own storage, a
task in their personal project included, as that person. It grants nothing.

It sits in the signed capability, never in the dispatch payload, because a payload is not signed. The site
checks it against the run's storage before anything else happens (`requireRunnerForBoundary`,
`site/src/server/identity/runnerClaim.ts`), with the same rule hq used (`runnerBoundaryMismatch` in
`core`): a person's own storage can only run as that person, and a person may run inside a project only
for a chat.

## Who a task is done on behalf of

The runner says whose container it is; it does not say whom the work is for. Every task also records the person it
is **done on behalf of**, followed up the chain of agents that created it so it is always a person
([ADR-0089](../adr/adr-0089-every-task-runs-on-behalf-of-a-person.md)). Approvals for a tool the run was not allowed,
and notifications, go to that person. If they lose access to the project, their tasks in it are blocked until a
project admin reassigns them; hq never routes the work to someone else by itself.

## A person's own connection to hq

A tool outside the product, such as a person's own Claude Code, reaches hq's `/mcp` endpoint with a **connection**
that person created (`PersonConnection`, `hq/src/connections/`;
[ADR-0090](../adr/adr-0090-a-connection-to-hq-is-a-persons-own.md)). The organisation-wide key that used to open
that endpoint is gone, so no caller is nobody.

| | |
|---|---|
| Token | `ahx_conn_…`, shown once when created; hq keeps only its SHA-256 hash and compares it in constant time |
| Authority | Its person's, read fresh on every call (their current org role), never more. It reaches only the projects that person can, and only those on its own list if it has one |
| Permissions | Four groups that only narrow the person's own: read (on by default), change tasks, start work, manage (off by default). Every control-plane tool belongs to one group (`hq/src/server/controlplane/connectionGroups.ts`); a tool with no group is refused to every connection |
| Expiry | 7, 30, 90, 180 or 365 days, 90 by default; revoking takes effect on the next call |
| Record | What it creates or changes is recorded as done by the person, through that connection |

Control-plane code takes a `CallerContext` (`hq/src/server/controlplane/types.ts`): either `{ kind: 'run' }`,
carrying an agent run's verified capability claims, or `{ kind: 'connection' }`, carrying the connection's grant.
The authorisation checks (`authorize.ts`) treat a connection as its person held to the same rules as a run of
that person's, further limited to its project list. A run started through a connection counts as started by a person,
which is why *start work* is off until the person turns it on.

## Decisions behind this

[ADR-0060](../adr/adr-0060-authority-comes-from-the-boundary.md) ·
[ADR-0101](../adr/adr-0101-a-run-is-bounded-by-the-person-it-is-for.md) ·
[ADR-0074](../adr/adr-0074-a-container-is-keyed-on-its-boundary-and-its-runner.md) ·
[ADR-0089](../adr/adr-0089-every-task-runs-on-behalf-of-a-person.md) ·
[ADR-0090](../adr/adr-0090-a-connection-to-hq-is-a-persons-own.md)
