---
title: Your first conversation
description: Talk to an agent from Home or Chat, keep the conversation beside your work, and answer it when it asks to do something.
sidebar:
  order: 4
---

The quickest way to see an agent at work is to talk to one. Every new HQ — your organisation's home in Agenthix —
comes with a built-in agent, **Kernel**, which knows how Agenthix works and can help you set up the rest.

## Start from Home

![Home, with the greeting, what needs you, what is running and three ways to begin](https://github.com/solution84-com/agenthix/releases/download/v0.1.0/home.png)

**Home** is the first thing you see after signing in. It shows how your HQ is doing: what needs you, what's running,
what's coming up today and the projects you pinned. It has no message box of its own, because you write in the
conversation beside the page. While that conversation is folded away to its bar, a box floats at the foot of Home so
you can start one straight away:

1. Choose an agent in the box — **Kernel**, to begin with.
2. Type your message where it says **Ask any agent…**, then press Enter or select **Send**. The conversation opens beside
   Home, which stays where it is.

Home also offers three ways to begin with Kernel: **What can you do?**, **Set up my first project** and **Invite my
team**. Select one to start that conversation in the conversation beside the page; Home stays where it is.

If Home says **Agents can't answer you yet: no model is working**, an organisation admin needs to add or fix a
provider. For an admin it links to **Manage organisation › AI**: see [the AI page](../your-tools/providers.md).

## The conversation

![A conversation with Kernel in Chat](https://github.com/solution84-com/agenthix/releases/download/v0.1.0/chat-conversation.png)

Your conversation opens beside the page, on the right of the screen, where it stays as you move around HQ. It belongs
to **Your space**, your own private place, outside any project. The bar at the top shows the conversation's picture, its title and, under the title, where it is and with whom, such as **Your space · Kernel**. The agent names the conversation in a few words after its first reply, and until then it is **New conversation**. A long title is cut with **…**; rest the pointer on it to read it all, and rename it from **⋯**. The picture is made from the other people or agents in the conversation; in a direct chat with an agent, select it to open the agent's profile. **⋯** is on the right of the bar. The thread runs under the message box, which floats over its foot; the last lines fade out above it, and a round **↓** appears just above the box when you have scrolled up. The agent answers as soon as it can; keep writing in the message box to reply, and select **Stop** (the button
at the right of the box while it answers) to stop it: the answer ends where it had reached and says **You stopped it
here**. A message you send while the agent is still answering waits behind
its reply, marked as waiting, with **Send now**, which stops the reply to answer you first, and **Cancel**; your
[Settings](../your-tools/your-settings.md#conversations) choose whether a message waits or interrupts.

- **See what it is doing:** while the agent works, a line just above the message box says what it is doing now, with
  three moving dots and how long the turn has taken: **Kernel is thinking · 4 s**, **Kernel is searching Knowledge and 2
  more**. Once the answer is being written the words themselves show it, and the line goes.
- **See what it did:** when an agent looks something up to answer, its name has a quiet **Thinking ›** beside it while
  it works and **Thought for 6 s ›** after. Select it to see the turn's steps in plain words, each marked done or that
  it didn't work. A task the agent made is a card at the end of its answer; select the card to open the task.
- **Under an answer:** **Copy** copies it; the speaker reads it aloud in the agent's voice (it is there only when voice
  is set up for your organisation; select it again to stop); **⋯** holds **Show the run**, which opens the steps, and
  what the answer used: the model, how long it took and the tokens it read and wrote. Each is an icon named when you
  point at it.
- **When something goes wrong:** a reply that did not finish says what happened in plain words and names the provider,
  in the reply itself. If only an administrator can fix it, an administrator sees **Open AI** and anyone else is
  told an administrator has been told. Words the agent had already written stay, marked **The answer stopped here.**
  **Try again** under the newest failed or stopped reply sends your message again. Where a conversation cannot be
  answered at all, one line in place of the message box says why, and, when there is one, offers **Switch to** the other
  access.
- **Reading a long conversation:** when you send a message it moves to the top, with room under it for the answer, even
  if you had scrolled away. The answer is written there and the conversation stays still, so you read at your own pace;
  scroll whenever you like. When more is being written below what you can see, a round button above the box shows three
  moving dots: select it to go to the end and keep up with the writing. Once the answer is done, the button is an arrow
  while there is more below, and a dot on it means a new answer has arrived. In a voice conversation your words move to
  the top as you speak, and the answer is followed a line at a time, a few lines above the box. The very top of a
  conversation is marked **Start of the conversation**.
- **The message box** has two rows: what you type, then the **model** as a button of its own (at the left, after the
  plus when there is one) and, at the right, dictation and the send button. Rest the pointer on the send button to read
  *Send (Enter) · Shift+Enter for a new line*.
- **Change the model:** select the model button in the message box. Type to search, or narrow the list by **Maker**,
  **Provider** and **Price**. It starts with **Automatic**, where each agent answers on its own model, the agent's choice and then the organisation's default,
  then the models grouped by maker, each with its price from **$** (low) to **$$$** (high). The model you pick is the one the agent
  answers you on and the one the work it starts for you runs on. In a conversation with other people the pick is yours alone: see
  [Which model answers](../projects/shared-conversations.md#which-model-answers). A change applies to the next answer and the
  next piece of work, not to work already running.
- **Before the first message,** the box also lets you choose the agent. After it, a conversation keeps its agent; to
  talk to another, start a new conversation.
- **The menu** (⋯) at the top holds **Over the page**, **Artefacts · n**, **Photos and files · n**, **Members**, **Rename**,
  **Change home**, **Summarise now**, **Show its runs**, **Keep it**, **Archive** and **Delete…**, each with an icon.
  **Artefacts** lists what the agent has made to show you (see [Artefacts](../projects/files-and-previews.md#artefacts)) and
  **Photos and files** what people added (see [Files in conversations](../projects/files-in-conversations.md)). **Members**
  shows who is in the conversation, and **Change home** moves it: see
  [Conversations with other people](../projects/shared-conversations.md). **Rename** gives the conversation a name of your
  own in place of the agent's. **Keep it** keeps the conversation out of archiving when it is idle. **Archive**, **Delete…**
  and **Change home** are for the person who started the conversation, and any other admin it has. A long conversation is summarised for you as it grows: see
  [Long conversations](#long-conversations).

**Chat** is the list for working through your conversations, newest first: those in **Your space** and in your
projects. Search the titles and latest messages, filter by **Needs you**, **Unread**, project, agent or **Archived**, or
select **Select to mark read or archive several at once** and tick the ones you want. Your search and filters are in the
address. Select a conversation to open it beside the page; the list never opens, folds or moves the conversation beside
the page. While that conversation is folded away, a box floats at the foot of Chat, as on Home. A conversation nobody
has written in for 90 days is archived, not deleted, unless you keep it out of archiving.

## The conversation beside your work

One conversation is open at a time, and it stays open wherever you go: another project, **Tasks**, **Settings**,
**Home**. Only you close or change it; moving to another page never does. The page and the conversation are both in the
address (the conversation as `?c=` followed by its number), so a reload, a link you share with yourself or Back brings
back both.

There is always a conversation beside the page. When none is open, such as when you have just signed in, HQ opens the
one you last wrote in, on this or any other device; if you have not written in one yet, it opens a new conversation in
**Your space**, ready for your first message. On a medium or narrow window it opens folded away, so the page shows first.

![A conversation docked on the right while the Tasks page is open](https://github.com/solution84-com/agenthix/releases/download/v0.1.0/docked-conversation.png)

A reply keeps arriving, and a voice call keeps going, while you move between pages. The line under the
conversation's title says its **home**, where it lives: **Your space** or a project (see [Conversations with other
people](../projects/shared-conversations.md#the-home)).

To give the conversation the page's width, read in a centred column with the side bar still there, open the **⋯** menu
at the top of the conversation and choose **Over the page**; there the same entry reads **Back beside the page**.
Moving to another page puts it back beside the page, so it never hides where you went. On a phone the conversation is
already the whole screen, so the entry is not shown.

On the conversation's right is the chat's bar. From the top:

- **The chat button**: one button that folds the conversation away, leaving only the bar, and opens it again where you
  left it, beside the page or over it. It is highlighted while the conversation is open, and its name says what it will
  do (**Minimise the chat** or **Open the chat**). ⌘J (Ctrl+J on Windows and Linux) does the same. Nothing is lost while
  it is minimised: the reply keeps arriving, and your unsent text is kept.
- **New conversation** (＋): see [Start a new conversation](#start-a-new-conversation).
- **Conversations**: every conversation you can open, newest first by the time each row shows, under headings for
  **Today**, **Yesterday** and then the date, over the whole app. Its badge counts everything waiting for you, and is
  amber when something needs your okay. Each row has two lines: the title and the time, then the last message. The
  agent's face carries a small tile for the project it is in (point at it for the name; your space has its own), and a
  small dot while the agent is working. At the right of a row, a number counts the replies you have not read (the
  title is then in bold and the time in the accent colour), and **!** means a request waits for your okay. The
  conversation open in the panel has a bar at its left. Search at the top, or choose **All**, **Unread** or, only while
  something needs you, **Needs you**; the filters stay as you left them. **Open in Chat** shows the same list on the
  Chat page. Select a conversation to open it; select outside the list, or press Esc, to close it with nothing changed.
  On the Chat page, **Filter** holds the project, the agent and **Archived** and shows how many are set, and the
  checklist icon selects several rows to mark read or archive at once.
- **Pinned**: **Your space**, then the projects you have pinned, each showing what is going on in it: **!** when a
  conversation there needs you, the number of unread conversations, a small dot while an agent is working. Point at
  one to read it in words. The button whose list is open has a shaded background. Select one to see its conversations,
  most recent first, with **Open project** and **New conversation here**.

A conversation you open is marked read, so its count and the badge clear.

To make the conversation wider or narrower, drag the thin handle on its left edge; double-click the handle to return to
the usual width. With the handle selected, the left and right arrow keys change the width in steps. HQ remembers the
width on that browser. It is never narrower than the usual width, and never wider than half the window.

### On a smaller window

- **Wide windows** (1280 px and more) show the conversation beside the page.
- **Medium windows** (768 to 1279 px) slide the conversation over the page, and from 1024 px a place's menu shows
  its sections as icons, with their names when you point at them; below that the side bar is behind the **☰** button.
  When you go to another page, the conversation is minimised to its bar, so you see where you went; select the chat
  button at the top of the bar to bring it back. A file opens full screen, and **Chat** in its bar brings the conversation beside it.
- **Narrow windows** (under 768 px, a phone) show the chat as one icon in the bar at the top, beside notifications,
  with the badge for everything waiting. Select it to show the conversation full screen; **⌄** at its top folds it
  away again. **⋮** at its top right opens the chat's menu from the bottom of the screen: **Conversations**, **New
  conversation** and your pinned places, each with its badge. Each choice opens in place of the menu, and **‹** goes
  back to it.

Resizing the window never loses the conversation, its place in the thread or what you have typed.

## Start a new conversation

Select **＋** in the chat's bar, or **Talk about** a project (or **Talk in your space**) in the bar at the top of a
page. A new conversation fills the conversation's place, headed **New conversation**, with **Cancel** at its right.
**Cancel** (or Esc) puts back the conversation you were in, as you left it. On a phone, over an open conversation, it
opens as a sheet of its own.

![A new conversation in the dock, with the places to choose from and the project already chosen](https://github.com/solution84-com/agenthix/releases/download/v0.1.0/new-conversation-draft.png)

The message box is ready at once, so usually you type and send. Above it are two rows. **With** shows who the conversation
starts with, the agent you talked to last or, inside a project, that project's agent; **Add** puts in other agents or people,
and **✕** on a chip takes one out. **Where** shows once an agent is in **With**: the conversation's home, your space unless you
started in a project, which says *From Storefront: work goes there unless you say otherwise.* Select it to choose another
place from a list headed **You're here**, **Pinned** and **All projects**, with **Find a place…** to search. The agent picker
names the projects each agent works in. See [Conversations with other people](../projects/shared-conversations.md#start-with-people).

Anything inside a project, such as a task, a board or a file, counts as that project: a conversation there is about the
whole project.

Selecting outside it, **✕**, or Esc puts back exactly what was open before and throws away any text you had not sent.
If nothing was open, **Cancel** minimises the draft to the chat's bar, keeping what you typed. Sending turns the draft
into the conversation, and the place becomes the label at its top.

To talk instead of typing, select the voice button at the right of the empty box: the conversation starts in the
chosen place with the chosen agent, opens, and voice starts at once, so what you say is its first message. The button
is greyed when that agent cannot talk; select it to see why. See [Voice](../your-tools/phone-and-voice.md).

## Where a conversation works

A conversation has a **home**, a project or your own space, and agents work there unless you ask for another place. Asking for
work in a project you can open runs it for you, with only the access you have there; the result shows to people who can open
that project. Nothing is added to a conversation beforehand. What an agent reads in a conversation is limited to places everyone
who reads that part can access. Agents in a conversation can read the knowledge of those places, the organisation's knowledge
and this guide. If an agent is not in the project you ask about, a card offers the way in. See
[Conversations with other people](../projects/shared-conversations.md) and [Knowledge](../projects/knowledge.md#four-levels).

## Your space

**Your space** is your own private place, the first of the spaces under **Spaces** in the side bar: see [Spaces and Your space](../projects/spaces.md). It holds **Personal**, the first of your
[personal projects](../projects/projects.md#personal-projects), and its Overview and Settings are drawn like a project, with the same menu less
what concerns a team:

- **Overview** and **Conversations**
- **Tasks**, **Boards**, **Runs**, **Routines** and **Automation**
- **Workflows** and **Skills**
- **Files**, **Artefacts** and **Knowledge**
- **Workspaces**, **Agents**, **Vault** and **Settings**

Its **Overview** shows your work and the agents on its list, with no lead and no people, and a **Personal projects**
card that lists your other personal projects. Its **Settings** has **General** (only its description), **Task types**,
**Custom fields**, and **Runs and finished tasks**; it has no **Delete**.

Its **Conversations** section is a list only; **New conversation here** starts one in the conversation beside the page. See
[Projects](../projects/projects.md#inside-a-project) for how a place's sections work.

Its **Agents** page is the list of agents that tasks and routines in your space can be given to. **Kernel** is on it from
the day your account is made. Select **Add** to put any agent in the organisation on the list, or **Remove** beside one to
take it off; only you change it. You can talk to any agent in the organisation in your space, on the list or not.

## When the agent has more to do

The agent does not make you wait for longer work. It tells you it has started, in a line, and you can carry on talking.
Above the message box a bar shows what is going on: **4 working**, or **4 working · 2 need you**. Select it to open the
list. Each row says what the work is and where it is happening, how it is going, and has **Stop**. When the work is
done, a card appears in the conversation, **View results** opens what it did, and the agent tells you what it found.

If you ask for a task to start at a time, such as tomorrow at 9, the agent sets it and says so; nothing more comes back to
the conversation about it.

## Long conversations

When a conversation grows too long for the agent to read in full, the older part is folded into a summary. A line
marks where, with what the summary covers; select it to read the summary and then the messages it covers. **Summarise now**
does it at once. The agent keeps what mattered, such as decisions and anything you asked it to remember, and can look back
at the full summary or the exact words when it needs to.

## When an agent asks to do something

When the agent wants to do something its permissions leave to a person, such as running a command, it asks. The request
appears in the conversation where it was asked, as a card that says in plain words what the agent asks to do, for which
place and why, such as *Writer asks to create team*. While it waits, a line above the message box says *Writer is waiting
for you*; **Show** brings the card into view.

- Select **Approve** to let it go on with what it asked for. *Only this, once* beside the buttons means that approving
  allows this one request and nothing more.
- Select **Deny** to refuse. You can say why (the box says *Say why, if you like*), and the agent reads it.

Once it is answered, the buttons go and the card says what happened, such as *You approved it · 06:31 PM*, or names who
answered. The request is also in **Notifications** under **Needs you** until someone answers it. Only the person whose work it is can answer
a request in a conversation. Others in it may stop that work in a part they read, but never answer for the person. In a task's
conversation, anyone who works in the project can answer.

You decide what needs approval for each agent: see [Permissions and approvals](../agents/permissions.md).

## Next

[Your first task](first-task.md): give an agent work in a project, and see the result.
