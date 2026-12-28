# Conversations

A **conversation** is a person talking with an agent, held in hq. The agent answers at the speed of conversation
while it starts longer work in the background and tells the person when that work is done.

```mermaid
flowchart LR
    P["A person"] -->|"a message, typed or spoken"| C["Conversation, held in hq"]
    C --> L["The lead: the agent as it talks, answering by direct model calls from hq"]
    L -->|"quick tools: read a task, list a board"| HQ["hq's own operations"]
    L -->|"a brief"| W["A worker: the same agent in a boundary, on that boundary's site"]
    L -->|"create or run a task"| T["A task for the project"]
    W -->|"result"| C
    T -->|"result"| C
    W --> H["Helpers: the harness's own subagents"]
```

## The lead, workers and helpers

| | What it is | Where it runs |
|---|---|---|
| **Lead** | The agent as it talks in a conversation: its words, its choices, which place gets work | In hq, by direct calls to a model, with no harness and no container |
| **Worker** | The same agent working in one boundary: a harness session (Claude Code or OpenCode) with that boundary's authority | On the site that holds the boundary |
| **Helper** | A subagent a worker starts through its harness, in a context of its own | Inside the worker's run |
| **Executor** | Not the agent, and no model: the site carrying out an approved [workflow](../workflows/workflows.md)'s steps exactly as written, the only role that holds a secret | On the site that holds the place's storage, a fresh container per step |

The agent keeps one identity. The lead speaks of its background work as its own, in the first person: *I'm checking
the README now*, never *I passed it to a worker*. What is Agenthix's own is only the split between talking and
working; fanning work out inside a boundary is the harness's. A conversation that only talks never starts a worker.
When the agent needs a secret — to push, to deploy — it runs a workflow, and the run shows as a card of its own: fixed
steps, not the agent thinking.

