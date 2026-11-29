---
name: Collaboration — which model answers (part of the unit's spec)
description: The model picker in a conversation with any number of agents and people — Automatic, or each person's own pick — and the one case a person's own model plan may serve, a conversation they alone are in.
created: 2026-11-25
author: leang
---

# Collaboration: which model answers

**Status:** Approved by the owner on 25 Nov 2026. Part of [the unit's spec](../spec.md), and part of section 7 of
[Collaboration](collaboration.md), which points here. Its *Today*, *What it changes*, *Security rules* and *Decisions*
cover this file too. Section numbers below are those of [Collaboration](collaboration.md).

## The model picker

The model picker stays in the message box of every conversation with an agent in it, whatever
the number of agents or people, with a new first entry:

- **Automatic**, the default: each agent answers on its own model, the agent's choice and then the organisation's
  default (ADR-0139). It follows the agent's current setting, so an admin's change applies from the next answer.
- **A model a person picks** answers that person's messages, from every agent that answers them, where the lists allow
  it. An agent whose lists do not allow it answers on its own model instead; the pick is never refused for that.
- **The pick is each person's own.** It stays until they change it (or its provider stops working, with the offer as
  today), is shown only to them, and never changes the answers to another member's messages. Switching writes the quiet
  line only they see. Work their message starts (handed-off work, a task the lead creates) takes their pick, as it takes
  the conversation's model today.
- **Every answer shows the model that wrote it**, so a fallback or a changed default is visible.
- A conversation of people only has no picker; the lead's light model and voice's models are not chosen here; a task's
  conversation keeps no picker, as today.

One control for one agent or many: with a pick per agent the message box would need a setting for each, and switching
modes when a second agent joins would change answers without anyone choosing it.

## A person's own plan serves only a conversation they alone are in

A person's own model plan (their own Claude subscription, [providers](../../../concepts/providers/providers.md)) is for
private work. It serves a call only **in a conversation where its owner is the only person** (agents aside), homed in
their own space (adr-0218):

- **Talk and work there**: the conversation's turns, and its workers in the person's own space.
- **Not once anyone else is in the conversation.** Its talk and its work then run on the organisation's providers:
  still billed to the home and attributed to the person each turn answers (section 3). A quiet line says so once, to
  everyone in it (*"Kernel now answers on the organisation's models, since Mia can read this"*), and every answer's
  model label shows its provider. That includes a private answer ("Only you") in a shared conversation: its call still
  carries what other members wrote, and that does not go through one person's own account.
- **Not a turn replying in a comment's thread others see**, even in a conversation of one person.
- Never in a project, as today.

The resolver already checks the place of every call (ADR-0139); this adds what the call is given: other people's words
never travel on a personal plan, whoever reads the answer.
