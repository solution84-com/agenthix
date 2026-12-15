# The conversation layer

How a conversation is answered from hq while its longer work runs on sites. [The concept](../concepts/conversations/conversations.md)
says what a conversation is to a person; this page says how it is built.

```mermaid
flowchart LR
    BR["Browser"] -->|"actions; Socket.io room conversation:id"| ADM["Admission"]
    subgraph HQ ["hq"]
        ADM --> REC[("The record: messages, turns, operations, segments, ledger")]
        REC --> CO["Coordinator: one turn at a time per conversation"]
        CO --> CTX["Context assembly"]
        MEM["Memory probe"] --> CTX
        CTX --> MOD["Model adapter, direct to the provider"]
        MOD --> CO
        CO <-->|"in process, with the turn's capability"| TOOLS["hq's own operations"]
        CO --> WORK["Operations: workers, tasks, detached calls"]
        WORK --> MB["Mailbox: completions and requests become cards"]
        MB --> CO
    end
    MOD --> PRV["Model provider"]
    WORK <-->|"control channel: run.dispatch, run.status"| SITE["Execution Site: standing worker, a harness session in a container"]
    TOOLS --> KN["Knowledge tools: search, read, write, edit, delete"]
    KN --> SITEK["location.*Knowledge: a place's pages, asked of its site, and the guide in hq's image"]
    CO --> PLC["Each turn's reach: the places its asker can access, cut to the part it answers in"]
    PLC -.->|"limit"| KN
    PLC -.->|"limit"| WORK
```

**What is new here is that hq answers.** hq still starts no harness and touches no site's disk. But the reply a person
reads in a conversation is produced in hq's own process, by a direct call to a model provider, and hq holds the words of
the conversation in its database. A site is asked only for work (a harness run), for a place's knowledge, and for a
run's detail when a person opens it.

**In a demo, the model is scripted.** With `DEMO_MODE` set, the adapter is given a scripted model in place of the provider's: it picks a reply by matching the message to a script and calls hq's own tools as the script says, and no provider is called ([ADR-0186](../adr/adr-0186-a-demo-is-a-setting-of-the-install.md)).

## The record

hq's database holds the conversation (`hq/schema.prisma`):

| Table | A row is |
|---|---|
| `Conversation` | One thread: its home (`PERSON`, `PROJECT` or `TASK`), who opened it, its agent (read from the task for a task's thread), status (`ACTIVE`, `ARCHIVED`, `CLOSED`) and closed reason, the talking model and the access it opened on, whether its agents answer only when mentioned, who holds voice, the one-turn lock and its lease, and the ledger |
| `ConversationMessage` | One thing said, numbered 1, 2, 3 with no gaps (`seq`): a role (person, agent or platform) and a kind (`TEXT`, `OPERATION_STARTED`, `ACTION`, `TASK`, `RESULT`, `APPROVAL_REQUEST`, `APPROVAL_ANSWER`, `SUMMARISED`, `VOICE_STARTED`, `VOICE_ENDED`, `FAILED`, `NOTICE`). A person's message carries the id its browser gave it, so sending twice stores it once; it is `WAITING` while a reply runs and `TAKEN` when a turn answers it. Every message and operation carries its **source places** (the places its content came from; what came from a project's tasks alone, and nothing of its work, is marked apart, as `tasks:<project>`) and the part it shows in, the main conversation or one channel, each numbered on its own |
| `InferenceTurn` | One direct-inference turn: state, what started it (a message, a report, a continuation), the person it acts as, model, usage and timings |
| `Operation` | One piece of work commissioned: kind (`WORKER`, `TASK`, `TOOL`), mode, brief, target boundary, state, result, the site and run or the task that carries it, an idempotency key and what it may continue with |
| `ConversationMember` | One person or agent in a conversation that has members of its own (none for a task's conversation, whose readers are its project's Members and Admins): a role (`ADMIN` or `MEMBER`; an agent is always a member), who added them and when, and a person's own pick of model |
| `ConversationChannel` | One part of a conversation beside the main one, for one place that not every member can access, opened by hq the first time a record must go there; it holds its own message numbers |
| `ConversationFloor` | One agent still to answer messages that several agents answer, waiting its turn |
| `ConversationArtefact` | What an agent made to show people: its kind, entry file, the part it shows in, its source places and its published files' content id; the files are in hq's conversation store |
| `ConversationAttachment` | A photo or file a person added to a message, kept by id with its file in the same store |
| `Comment`, `CommentReply`, `CommentSend` | A comment on one part of an artefact, an attachment or a place's file, the replies in its thread, and where it was sent |
| `AgentConversation`, `AgentAsk` | An agent conversation (below): the one a task's runs ask other agents in, and each ask in it |
| `ConversationPlace` | Deprecated: the places a person once added. It is only read, as places a conversation already used, and is never authority |
| `ConversationSegment` | One compaction, written once |
| `RunResult` | What one run said it achieved, from `set_result` |
| `AgentSession` (also on the site) | A standing worker, with `conversationId` and a boundary |

