# Dispatch: how work reaches a site

Part of [The Control Channel](control-channel.md).

hq executes nothing on a site. A chat message, a worker's brief or a task run becomes a `run.dispatch` request
to the site that holds the run's storage ([storage-and-placement.md](storage-and-placement.md) says how
that site is chosen).

```mermaid
sequenceDiagram
    actor U as Person
    participant HQ as hq
    participant S as Execution Site
    participant B as Browser (Socket.io room)
    U->>HQ: sends a chat message
    HQ->>HQ: build run context, sign run capability
    HQ->>S: channel.request run.dispatch
    S->>S: create session and run rows, start the engine
    S-->>HQ: channel.response with runId and sessionId
    loop while the run works
        S-)HQ: site.event run.stream (text, tool calls)
        HQ-)B: re-emitted into the session room
    end
    S-)HQ: site.event run.status COMPLETED
    HQ-)B: agentRunStatus
```

- **hq side**: `dispatchChatRun` and `dispatchTaskRun` in
  `hq/src/agents/dispatchService.ts`. Each builds the run's context (`hq/src/agents/runContext.ts`), signs
  a run capability (see [identity-and-trust.md](identity-and-trust.md)), and calls
  `siteRuntimeStore.dispatchRun` (`hq/src/sessions/siteRuntimeStore.ts`). Agent packages the site lacks are
  sent first, over the content transport (`hq/src/packages/packageDelivery.ts`).
- **What crosses** (`RunDispatchPayload`, `core/src/protocol/runtimeData.ts`): the kind of run, the signed
  capability, a seed for the site's session row, the input text and model, and a context holding the
  agent's configuration, the chat or task details, the run's providers (`modelAccess`, below), the memory found for the run
  (`memory`, only while conversations are on), the package digests, the skills the run is to have (`installedSkills`, `fileSkills`, `personSkills`, and the skill the person picked; [skills-and-assets.md](skills-and-assets.md#delivery-to-a-run)) and the person's timezone. The site stores none of the secrets: the run row keeps
  only the kind. Two fields say how the run is to be held:
  - `startedBy` is what started it: `person`, `schedule` (a task's Run at… time, or a routine's scheduled firing) or
    `agent` (an agent called `run_task`). It is required, and the capability carries it too, signed, so hq can
    read it inside a tool call. Anything that is not `person` is treated as nobody watching.
  - `runLimits` is the time limit, and for a run not started by a person the turn limit, which the site
    enforces ([container-runtime.md](container-runtime.md#limits-and-slots)).
- **The run's providers** (`modelAccess`, `RunModelAccess`, `core/src/protocol/runProvider.ts`): hq's resolver chose the
  run's model via a provider ([model-resolution.md](model-resolution.md)), and the dispatch carries a **provider
  descriptor** for it and for any other provider a helper of the run may be sent to, each once, with the billing profile
  the run's calls are costed to. A descriptor is one of `api_key` (the provider's id, vendor and key, held for this run
  only, and the address for a custom endpoint), `subscription` (a person's own Claude login, with a grant id, only for a
  run that runs as its owner in their own place) or `cloud` (the vendor API Agenthix Cloud's gateway is spoken to in, and
  its address, with no secret). The site keeps no provider table and learns of a provider only here.
- **Site side**: `handleRunDispatch` in `site/src/server/runtime/dispatchHandler.ts` validates the
  parameters, creates or reuses the session row, creates the run row and starts the engine without waiting
  for it ([container-runtime.md](container-runtime.md) follows the run from there).
- **The answer is acceptance, never completion.** The response says the run was created. How it ends
  arrives later as `run.status` events, however long the run takes.
- **Back in hq**: `siteEventHandler.ts` checks the session belongs to the sending site, then re-emits
  stream frames into the browser's Socket.io room (`session:<id>` or `task:<id>`). For a status frame it
  emits `agentRunStatus` itself, applies the allowed session fields, and hands the status to listeners such
  as the task state machine (`hq/src/agents/taskStatusListener.ts`).
- **Waiting for a slot.** A site at its limit on runs at once sends a one-way `run.waiting` event
  (`RUN_WAITING_EVENT`) when a run starts to wait for a slot and again when it gets one, so hq can say why a
  task has not started.
- **Other run controls** on the same path: `run.cancel`, `run.approve`, `run.reject` (`RUNTIME_METHODS`).
  `run.reject` with `replaced: true` marks a request nobody answered `SUPERSEDED`. There is no `run.resume`: an
  approval starts the next run
  ([tool-manifest.md](tools/tool-manifest.md#lifecycle)).

- **A site's health.** While its channel is open, a site sends a one-way `site.health` event
  (`core/src/protocol/siteHealth.ts`) at once and then every minute: runs now and the most it takes at once,
  disk free and total under `SITE_ROOT`, whether what runs its containers answers (Docker, or its cluster), and whether the agent image is present, with
  the version the site was given (`APP_VERSION`) when it is (`site/src/server/hq/siteHealthReport.ts`). hq checks it field by field
  and keeps the latest on `ExecutionSite.health` and `healthReportedAt` (`hq/src/sites/siteHealth.ts`). An
  admin's **Check again** asks for a report at once with `site.healthNow` instead of waiting for the next one.

**When the site is down.** A chat or a read fails at once with an explicit error naming the site, such as
"Execution Site "Home server" is unreachable". The error is `SiteUnreachableError`
(`hq/src/storage/workspaceStore.ts`), which carries the site's label, its id, the reason (offline, revoked
or a protocol version mismatch) and its version, and becomes HTTP 503 in `hq/src/storage/httpErrors.ts`.
When hq last heard from a site is `ExecutionSite.lastSeenAt`. A
task does not fail: `TaskRunner` puts it back in the queue with the reason "site unreachable
— held for reconnect", and the reconnect steps ([control-channel.md](control-channel.md#the-connection)) start it again. Stream frames sent while the channel
is down are lost; the transcript on the site is the durable record.
