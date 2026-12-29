---
title: Follow what agents are doing
description: See every run, answer an agent that is waiting for you, and stop one that shouldn't continue.
sidebar:
  order: 3
---

A **run** is one stretch of an agent working: a message in a conversation, a task starting, a routine firing. Most runs need nothing from you. This page is for seeing them, and for the few that stop and wait for a person.

## Where to look

- **Home** lists what waits for you under **Questions**, and what stopped under **Issues**. A project's **Overview** has the same two for everyone in it.
- The [Workroom](workroom.md) shows a project's agents at work and what needs you; **Workrooms** shows every project's.
- **Questions**, on the right rail (on a phone, in the menu), opens what agents ask you over the page you are on. The first is ready to
  answer, and the next opens once you have answered it. An answer stays there until you close the panel, with **Undo** as long as its agent hasn't read it. What you write and don't send is kept. A request for an okay before an agent uses a tool isn't there: it is on Home, under the bell and in **Runs**.
- The **Notifications** bell and the **Runs** button sit together on the right rail (on a phone, in the menu).
  **Notifications** lists what waits on you under **Needs you**, and what has passed under **Earlier**. An item stays under
  **Needs you** until it is handled, which happens by itself when its run moves on or anyone answers it. **You're all caught
  up** means there is nothing.
- **Runs** is the history of every run, with its steps, model, time and cost: see [The Workroom and Runs](workroom.md#the-runs-panel-and-runs).
- A task's **Runs** tab lists every run of the task, one line each; select one to see its steps.

## Answer an approval

An agent can only use the tools and commands it has been allowed. When it wants to do something its permissions leave to a person, it asks: by default when it has done everything else, or at once if its approval is set to **Immediate**. The task shows **Wants approval**, and the request appears on the task, in the Workroom's **Needs you** bars, and in the **Notifications** of the person the task is done on behalf of. How much an agent may do before it asks is set in [Permissions and approvals](../agents/permissions.md).

A request is the same card wherever you answer it, on the task, in its session and in a conversation: it says in plain words what the agent asks to do, such as *Writer asks to fetch a web page and run one command*, with each tool and each whole command it wants, and why in the agent's own words.

- **Approve** lets the work go on with the access it asked for, for this run only.
- **Deny** refuses it. On the task, in its session and in a conversation you can give a reason, which the agent reads.

Once it is answered the buttons go and the card says the outcome in place, such as *You approved it · 06:31 PM*. A request you denied on the task leaves *Request denied — run again to retry*. In a conversation the card is where the request was asked, with a line above the message box until it is answered, as in [Your first conversation](../getting-started/first-conversation.md#when-an-agent-asks-to-do-something). On a task, and in a task's conversation, anyone who works in the project, as a member or administrator, can answer; a Viewer and a Planner don't see the request. In a conversation, only the person whose work it is can answer; others may stop that work in a part they read, but never answer for them.

## Steer a run

**Steer** is beside **Stop** on a task's page while a run is going, for anyone who may stop it, a member or administrator of the
project, including when someone else started the run. It opens a box, **Tell Kernel what to change**; **Send to Kernel** puts
the message into the run, and Kernel reads it before its next step. The run stays the starter's, with their access, whoever
steers it; the caption says so, and your steer is recorded under your name. Afterwards the box closes and the page shows *You
steered at 10:42: "…"*, and the task's conversation has the line *Sam steered*. Steer is offered only for an agent that runs on the
Claude harness. For one that runs on another it is not shown, and the message is refused with *This agent can't take a message while it works. Stop the run, then send your message.*
It is also refused when no run is going, or the run is still starting. A conversation's own work is never steered by someone else.

Every steer, approval, denial and stop on a task is written in its conversation under the person who did it: *Sam stopped the run*,
*You approved the run's request*.

## Stop a run

Select **Stop** on a running task, on a run in the Workroom, or on the run's page. A run that fails shows its reason on the
task and **Run again**; **Dismiss** in the task's page clears one you don't want. To stop many at once, see
[Starting work](starting-work.md#stop).

An organisation administrator can select **Stop all** in the Runs panel to stop every active run in the organisation. For the
limits on what agents may start, see [Limits, and stopping everything](../automation/limits-and-stopping.md).

## When a project's runs wait

Now and then a project's site is upgraded, or the project's files move to another machine. The project's page then says so, and since when. You
don't have to do anything for its tasks: they wait, and start by themselves afterwards.

- **While files move**, the project is locked, usually for a few minutes. Its files can't be opened, and work you
  ask for in a conversation can't start: ask again afterwards. Before that, agents at work have until the time shown. A task whose
  agent was stopped carries on by itself. In a conversation, ask again.
- **While a site is upgraded or goes back to a backup**, the page of every project on it says so. If it takes long, your fleet admins can see
  why in the Fleet Console. Here too, ask again afterwards for work you asked for in a conversation.

## Agents asking agents

While it works on a task or a routine, an agent can ask another agent, in an **agent conversation**, and its run waits and
carries on with the answer. It may ask only agents in the project its run is in; any other ask is refused, and the task says
*Kernel can only ask agents in Storefront, so nobody was asked.* The agent that answers can read the project but change nothing,
and has no internet access. An agent conversation stops after 20 exchanges and says so on the task. It is yours alone, and nobody can
be added to it; mention an agent to step in.

Find them in the project's **Conversations** under **My agent conversations**, beside **My conversations**. The count says how many
need a look: those stopped at the limit are marked and listed first. Each row shows who asked whom and from which task, such as
*Kernel asked Architect · from QR-14*, how it stands (**Waiting for Architect**, **Answered**), and *Kernel wrote last · 4 of 20
exchanges*. Each message links to the run that wrote it.