**Message text is encrypted at rest** with hq's data key (`hq/src/conversations/sealing.ts`), as the other sealed fields hq
keeps; a backup carries the ciphertext. A reading person gets it decrypted, after the reading rule has decided they may
read. **Nothing is held twice:** the site keeps a worker's runs, transcripts and tool calls as it always did, and a run's
detail is fetched from it only when a person opens it. A conversation stays readable, and can be written in, while a site
is offline.

## One turn at a time

Anything may ask for a conversation to be scheduled: a message admitted, a card written, a turn ending, recovery. Only one
claim wins (`coordinator/scheduler.ts`).

- **The lock** is `Conversation.activeTurnId` and a lease (30 seconds, renewed every 10 while the turn runs), claimed by
  one conditional update that succeeds where the lock is free or its lease has run out (`coordinator/lock.ts`). It holds
  across hq processes. A process that dies loses it when the lease runs out, and recovery fails the turn it held.
- **Admission** (`coordinator/admission.ts`) checks the sender may speak, stores the message under the conversation's row
  lock and, when a turn is running, stores it as waiting. By the sender's `busyConversationMode` it then waits for that
  turn (`WAIT`) or stops it (`INTERRUPT`); Interrupt and *Send now* stop only a turn that acts for the sender, or one
  that acts for no one while the sender is alone in the conversation (`coordinator/interruptOwn.ts`), so in a
  conversation of several people nobody stops another person's reply. Messages are taken in order, and a batch is the oldest and every consecutive
  one by the same author (`coordinator/batch.ts`).
- **The turn** (`coordinator/turn.ts`) resolves the model and provider (the resolver), mints its capability, assembles its context, then
  loops: a model call streams text to the room, the step's tool calls run together through the tool adapter, and the
  results go back, to at most 8 steps; the last is words only. One agent message is committed at the end, with the reply's
  steps. After 4 steps that looked something up, the model is called once more; only if that call asks for more tools
  does hq start the rest as work itself and end the reply with a fixed line, and a call that answers in words ends the
  reply as any other (`coordinator/moveToBackground.ts`).
- **Report and continuation turns** (`coordinator/cardTurn.ts`) answer no one: the mailbox wrote a `RESULT` card, and one
  turn over all the cards waiting speaks and starts no work. A continuation replaces it when a completed operation carries
  an obligation whose three checks (member of the boundary, agent assigned, tool allowed) still pass, acting as the person
  who authorised it.
- **What the screens receive** goes to the Socket.io room `conversation:<id>`, joined only after the reading rule: `message`,
  `messageUpdated`, `delta` (text as streamed), `turn`, `steps`, `operation`, `operationLines`, `summarise`, and on joining a
  `replay` of what the running turn has streamed so far, so a dropped browser loses nothing
  (`CONVERSATION_SOCKET`, `hq/src/shared/conversations/protocol.ts`). Text being streamed is held in the process running the
  turn; the committed message is in the database.
- **Recovery** (`coordinator/recovery.ts`), at start and then every lease: a turn whose lock ran out is failed with
  "HQ restarted", a tool call hq was making is marked uncertain and then reconciled (a read is run again, a write is reported
  as unknown whether it happened), task operations stranded by a change on their board are read against their task, and
  waiting messages and unanswered cards are scheduled again in order. Workers' and tasks' operations are reconciled when
  their site connects (`work/reconcile/`).

## The lead in hq

