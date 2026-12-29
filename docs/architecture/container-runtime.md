# The Container Runtime

How an Execution Site turns a dispatched run into an agent's turn: which container the run gets, which
harness runs it there, what keeps the agent's commands contained, and how its model requests reach a
provider. This is the overview; the three documents it points to hold the detail.

```mermaid
flowchart TD
    D["run.dispatch from hq"] --> H["handleRunDispatch: session and run rows"]
    H --> E["AgentEngine.run: queue by conversation, take a slot"]
    E --> L["assembleRunLaunch: verify capability, resolve location"]
    L --> C["ensureRunning: the container for this boundary and runner"]
    C --> P["AgentPromptBuilder: system prompt"]
    P --> R["selectRuntime: Claude or OpenCode"]
    R --> T["the harness runs the turn in the container"]
    T --> EV["run events: streamed to hq as run.stream"]
    T --> DONE["completeRun or failRun: transcript, status to hq"]
```

A **harness** is the vendor's own agent program, the thing that runs the model loop and its tools: the
Claude Code CLI or OpenCode. Agenthix does not implement an agent loop itself; it prepares a container,
starts the right harness in it, gates each tool call, and records what happened.

---

## The words used here

- A **run** is one turn of work: one chat message answered, one brief a conversation gave a worker, one task run.
  It is an `AgentRun` row in the site's database (`site/schema.prisma`). A conversation's own replies
  ([conversation-layer.md](conversation-layer.md)) are not runs: hq answers them without a container.
- A **session** is a chat's, a task's or a conversation's standing worker's `AgentSession` row; its runs are its
  turns. hq holds a copy of the session row for ownership and privacy questions; the site writes its runtime fields.
