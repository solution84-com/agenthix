---
title: Your first conversation
description: Talk to an agent from Home or Chat, keep the conversation beside your work, and answer it when it asks to do something.
sidebar:
  order: 4
---

The quickest way to see an agent at work is to talk to one. Every new HQ — your organisation's home in Agenthix —
comes with a built-in agent, **Kernel**, which knows how Agenthix works and can help you set up the rest.

## Start from Home

![Home, with the greeting, your counts and lists, and three ways to begin](https://github.com/solution84-com/agenthix/releases/download/v0.3.0-rc.1/home.png)

**Home** is the first thing you see after signing in. It opens with four counts: what needs you, what's
running, what's late and what's due this week. Below them are your **Questions**, the **Issues** that stopped work, what is
in progress **Now** and what is **Next**, over all your projects, and at the right your projects with what is going on in each.
A list with nothing in it isn't shown. Under the greeting is when you're around, as your agents are told it, with **Change**.

Home asks once in each browser whether it may **Turn on** notices of new questions. They show while HQ is open in a tab and
you are looking at something else; with no tab open there are none. Turn them on or off later in **Settings**, under
**Browser notices**.

Home has no message box of its own, because you write in the
conversation beside the page. While the conversation panel is hidden, a box floats at the foot of Home so you can start
one straight away:

1. Choose an agent in the box — **Kernel**, to begin with.
2. Type your message where it says **Ask any agent…**, then press Enter or select **Send**. The conversation opens beside
   Home, which stays where it is.

Home also offers three ways to begin with Kernel: **What can you do?**, **Set up my first project** and **Invite my
team**. Select one to start that conversation in the conversation beside the page; Home stays where it is.

If Home says **Agents can't answer you yet: no model is working**, an organisation admin needs to add or fix a
provider. For an admin it links to **Manage organisation › AI**: see [the AI page](../your-tools/providers.md).

## The conversation

![A conversation with Kernel in Chat](https://github.com/solution84-com/agenthix/releases/download/v0.3.0-rc.1/chat-conversation.png)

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
  The conversation's scroll bar is always shown in Chrome, Edge and Safari. Firefox follows your system's setting
  instead: on a Mac set to show scroll bars **Automatically** it shows the bar only while you scroll, and no setting of
  the page can change that. To keep it in view, set **Show scroll bars** to **Always** in System Settings under
  Appearance.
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
- **⤢** at the top, beside the menu, makes the conversation the page: see [Maximise](#maximise).
- **The menu** (⋯) at the top holds, in three groups: **Artefacts**, **Photos and files**, **Runs** and **Members**,
  each with its count at the right where it has one; then **Rename**, **Change home**, **Summarise now** and **Keep it**
  (✓ while on); then **Archive** and **Delete…**, in red. **Runs** opens the Runs screen on this conversation.
  **Artefacts** lists what the agent has made to show you (see [Artefacts](../projects/files-and-previews.md#artefacts)) and
  **Photos and files** what people added (see [Files in conversations](../projects/files-in-conversations.md)). **Members**
  shows who is in the conversation, and **Change home** moves it: see
  [Conversations with other people](../projects/shared-conversations.md). **Rename** gives the conversation a name of your
  own in place of the agent's. **Keep it** keeps the conversation out of archiving when it is idle. **Archive**, **Delete…**
  and **Change home** are for the person who started the conversation, and any other admin it has. A long conversation is summarised for you as it grows: see
  [Long conversations](#long-conversations).

There is one list of your conversations: **Conversations** on the right rail (see below). On a computer, the old
address `/chat` opens it maximised; on a phone, **Chat** in the menu opens it. A conversation nobody has written in for
90 days is archived, not deleted, unless you keep it out of archiving.

## The conversation beside your work

Your conversations live at the right of the screen, beside the page, reached from **the right rail** (see [Find your way
around HQ](find-your-way.md#the-right-rail-you-and-what-comes-to-you)). Three items on it share one panel, one at a time:

- **Chat**: the conversation you were last in, whatever opened it: a row in a list, **Talk** on a page, a link.
- **Conversations**: the list of every conversation you can open (below). Its badge counts the conversations with
  something unread.
- **New conversation**: a new conversation to write (see [Start a new conversation](#start-a-new-conversation)). A dot
  shows on it while a draft waits.

Each keeps its own state while another shows: the list its place, search and scroll; Chat its conversation, with your
unsent text and a reply still arriving; New its draft. Select the lit item to hide the panel, which leaves the rail
with its counts; ⌘J (Ctrl+J on Windows and Linux) hides it too, and brings back the last one. Nothing is lost while it is
hidden.

The panel opens only when you ask, and HQ remembers on that browser whether it was shown, which item and which
conversation, so a reload or your next visit finds it as you left it. It never opens a conversation or a draft by
itself: with nothing open, **Chat** says so and offers **Conversations** and **New conversation**. On a medium window,
where the panel covers the page, it starts hidden.

One conversation is open in Chat at a time, and it stays open wherever you go: another project, **Tasks**,
**Settings**, **Home**. Only you close or change it; moving to another page never does. While Chat shows, the page and
the conversation are both in the address (the conversation as `?c=` followed by its number), so a reload, a link you
share with yourself or Back brings back both; a link that names a conversation opens it in Chat.

![A conversation docked on the right while the Tasks page is open](https://github.com/solution84-com/agenthix/releases/download/v0.3.0-rc.1/docked-conversation.png)

A reply keeps arriving, and a voice call keeps going, while you move between pages. The line under the
conversation's title says its **home**, where it lives: **Your space** or a project (see [Conversations with other
people](../projects/shared-conversations.md#the-home)). A conversation you open is marked read, so its count and the
badge clear. Deleting or archiving it leaves Chat and shows the list.

### Conversations

Every conversation you can open, newest first by the time each row shows, under headings for **Today**,
**Yesterday** and then the date. Each row has two lines: the title and the time, then the last message. The agent's
face carries a small tile for the place it lives in (point at it for the name), and a small dot while the agent is
working. A conversation with something you have not read has its title in bold and, at the right, the number of
replies you have not read; being unread never moves it in the list. What needs your okay is in **Notifications**. The
conversation open in Chat has a bar at its left. Select a row to open it in Chat.

At the top, the place selector shows **All conversations**, or one place: select it to find a project, or choose
**All conversations**, **Your space**, the projects you pinned and opened last (the same as the left panel's **Pinned**
and **Recent**), or **All projects…** for the rest. One place lists the conversations whose home is there, the same
list as that place's own **Conversations**. A place with none says so and offers **New conversation here**.

Its bar is the panel's only one: the place selector, then the search icon, **⤢** and **⋯**. The search icon opens the
search in the bar, ready to type. It looks through titles, agents, places and the latest line, in the place and among
the agents you chose, with **Search all conversations instead** to widen it. **←** or Esc goes back to the list as it
was.

**⋯** holds, as the conversation's menu does, what you can look at, then what you can change:

- **Agents**, with who is chosen at the right (**All**, or their names): tick one or more agents and the list shows the
  conversations any of them is in. The agents in the place you chose come first, with how many conversations each is
  in, then the rest; **Find an agent** appears when there are many, and **All agents** clears the choice. Your choice
  is remembered on that browser, like the place. While agents are chosen, a quiet line under the bar says so (**With
  Juniper and Scout · Show all**) and **⋯** carries a dot.
- **Archived conversations**, with how many: the ones put away, in the place and among the agents you chose, newest
  first, in a view of their own with **← Archived** in the bar; **←** or Esc goes back to the list as it was. Opening
  one reads it as usual.
- **Select conversations**: each row gets a tick box, and tapping a row ticks it. The bar shows how many are ticked,
  **Mark read**, **Archive** and **Cancel** (or Esc). Archived ones leave the list at once, with **2 archived · Undo**
  under the bar for a few seconds. In Archived, **Select conversations** offers **Unarchive** instead. If some cannot be
  changed, one line says how many and why; the others are done, and the ones that failed stay ticked to try again.
- **Mark all as read**, with how many are unread: marks read every unread conversation the list shows.

All of it works in the panel and maximised alike.

### Maximise

**⤢** in a conversation's header, or in the list's, makes it the page: it takes the place of the page beside the left
rail, read in a centred column, with a path at the top (**Chat / its title**, or **Conversations**) and an address of
its own. Back, or **⤡**, puts it back beside the page you came from. Picking a conversation in the maximised list
opens it maximised, and Back returns to the list. Going to another page puts it back beside that page. On a phone the
panel is already the whole screen, so there is no **⤢**.

To make the panel wider or narrower, drag the thin handle on its left edge; double-click the handle to return to the
usual width. With the handle selected, the left and right arrow keys change the width in steps. HQ remembers the width
on that browser. It is never narrower than the usual width, and never wider than half the window.

### On a smaller window

- **Wide windows** (1280 px and more) show the panel beside the page.
- **Medium windows** (768 to 1279 px) slide the panel over the page, and from 1024 px the rail stays and a panel
  floats beside it when you point at a place; below that the menu is behind the **☰** button. When you go to another
  page, the panel is hidden, so you see where you went; select an item on the right rail to bring it back. A file
  opens full screen, and **Chat** in its bar brings the conversation beside it.
- **Narrow windows** (under 768 px, a phone) have no right rail. The chat is one icon in the bar at the top, with the
  count of conversations with something unread. Select it to show the panel full screen; **⌄** at its top folds it
  away again. **⋮** at its top right opens the chat's menu from the bottom of the screen: **Chat**, **Conversations**
  and **New conversation**.

Resizing the window never loses the conversation, its place in the thread or what you have typed.

## Start a new conversation

Select **New conversation** on the right rail, or **Talk about** a project (or **Talk in your space**) in the bar at the
top of a page. The panel shows the draft, headed **New conversation**, with **Discard** at its right. There is one
draft at a time: switch to Chat or Conversations and it waits, with a dot on **New conversation**, as you left it.
**Talk** on another page starts a fresh one in its place.

![A new conversation in the dock, with the places to choose from and the project already chosen](https://github.com/solution84-com/agenthix/releases/download/v0.3.0-rc.1/new-conversation-draft.png)

The message box is ready at once, so usually you type and send. Above it are two rows. **With** shows who the conversation
starts with, the agent you talked to last or, inside a project, that project's agent; **Add** puts in other agents or people,
and **✕** on a chip takes one out. **Where** shows once an agent is in **With**: the conversation's home, your space unless you
started in a project, which says *From Storefront: work goes there unless you say otherwise.* Select it to choose another
place from a list headed **You're here**, **Pinned** and **All projects**, with **Find a place…** to search. The agent picker
names the projects each agent works in. See [Conversations with other people](../projects/shared-conversations.md#start-with-people).

Anything inside a project, such as a task, a board or a file, counts as that project: a conversation there is about the
whole project.

**Discard** ends the draft and throws away what you had not sent: the panel shows the conversation in Chat, or hides
when none is open. Esc never discards it. Sending turns the draft into the conversation in Chat, and the place becomes
the label at its top.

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

**Your space** is your own private place, the first of the spaces under **Spaces** in the rail: see [Spaces and Your space](../projects/spaces.md). It holds **Personal**, the first of your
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