**Context.** Four parts, ordered by how often each changes so the provider's cache of the front survives
([long conversations](../concepts/conversations/long-conversations.md)): the lead's base instructions with the agent's and
the organisation's; the compaction block; the window of messages since the last compaction; and the turn block appended to
the turn's own message. The lead sees no override or `AGENTS.md`, which are files on a site (`coordinator/context.ts`).

**The model adapter** (`hq/src/conversations/model/`) is the only code that names a provider's SDK. It uses the Vercel AI
SDK that hq already carried, for Anthropic, OpenAI, Google, OpenRouter and an OpenAI-compatible endpoint, and adds each
provider's caching hints. The talking model, its provider and the billing profile its cost belongs to come from the one
resolver ([model-resolution.md](model-resolution.md)): the model the conversation is fixed to, which began as the agent's
own default model or the organisation's and which the person changes with the picker, narrowed by the lists that
apply (`access/talkingModel.ts`). The key is the organisation's provider's, read for the turn.

**Tools.** Every tool is defined once, in hq's control-plane registry, behind one permission check. A harness reaches it
through its site's `/mcp` endpoint; the lead's turn reaches it in process with a **turn capability**, minted per turn for the
author of the message being answered, carrying the agent's tool permissions in the place, the strictest level winning
(`tools/mintTurnCapability.ts`, `server/controlplane/turnCaller.ts`,
[ADR-0082](../adr/adr-0082-a-conversation-acts-with-its-current-turns-authority.md)). A turn calls only quick tools, never
one that starts work or acts for a run in its container; a tool at *ask* is not called but offered (`work/toolCalls/ask.ts`).
Each call of a step runs under the **wait limit** of 4 seconds; past it the same call is detached, with the operation row
created before the call started and an idempotency key (the tool and its arguments), so an identical call while the first
is pending is the same operation. A result over 16,000 characters is cut with a line telling the lead to brief a worker.
The conversation's own tools are `start_work`, `create_task`, `run_task`, `cancel_operation`, `answer_approval`, `ledger`,
`expand`, `messages` and `offer_new_conversation`, beside `recall`, `remember`, `forget`, the five
knowledge tools (`search_knowledge`, `read_knowledge`, `write_knowledge`, `edit_knowledge`, `delete_knowledge`;
`hq/src/conversations/memory/leadKnowledgeTools.ts`) and hq's task, board and project tools. `recall` searches memory
only. The change tools are offered only in a turn that answers a person.
A turn is shown only its must-have tools in full; every other tool it may use is named in the instructions under its area, found with `find_tools` and called with `use_tool`, which the turn runs as the tool it names ([tool-search.md](tools/tool-search.md)).

## Work on a site

**A brief** becomes an `Operation` and waits in hq, `QUEUED`, in front of its boundary's **standing worker**. The queue takes
one at a time per worker, under a Postgres advisory lock, so it holds across processes (`work/workers/queue.ts`); the brief
is dispatched with `dispatchChatRun` as a run of the worker's session, as a person's message into a chat would be. Admission
checks the person, the agent and the tool for that boundary, and the run's capability is the boundary's, never the
conversation's place's. The briefs wait in hq, and not on the site, so a site restart loses none and a brief can be stopped
without reaching it.

