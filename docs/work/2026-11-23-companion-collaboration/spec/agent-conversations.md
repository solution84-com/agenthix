---
name: Agent conversations — spec (part of the unit's spec)
description: Agents asking each other for input during a task or a routine, on behalf of the person behind the run, within the run's own place — read-only answers, capped, and listed for the person they act for.
created: 2026-11-24
author: leang
---

# Agent conversations

**Status:** Approved by the owner on 25 Nov 2026; asks limited to the run's own place by the owner on 29 Nov 2026. Part of [the unit's spec](../spec.md), built on
[Collaboration](collaboration.md), whose rules all hold here.

## Purpose and outcome

An agent working on a task often needs another agent's knowledge: Kernel, working on checkout, needs Architect's view
of how payments are reconciled, and both work in Storefront. Today agents never talk to each other. An agent conversation lets one agent ask others
while it works, without lending anyone's permissions and without any content leaving its place.

Done when:

- An agent working on a task asks another agent in an agent conversation, and the asking run is woken with the answer.
- An ask to an agent in another place is refused, with the reason.
- The answering agent changes nothing, even with a shell, and reaches nothing outside the platform: it has no
  internet access.
- The conversation stops at its cap and says so.
- The person it acts for finds it under *My agent conversations*.

## Today

Agents never talk to each other: an agent's run works alone in its place, for its person (ADR-0095), and a
conversation has one agent for its life (`Conversation.agentId`).

## Design

An **agent conversation** is an ordinary conversation an agent starts with other agents while it works on a task or a
routine, on behalf of the person behind its run. Its home is the place the asking run is in, so every rule of
[Collaboration](collaboration.md) applies to it.

- **Who is in it.** The run's person alone, as its admin; nobody can be added. Others in the place see the task's ask
  cards, never the conversation.
- **Where it is listed.** In the project's Conversations tab under *My agent conversations*, for the person it is on
  behalf of; never under Runs, since it spans many runs. A run waiting on an answer links to its agent conversation.
  Others in the place see the ask cards on the task.
- **Only messages.** Each links to the run that wrote it (*run ›*); the run's tool calls stay on the site, as for every
  run, and load only when opened.
- **Within the run's own place.** Kernel's run on QR-14 works in Storefront, so Kernel may ask agents in Storefront
  only. An ask to an agent in another place is refused, saying *Ask in a conversation, where you can see what it
  reads*; in a conversation the person is present, and work in another place stays in a part only its readers see.
  An agent whose skill is needed is added to the place by someone who may (Collaboration, *An agent not in the
  project*); that brings its skill, never another place's content. Work between projects is a request between
  people (Service Requests, later).
- **Answers are read-only, enforced below the agent.** The answering agent may read anything in its place to answer and
  changes nothing. Because a tool's guardrails do not bind a run that has a shell (ADR-0079), the answering worker runs
  with `container/` mounted read-only ([Storage](storage.md) section 8), holds no Git or platform write capability, and
  the gate refuses every write tool. Work that needs its rights becomes a task assigned to it, which people see.
- **The answering worker runs as the place, with no internet access.** It runs as its place (never in a person's
  harness home, so it holds no personal sign-in and no memory) and its container has no outbound network: it reaches
  only the platform's own tools. A run that was misled by planted text can therefore ask, but the worker that
  answers cannot send what it reads anywhere, and what it reads is its own place's, which the asking run may read
  anyway. The ask needs no approval, so routines that run unattended keep working.
  Asking never lends one agent another's permissions; an agent may not create its own copy of a role to get round the
  real one.
- **Each answer names the agent that gave it** and links to the run that wrote it.
- **One standing worker** per conversation × place × agent, reused for follow-ups.
- **Capped** on exchanges (20 by default, a default the architecture may tune) and on cost; at the cap it stops and
  says so on the task.
- **The asker does not sit waiting:** its run pauses or ends, and is woken with the answer; the task shows both and
  links to the agent conversation.
- **Its person steps in** by mentioning an agent.
- **Conversations for talk, tasks for work.** An agent that needs another to own a piece of work creates a task assigned
  to it. Inside an ordinary conversation, agents hand over through the lead.

```mermaid
sequenceDiagram
    participant K as 1 · Kernel's run (QR-14, for Mia, Storefront)
    participant HQ as 2 · hq
    participant A as 3 · Architect's worker (Storefront, read-only)
    K->>HQ: ask Architect (agent conversation)
    HQ->>HQ: Architect in Storefront? admit: read-only, no internet, as the place
    HQ-->>K: run pauses
    A->>HQ: answer
    HQ->>K: run woken with the answer
```

## Screens

The high-fidelity screens are being drawn separately; each below is named as there. *My agent conversations* is a
filter of the Conversations tab ([Collaboration](collaboration.md), *Screens*).

- **Inside an agent conversation**: Messages with *run ›* links; "Kernel's run on QR-14 resumed with this answer";
  *Mention an agent to step in…*. *States:* Stopped at the limit; site offline: run links say they can't load.
- **An ask refused**: On the task: "Kernel can only ask agents in Storefront", with the agent and the place named.

## What it changes

| Module | Change |
|---|---|
| **hq** | Agent conversations: start, cap, wake, an ask to another place refused; *My agent conversations* |
| **site** | Read-only answering runs enforced in the container (`container/` mounted read-only, no write capability, no outbound network, run as the place) |
| **core** | Protocol types for agent conversations; the capability names, for an answering run, that it is read-only |

**Records and migrations** (each keeps the data): the agent-conversation fields (asking run, cap, state) are added;
existing conversations get none. Membership is derived ([Collaboration](collaboration.md) section 12).

**Versioned interfaces** ([versioning](../../../architecture/versioning.md)): the site protocol moves for read-only
answering runs; the client protocol moves for the listing.

**No flag.** As [the unit's Rollout](../spec.md#rollout) says, agent conversations and their records ship with 0.2,
not behind a flag.

## Security rules

Each is testable.

1. **Answers are read-only.** An answering run in an agent conversation changes nothing in its place, even with a
    shell: its `container/` is mounted read-only, it holds no Git or platform write capability, and the gate refuses
    its write tools. A test that tries each kind of write fails.
2. **Agents never move content between places.** An agent asks only agents in its run's place; an ask to another
    place is refused, whoever the run's person is. A test asks across places and is refused.
3. **Agent conversations stay inside the place.** Caps stop them.
4. **Same rules as any conversation.** Every security rule of [Collaboration](collaboration.md) holds in an agent
   conversation: read-time filtering, routing by hq, one part per turn, tools scoped to their channel, no personal
   memory where others read.
5. **An answering worker reaches nothing outside the platform.** Its container has no outbound network and it runs as
    the place, with no person's harness home, sign-ins or memory. A test tries the internet, a private address and a
    name lookup from an answering run; each fails.

## Decisions

Relies on ADR-0060, ADR-0079, ADR-0095 and ADR-0101, as [Collaboration](collaboration.md) does.

New decision record, from [the unit's list](../spec.md#decisions): 13, *Agents talk to each other in agent
conversations, read-only*.

## Not in this unit

- Asks between places, by any agent: Service Requests, a later feature, carry work between projects.
- Agents handing work to each other inside a conversation other than through the lead, or through a task.
