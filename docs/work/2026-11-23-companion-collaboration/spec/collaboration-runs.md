---
name: Collaboration — someone else's run (part of the unit's spec)
description: Acting on a teammate's task run — stop, steer, approve and deny — each act recorded under the person who did it; a conversation's worker is never someone else's to act on.
created: 2026-11-25
author: leang
---

# Collaboration: someone else's run

**Status:** Approved by the owner on 25 Nov 2026. Part of [the unit's spec](../spec.md), and section 11 of
[Collaboration](collaboration.md), which points here. Its *Today*, *What it changes*, *Security rules* and *Decisions*
cover this file too.

## Design

**Someone else's run means a task's run only**: task runs run as the project and hold no personal sign-in or memory.
A conversation's worker is never someone else's to act on (below).

- **Stop, steer, approve and deny** are open to any member who may start runs in the project (ADR-0095).
- **A steer** is a message into the task's conversation while a run is going; it joins that run, which stays on behalf
  of its starter ("started by Mia") and checked against them (ADR-0101). With no run going, a message starts a new run
  on its sender's behalf, as today (ADR-0095).
- **An approval request** still notifies the run's person; whoever answers must pass the same checks as the asker and
  is recorded as the approver.
- **Every steer, approval, denial and stop is recorded** under the person who did it, shown in the task's conversation
  ("Sam steered at 10:42", "Sam approved installing stripe-mock").
- A conversation's worker runs as its person and is never steered by anyone else; it is stopped from the conversation's
  work bar by members who can read its channel.
- Being present lends nothing: no one gains authority by being in a conversation.
- **Viewers** (a project role that only reads, ADR-0102) are unchanged: in a shared conversation they read what their
  access allows and do not post, steer, approve or stop.
