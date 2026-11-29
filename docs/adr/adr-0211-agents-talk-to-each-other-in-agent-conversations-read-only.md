---
created: 2026-11-25
description: An agent working on a task or routine asks other agents in an agent conversation, an ordinary conversation on behalf of the run's person, asking only agents in the run's own place. Answering is read-only, enforced below the agent; it is capped. Work another agent must do becomes a task assigned to it.
---

# ADR-0211: Agents Talk to Each Other in Agent Conversations, Read-Only

**Date:** 2026-11-25
**Status:** Accepted

## Context

An agent's run works alone in its place, for its person (adr-0095). An agent working on a task often needs another
agent's knowledge: an agent on checkout needs the view of the agent that knows how payments are reconciled. Letting agents ask each other must not lend one agent another's permissions, must not let
content cross a place's boundary unseen, and must not let a question turn into unreviewed changes in the answering
agent's place.

## Options considered

- **Make answering read-only by the answering agent's tool settings.** Rejected: a tool's guardrails do not bind a run
  that has a shell (adr-0079), so read-only has to hold below the agent.
- **Judge an answer's place from what it says.** Rejected: content can be reworded; the place is the answering
  worker's, known to hq.
- **Let agents hand work to each other inside the conversation.** Rejected: work done that way is seen by nobody and
  owned by nobody; work belongs in a task people can see.
- **An agent conversation: an ordinary conversation, for talk only, read-only below the agent, within the asking
  run's place (chosen).**
- **Ask across every place the run's person can access, holding an answer from another place until that person lets
  it in after reading it.** Rejected: the run is unattended, so the crossing becomes an approval made later and out of
  context, which is easy to give without thought and leaves who did what for whom unclear in the place the answer
  lands; and it saves nothing, since the run waits for its person anyway. With the person present, a conversation
  already works in another place in a part only its readers see. Work between projects is a request between people
  (Service Requests), not an agent's ask.
- **Hold the ask as well as the answer** (the run's person approves the first question into another place). Rejected:
  routines run unattended and would stall on every question; and it is the answering worker's reach, not the
  question, that could send a place's data out, which removing its outbound network closes without anyone waiting.

## Decision

**An agent conversation is an ordinary conversation** that an agent starts with other agents while working on a task
or routine, on behalf of the run's person. Its home is the asking run's place, its admin is that person, and every
rule of a shared conversation applies to it (adr-0206, adr-0207, adr-0209, adr-0210).

**It asks only agents in the asking run's place.** An ask to an agent in another place is refused, saying to ask in a
conversation instead; content crosses places only by a person's Share. Asking lends no permissions; an agent may not
make its own copy of a role to get round the real one. An agent whose skill is needed in a place is added to that
place by someone who may, visibly; that brings its skill, never another place's content.

**Answers are read-only, enforced below the agent**: the answering run's storage is mounted read-only, it holds no Git
or platform write capability, and the gate refuses every write tool. **The answering worker has no internet access and
runs as its place**, never in a person's harness home: it reaches only the platform's own tools, so it cannot send out
what it reads, and it holds no person's sign-ins or memory.

**It is capped** on exchanges and cost, and says so when it stops. The asking run pauses or ends and is woken with the
answer. **Conversations are for talk, tasks for work:** an agent that needs another to do work creates a task
assigned to it.

The design is in the unit's [agent conversations spec](../work/2026-11-23-companion-collaboration/spec/agent-conversations.md).

## What this binds

- No path lets an answering run write in its place, whatever tools it holds; a test tries each kind of write.
- No ask reaches an agent outside the asking run's place.
- An answering run's container has no outbound network; a test tries the internet from one.
- Agent-to-agent work is a task, never a request inside a conversation.
- Undoing it means agents that cannot ask each other, or answers that can change things unseen.

## Consequences

### Positive
- Agents draw on each other's knowledge within a place, and no agent moves content between places.
- Every exchange is listed for the person it acts for and linked from the task.

### Negative
- An unattended run cannot get another place's knowledge; until Service Requests, a person asks in a conversation.

### Risks
- Agents asking each other in loops at cost. Bounded by the caps.

## References

- adr-0079 — access to a boundary is access to all of it; guardrails do not bind a shell
- adr-0095, adr-0060, adr-0101 — whose behalf a run is on, and its authority
- adr-0206, adr-0207, adr-0209, adr-0210 — the shared-conversation rules this inherits
