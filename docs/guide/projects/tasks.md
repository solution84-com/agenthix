---
title: Tasks
description: Plan work as tasks with a type and a status, put it in order, break it into subtasks, talk about it in comments, and read where each one stands.
sidebar:
  order: 2
---

A **task** is one piece of planned work with a number, such as `WEB-3`. Tasks are for planning: what is to be done,
by whom, in what order. What an agent is doing with a task right now is a separate thing, a **run**, and it is shown
as the task's **execution state**.

What you may do with a task follows your [role in its project](projects.md#roles-in-a-project). A **Viewer** sees tasks and comments
on them. A **Planner** adds and changes them too. A **Member** or an **Admin** also has the work: they choose the agent, run the task, and see its
runs, its result and its files. At the top of a task's details, a Viewer and a Planner are told their role, what it lets them do,
and whom to ask for more: the project's admin by name, its admins where there are several, or, where it has none, the
organisation's admins, named the same way. What you can't change is shown as plain text, and what has nothing in it isn't
shown. In a closed project the same place says that nothing in it changes.

The same holds on every page of a project: nothing is greyed for your role, for a closed project or for a released
milestone. What you can't do isn't offered, and the page says why once, beside its actions: a board, the Tasks list and the
actions on ticked tasks, Sprints, New task, the Overview, the Workroom, Routines, and the Task types and Custom fields
settings.

A task never starts by itself. It runs only when a person or an agent starts it: see [Starting work](starting-work.md).

## What a task has

| What | Values | Who sets it |
|---|---|---|
| **Type** | A kind of work in the project, such as **Task**, **Bug** or **Epic** | People and agents |
| **Status** | One of the type's own statuses, such as **Reported** or **Fixed** | People and agents, by moving the task |
| **Task state** | **Backlog**, **To do**, **In progress** or **Done**. The state the task's status sits in | Follows the status |
| **Execution state** | **Not started**, **Waiting**, **Running**, **Needs you**, **Failed** or **Finished** | The system, from the task's latest run |
| **Parent** | One task it is part of, in any project, or none | People and agents |
| **Milestone** | What it is due for, in any project, or none | People and agents |
| **Products** | The products it is for: none, one or several of its project's products, or products under them. See [Products](products.md#say-which-products-a-task-is-for) | People and agents |
| **Sprint** | One sprint of the project, or none | People and agents |
| **Custom fields** | Extra single-choice fields the project defines, such as **Area** | People and agents |

The two states never stand in for each other. Moving a task to **Done** does not run anything, and a run that finishes
does not move the task: a person, or the agent with its tool, moves it.

### Types and statuses

A type is a label: it says what kind of work a task is, and which statuses it can have. It never limits what you can do with the
task: any task can be run, have subtasks or go into a sprint. Every project starts with **Task**, **Epic** and **Initiative**, whose statuses are the four task states: **Backlog**, **To do**,
**In progress** and **Done**. Many teams use an Epic for a piece of work with tasks under it, and an Initiative for what several
projects do together, but nothing holds you to that.

A project can add types of its own, such as **Bug**, each with its own statuses. Every status sits in exactly one task state, so a
**Reported** status in **Backlog** and a **Fixed** status in **Done** still mean "not committed to yet" and "done". Wherever a task's
status shows, only the status's name shows. A type always shows as a word.

Changing a task's type keeps its task state: the task lands in the new type's default status for that state.

### Backlog

**Backlog** is the first task state: wanted, but not yet committed to. A task made with **New task** starts there
unless you choose another status. Moving it to **To do** is deciding to do it. Adding a Backlog task to a sprint moves it to **To do** for you.

### One order for the whole project

Every task has one place in the project's order, its **rank**. Every board sorts by it, and dragging a task on any
board changes it. It is the order an agent follows when it is started on its tasks. The rank is never shown as a
number. A task's **⋯** menu on its page has **Move to top** and **Move to bottom**.

### Subtasks

Any task can have subtasks, in its own project or in others. Its page says how far they all are, and shows each with its own status. A
task with subtasks is still a task: it has its own status, can have an agent and can be run, and it is done when a person says so.
See [Plan across projects](plan-across-projects.md).

## The Tasks list

Open **Tasks** in a project. Across the top, cards count the tasks in each state: **All**, **Backlog**, **To do**,
**In progress**, **Done** (the last 30 days), **Late** (past its due date and not done) and **No agent**. Select a card
to show only those tasks; select **All** to see every task again. The cards count planning only, never runs: what
agents are doing is on the [Workroom](workroom.md).

Under the cards, search by title or number, and narrow the list with **＋ Filter**: by type, status, parent,
sprint, owner, agent, priority, a custom field, the [operational](plan-across-projects.md#operational-work) tasks, or the archived ones. **Status** lists each type's statuses under **Backlog**, **To do**,
**In progress** and **Done**. **Parent** lists the parents in the list, and finds any other
task by name or key. Each filter in use is a chip, and its **✕** takes it
away. **Sort** orders the list by **Rank** (the default), **Priority**, **Due date**, **Recently updated** or
**Newest**. **Fields ▾** chooses which columns each line shows: **Status**, **Agent** and **Due** to
start with, and **Parent**, **Owner**, **Sprint**, **Priority** and each custom field if you add them. In the **Parent** column, select a name to open it. Dragging a line changes its rank while the list is
sorted by **Rank**.

Each line shows the task's title and, under it, its type, its key, a ring with how many of its subtasks are done when it has any,
**High** when that is its priority, and its sprint. Beside them are the columns you chose. On a phone it is all under the title. An agent's picture
carries a ring while a run matters: a thin dotted ring for **Waiting**, a turning ring for **Running**, a full ring with
a dot for **Needs you**, and a full ring with a ! for **Failed**. There is no ring for **Not started** and **Finished**.
Words appear when you hover over the ring. Only Members and Admins see the rings.

**Your tasks** in the rail is the same list for your own tasks, across all your projects, by due date:
the tasks you own. Each line names its project too, after the subtasks done. What needs you from a run is in [Runs and the Workroom](workroom.md), not here.

### Select several tasks

Tick the box at the start of a line to select it, or on a phone hold a finger on a line. Once anything is ticked, a
tap on a line ticks it instead of opening it. A bar at the foot shows how many are selected and what you can do with
them: **Move to To do**, **Add to sprint…**, **Set parent…**, **Assign agent…** and **Archive**. On a phone the top bar
changes while you select: **✕** leaves selection, the title says how many are selected, and the **⋯** holds the same
actions and **Select all**. Choosing who does a task is for Members and Admins, so a Planner isn't offered **Assign agent…**; a Viewer has nothing to tick.

## Add a task

1. Select **New task**.
2. The **New task** page is shaped like a task's own page. On the left are a required **Title** and a **Description**.
   The description is Markdown with a toolbar; paste or drop an image to attach it.
3. On the right are the details, all optional. A new task is of the type **Task**, in **Backlog**. You can choose its **Project**, **Type**,
   **Status**, **Sprint**, **Parent**, **Milestone** and **Products**; when it is **Due**; its custom fields and its **Priority**. Members and Admins also choose
   the **Agent**, its **Model**, when it **Starts** (a time to run at) and, where the project has a workspace that uses Git, a **Code workspace**, which starts at **None**.
4. Select **Create task** to open the new task, or tick **Create more** to stay on a fresh page.

A task added from a board's column starts in that column, at the bottom of the project's order.

## Open a task

Select a task to open it. Every type has the same page. The title and the description are text you can select and copy; each has **✎ Edit** at its right. A title being edited wraps onto more lines, with **Cancel** and **Save** under it; **Enter** saves it and **Esc** cancels. The description sits flush under the title, headed with who last changed it and when (or who wrote it, when it hasn't been changed since). While you edit it, it becomes a bordered card whose header keeps **Cancel** and **Save**; the box is half the window high and scrolls, its grip drags it to any height (remembered on that device), **⌘↵** (**Ctrl+↵**) saves, and **⤢** spreads it over the page until **⤡** or **Esc**, which keeps what you wrote. Under the title are the task's type, its key and **At risk** when it is, as on every list and card; the type is changed in the details. Below the description, in order:

- **Now**, while there is something to say: the run that is going, a request or a question waiting for you, why the last run failed, or its result. A task that has never run and waits for nothing has none.
- **Questions**, while any is open: what an agent asked about this task, yours first. Select one to open it. It may link to a page to look at first: answering changes nothing on that page. Choose an option, or several where it says **Choose any that apply**, or write your own answer, or select **Dismiss**,
  or **Not me** when somebody else has to answer it. Only the person asked can do so. If they leave, or can no longer see the project, the question goes back to the agent, and the task carries on. One that holds up work says so wherever the task is listed: "Waiting for you and Sam". Once
  answered, a question and its answer stay in **Activity**. An agent can withdraw a question that needs no answer any more: it leaves your lists, and **Activity** says so, with why. What you were writing stays on the screen.
- **Progress** and **Subtasks**: see [Plan across projects](plan-across-projects.md#break-a-task-down).
- Four tabs: **Comments** (below); **Activity**, everything that happened to the task, newest first; **Runs**, every run of the task, newest
  first; and **Files**, what its runs wrote (see [A task's files](task-files.md)).

The details are beside them, with the task's actions at the top:

| Detail | What it sets |
|---|---|
| **Owner** | The one person the task is for. A run has the access of whoever started it, or the owner's if nobody did, and the same person is told when it asks for an approval, which any Member or Admin can answer. Any Member or Admin can choose another owner, and **Activity** says who did. A start an agent makes then waits until the new owner has read the task: see [When a task has a new owner](starting-work.md#when-a-task-has-a-new-owner) |
| **Agent**, **Model** | The agent that does the work for the owner, if any: one of the project's, or a connected agent. The model is for the project's own agents, which are the ones that run here. See [Who does a task](#who-does-a-task) |
| **Worked on by** | Everyone who ran the task or changed it. It fills itself in |
| **Type**, **Status** | What kind of work it is, and where it stands. Changing the status changes the task state |
| **Sprint** | The sprint it is planned in |
| **Parent**, **Milestone**, **Blocked by** | What it is part of, what it is due for and what it waits on, each in any project: see [Plan across projects](plan-across-projects.md) |
| **Due**, **Starts** | The date it is due, with **At risk** and why under it when that is after its milestone; and the time **Run at…** sets |
| **Products** | The products it is for, from those its project works on: see [Products](products.md#say-which-products-a-task-is-for) |
| **Fields** | The project's custom fields |
| **Priority** | **High**, **Medium** or **Low** |
| **Code workspace** | One of the project's workspaces that use Git. Its runs then change the code there, on a branch of their own that you merge into main. It starts at **None**; the task keeps its own folder either way. Shown only where the project has such a workspace, or the task has one already |
| **Created by** | Who made it |

**Owner** and **Agent** are a Member's or an Admin's to change, and **Model**, **Worked on by**, **Starts**, **Code workspace**, **Now**, **Runs** and **Files** show only to them.

The one filled button is **Run**, **Stop**, **Review**, **Answer** or **Run again**, whichever fits where the task is.
**Run** opens **Run now** and **Run at…**: see [Starting work](starting-work.md). Beside it are **Talk** and **⋯**, which holds **Run again** (on a
finished task), **Move to top**, **Move to bottom**, **Copy link**, **Archive** (or **Unarchive**) and **Delete…**. A Planner can delete a task only
while it has never run and has no conversation.

### Who does a task

Every task has one **Owner**, a person. It can also have an **Agent**, which does the work for them. With **No agent**, the owner
does it themselves.

- **To share the work, break the task down.** Make a subtask for each part somebody else does: it has its own owner, agent and
  status. See [Break a task down](plan-across-projects.md#break-a-task-down).
- **To pass the whole task on, choose another owner.** The owner before them is under **Activity**.
- **To choose the agent**, select it under **Agent** in the details. For several tasks, tick them in the list and select
  **Assign agent…**. It starts nothing. If somebody else changes the agent while you choose, HQ says so and changes nothing.
- **When an agent needs a person, it asks a question.** The task stays with the agent, and shows whom it waits for
  under **Questions**.
- **A connected agent puts itself on a task**, and shows by its name and whose it is, such as "Claude Code, for Avery". It works
  where that person runs it, so the task can't be run or given a start time in HQ until you choose one of the project's agents.
  If its connection is revoked, the task has no agent, and its owner stays.
- **An agent can ask you a question while it works on a task.** Its run then ends, and the task waits for the answer: it says so, and
  the question is in **Questions** on the task and on Home. Once it is answered, dismissed or sent back, a new run carries on with what
  was said. **Stop waiting** on the task lets it go without the answer: the question stays open, and the agent gets the answer the next
  time it runs the task.
- **A connected agent can say how its work goes**: running, needs you or stopped. Its picture then carries the same rings as a
  run, and the task's page says where it runs, with **Open its session** when it gave a link. HQ can't stop it or talk to it, and knows only
  what it says: after 10 minutes of silence, a running one shows when it was **last heard from** instead. If you choose one of the
  project's agents while it last said it was running, HQ asks first, since both may do the same work.
  When what it needs is a question it asked, only the question waits for you, and Home and the Overview ask nothing more of you once you answer. The task's own page says
  what the agent last reported, until it reports again.

### Comments

Comments are where people talk about a task. Everyone who sees the task reads them and can write, Viewers included.

- **By topic.** Each comment is its author's name, when, and its words beside their avatar, on a line that joins a topic's comments; a line divides one topic from the next. **Start a new topic** is at the top. Open topics come next, the one with the latest activity first: being started, a reply, or being reopened by a reply. Resolved ones follow, the last resolved first. The order is set when you open the task, so nothing moves while you read; a topic started meanwhile shows on top.
- **Reply**, a button at a topic's end, and **Start a new topic** at the top, open the same editor as the description's, a few lines high: its header holds **Cancel** and **Reply** or **Comment**, and **⌘↵** (**Ctrl+↵**) sends. **Edit** on a comment opens it too, with **Save**. **@** names someone. A new topic's box or a reply's that you leave empty closes by itself; one with words in it stays, and an edit stays open until you save or cancel it.
- **Name someone** with **@**. They are told once, with a link to the topic, and the **Notifications** bell counts it until they have seen it. An agent can't be named: a comment never starts anything.
- **Resolve** a topic when it is settled. It folds to one line and goes after the open ones. **Reopen** it, or just reply, to bring it back.
- A topic's **⋯** has **Copy link** and, if you plan in the project, **Make it a subtask**, which starts a subtask from what was said. You can **Edit** and
  **Remove** what you wrote. A first comment that has replies can't be removed. A project's administrators can remove anyone's.

**Agents don't comment from a run.** What a run achieved is its result, kept with the run under **Runs**. To tell everyone, select
**Share as a comment** there. The result goes in your comment box, where you can change it; nothing is posted until you select **Comment**.
Read it first: people who can't see the project's work will. An agent does write a comment when you ask it to in a conversation, and it shows as the
agent's, for you.

Every run of the task reads the comments, as what people said. What the agent must do belongs in the description.

Comments on a *file* are something else: see [Comments](comments.md).

### Talk about a task

**Talk** puts the task's conversation with its agent in the panel beside the page. The project's Members and Admins
share it. Work you ask for there is a run of the task. To keep something the conversation decided, select
**Save to the task** under a message: it goes in your comment box on the task, where you can change it before you post it. Only
a project administrator can delete a task's conversation.

## Task types and custom fields

Both are set up in a project's **Settings**, in the tabs **Task types** and **Custom fields**. Members and Admins of
the project can change them.

- **Task types** lists the types. **New task type** makes one, blank or from a [task template](../agents/library.md#task-templates).
  Open a type to name it, add and rename its statuses, choose the task state each one sits in, give each a
  colour, and put them in order. A status that holds tasks can't be removed: move them first. Nor can the last one in a state.
- **Custom fields** lists the project's fields. **New field** makes one with its first options. A field is a single
  choice (one option or none) and is an extra way to look at tasks on a [board](boards.md); it never changes a task's
  state. **Add option** adds a choice to a field.

Both tabs have **Publish as task template…** (or **Propose as task template…**) in the **⋯** menu, to share the
project's types and fields through the Library.

## On a phone

The top bar holds the menu (or **Back**), the title, chat and one **⋯**. The screen's actions are behind the **⋯**, the
main one first. A form such as **New task** is a page of its own, with **✕**, the title and one filled button.