A worker is **standing**: one per conversation, per boundary it has worked in, per person it works for. It is made the
first time the conversation sends work to that boundary and reused for every later brief there. It is an
`AgentSession` row marked with its conversation, listed nowhere as a conversation of its own. Briefs to one
worker run one at a time; a second waits as *queued*. A worker whose context has passed 70% of its model's window is
replaced by a fresh session between briefs, never during one ([long conversations](long-conversations.md#workers)).

## Where a conversation lives

A conversation has one **home**, which decides three things and nothing else: where agents work when a request names no
place, which billing profile pays for the lead's and the agents' replies (each attributed to the person asked), and where its
artefacts are listed. A home is a person's own space or a project, an admin may change it, and a task's conversation is
homed in its task's project. **The home never decides who may join.**

| Home | Read and spoken in by | Cost of talk belongs to | Listed in |
|---|---|---|---|
| **A person's own space** (Chat) | Its members: the person who opened it, and anyone they add | The organisation's default billing profile | Chat |
| **A project** | Its members. One who doesn't have the project's work, such as a Viewer, a Planner or someone outside it, is shown what people write and nothing drawn from the project, and is answered in their own space | The project's billing profile | The project's conversations |
| **A task** | The team: the project's Members and Admins read it and speak. A Viewer and a Planner don't see it | The project's billing profile | The task's page, and a mark on the task's card on the board |

A personal or project conversation is read only by its **members**, administrators of the organisation or the project
included; anyone else is told it does not exist ([ADR-0041](../../adr/adr-0041-chat-session-privacy.md),
[ADR-0209](../../adr/adr-0209-a-conversation-has-its-own-members-and-admins-never-without-an-admin.md)); hq decides it before reading anything. Anyone in the
organisation can be added to any conversation; an agent joins only where it can answer in the home (any agent in a person's
own space, one assigned to the project in a project). A conversation with one person in it reads and behaves
as a chat always did.

Which agent a new conversation starts with is the person's **primary agent** (**Kernel** to begin with, changed in
Settings); a picker offers the others the home allows, and the person can start it **With** other people, or with people
only, which is homed in their own space and runs no agent until one joins. One starts from the message box of Chat, a
project or Home; from one of Home's first suggestions, with the built-in agent in the person's own space; or from an
agent's page, with that agent in the person's own space. *New conversation* on an agent's card or on the Agents screen opens
the box of the place the person is in (Chat elsewhere) with that agent picked.

A person has one conversation open at a time, and it is shown in **Chat**, the right panel's view of it, beside every page, not on the page of its place: moving about hq never closes or changes it, and a new one begins as a draft in the panel's New view, with *With* and *Where* to choose from ([places](../projects/places.md#the-docked-conversation)). Where it is shown does not change the place it belongs to.

The home is where the lead reads directly (the place's tasks, board and knowledge), with that place's authority.

### Members and admins

**Members** shows who is in a conversation, people and agents. Any member adds a person (**Add people**) or an agent, and
mentioning an agent in the main conversation adds it where it can answer in the home. When work is refused because the agent is not in the project the person asks in,
hq shows a card, to a person who may start work there, that assigns the agent to it. Only an **admin** removes someone else
or makes someone an admin (**Make admin**); an agent is a member that answers and is never an admin. A conversation is never
without an admin: when the last one leaves, the longest-standing person still in the organisation becomes one. **Leave**
removes the person; the last person to leave deletes the conversation, after a confirmation that says so. An admin can
**Change home**: nothing already written moves, so nobody gains the old home's records or loses their own. Adding a person
who cannot read some of what is already there warns the adder first (naming only the places the adder can access), and the newcomer is told once, in their own Private
channel, that earlier messages are not shown to them, without a count or any name they may not already know.

An admin can also turn on **Agents answer only when mentioned**; with it on, an agent answers a message only when it is
named in it, or when only one person reads the part (below).

### Parts, channels and who reads what

Every message, result and file records the places its content came from, and **a person reads a record only if they can
access every one of those places**, checked at every read. When everyone in the conversation can access them, the record is
in the **main conversation**, where everyone reads it: what people say to each other, plain talk, shared items, and work
from places every member can access. When someone cannot, hq writes it in the **channel** of a place they cannot access,
opened the first time it is needed, and only members who can access that place read it. A reader sees a channel's messages
in the one timeline, in a block marked, for example, *Payments only*; a member who cannot access Payments sees a person's
own request in the main conversation, and one line saying the answer is in Payments and who can see it, and nothing of the
work. A conversation that has no such place has no channels, and looks and behaves as one thread.

A person's own space is their **Private channel**, marked **Only you**: only that person and the agents answering them read
it. It is where work in their own space lands, and where hq offers a memory that matches: **Use it here** shares it in the main
conversation as their own message, **Not now** leaves it. A person's memory is used only where they are the only reader: a
conversation with no other person, or their own Private channel. In a conversation of several, no worker is given it, and a memory
reaches the main conversation only by that choice.

**Share** is the only way from a channel into the main conversation, and it is a person's act. **Share…**, offered on a
message in a block, shows a preview that names who will see it, including people who cannot access where it came from, and
only then posts it under the sharer's own name, labelled with where it came from. Only the words cross (an agent's or a
person's text, a result card's title and summary); a link back, files, comments and the source's number or time stay behind.
Sharing an artefact copies its files into a snapshot that does not follow later changes. A share is not a request: no agent
acts on it, and agents have no Share. **Copy to…** writes a copy into the item's own place, and an agent's copy goes there
too.

### Which agent answers

A message that mentions an agent goes straight to it. Where only one person reads the part, every message goes to the
conversation's agent, as it always did. Otherwise **the lead** decides, on a light model, which of the conversation's agents
should answer: none, one, or several, which then answer one after another in the main conversation (in a channel, only the
first). If it cannot decide, the conversation's own agent answers, so a message is never left unanswered by a fault. A
conversation of people only has no agent and runs no model. A person who leaves is answered no more: their messages still
waiting are set aside, and work started for them stops.

### Someone else's run

Any member who may start runs may **stop, steer, approve or deny** a teammate's task run, from the run or the task's page.
**Steer** sends a person's message into a run that is going; the run stays its starter's, and it works for a run on the Claude
harness. Each act is recorded under the person's name in the task's conversation, and a worker of a conversation stopped by
someone other than its person is recorded beside it.

### A conversation's places

A conversation keeps **no list of places**. Reaching a place is something a person asks for, one request at a time, and
the request is checked against that person:

- **Asking for work in a place** starts it there, for them, if they are a member of that place, the agent is assigned there
  and the tool is allowed there. A request that names no place runs in the home, or in the person's own space when they
  cannot work in the home, where its results are theirs alone. Nothing is added up across people or places, and a worker
  holds only its own boundary's authority and sees only that place's knowledge. A refusal is said in words ("you're not a
  member of Finance").
- **What the lead reads itself** is limited to the places every reader of the part it answers in can access, plus the
  organisation's knowledge and the platform guide, which are always in reach. In the main conversation it may start work for
  the person who asks in a place some members cannot access, but it does not read that place; the result goes to that place's
  channel, and the asker reads it there or shares it.
- **The lead is told its places** at the start of each turn, by the names the person sees (**Your space** for their default
  personal project, any other personal project by its own name): where work runs when none is named, and the places the
  conversation has already used that they can open. It is told that finding nothing in a place it cannot search does not
  mean the place is empty. A search that finds nothing names the places it searched.
- **A task's conversation** works only in its task's project; any other place is out of reach there, and the lead says so.

### A task's conversation

A task has at most one conversation, created when someone first writes on its page. Its lead is **the task's agent,
whoever that is now**: reassign the task and the thread goes on with the new agent, with a quiet line, and the agent
recalls under its own memory scopes. An unassigned task has no lead, so its thread is read-only until one is assigned.
Work started from the thread is always a run of the task, with the person's ask as its brief. Every run of the task
(a person's Run, a Run at… time, an agent's start) leaves a card in the thread and a report, so the thread is the task's
running story. Comments stay the task page's channel. It archives with its task, closes when the task is deleted, and only
a project administrator deletes or archives it by hand. Each message shows its author once more than one person has spoken; a turn acts as
the author of the message it answers, and two people asking get two turns.

## A turn

The lead speaks in **turns**. A turn is a short loop of steps: one model call; if the model asks for tools they run at
once and the results go back for the next step; until the model answers in words. At most **one turn owns a
conversation at a time**, across hq's processes: a lock on the conversation, with a lease the running turn renews.

- **Messages queue durably.** A message sent while a reply is being written is stored and waits, shown as waiting with
  **Send now** and **Cancel**. By the sender's setting (`UserSettings.busyConversationMode`) it waits (**Wait**, the
  default) or stops the running reply first (**Interrupt**). Consecutive messages by one author go into one turn; a
  change of author is a new turn. A restart loses none.
- **Each turn is told the date and time** in the person's time zone (UTC when they have none), so "tomorrow at 9"
  means something.
- **The record keeps what the lead looked at.** A reply that looked something up carries its steps. On screen they are
  the **thinking pill** beside the agent's name: *Thinking · 6 s* with a pulsing dot while it works, *Thought for 6 s*
  after, with *started N* or *set N* if the reply started work or set a task for a time. Select it to see each step as
  one line with its time.
- **A reply that runs long moves to the background.** After 4 steps that looked something up, the model is called once
  more. Only if that call asks for more tools does hq itself start the rest as work in the conversation's own place,
  the brief being the person's message and what has been found so far, and end the reply with one fixed line:
  *That's taking longer than I expected — I'm working on it in the background, and I'll tell you as soon as I have
  it.* No model call writes it. A call that answers in words instead ends the reply as any other does, so the fixed
  line never follows an answer. Where work cannot be started there, the next call is words only. A turn takes at most
  8 steps, and its last is always words.
- **A reply that starts work ends there.** The work's card answers; the model is not called again. The agent always
  says in the same step what it has started, and if it does not, hq writes a fixed line.
- **Stop** cancels the running turn; what it had written stays, marked as stopped.
- **A failed turn** keeps what it had streamed and says why in plain words. If hq restarts mid-reply, the turn is
  failed with that reason and the person's message waits for another.

## Tools and the two kinds of work

Every Agenthix tool is defined once, in hq, behind one permission check. A worker reaches them through its site's
endpoint; the lead calls them in process, with a capability minted for the turn that carries the author of the message
being answered and that person's tool permissions. A tool set to *ask* is not called: the lead asks for it, with a
reason, and the call waits for an answer.

| Kind | Examples | How it goes |
|---|---|---|
| **Quick tools** — no model in them | Read a task, list a board, read a file in a workspace, a connected service's tools | Called directly. The turn waits up to **4 seconds**; past that the same call is **detached**: it carries on, its result arrives later as a card, and the lead says once that it is taking a moment. Nothing is cancelled or run twice. A result over **16,000 characters** is cut, and the lead is told to brief a worker for the rest |
| **Work** — a model is in it or behind it | `start_work` (a brief to a boundary), `run_task`, `create_task` | Background at once: an **operation** is created, and the result comes back as a completion |

The lead's own tools are `start_work`, `create_task`, `run_task`, `cancel_operation`, `answer_approval`, `ledger`,
`recall`, `remember`, `forget`, `expand` and `messages`, and the knowledge tools `search_knowledge`, `read_knowledge`,
`write_knowledge`, `edit_knowledge` and `delete_knowledge`, besides hq's task, board and project
tools. `recall` searches memory only; knowledge is searched with `search_knowledge`
([knowledge](../knowledge/knowledge.md)). The change tools are offered only in a turn that answers a person. A worker gets
the platform tools too, and `set_result`, with which a run states what it achieved; a task's run can also `ask_agent` ([below](#agents-asking-agents)) and `ask_question`, which asks a person: the task waits for the answer, and a new run starts with it.

`create_task` is three asks: *now* (started for its agent, as the person asked), *later* (Backlog, nothing runs) and *at a time* (a Run at… time). A task
set for a time is done in the turn that sets it: its card shows the time, and nothing comes back to the conversation
about it.

## Operations, results and the work bar

An **operation** is one piece of work the conversation commissioned: a brief to a worker, a task, or a detached call.
One set of states serves every kind: *waiting for approval*, *accepted*, *queued*, *running*, *uncertain* (hq's own
outside call was cut by a restart, and is being reconciled), then *completed*, *failed*, *cancelled* or *detached*
(severed from a deleted conversation; a task operation only).

```mermaid
stateDiagram-v2
    [*] --> QUEUED: a brief or task waits its turn
    [*] --> RUNNING: a quick tool, called now
    [*] --> WAITING_FOR_APPROVAL: the lead's own tool, at ask
    QUEUED --> ACCEPTED: the worker takes it
    ACCEPTED --> RUNNING: the run starts
    RUNNING --> WAITING_FOR_APPROVAL: the run asks for an okay
    WAITING_FOR_APPROVAL --> ACCEPTED: approved, a worker continues in a new run
    WAITING_FOR_APPROVAL --> RUNNING: approved, the lead's own call runs now
    WAITING_FOR_APPROVAL --> CANCELLED: the lead's own call declined
    RUNNING --> UNCERTAIN: hq restarted mid-call
    UNCERTAIN --> RUNNING: reconciled
    RUNNING --> COMPLETED
    RUNNING --> FAILED
    RUNNING --> CANCELLED: Stop
    COMPLETED --> [*]
    FAILED --> [*]
    CANCELLED --> [*]
```

- **The work bar** is the last thing in the thread, above the message box: one line, *4 working · 2 need you*, which
  opens to a list with requests for the person's okay first. A row shows what the work is and where, how it goes, one
  line per live helper written as a path (*Shop · Profile the image pipeline · Measure resize times*), and **Stop**.
  It opens by itself when a request arrives and is absent when nothing is live. There is no count in the header and no
  sheet.
- **A completion is a card** in the thread (*title · the one-line result · View results*), which opens the run's work,
  fetched from its site then. A completion's card heads the agent's reply to it.
- **A result belongs to a run.** A run states its result with `set_result`; hq keeps it (`RunResult`), and a task's
  latest is on the task. A run that ends without stating one says so, and the card shows its last words instead.
- **Every completion gets one reply**, a *report turn* that speaks and starts no work, whether or not the person is
  there; completions that arrive together share it, and the notification carries its first line. Only a sequence the
  person already authorised ("investigate, then create the task") continues with work, as a *continuation turn*
  acting as that person, if its checks still pass. A conversation closed meanwhile takes no turn, and the person is
  told the result's one line.
- **Stop** is on a row of the work bar for anyone who may stop that work: the person it is for, a member who may start runs
  for a task's run, or someone who may work in the place for another person's worker, and the row says who the work is
  for. The lead has `cancel_operation` for when the person says
  so. A stopped worker's partial output stays on its run.

### Approvals

A tool at *ask* never pauses a turn. The lead's own tool: an operation waits for approval, with a card saying what it
does, why, who asks and in which boundary (the work bar row shows what would run, the work and the reason). A worker's harness: the run ends asking, as a run that asks does today, and
the answer continues it in a new run of the same session. Either way the request is a row in the work bar with
**Approve** and **Decline** (a note is optional). A request takes no turn of its own: the agent says nothing when one
arrives. The answer is a message, and the lead replies to it only when no result will follow; when one will, its one
reply covers the answer.

**Whoever answers must pass the same checks as the asker**: a member of the operation's boundary, the tool not *never*
for them. The answerer is named on the card. In voice a spoken yes counts only after the lead has read the action back
([voice](voice.md#approval-by-voice)). A request nobody answers stays waiting; nothing times it out.

## Which model, and who pays

Turns are direct model calls through one adapter, made by HQ with a key from the organisation's
[providers](../providers/providers.md): nobody brings a key to a conversation. The organisation's providers pay, and each
call is costed to the billing profile of the conversation's home ([billing](../billing/billing.md)). A person's own
Claude subscription stays a credential of work on a site (their space and their personal projects) and never pays for a
turn. Paying with a person's ChatGPT plan is designed but not built: it waits on a client id from the vendor.

The **talking model** is fixed when the first turn is answered, from the agent's own default model, else the
organisation's ([models](../models/models.md)). The person changes it at any time from the **model picker** in the message
box's plus menu, which lists the models that may run here: the organisation's, the agent's, the project's and the
person's [lists](../models/lists.md) all narrow it, and it opens on **Automatic**, where each agent answers on its own
model. In a conversation with several people, **a pick is each person's own**: it answers that person's messages, from every
agent that answers them where the lists allow it (an agent whose lists do not allow it answers on its own model instead),
is shown only to them, and never changes the answers to anyone else's. Switching writes a quiet line only they see. Every
answer shows the model that wrote it. A switch costs one reply that reads the conversation again. A conversation of people
only has no picker, and a task's thread has none either: it talks on its agent's default model. A conversation is never
switched silently: if its provider stops working or its model stops being allowed, it says what is missing, offers the
same model via another provider or the default, and waits for the person to accept. Titles and summaries use the
conversation's own model, and so does the work the lead hands off: the pick of the person asked sets the model of the lead
and its workers for that request. The lead names a worker's model only when the person's instruction does. Work whose place
rules the conversation's model out, or whose provider is not working, runs on the next allowed, and its run's page says so.
A pick applies to later replies and later work; a worker already running is not switched. A task the lead creates takes the
pick into its own Model field unless the person names another, and a task with no model of its own that the lead runs takes
it for that run ([models](../models/models.md#choosing-a-model-as-a-person)).

A person's own Claude subscription serves their workers only in their own space and personal projects, and only while no one
else is in the conversation: once someone joins a conversation homed in their space, its work runs on the organisation's
providers, and a quiet line says so once to everyone in it.

## Memory

The lead reads memory by meaning, not as a whole: before each turn hq looks for items that match the message and either
includes them or hints at them; the lead can `recall`, `remember` and `forget`. Workers get what memory found for their
brief as a file and can recall the rest. [Memory](../memory/memory.md) has the scopes, the ranking, and how memory differs from
[knowledge](../knowledge/knowledge.md), which the lead and workers search and read by other tools. When a person
corrects what a knowledge page says, the lead changes the page and does not also remember the correction.

## Agents asking agents

A task's run can ask another agent of the same project a question with `ask_agent`, on behalf of the person the run is
for, and then ends its turn: its task waits, and a new run starts with the answer. The questions and answers are written in
one **agent conversation** for the task, an ordinary project conversation whose one member is that person, listed for them
as *My agent conversations* in the project's Conversations; each answer is named by the agent that gave it and links to the
run that wrote it (*run ›*). The asked agent answers in a read-only run that runs as the project, with no person's sign-ins
or memory, nothing it can change, and no network. Only an agent in the run's own project can be asked: an agent in another
project is refused in the same words as one that is not there. A task's agent conversation has a cap of exchanges (20 by
default); when it is reached the task says so, and **Stop waiting** on the task cancels what is open without losing anything.

## Artefacts, attachments and comments

An **artefact** is what an agent makes to show people in a conversation, such as a page, a document or a diagram: a card in
the thread opens it in the full-screen viewer. A person can add **photos and files** to a message, which belong to the
conversation and are kept with it, and a person can **comment** on a part of an artefact, an attachment or a file in a place;
a comment is sent to a conversation when its author chooses, and an agent of that conversation can read it and reply, and
move the comment's pin when its change moved the part. All three are read by the same rule as a message, so they show in
the part their source places belong to. A deleted artefact stays in Recently deleted for 30 days. How files reach people
is [file sharing](../file-sharing/file-sharing.md).

## Closing, archiving, deleting

| | What it means |
|---|---|
| **Closed** | Final: the person left the project or organisation, or the project (or a task's thread's task) was deleted. The history stays; the message box gives way to *start a new conversation with this agent*. Closing declines its workers' waiting requests; a task's request stays on the task |
| **Archived** | Hidden, not closed. A conversation idle for the organisation's number of days (90 by default) is archived unless it is kept out of archiving, has work or a reply going on, or is a task's thread. It returns when reopened, or when a completion or request arrives |
| **Deleted** | By an admin of the conversation (a project administrator for a task's thread), after a confirm that names what goes and offers **Archive** beside **Delete**. Its worker operations are stopped and its workers' sessions ended on their sites (a site that cannot be reached refuses the delete); its task operations are detached and the tasks stay |
| **From before** | A chat held on a site before the conversations held in hq is not carried over: no list shows it, its session address goes to Chat, and anything sent into it is refused. Its row is left as it is |

Conversations are found again from the conversation's menu: **Summarise now**, **Keep out of archiving** and **Show its
runs**, which opens the Runs screen on the conversation.

## What the thread shows

Prose first; everything else is one quiet line or a one-line card that opens. A message is a bubble with **Copy** under
the agent's reply. The rest: the thinking pill; **action lines** for something a tool changed, with **Show in Tasks** and
the like opening the tool with the item marked (a memory opens **Settings › Memory**); task cards; completion cards;
failure cards with the reason; the summarised marker ([long conversations](long-conversations.md)); quiet lines for a
voice start and end, a model switch and a lead taking over; and a **shown part** (a diagram, table or code the agent
wants seen) as a card in voice and inline otherwise.

## Where in the code

| Concern | Path |
|---|---|
| The record, rows, reading rule | `hq/src/conversations/store/`, `readingRule.ts`, `hq/schema.prisma` (`Conversation`, `ConversationMessage`) |
| The coordinator: turns, lock, queue, mailbox | `hq/src/conversations/coordinator/` |
| Workers, tasks and tool calls as operations | `hq/src/conversations/work/` |
| A task's thread | `hq/src/conversations/taskThread/` |
| The model a conversation talks on and the picker | `hq/src/conversations/access/`, `modelChoice.ts`; the rule `hq/src/routing/` ([models](../models/models.md)) |
| Screens | `hq/src/conversations/components/`, `pages/`, `hooks/` |
| Work admitted per place, and what the lead is told of places | `hq/src/conversations/work/boundaries.ts`, `places.ts`, `placesUsed.ts`, `lead/placesBlock.ts` |
| Members, parts and the reading rule | `hq/src/conversations/members/`, `store/routing.ts`; `hq/schema.prisma` (`ConversationMember`, `ConversationChannel`) |
| Share, and which agent answers | `hq/src/conversations/sharing/`, `answering/` |
| Agent conversations | `hq/src/conversations/agentConversations/` |
| Artefacts, attachments, comments | `hq/src/artefacts/`, `hq/src/conversations/attachments/`, `hq/src/comments/` |
| Archive, deleting, closing | `hq/src/conversations/archive/`, `work/deleting.ts`, `closing.ts` |

How the parts fit together as a system: [the conversation layer](../../architecture/conversation-layer.md).

## Decisions behind this

[ADR-0041](../../adr/adr-0041-chat-session-privacy.md),
[ADR-0075](../../adr/adr-0075-work-in-a-boundary-runs-in-parallel-only-a-conversation-is-ordered.md),
[ADR-0082](../../adr/adr-0082-a-conversation-acts-with-its-current-turns-authority.md),
[ADR-0096](../../adr/adr-0096-a-conversation-belongs-to-a-place.md),
[ADR-0101](../../adr/adr-0101-a-run-is-bounded-by-the-person-it-is-for.md),
[ADR-0206](../../adr/adr-0206-every-record-of-a-conversation-carries-its-source-place.md),
[ADR-0207](../../adr/adr-0207-a-conversation-reaches-the-places-its-askers-can-access-contained-by-a-conversations-channel.md),
[ADR-0208](../../adr/adr-0208-every-conversation-has-a-home-which-never-decides-who-may-join.md),
[ADR-0209](../../adr/adr-0209-a-conversation-has-its-own-members-and-admins-never-without-an-admin.md).