**A brief can name a workspace** of its boundary (`start_work`'s `workspace`), admitted only when the workspace is that
boundary's own and the person may work in it (`work/workers/briefWorkspace.ts`). It then goes to a worker of its own: a
worker's slot is the conversation, the boundary, the person and that workspace, since a harness session keeps the folder it
started in. A worker in a code workspace works on the conversation's own branch there, one per conversation and workspace,
made at its first run (`branches/runCodeWork.ts`, which checks again at each run that the person may still work there).
The lead is told the conversation's open branches each turn, so a merge asked for in the conversation goes to that work.

**Events come back** through the same `run.status` listeners the task state machine uses
(`work/workers/runEvents.ts`): the run's end settles the operation, writes a `RESULT` card, and starts the worker's next
brief. A run that asks for approval ends asking; hq writes the `APPROVAL_REQUEST` card, the operation waits, and the answer
(`answerConversationApproval`, or the lead's `answer_approval`) is forwarded to the site (`run.approve` or `run.reject`) and
continues the worker in a new run of the same session. A worker's context use is read from the site and, past 70% of its window, its slot gets a fresh
session between briefs (`work/workers/freshStart.ts`).

**A task** is the project's task, started by `run_task` as it is from a person's Run; the operation is completed by the
run it started, with the run's stated result. In a task's thread, `start_work` is `run_task` on the task, and every run of
the task leaves a card there.

## A conversation's places

A conversation keeps no list of places. The act that brings a place in is a person asking for work there, and each
request is checked against the person it is for ([ADR-0207](../adr/adr-0207-a-conversation-reaches-the-places-its-askers-can-access-contained-by-a-conversations-channel.md)).
A task's conversation is the exception and keeps reaching its task's project alone.

- **Work is admitted per operation.** `start_work` is admitted for the person whose message it answers, in a place that
  person and the agent share, by three checks made at that moment: the person is a member there, the agent is assigned
  there, and the tool is allowed there (`admitToBoundary`, `work/boundaries.ts`). They are made again before any
  continuation, and a person who has left the conversation is refused. Nothing is added up across places, and a worker's
  authority is still its boundary's alone. A request that names no place runs in the conversation's home, for an asker
  who can access it, and otherwise in the asker's own space (`members/home.ts`).
- **What a turn may read.** A turn answers in one part of the conversation (below) and its tools reach only the places
  every reader of that part can access now (`tools/partReach.ts`, `memory/leadKnowledgeTools.ts`). A turn in the main
  conversation may start work for its asker in a place not every member can access, but never searches or reads that
  place itself: the result goes to that place's channel. The organisation's knowledge and the platform guide belong to no
  place and are always in reach, each hit marked with its place.
- **Telling the lead.** The turn block, appended after the cached part of the context, names the place work runs in when
  none is named, and the places the conversation has already used that the person can open now, by the names the person
  sees ("Your space" for their default personal project); it says that work can be started in any place `start_work`
  lists and that finding nothing in a place the turn cannot search does not mean it is empty (`lead/placesBlock.ts`). It
  is given to a turn whose part one person reads. A task's conversation is told its task's project and that any other
  place is out of reach.
- **Places already used.** What a conversation once held is history, never authority: the places its records came from,
  its channels' places, and the rows the deprecated `ConversationPlace` table still holds (`placesUsed.ts`). Each use asks
  again which of them the person can open now.
- **Adding and removing are retired.** `addConversationPlace` and `removeConversationPlace` answer 409,
  `getConversationPlaces` names nothing addable, and the lead's `suggest_place` is offered to no turn and refused if
  called; all are marked deprecated since 0.2 so an older client is refused in words, not by a missing operation
  (`placesOperations.ts`, `placesSuggest.ts`).

## People, parts and who reads what

A conversation homed in a project or a person's own space has **members**: the people and agents with a
`ConversationMember` row, and nobody else, whatever their role in the organisation or a project (`readingRule.ts`,
`members/`). Any member adds a person or an agent; only an admin removes someone else. An agent is a member that answers
and is never an admin, and a conversation is never left without an admin: the longest-standing person still in the
organisation takes the role when the last admin goes (`members/roles.ts`, `membership.ts`, run under the conversation's row
lock). The last person leaving deletes the conversation, after a confirmation. A task's conversation has no member rows;
its readers are its project's Members and Admins.

**Every record carries the places its content came from.** One rule decides who reads it (`members/rule.ts`,
`members/reading.ts`), and every read goes through it again, so a change of access takes effect at once:

- a viewer sees a record only if they can access every one of its source places: their own space, a project whose work they
  have, or, for what came from a project's tasks alone, a project whose tasks they see ([project-access.md](project-access.md#an-agent-that-plans-for-a-viewer-or-a-planner)). A
  mark that hq can't read hides its record from everyone;
- a record shows in the **main conversation** only if every person in the conversation can access all of its source
  places (a record with none always does). Otherwise hq writes it in the **channel** of a place someone cannot access,
  opening the channel the first time it is needed (`store/routing.ts`). A channel's readers are the members who can access
  its place now. A person's own space is their **Private channel**: only that person and the agents answering them read it;
- routing only ever moves a record out of the main conversation, and the channel says where a record is drawn, never who
  may read it.

Each channel numbers its messages on its own, and a client is given one timeline in which every message carries the time
it was written, so no gap counts what its viewer cannot see (`getConversationParts`). A person added to a conversation whose
earlier records they cannot read gets one line in their own Private channel saying so, with no count and no name they may
not know (`members/newcomer.ts`).

**Every turn, tool and summary is built for one part** and reads through that part's filter, so an agent is given only what
that part's readers may read (`members/parts.ts`). The conversation's home decides three things only: where work runs
when no place is named, whose billing profile pays for the lead's and the agents' reply turns (each attributed to the person
asked), and where its artefacts are listed; an admin may change it, and nothing already written moves
(`members/home.ts`, `homeChange.ts`). It never decides who may join.

**Share is the one way from a channel into the main conversation**, and it is a person's act. The preview names who will see
it, including members who cannot access where it came from; the share is the sharer's own message of the main conversation,
under their name, built from an allow-list (a message's words, or a result card's title and summary) and carrying a label of
where it came from, never a link back, a file or a comment (`sharing/`). Sharing an artefact copies every file into a snapshot
that does not follow later publishes. A share is not a request: an agent never acts on it, and agents have no Share. Where an
agent copy tool writes, it writes only into the item's source place.

**Who answers.** A mention goes straight to the agent named, and a mention in the main conversation adds that agent as a
member where it may work in the home. Where one person reads the part, every message goes to the conversation's agent. In any other case, the lead decides on the light model which of the conversation's agents answer, or none; in the main
conversation several answer one after another (`ConversationFloor`), and in a channel only the first does. If the lead cannot
decide, the conversation's own agent answers. With *Agents answer only when
mentioned* on, an admin's setting, nothing else is answered. A conversation of people only never runs the lead
(`answering/`, `members/leadTurns.ts`). Each person may pick their own model, kept on their member row and used for the
answers to their messages; *Automatic* leaves it to the resolver ([model-resolution.md](model-resolution.md),
`modelChoice.ts`, `answering/personPick.ts`).

**Someone else's run.** Any member who may start runs may stop, steer, approve or deny a teammate's task run, and each act is
recorded under their name as a notice in the task's conversation. `steerTaskRun` joins a person's message to a run that is
going; it stays its starter's, and the site delivers it with `run.steer` only to a run on the Claude harness
(`projects/steerTaskOperations.ts`).

## Agent conversations

A task's run can ask another agent of the same project with `ask_agent`. The questions and answers are written in one
**agent conversation** per task, an ordinary conversation homed in the project whose one member is the run's person, who
reads it as *My agent conversations* in the project's Conversations (`agentConversations/`). The ask is refused unless it
comes from a task's run in a shared project that is not itself an answering run, its person can still access the project,
the asked agent works in that same project (any other project is refused in the same words as an agent that is not there),
a working model serves the asked agent, the project's site speaks site protocol 1.4 or later, and the conversation is under
its cap of exchanges (20 by default, kept on the task so starting another conversation cannot reset it).

The asked agent answers in a standing worker of its own session type, `answer`: a read-only run that runs as the project, with
no person's sign-ins or memory and no network (`answeringWorker.ts`, `answeringCapability.ts`, `core/src/protocol/answeringRun.ts`).
The asking run ends its turn; its task waits, and a new run starts with what became of each ask once none is open
(`wake.ts`). *Stop waiting* cancels the open asks first (`stopWaiting.ts`).

## Artefacts, attachments and comments

An **artefact** is what an agent makes to show people; an **attachment** is a photo or file a person adds to a message; a
**comment** is a thread on one part of either, or of a file in a place. hq holds their rows, written only by hq, and their
files in its conversation store beside the messages ([storage-and-placement.md](storage-and-placement.md)); a folder there with
no row is never listed, opened or ticketed. Each carries its source places and its part, so the reading rule above covers
them as it does a message. A file is opened through a ticket served by hq's own relay ([files-and-relays.md](files-and-relays.md)).
Agents reach them only through their conversation's own tools ([MCP tools](mcp/tools.md#what-the-conversation-tools-do));
`attachment_copy` and `artefact_copy` write only into the item's source place, and a comment reaches an agent only when a
person sends it to that conversation.

## Knowledge

The lead reaches knowledge through its five knowledge tools, in process, with the turn's capability: the same operations
a worker reaches through its site's `/mcp` endpoint ([MCP tools](mcp/tools.md#what-the-knowledge-tools-do)). A search asks
the sites holding the places' and the organisation's knowledge, and reads the platform guide from hq's own image, at once.
Nothing of a page is stored in hq; hq stores only the record of who changed one. Each call is shown as a work step of the
reply (*Searched knowledge*, *Updated page*), and a change leaves the version before it for Undo
([knowledge](../concepts/knowledge/knowledge.md)).

## Memory

`MemoryItem` rows hold an embedding each; the local model (`all-MiniLM-L6-v2`, 384 dimensions) runs in hq's own process
through ONNX Runtime's WebAssembly build, loaded once on first use from files hq's image carries (about 90 MB; fetched once into hq's storage if an image lacks them). Search is exact over the rows a principal may read; no
vector extension is installed, so every install keeps its pinned database image. Before each turn the probe composes a query
and the turn block carries what it finds (`conversations/memory/`); hq runs a background re-embed each minute, and, once a
day, the tidy and the tuning of each organisation's bars (`memory/maintenance.ts`). See [memory](../concepts/memory/memory.md).

## Voice

A spoken turn is an ordinary turn. Speech to text runs in the browser against the organisation's speech service, on a short-lived,
single-use token hq mints; the message arrives marked `spoken`. Text to speech runs in hq from the lead's stream, a sentence at a time with
word timings, and its audio goes only to the holder's sockets (`conversationVoice:*` events,
`CONVERSATION_VOICE_SOCKET`). The holder (`voiceHolderId`) is taken and released under the conversation's row lock; the
silence rule and the speech in progress are held in the process that has the holder's socket
(`conversations/voice/registry.ts`) and a restart ends voice with a line saying so.
Live voice is for one person: with more than one person in the conversation it would be a voice call, which Agenthix
does not support. Taking it is refused, under the same row lock a member's addition takes, while more than one person
is in it (any number of agents), and adding a second person ends it (`voice/holder.ts`, `voice/peopleJoined.ts`).
Dictation and Read aloud are each person's own and work in every conversation: a person without the home's own
authority dictates and is read aloud to on their own speech access, never the home's (`voice/speechTokenAction.ts`,
`conversations/voice/listen.ts`). In a conversation of one person that still has channels, a channel's reply is never
spoken and a spoken message goes to the main conversation.
A step's last sentence is spoken when the step ends, not after its tools and the next step's first word, and a step's
calls that only read run side by side while one that writes, asks for approval or starts work runs alone, in the order
asked (`voice/session.ts`, `coordinator/stepTools.ts`). Two development-only pages exist: the voice lab
(`/dev/voice-lab`, for debugging a real conversation) and the voice playground (`/dev/voice-playground`, standalone).
See [voice](../concepts/conversations/voice.md). With the flag `voiceListener` on, a light model listens while the person
speaks and decides whether the agent is needed at all: [voice-listening.md](voice-listening.md). Everything below is voice
with the flag off, which is also plain voice with the person's Adaptive voice off.

A voice client calls two operations named for no vendor: `getVoiceServices` says which speech services the defaults
resolve to now, for any member (a provider's vendor, nothing secret), and `getSpeechToken` gives a short-lived token for
the listening provider that works, the agent's own choice first, then the organisation's, else Inworld. The client
says which services it can stream to (`hears`); one that says none (dictation and web voice name theirs, the mobile app
does not) is given AssemblyAI only. A token that cannot be minted falls to the next provider (`voice/hearingAccess.ts`,
`speechMint.ts`). Speech is always Inworld TTS 2, and still goes through hq. Listening is Inworld's one model or one of
AssemblyAI's three live models, chosen with the other model choices; Inworld is one provider row for speaking and
hearing, and AssemblyAI stays supported as the fall-over; the providers' keys are managed only on Providers in
the admin area ([model-resolution.md](model-resolution.md)).

### What a voice client must do

The events say what hq and the client tell each other; they do not say when to send them. hq's web client
(`hq/src/conversations/voiceClient/`, its thresholds in `settings.ts`) does the following today, and any other client
(the mobile app) must do the same for voice to behave the same:

1. **Hear the person and turn their speech into words.** The client runs speech to text itself, against the provider
   `getSpeechToken` names, fetching a token before the person starts and a fresh one before it expires. It keeps the
   agent's own voice, heard back through the microphone, out of what it takes for the person's words (`stt/echo*.ts`,
   `acoustic/`). When speech to text stops working for good, it sends `end` with `failed: 'speech-to-text'`.
2. **Decide when the person has finished speaking.** Silence alone is not enough. When the person pauses, a turn model
   scores whether they have finished (`semantics/`); at each mark of the pause (0.5, 1 and 2 s) the score answers
   *finished*, *still speaking* or *not sure*, and at 3 s of silence the turn ends whatever the score. If the model
   gives no answer within 300 ms, silence decides. The message goes only once speech to text has heard the person's
   last words. It goes as an ordinary message with `spoken: true`, and with `trailedOff: true` when the 3 s limit ended
   a turn the model still heard as mid-thought.
3. **Add to a message just sent.** If the person speaks again after the message went but before any of the reply has
   been heard, the client sends `continue` with the reply's `turnId`; hq cancels that reply and answers the whole
   message. A reply that only asked the person to go on (a sentence marked `encouragement`) leaves the message open
   the same way. When the lead held the turn (`conversationVoice:turnHeld`, below), there is no reply to cut and the
   words join the held message. Words that name a reply already cut join the same message too, so one spoken message
   is answered by one turn. If hq has not started a reply yet, the words go as a message of their own.
4. **Keep voice alive while the person speaks.** hq ends voice after two minutes of silence on both sides
   (`silenceWarning` comes 15 s before). The client sends `activity` while the person is speaking, at most every 5 s.
5. **Play the reply, and say how much was heard.** Sentences come with their words' timings, then their audio
   (24 kHz, 16-bit PCM, in order); the client plays them in order and shows the written reply only as far as it has
   been spoken. When the person speaks over the reply, the client lowers it at once, and decides from their words
   (`orchestration/bargeIn.ts`): a stop word or enough of their own words stop it, an acknowledgement ("mm-hm") lets it
   go on. On a stop, it sends `interrupt` with `heardThrough`, the index of the last sentence heard to its end (-1 for
   none), so hq keeps only what the person heard.
6. **Fill the wait, and show it is listening.** (With `voiceListener` on, the timed family and the standard
   acknowledgement below never play: the light model's lines and the stored fallback phrases fill the wait,
   [voice-listening.md](voice-listening.md).) The `phrase` events, sent as voice starts, are short stored clips in the
   agent's voice, none of them written into the conversation. Two things use them, both off with the person's Adaptive
   voice off:
   - *One standard acknowledgement.* If a message was sent and, by a ceiling of about 4 s, no reply has started, no
     hold has come (`reply.held`) and the floor is free, the client plays one clip, once. There is no ladder of
     phrases and no short word at once.
   - *The listening family* (`orchestration/listening.ts`, `fit.ts`, `listeningTiers.ts`). Three tiers of clips: hums,
     acknowledging words and invitations ("Go on."). A hum or word plays in a brief pause (0.3 s) where the heard text ends in punctuation (any pause after the longest wait), after 8 s of
     speech, counted across held messages, at an irregular gap, without waiting for the turn model or the lead; a local check of the
     person's last words decides whether a word fits, and where it does not only a hum plays. A hum or word is left to finish if
     the person goes on; an invitation is cut. An invitation
     plays after a stop word with the person silent, or after a held turn with the person silent. None of the last 6
     clips repeats, and nothing plays over the person.
   **Holding a turn** (flag `voiceListener` off). For a spoken message the lead decides in its own call whether the person has finished: a
   `keep_listening` call (its reason logged, no text) holds the turn. hq then sends `conversationVoice:turnHeld` to the
   holder, with no message and no second model call, and the person's next words join the held
   message. Otherwise the lead replies, opening with one short sentence only when the reply needs real work (an
   Adaptive voice that is off leaves the sentence out). The lead's voice instructions come in the turn block, added to
   a spoken message only, after the cached part (`conversations/lead/voiceTurnBlock.ts`, `voiceLogic.ts`); with the
   `voiceBridge` flag on, the base instructions carry no voice text.
7. **Let an agent's update wait its turn.** An `update` is a raised hand: the client shows it and sends `invite` at the
   next opening (the floor open for 2 s), or when the person taps it or invites it in words. A critical update is
   invited at once, after the current sentence.

## What must not break

- **Exactly one turn owns a conversation**, across processes; a turn that lost the lock writes nothing.
- **A turn never waits on a call longer than the wait limit, and a detached call is never run twice.**
- **An operation is authorised for its own boundary**, at admission and again before any continuation. Nothing is unioned
  across a conversation's places, and a worker holds its boundary's authority and none of the conversation's.
- **A record is read only by people who can access every place it came from**, checked at every read; it crosses from a
  channel into the main conversation only by a person's Share. An agent is given only what its part's readers may read.
- **A turn reads only the places every reader of its part can access**; it may start work elsewhere for its asker, never read there.
- **Nothing in the first three parts of the context changes within a turn**; an expansion is appended, never substituted.
- **The record is hq's.** A site holds the work and a worker's own history; the words of a conversation are not copied there.

## Where in the code

| You want | Look in |
|---|---|
| The record's access, sealing, reading rule | `hq/src/conversations/store/`, `sealing.ts`, `readingRule.ts` |
| Admission, the lock, turns, the mailbox, recovery | `hq/src/conversations/coordinator/` |
| The model adapter and caching | `hq/src/conversations/model/` |
| The turn's tools and capability | `hq/src/conversations/tools/`, `hq/src/server/controlplane/turnCaller.ts` |
| Workers, tasks, tool calls as operations | `hq/src/conversations/work/` |
| A task's thread | `hq/src/conversations/taskThread/` |
| Compaction, the ledger, zooming | `hq/src/conversations/long/` |
| Memory | `hq/src/memory/`, `hq/src/conversations/memory/` |
| Voice, on hq and in the browser | `hq/src/conversations/voice/`, `voiceClient/` |
| What crosses to the browser | `hq/src/shared/conversations/`; a run's events, rebuilt from the site's frames, in `runEvents.ts` and `hq/src/sites/channel/clientRunEvents.ts` |
| The knowledge tools and their reach | `hq/src/knowledge/`, `hq/src/conversations/memory/leadKnowledgeTools.ts` |
| Work admitted per place, and what the lead is told of places | `hq/src/conversations/work/boundaries.ts`, `places.ts`, `placesUsed.ts`, `lead/placesBlock.ts` |
| Members, parts and the reading rule | `hq/src/conversations/members/` (`rule.ts`, `reading.ts`, `parts.ts`), `store/routing.ts`, `readingRule.ts` |
| Share, and who answers | `hq/src/conversations/sharing/`, `answering/` |
| Agent conversations | `hq/src/conversations/agentConversations/` |
| Artefacts, attachments and comments | `hq/src/artefacts/`, `hq/src/conversations/attachments/`, `hq/src/comments/` |
| Knowledge on a site | `core/src/protocol/locationFiles.ts` (`location.searchKnowledge` and the other `location.*Knowledge` methods) |

## Decisions behind this

[ADR-0042](../adr/adr-0042-hq-is-the-orgs-own.md) (hq is the organisation's own) ·
[ADR-0075](../adr/adr-0075-work-in-a-boundary-runs-in-parallel-only-a-conversation-is-ordered.md) (only a conversation is ordered) ·
[ADR-0082](../adr/adr-0082-a-conversation-acts-with-its-current-turns-authority.md) ·
[ADR-0096](../adr/adr-0096-a-conversation-belongs-to-a-place.md) ·
[ADR-0101](../adr/adr-0101-a-run-is-bounded-by-the-person-it-is-for.md) ·
[ADR-0150](../adr/adr-0150-agents-reach-knowledge-only-through-tools-shaped-like-the-native-ones.md) ·
[ADR-0206](../adr/adr-0206-every-record-of-a-conversation-carries-its-source-place.md) ·
[ADR-0207](../adr/adr-0207-a-conversation-reaches-the-places-its-askers-can-access-contained-by-a-conversations-channel.md) ·
[ADR-0208](../adr/adr-0208-every-conversation-has-a-home-which-never-decides-who-may-join.md)
