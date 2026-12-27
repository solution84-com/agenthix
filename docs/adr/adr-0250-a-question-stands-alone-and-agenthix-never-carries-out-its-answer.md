---
created: 2026-12-26
description: An agent asks one person a question, about a project and perhaps a task. The answer is kept for whoever asked, and Agenthix never carries out what it says. Work that has a page of its own is linked to, not built into the question.
---

# ADR-0250: A Question Stands Alone, and Agenthix Never Carries Out Its Answer

**Date:** 2026-12-26
**Status:** Accepted

## Context

An agent often needs one thing from a person: a decision, a fact, an okay. It used to say so in its own chat, where nobody
else saw it and it was lost with the session. A question is now a record of its own: asked of one person, about a project
and perhaps a task, answered where it is seen.

The first design also let a question hold a draft of the project's next sprint, with a button that agreed it. That made a
second place to plan a sprint, beside the Plan Sprint page, and neither showed the other. Agreeing the draft replaced what
someone had planned by hand on the page, without saying so.

## Options considered

**A kind of question for each thing that can be agreed**, a sprint first. Rejected: each kind copies a page that exists, and
the two disagree. People would then expect every question to do something, and no longer know what an answer sets off.

**A question whose options name an action for Agenthix to take.** Rejected for the same reason, and because an agent would be
writing what a person's press does.

**A question that only collects an answer, and links to the page where the work is done.** Chosen.

## Decision

**A question stores an answer for whoever asked. Agenthix never carries out what the answer says. It only lets the agent that
asked carry on.**

- No question belongs to a feature. It has no field, button or wording for sprints, milestones, releases or anything else.
- **Work that has a page is done on that page.** The question says what to look at and links to it. What it says is drawn as
  a comment is, so a link in it can be pressed.
- An agent Agenthix runs, which asked during a run of a task, is started again once every question that holds the task up is
  answered, dismissed or sent back. That is the asker getting its reply: nothing reads what the answer says but the agent.
- An open question that holds up work shows on its task as what it waits for. It is shown, and changes nothing else.

## What this binds

- **A new field on a question must make sense for any question.** One that only a single feature would fill belongs to that feature.
- **No code outside `hq/src/questions/` decides anything by an answer's content.**
- Undoing it means deciding, for each kind of answer, what it sets off, who may set it off, and how it is taken back.

## Consequences

### Positive
- An answer is safe to give: it changes nothing by itself.
- Each kind of work keeps one place where it is planned and changed.

### Negative
- Agreeing to something and doing it are two steps: the person does it on its page, or the agent does it with its own tools
  after reading the answer.

### Risks
- An agent may act on an answer that is out of date. The answer comes with the reminder to check that things are still as they
  were when it was asked.

## References

- adr-0231 — a project's roles open its tasks or its work: a question is work
- adr-0234 — a run never comments; a person shares its result
