---
title: Conversations with other people
description: Start a conversation with people and agents, see who is in it and what each can do, how a conversation keeps what only some people may read apart, and which model answers.
sidebar:
  order: 12
---

A conversation can have several people and several agents in it. This page says who is in one, what each of them may do,
and how a conversation keeps work from a place some of its people cannot reach away from them. It builds on
[Your first conversation](../getting-started/first-conversation.md). **HQ** is your organisation's home in Agenthix; a
**place** is a project, and **Your space** is your own private one.

## Who is in a conversation

Choose **Members** in the conversation's **⋯** menu. The panel lists the **People** and the **Agents** in it. A person
is an **Admin** or a **Member** of the conversation; this is separate from their role in a project or the organisation.

| | Can |
|---|---|
| **Admin** | Everything a member can, and remove people, make someone an admin or a member again, rename the conversation, change its home, change its settings, archive it and delete it. The person who started it is its first admin |
| **Member** | Read what their access to each place allows, write, add people and agents, and leave |
| **Agent** | Answer, as [Which agent answers](#which-agent-answers) says. An agent is never an admin |

- **Add people** and **Add an agent** are at the head of each list. Anyone in the organisation can be added, and any agent,
  whatever the conversation's home. Each row's **⋯** has **Make admin** or **Make member** and **Remove from the
  conversation**, for admins; an agent's row says who added it, and the lead's says **Lead · decides who answers**.
- A conversation is never left without an admin. When the last admin leaves, the member who has been in it longest becomes
  one, and the leaving dialog says who.
- **Leave the conversation** is at the foot of the panel. You stop seeing it, and work you started in it stops. What you wrote
  stays under your name. The last person to leave deletes the conversation, and the dialog says so first. A person who is
  removed from the organisation is shown on what they wrote as **Former member**.
- A line in the conversation records each change: *Sam added Leo*, *Leo was removed by Sam*, *Mia left*.
- A conversation with no agent in it is people only. Nothing answers, and no model is called, until an agent is mentioned
  or added.

At the top of every conversation, its picture is made from the first two other people or agents who joined, and the line
under its title says where it is and with whom, such as **Storefront · Mia, Kernel and Scout**. In a direct chat that is the
one other person or agent. A conversation's title, and its **Rename**, **Archive** and **Delete…** in **⋯**, are for admins
once it has members of its own. A task's conversation has no members of its own: whoever can see the task reads it, and
members of the project write in it.

### Add someone

Choose **Add people**, search, and choose a person. Before you add them, the dialog says what they will not see:

> Leo can't access Storefront. Leo won't see 9 earlier messages from Storefront, and new work there will be shown only to
> people who can access it.

It counts only places you can access yourself. If the conversation is one only you read, and an answer in it used what an
agent remembers about you, the dialog says that too: *Mia will see the earlier messages, including answers that used what
Kernel remembers about you.* Select **Add** and the person's name, or **Cancel**. Someone who left the organisation, or is
already in, is refused with the reason.

The person added sees one line where earlier messages they may not read were, and everything else.

## Start with people

**New conversation** (＋ in the chat's bar) opens the message box at once, with two rows above it.

- **With** lists who the conversation starts with: the agent you talked to last, or, from inside a project, that project's
  agent. **Add** opens a list of agents and people to search; select **✕** on a chip to take one out. One agent at most,
  and with the agent taken out and a person added, the conversation is people only. The line under the box says who can read
  what you write.
- **Where** shows once an agent is in **With**. It is the conversation's home, your space unless you started inside a
  project, which says **From Storefront: work goes there unless you say otherwise.** Select it to choose another place.

## The home

Every conversation has a **home**: a project, or the starter's own space. It decides three things, and nothing else:

- where an agent works when nobody names a place, if the person who asked can work there;
- whose billing pays for the conversation's talk, so a conversation in a project is paid for by that project;
- where its artefacts are listed: a project's **Artefacts** shows those of the conversations homed in it.

It never decides who may join. An admin can move it from **⋯** › **Change home**, to a project they may work in or to their
own space; nothing moves, and past work keeps the project it was done in. When the person whose space is the home stops being
in the conversation, the home becomes the space of the admin who has been in it longest, so no one pays for a conversation
they are no longer in. Adding someone to a conversation homed in a person's space offers **Move to a project…**, since work there
stays private to whoever asks.

## Which agent answers

- **Mention an agent**, with `@` and its name, and it answers; the lead stays out. Mentioning one that is not in the
  conversation adds it.
- **Without a mention, the lead decides**, from what the conversation says: none, one or several of its agents. It answers
  nothing that is only people talking to each other. When only one person reads the conversation, every message goes to the agent.
- **Agents answer only when mentioned** is a switch in **Members**, off at first, which only admins change.

## What each person sees

A conversation shows each person only work that came from places they can access. Say Sam and Mia talk with Kernel in
**Storefront**, and only Sam can open **Payments**.

- **Work in a place everyone can access** shows to everyone, in the conversation.
- **Work in a place only some can access** shows as a marked block, such as **Payments only · you and Kernel**, to the people
  who can open that place. Anyone else sees one line in its place: *Kernel answered in Payments. Only people who can access
  Payments see it.* The block holds the work and the words sent there, and nothing else shows that it exists.
- **Reply in Payments** under a block, or the **To:** button in the message box, chooses who a message goes to:
  **To: everyone**, **To: Payments only** or **To: only you**. The button shows only to someone who can read more than the
  whole conversation. A line under the box says exactly who can read what you typed, such as *You, Sam and Kernel can read it ·
  not Mia*. It stays where you last sent, so a slip sends to fewer people, never to more.
- **Share…** under a message in a block copies it into the whole conversation, after a preview that says who will see it:
  *Everyone in this conversation will see it, including Mia, who can't access Payments, and anyone who joins later. Shared under
  your name.* Choose **Edit first** to share fewer words, **Cancel** or **Share**. The copy is marked *shared from Payments*. A
  picture or file in the message stays where it is. Sharing is the only way work in a place moves to people who can't open it.
- **Losing access** to a place hides its blocks from then on, with a line saying why. You stay in the conversation.

### Only you

A person's own space is private. Work an agent does for you there shows as **Only you** to you, and a line to the others,
*Kernel answered Mia privately.*, when it answered something they could see. **To: only you** sends a message only you and
the agent read.

What agents remember about you never goes into an answer other people read. When a memory fits what you ask in a
conversation with others, a note shows to you alone, headed **From your memory**, with **Use it here**, which shares it into
the conversation under your name, and **Not now**. See [Memory](../your-tools/your-settings.md#memory) for what agents remember.

### An agent that is not in the project

When you ask an agent for work in a project it is not in, a card says so in the conversation, *Kernel can't access Storefront.
Add Kernel to Storefront?*, with the way in that fits you:

- **Add to Storefront**, if you may add agents to that project. The agent joins and the work starts.
- **Ask a Storefront admin**, if you may not. The admins get the request and the card reads **Waiting for a Storefront admin**.
- **Bring Ledger in**, when another agent already in that project could do it.

Work runs for the person who asked, with only the access they have there.

## Which model answers

The model button in the message box starts with **Automatic**: each agent answers on its own model, the agent's own choice and
then the organisation's default. A model you pick answers your messages, from every agent that answers you. The pick is yours
alone, shown only to you, and does not change anyone else's answers. Every answer shows the model that wrote it. A conversation
of people only has no model button, and a task's conversation keeps the one model it has.

A person's own Claude subscription serves only a conversation they are alone in, apart from agents. Once someone else is in
it, its talk and work run on the organisation's models, and a line says so once to everyone:
*Kernel now answers on the organisation's models, since Mia can read this.*

## Someone else's run

On a task, **Stop** and **Steer** act on a run another person started: see
[Follow what agents are doing](runs-and-approvals.md#steer-a-run). Being in a conversation lends nobody the authority of
the person whose work it is.

## Delete a conversation

Only an admin deletes a conversation, from **⋯** › **Delete…**. The dialog says how many messages and runs go with it,
names the photos and files added to it, and counts the ones in parts you can't read, without naming them. Deleting is
permanent and at once, files included; copies made into a place's files stay there. Archiving keeps everything.
