---
title: Your settings
description: What is yours alone to change in Agenthix, from your time zone to your password.
sidebar:
  order: 7
---

**Your settings**, in the menu behind your name at the top of the right rail, is only yours. What belongs to the whole
organisation is under **Manage**, in the same menu, for organisation admins. [The organisation's page and the admin
area](../people/your-organisation.md) describes both.

![Settings, with its sections down to Devices and connections](https://github.com/solution84-com/agenthix/releases/download/v0.3.0-rc.1/settings.png)

## Profile

At the top, you can edit your name and use **Add a picture** or **Change picture**, which opens a gallery of looks and an upload, for your picture and your cover: see [Pictures and covers](../agents/pictures-and-covers.md). **Handle** shows your username,
which you sign in with. **Your time zone** begins as **Use my browser's time zone**; pick another to
see times in it.

## Appearance

Choose **Light**, which is the default, or **Dark**. It is remembered in this browser.

## Browser notices

Turn on **New questions** and this browser shows a notice when an agent asks you something, while HQ is open in a tab and
you are looking at something else. With no tab open there are none. It is for this browser only: turn it on in each one you
use. If it says **Blocked in this browser**, allow notifications for HQ's address in the browser's own settings first.

## Conversations

Under **Conversations**, choose what happens when you send a message while an agent is still answering:

- **Wait:** your message waits for the answer to finish, then the agent replies to it.
- **Interrupt:** the agent stops the answer it was giving and starts on your new message instead. In a conversation
  with other people, only an answer for you is stopped; while an agent answers someone else, your message waits.

## Voice

**Adaptive voice**, on to begin with, covers what an agent adds to a voice conversation beyond speaking its reply:
listening sounds ("mm-hm") while you talk, and, when a reply will take a while, an opening sentence from the agent
("Let me look into that"), or a stored standard phrase if it cannot give one. Turn it off and the agent says nothing
until its reply starts. Either way, the agent notices when you have finished and tells your voice from its own. The
**(i)** beside it explains the same. A change applies from the next time you start voice.

Two switches sit under Adaptive voice, for trying each part on its own. They appear when your organisation has the
adaptive voice listening, a feature still in development, turned on, and are greyed out while Adaptive voice is off (they keep their
setting):

- **Hums**, on to begin with, are the listening sounds ("mm-hm") while you talk. Turn it off and there are none; the
  rest of Adaptive voice stays.
- **Expressive tone**, on to begin with, lets the agent change its tone to suit what you are saying: gentler for bad news, brighter for good. Turn it off and the agent
  speaks plainly, with no change of tone.

**Voice sounds**, on to begin with, are the short sounds a call makes: when voice is ready and when it ends, when you
mute or unmute, and when the connection drops. Turn them off and a call makes no sounds of its own; you still hear the
agent.

## Primary agent

The agent a new conversation starts with, **Kernel** to begin with. You can still pick another agent before you send the
first message.

## Your Claude subscription

Your own Claude login, used only for work in your own place: your space and your personal projects. **Sign in with
Claude** to add it, **Sign out** to remove it. See [Models](models.md#your-claude-subscription).

## Which models may run for you

A list that narrows the organisation's, everywhere you work: choose **Any model, except these** or **Only these**, and
add models or patterns. It never widens what the organisation allows. See
[Which models may run](models.md#which-models-may-run). You can still change a conversation's model from its message
box at any time.

## Working with you

Two short texts tell agents how to fit in with you. Under **Agents**, beside **Working with you**, select **Change**, then
**Write** or **Change** at either one. Each holds up to 600 characters.

- **When you're around:** such as "Usually 9 to 7, Monday to Friday. Away until 5 January." Everyone in your organisation
  sees it, and so do agents.
- **How to work with you:** such as "Ask one question at a time, with a recommendation." Agents are given it whenever they
  work for you or ask you something. Don't put anything private in it, because an agent could repeat it to others.

**What agents are told**, below them, shows the exact words. An agent of yours that is
[connected to HQ](connections.md) with **Change tasks** can read and change both texts too, when you ask it to. If you
changed a text since it last read it, its change is refused until it has read yours.

## Memory

What agents remember about you. Select **Manage** to open one list of it, which you can search and filter by kind,
agent, place and tag. Open a memory to choose which agents remember it and where, or to forget it. You don't add or
edit one: agents save them. Nobody else can read it. Each agent's page also has a **Memory** section. [Instructions and memory](../agents/instructions-and-memory.md)
covers how memory works.

## Devices and connections

- **Connections:** **Manage** lists the tools that act for you, such as your own Claude Code. See
  [Claude Code and other tools](connections.md).

## Sign-in

Under **Password**, select **Change**, then enter your **Current password**, your **New password** (at least 8
characters) and **New password again**, and select **Change password**. You stay signed in here; everywhere else
is signed out. **Sign out**, in the same menu behind your name, ends this browser's session.

If you forget your password, an administrator makes you a link, as
[When someone forgets their password or leaves](../people/passwords-and-leaving.md) describes.