- A **runner** is who a container runs for: a person, or the project itself for work nobody is behind,
  such as a task in a project ([ADR-0074](../adr/adr-0074-a-container-is-keyed-on-its-boundary-and-its-runner.md)).
  The runner records who is running; it grants nothing
  ([run-capability.md](run-capability.md#the-runner-claim)).
- A **run capability** is the token hq signs for each run, saying what it may do: its agent, its storage,
  its tool permissions. The site checks it and keeps it; the container never sees it
  ([run-capability.md](run-capability.md)).
- A **storage boundary** is one owner's storage, a project's or a person's
  ([storage-and-placement.md](storage-and-placement.md)).
- A **harness home** is the runner's private folder for the harness's own state: its session files and,
  for a Claude subscription, its login. It is outside storage, under `<SITE_ROOT>/homes/`.
- **Run staging** is what the site checks and hands to a runner's runs, which they may read but never change:
  the turn's skills and each run's memory file. It is laid out like the homes, under
  `<SITE_ROOT>/run-staging/`, and mounted read-only at `/run/staging`, never inside the writable harness home,
  where a run could move a folder aside and have the harness load a skill the site never checked.
- A run's **scratch folder** holds its artefacts' working copies, read-write, and is removed when the run ends. It is
  laid out like the homes, under `<SITE_ROOT>/run-scratch/`, with one folder per conversation and in it one per run,
  and is private to the run ([storage-and-placement.md](storage-and-placement.md#on-the-sites-disk)).

**No path a container can change is acted on from outside it**
([ADR-0173](../adr/adr-0173-nothing-outside-a-container-acts-on-a-path-a-container-can-change.md)). Docker resolves a
mount's source on the machine, following any symbolic link (symlink) on the way, and so does the site's own file work
and git. So every mount's source is a place's `container/`, mounted whole, or a folder only the site writes (a
repository's `main` in the place's code space, run staging, a harness home), and never a place's folder itself, which
holds its `knowledge/` and `code/` ([adr-0199](../adr/adr-0199-a-run-mounts-its-owners-container-folder-never-the-owners-folder.md));
and where the site itself works in `container/`, it goes down from it through open folders and refuses a symlink on
the way.

---

## The path of a run

**In a demo, the runtime is scripted.** With `DEMO_MODE` set, `selectRuntime` returns a scripted runtime whatever the agent's runtime is, and the site has no Docker socket, so no container starts; the steps below run up to the runtime, which plays a prepared run ([ADR-0186](../adr/adr-0186-a-demo-is-a-setting-of-the-install.md)).

Follow one chat message, or a worker's brief, on the site. Every step names the function to open.

1. **Accepted.** `handleRunDispatch` (`site/src/server/runtime/dispatchHandler.ts`) validates the
   parameters, creates or reuses the session row from hq's seed, and hands the run to `runChat`
   or `runTask` (`chatExecution.ts`, `taskExecution.ts`). Each
   creates a `PENDING` run row and starts the engine without waiting; the dispatch is answered at once
   ([dispatch.md](dispatch.md)).
2. **Queued.** `AgentEngine.run` (`site/src/agents/runtime/AgentEngine.ts`) puts the run in a queue keyed
   by its conversation, then waits for a slot: the site runs at most a fixed number of runs at once
   (below). A run that has to wait for one tells hq so (`run.waiting`).
3. **Launched.** `assembleRunLaunch` (`site/src/agents/runtime/runLaunch.ts`), in order: verifies the run
   capability hq signed and checks its runner fits the storage; marks the run `RUNNING`; resolves the
   agent, its packages and the primary location; refuses a Claude run with no credential, saying why;
   picks the runtime; prepares the container; checks a resumed conversation still exists in its harness;
   builds the system prompt (`site/src/agents/AgentPromptBuilder.ts`); and issues the opaque tokens the
   container will use to reach the site.
4. **Run.** The chosen runtime runs the turn in the container, while the run's limits are watched
   (`runLimitWatch.ts`, below). Its events (text, tool calls, results) are
   consumed by `consumeRunEvents` (`runEventLoop.ts`) and streamed to hq as `run.stream`
   (`SiteStreamEmitter.ts`). While the turn runs, the capability is renewed before it expires
   (`capabilityRenewal.ts`).
5. **Ended.** `completeRun` (`runCompletion.ts`) writes the transcript and tool-call rows, records the
   outcome, model and token usage on the run, adds the tokens to the session's totals, and sends the final
   `run.status`. The transcript is the conversation's whole record, kept on the site: besides messages and tool
   lines, each row names its run, and the agent's thinking, a failed or stopped run, an approval asked and the
   runtime summarising its memory are rows of their own (`runPersistence.ts`, `TRANSCRIPT_ENTRY_KINDS` in
   `core/src/protocol/transcript.ts`). A failure goes through `failRun` (`runFailure.ts`). Either way the gate stops answering
   for the run and its tokens are revoked (`runCleanup.ts`).

**After a site restart**, any run left `PENDING` or `RUNNING` is marked failed, "Server restarted — run
was orphaned", and its status is sent once the channel is back (`site/src/server/runtime/bootSweep.ts`).

---

## Containers

```mermaid
flowchart LR
    subgraph HOST ["Site's machine"]
        SITE["Execution Site"]
        STORE["SITE_ROOT/projects/ID"]
        HOME["SITE_ROOT/homes/users/PERSON/PROJECT"]
        subgraph NET ["Private network for this container"]
            subgraph CT ["Agent container: one boundary, one runner"]
                HAR["harness: claude or opencode serve"]
                CMD["agent commands, in the Landlock sandbox"]
            end
        end
    end
    STORE -->|"bind mount at /projects/ID"| CT
    HOME -->|"bind mount at /home/appuser"| HAR
    HAR -->|"MCP, gate, model relay: HTTP to the site"| SITE
    SITE -->|"docker exec: the claude process, or a relay to opencode serve"| HAR
```

`AgentContainerManager` (`site/src/agents/runtime/AgentContainerManager.ts`) owns every agent container.

**One container per boundary and runner.** A container is keyed on the storage boundary it mounts and on
its runner, plus whether its mount is writable (`ContainerKey`, `containerTypes.ts`). In a project with two
members there are up to three containers: one for each member's chats, and one for the project's own runs
(and a separate one for any of them whose run may only read).
In a person's own storage there is only that person. The runner is read from hq's **signed** capability,
never from the dispatch payload, because it decides whose harness home is mounted. The name records the
key (`containerNameFor`, `containerLabels.ts`), for example `agenthix-dev-agent-project-<id>-user-<id>-rw`.

**Lifetime.**

- **Created** by the first run that needs it (`ensureRunning`), and **reused** by every later run with the
  same key. A container is never rebound to other storage; a changed mount means a new container.
- **Removed when idle**: a sweep every minute removes containers with no run, no live preview and no
  activity for `AGENT_CONTAINER_IDLE_MINUTES` (30 by default) (`containerLifecycle.ts`). This is the
  backstop for everything a conversation leaves running.
- **At site start**, containers for storage that no longer exists are removed.

**What the container is given** (`buildContainerRunCommand`, `containerRunArgs.ts`):

| | |
|---|---|
| Image | `agenthix-agent`, built from `site/docker/agent.Dockerfile`: Node, git, ripgrep, the pinned Claude Code and OpenCode versions and the Landlock launcher. Its tools stage is shared with the executor image. git has no credential: its only configured helper refuses and names the `push` workflow. Its user is `appuser` (uid 1001) |
| Storage | One bind mount: the place's `container/`, at `/projects/<id>` or `/users/<id>`, writable only if the run's tools can write; and each repository workspace's `main`, from the place's code space, mounted read-only over its place in the boundary ([storage-and-placement.md](storage-and-placement.md#how-a-run-sees-storage)) |
| Harness home | The runner's harness home, bound at `/home/appuser` |
| Run staging | The runner's run staging, mounted read-only at `/run/staging` on the read-only root, outside the harness home: the turn's checked skills (`skills/`), which the harness loads from there, and each session's memory file (`pinned-memory/`, a folder that keeps its older name) (`runStaging.ts`). A command in the container reads only its own conversation's staged skills there (`SITE_COMMAND_READABLE`, [tool control](tools/tool-control.md)) |
| Scratch folders | The runner's scratch folders, bound read-write at `/run/scratch` in a read-write container only, one folder per conversation holding the running turn's folder (`site/src/server/artefacts/runScratch.ts`). A command reaches only its own conversation's folder there: the launcher gives no rule for the rest of `/run/scratch`, and adds one for `/run/scratch/<id>`, `<id>` being the command's process tag (`SITE_SESSION`). The site makes that folder afresh as each of the conversation's runs starts, so a command an earlier run left going cannot reach a later run's. The harness's own file tools reach only the run's own folder: the gate refuses the rest |
| Commands' home | `/home/agent`, which lives only in the container; agent commands run with it as `HOME` and cannot reach `/home/appuser` |
| Network | A private Docker network of its own, whose only other member is the site ([ADR-0066](../adr/adr-0066-a-site-reaches-its-agents-over-a-private-network-per-boundary.md); `containerNetwork.ts`) |
| Limits | The host service's ceilings for the machine, read from its figures socket (`site/src/server/host/hostFigures.ts`): 8 GB, 2 processors and 4096 processes per container unless set otherwise. `AGENT_CONTAINER_MEMORY`, `AGENT_CONTAINER_PIDS_LIMIT` and `AGENT_CONTAINER_CPUS` may only narrow them, and are the limits themselves where no host service runs the site (`containerLimits.ts`) |
| The machine | Unreachable from the container: the host service's firewall rules shut the machine's own ports, ports other containers publish and the cloud metadata addresses, and a site the host service runs starts no container until they hold ([host-management.md](host-management.md#the-host-service)) |
| Process 1 | `docker run --init`, so killed processes are reaped |
| Hardening | `--cap-drop ALL`, `--security-opt no-new-privileges` and a read-only root, apart from its own writable folders |
| Secrets | No provider API key, no capability, no GitHub token and no secret of a place. A harness gets only short-lived tokens the site can revoke (its platform token and its relay token), and for a Claude subscription, the login in its harness home |

### On a cluster

On Linux a site runs in a K3s cluster of one or more machines
([ADR-0240](../adr/adr-0240-a-site-is-one-or-more-linux-machines-run-as-one-k3s-cluster.md),
[ADR-0241](../adr/adr-0241-isolation-on-kubernetes-uses-its-standard-pieces.md)); on a Mac it runs in Docker
([ADR-0244](../adr/adr-0244-a-mac-runs-agenthix-in-docker-as-a-solo-setup.md)). What a container is for, its key, its
folders, its limits and when it is removed are the same on both, and what sits above the containers does not know
which it is on. The code for pods is `site/src/agents/cluster/`. What differs:

| | In Docker | On a cluster |
|---|---|---|
| A container is | A container started with `docker run` (`containerRunArgs.ts`) | A pod in a Kubernetes namespace of its own (`agentPod.ts`). The namespace outlives the pod, so the next one of that name finds its folders |
| A command in it | `docker exec` | The Kubernetes API's exec over a WebSocket, in the shape of a child process (`podProcess.ts`) |
| Its network | A private network that only the site joins | A network policy (`boundary.ts`): nothing reaches the pod, and it reaches the name server, the site's ports for agents and the internet. The cluster's own addresses, its machines and the cloud metadata addresses are left out |
| Hardening | The flags above | The same, written as Kubernetes settings, and its *restricted* security standard on the namespace, which refuses a pod without them |
| Its folders | Bind mounts | Volumes of its namespace, each for one folder, at the same path on every machine |
| Its machine | The site's | Its project's home machine first, and another with room to spare when home stays full ([storage-and-placement.md](storage-and-placement.md#a-site-of-several-machines)) |
| Room | The containers at once | That, and the memory each sets aside ([capacity](deployment.md#capacity)) |
| What the site may do | It holds Docker's socket, so anything Docker can | What its account in the cluster is given. It can read no secret there |

Kubernetes stores each pod's description, so it holds nothing secret: tokens and commands go in as a command starts.
A container that runs one command, such as a workflow's step, is a pod too, whose namespace goes with it (`oncePod.ts`).

**Without container isolation.** Containers are used only when `AGENT_CONTAINER_ISOLATION=true` (the
example environment files set it). Without it, a Claude run is a child process of the site, with the API
key in its environment and no model relay, and an OpenCode run fails. It exists for development; the compose
project the host service writes for a site sets it (`host/src/compose/projects.ts`).

---

## Order and concurrency

**Only a conversation's turns are ordered**
([ADR-0075](../adr/adr-0075-work-in-a-boundary-runs-in-parallel-only-a-conversation-is-ordered.md)).
A harness's session has one writer, so a conversation's turns queue behind each other; every other pair of
runs, including two people in one project or one person's two conversations in one container, runs at
once. `runQueueKey.ts` is the whole rule, and the queue is `KeyedAsyncQueue` (`runQueue.ts`).

The machine is protected, not ordered: at most the host service's *containers at once* runs (5 by default, see
[capacity](deployment.md#capacity); `AGENT_MAX_CONCURRENT_RUNS` may narrow it) hold a slot
at once (`GlobalSlots`, `AgentEngine.ts`), and each container has its limits. The platform takes no locks on
shared storage; conflicting edits are possible and accepted, and people and agents see what else is running
in a boundary instead (`list_active_runs`).

hq adds one rule of its own for tasks: one task per agent per project runs at a time, and the next starts
when it ends (`hq/src/agents/TaskRunner.ts`). Who starts those tasks is a person, an agent's tool or hq's scheduler, not the site
(`hq/src/automation/`). The three limits, in the order a run meets them:

| Limit | Where | What it holds back |
|---|---|---|
| One running task per agent per project | hq, `TaskRunner` | A task, before it is dispatched; it stays queued and says its agent is busy |
| One turn at a time per conversation | site, `runQueueKey.ts` | A run behind the conversation's earlier turn |
| At most `AGENT_MAX_CONCURRENT_RUNS` runs at once | site, `GlobalSlots` | Any run, after its conversation's queue |
| Room on the machine, on a cluster | site, `cluster/startPod.ts` | A run whose container is to start: no machine has the memory, processor or places it asks for. It starts once there is room, and stopping the run ends the wait. While one waits, containers idle for a minute are removed |

A run that finds the site at its limit sends hq a one-way `run.waiting` event (`waiting: true`), and sends
`waiting: false` when a slot frees. hq shows the task as running and says it is waiting for a slot; it could not
otherwise tell, because the wait happens before the run's `RUNNING` status. 
Chats are not limited by the first; tasks and chats share the other two.

### Limits and slots

Every run is also stopped by **run limits**, which hq decides and the site enforces, so they hold when hq
restarts. The dispatch carries them as `runLimits` (`core/src/protocol/runLimits.ts`):

| Limit | Applies to | Default |
|---|---|---|
| Time limit, `timeLimitMinutes` | Every run. It counts from when the run starts working, not while it waits for a slot | 60 minutes |
| Turn limit, `turnLimit` | Only a run no person started: the dispatch's `startedBy` is `schedule` or `agent`, not `person` (a routine's scheduled run is `schedule`) | 100 turns |

The org sets the values and a project, or a person for their own space, may only make them stricter; hq sends the
stricter of the two (`effectiveRunLimits`). A turn is one round trip with the model: the Claude runtime counts
each distinct model response, OpenCode each step it finishes (`runLimitWatch.ts`). A run stopped by a limit ends
with an error that begins "Run limit reached" and names the limit, and hq blocks the task with that reason
instead of retrying it.

---

## What a run receives

All of it arrives in the dispatch, built by hq (`buildContext`, `hq/src/agents/runContext.ts`); the site
adds what only it can know.

| Item | From | Notes |
|---|---|---|
| Agent configuration and packages | hq | Its instructions and settings, as packages delivered by digest (its skills are delivered beside them, as the Skills row says) ([ADR-0072](../adr/adr-0072-an-agent-is-defined-once-in-hq-and-overridden-per-boundary.md)) |
| System prompt | built on the site | `AgentPromptBuilder` (`site/src/agents/AgentPromptBuilder.ts`), from the packages, the boundary's overrides, the mounted folders, the person's agenda and a memory section that says how to recall. See [the prompt builder concept](../concepts/agents/prompt_builder.md) |
| Skills | staged on the site per turn | The ones hq names for the run (built in, installed, a place's switched on, the person's own), each re-checked against its digest or fingerprint, under namespaced names ([ADR-0084](../adr/adr-0084-an-agents-skills-are-staged-by-agenthix-per-turn.md); [skills and the asset layer](skills-and-assets.md)) |
| What it may do | the signed capability | Tool permissions, already narrowed by the boundary's override and the workspace's guardrail |
| The run's provider | hq, per run | A provider descriptor for the provider of the model hq's resolver chose: the organisation's key for it, or in a person's own place their own Claude subscription ([model-resolution.md](model-resolution.md), [identity-and-trust.md](identity-and-trust.md#model-credentials)). Kept on the site for the run; see the model relay below |
| The person's timezone | hq | The IANA zone of the person the run is on behalf of (`context.person.timezone`). The site adds the current local time in it to the prompt, so an agent reads "tomorrow at 9" on the person's clock. Absent when the person has set none |
| Memory | hq | What memory found for the run: hq searches with the run's brief, for the person, agent and place the run is for, and sends the items found (`memory`); the site writes them into the run's staging as a read-only file at every run start; the rest is asked of hq with `recall`. A run nobody commissioned, or in a project's shared home, is sent none ([memory](../concepts/memory/memory.md)). Sent only while conversations are on |
| Platform tools | the site's `/mcp` | Reached with an opaque token; see [mcp/tools.md](mcp/tools.md) |
| Git and secrets | approved workflows | The agent commits locally and shares by running the `push` workflow; anything needing a secret is a workflow too, run by the executor in containers of its own ([workflows.md](workflows.md)) |

---

## Harness, sandbox and model relay

Each has its own document; this is what each one is for.

- **The harness** ([sites/agent-runtimes.md](sites/agent-runtimes.md)). Two runtimes implement one
  interface, `AgentRuntime` (`site/src/agents/runtime/types.ts`): `ClaudeSDKRuntime` keeps one `claude`
  process per conversation, started with `docker exec`; `OpenCodeRuntime` keeps one `opencode serve` per
  container, shared by its conversations. A conversation keeps the runtime it started with
  ([ADR-0078](../adr/adr-0078-a-conversation-keeps-the-runtime-it-started-with.md)). Both stay running
  between a conversation's turns and are released when it goes idle
  (`AGENT_SESSION_IDLE_MINUTES`, 30 by default) or ends, taking every process the conversation started
  with them ([ADR-0083](../adr/adr-0083-a-process-belongs-to-the-conversation-that-started-it.md)).
- **The gate and the sandbox** ([tools/tool-control.md](tools/tool-control.md)). Every tool call, on
  either harness, is decided by one function on the site, `decideToolCall` (`toolGate.ts`), against the
  agent's permissions. Every command the agent runs goes through `agenthix-contain`, a launcher in the
  image that strips the harness's secrets and sandboxes the command with Landlock, a Linux feature by
  which a process restricts itself and everything it starts. Agenthix needs version 6 of Landlock's kernel
  interface, which first shipped in Linux 6.12, because that version also confines signals; on an older
  kernel no harness starts.
- **The model relay** ([sites/model-relay.md](sites/model-relay.md)). Provider API keys never enter a
  container. A harness sends its model requests to the site's relay, `/api/v1/model-relay/<provider>`, with
  a relay token valid only from its container and only during its turn, and the site adds the real key.
  A Claude subscription is the exception: Anthropic's terms keep its login with the client, so it is
  written into the runner's harness home.

- **Workflow runs** ([workflows.md](workflows.md)). A workflow is not a run of an agent: the site's executor
  starts a fresh container from the executor image for each step of an approved version, with only that step's
  secrets, on a snapshot of the workspace, and removes it before the next step. Those containers share no network
  or process space with the agent's, and neither has the Docker socket.

---

## Conversations that cannot continue

A conversation is **closed** when it can never take another turn: its harness's own session state is gone
([ADR-0076](../adr/adr-0076-a-conversation-whose-harness-state-is-gone-is-closed.md)), its person left
the project or the organisation, or its project was deleted (`SessionClosedReason`). Before resuming a
conversation the site asks the harness whether it still holds it (`sessionExistenceCheck.ts`); if not, the
conversation is closed and the person is told, rather than silently starting a fresh one under the same
id. The history stays readable.

---

## Key files

| File | Role |
|---|---|
| `site/src/server/runtime/dispatchHandler.ts`, `chatExecution.ts`, `taskExecution.ts` | Receiving a dispatch, creating the run |
| `site/src/agents/runtime/AgentEngine.ts`, `runQueue.ts`, `runQueueKey.ts` | Queueing, slots, the run's lifecycle |
| `site/src/agents/runtime/runLimitWatch.ts` | The time and turn limits |
| `site/src/agents/runtime/runLaunch.ts` | Everything a run needs before its turn |
| `site/src/agents/runtime/AgentContainerManager.ts`, `containerLifecycle.ts`, `containerRunArgs.ts`, `containerNetwork.ts`, `containerLimits.ts` | Containers |
| `site/src/agents/runtime/harnessHomes.ts` | Harness homes |
| `site/src/agents/runtime/runCompletion.ts`, `runFailure.ts`, `runCleanup.ts` | Ending a run |
| `site/src/server/runtime/bootSweep.ts` | Runs orphaned by a restart |
| `site/docker/agent.Dockerfile` | The agent image |
| `site/src/executor/`, `site/docker/executor.Dockerfile` | Workflow runs and the executor image ([workflows.md](workflows.md)) |

## What must not break

- **A container mounts one boundary, and its runner comes from the signed capability.**
- **No provider key, capability, GitHub token or place secret in a container.** The container holds only
  opaque tokens the site can revoke.
- **No harness starts where commands cannot be contained**: without Landlock version 6, no run.
- **Only a conversation is ordered.** Adding a lock between runs in a boundary undoes ADR-0075.
- **A run's scratch folder is reached by that run alone**: by its commands through the launcher's rule for its
  conversation's folder, made afresh each run, and by its harness's file tools through the gate. The conversation
  ordering above is what makes the first per run.
- **A resumed conversation that its harness has lost is closed, never restarted silently.**

## Decisions behind this

[ADR-0066](../adr/adr-0066-a-site-reaches-its-agents-over-a-private-network-per-boundary.md) ·
[ADR-0073](../adr/adr-0073-claude-keeps-its-own-runtime-opencode-replaces-nativeruntime.md) ·
[ADR-0074](../adr/adr-0074-a-container-is-keyed-on-its-boundary-and-its-runner.md) ·
[ADR-0075](../adr/adr-0075-work-in-a-boundary-runs-in-parallel-only-a-conversation-is-ordered.md) ·
[ADR-0076](../adr/adr-0076-a-conversation-whose-harness-state-is-gone-is-closed.md) ·
[ADR-0078](../adr/adr-0078-a-conversation-keeps-the-runtime-it-started-with.md) ·
[ADR-0081](../adr/adr-0081-a-harness-runs-the-way-its-vendor-intends.md) ·
[ADR-0083](../adr/adr-0083-a-process-belongs-to-the-conversation-that-started-it.md) ·
[ADR-0084](../adr/adr-0084-an-agents-skills-are-staged-by-agenthix-per-turn.md) ·
[ADR-0085](../adr/adr-0085-agenthix-owns-a-harness-file-tools-where-it-can-be-a-confused-deputy.md) ·
[ADR-0173](../adr/adr-0173-nothing-outside-a-container-acts-on-a-path-a-container-can-change.md)
