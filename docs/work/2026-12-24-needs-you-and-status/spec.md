---
name: Home and Questions — spec
description: One live list of what needs a person, Home and a project's overview built around it, questions agents ask, a task's owner and whose turn it is, a project's events and status update, and a person's connection that can keep all of it, named wherever it changed something.
created: 2026-12-24
---

# Home and Questions — spec

**Status:** Built, and accepted by the owner on 28 December 2026. Who has a task, and how questions, issues and tasks are shown, were worked out again with the owner in
wireframes on 25 December 2026; the first version, with a second person on a task and handovers, is taken out.

**No high-fidelity design:** the wireframes and the existing design system settle most of these screens, and an early working
version of Home and a project's overview shows the owner the two new ones sooner than a drawing would.

## Purpose and outcome

A person opens Agenthix and sees at a glance what needs them, what is running, what is late and how each project is
going. Today that takes several screens, and what an agent working outside Agenthix needs from them isn't there at all.

Done when:

- Everything that waits for a person is on Home, and they answer it there.
- An answer reaches the agent that asked, the next time it is active, without anyone copying it across.
- An agent outside Agenthix can keep a project's log, status update, events, questions and tasks for a full day, using
  only the command-line client: its tasks move as it works, and nobody corrects or copies a status by hand.
- A person then works a full week from Agenthix alone, without a report kept elsewhere.

The first version works with an agent that uses a person's own connection, such as Claude Code through the command-line
client. Agenthix's own agents ask questions during a run of a task too (Q14).

## Words

| Word | Meaning |
|---|---|
| **Owner** | The one person a task belongs to and who answers for it. Shown as "For" until now |
| **Agent** | Who does the work for the owner, if anyone: an Agenthix agent, or a person's connection such as Claude Code |
| **Question** | Something an agent asks one person: a decision, a fact, an okay. It is answered or dismissed, and has no page of its own |
| **Issue** | Something that stopped work and that Agenthix can't fix itself, such as a failed run or an expired key |
| **Event** | A line in a project's history that someone would look up in three months |
| **Status update** | One page an agent writes and designs for a project, or for a person across their projects |

## Who has a task

- **O1. Owner** is today's "For", renamed on every screen; the stored name stays. Always one person, never several: with two,
  each can take it that the other has it, and an agent wouldn't know whom to ask.
- **O2. Agent** is optional: an Agenthix agent, or a connection, shown as "Claude Code, for Avery". Never both. There is no field
  for a second person.
- **O3.** Work shared between people is split into **subtasks**, each with its own owner, agent and state.
- **O4.** Anyone who can work on the task can change its owner, to someone who can work in the project, and its agent. Each change is a
  line in Activity, with who made it. Nobody is asked for a note; what the next one needs to know is a comment. A change made without
  seeing somebody else's is refused.
  Whoever makes a task may name another owner then too, who has yet to read it (O7).
- **O5. Worked on by** fills itself in with whoever ran the task or changed it. Owning it alone doesn't count.
- **O6.** Changing either starts nothing. A run still starts only when someone starts it.
- **O7.** A run has the access of whoever started it, or the owner's if nobody did. A new owner's access is never used by a start
  asked for before they had the task: one that somebody set stays that person's, and one that would run as the owner waits until
  the new owner has read the task, unless they took it themselves.
- **O8.** A task whose agent has stopped stays as it is, with its owner and its agent. It is not passed to anyone by itself; after three
  days without anything happening it says so (H7).
- **O9.** An agent that needs a person asks a question. The task stays with the agent.
- **O10. Whose turn it is** is worked out, never set. A task waits for everyone who has an open question on it that holds up work:
  "Waiting for Avery and Sam", beside its state, wherever the task is listed. Without one it is its agent's, or else its owner's.
- **O11.** The upgrade changes nobody's task.
- **O12.** Setting a task's start time doesn't change its owner. A member who takes up a task whose owner can't work in the
  project becomes its owner, as today.
- **O13.** A connection becomes a task's agent when it puts itself there, or reports working on one that has no agent. When it is
  revoked, the task has no agent.
- **O14. Your tasks** lists what the person owns. A project's Tasks can show who owns each task, in a column that is off at first, and be filtered
  by owner.

## Questions, issues and tasks

Home and a project's overview keep apart what asks different things of the person. A section with nothing in it isn't shown.

| Section | What is in it | What the person does |
|---|---|---|
| Questions | A question for them, a run's request for an okay included | Answers |
| Issues | A run for them that failed; a task of theirs that was to start and can't; what stopped it, such as an expired key | Fixes it, runs it again, or dismisses it |
| Now and Next | Tasks, their own among them | Does the work |

- **N1.** What holds up work comes first, then the nearest date. A section shows five, with "Show more".
- **N2.** A question shows the agent's estimate of the person's time, and the section its total. Two badges say it: "Blocks 6 h", about how
  much work waits for the answer, and "Takes 5 min". Only the first stands out. The agent has to give its number when the question
  holds up work, and one that holds up nothing has no such badge.
- **N3.** Home has only the person's own questions, over all their projects. A project has everyone's: theirs first, then "Waiting for
  others", each with who has to answer. Only that person can.
- **N4.** A new question notifies once, in the bell and, if allowed, in the browser. Home asks to allow it once in each
  browser, with *Turn on* and *Not now*; it is turned off in their settings.
- **N4a.** Questions has a place of its own on the right rail, above the bell, and in the phone's menu: the person's open questions, counted, and
  answered over the page they are on. The bell lists a question and doesn't count it. Requests for an okay stay on Home, in the bell and in Runs.
- **N5.** Agenthix never holds a question back because the person is away.
- **N6.** Anything that stops a task or a run is a question or an issue, and nothing is called Blocked. A notice that stops no work,
  such as a secret to rotate, stays in the bell. A connected agent that says it needs its person is an issue of that person's.
- **N7.** A project's questions end with *Answered*, which lists those already answered, a task's included, and those
  withdrawn (Q5), each saying so.

## Questions

- **Q1.** It holds the question, why it matters, its options with one recommended, or several where the person may choose several, an estimate, a date if there is one, and
  whether it holds up work, with about how much.
- **Q2.** It belongs to a project, is for one person, and may be about a task. A task can have several, for different people.
- **Q3.** Answered where it is seen: an option, or any of them where the question lets them choose several, with a note if they
  like; or the person's own words. The options are rows in one card, since they are one answer. It can be dismissed, and
  that undone.
  An answer taken back is in the box again, to change. What is written and not sent is kept while the person looks elsewhere.
  While its project is closed it is kept as it is: nobody answers it or takes it back until the project is reopened.
- **Q4.** A question makes sense without the conversation it came from: whoever is asked usually can't open that. "Open where this was
  asked" shows only to the person whose agent asked.
- **Q5.** Answered in chat instead, the agent closes it and records the answer.
  One that needs no answer any more, the agent withdraws, with a line saying why if it likes. It leaves every list of open
  questions and every count, and its task stops waiting for it. An answered one can't be withdrawn. It is never shown as an answer:
  Activity and the project's list of settled questions say it was withdrawn. What the person was writing stays on the card.
- **Q6.** A review is a question about a task. There is no review status and no reviewer.
- **Q7.** It never asks for a password, a key or any other secret. The tool says so, and the card says not to paste one.
- **Q8.** An answer comes with the reminder to check that things are still as they were when it was asked.
- **Q9.** Tools: ask, list one's own, read answers, close, withdraw.
- **Q10.** The agent reads answers when it is active. An idle session sees one when it is next opened.
- **Q11.** A task's page lists its open questions above its subtasks, one line each, the reader's own first and the first of those
  open. When none is open the section goes.
- **Q12.** Activity says when one was asked, answered or withdrawn, and that line opens the question with its answer.
- **Q13. Not me** says the question is for someone else: it goes back to the agent, which can ask whoever it should be.
- **Q14.** An Agenthix agent asks during a run of a task, about that task. It then ends the run, and the task waits for the answer.
  Once every question that holds it up is answered, dismissed or sent back, a new run carries on with what was said, for the same
  person as the run that asked. One an agent started is its owner's. If the person who started it has left, the owner reads the task first (O7).
  A question whose person left, or no longer sees the project, goes back to the agent. The question shows which agent asked it.
- **Q15. A question stands alone.** It stores an answer for whoever asked. Agenthix never carries out what the answer says. It only lets
  the agent that asked carry on (Q14). No question belongs to a feature: work that has a page is done there, and the question links to it.
- **Q16.** What a question says is drawn as a comment is, so a link in it can be pressed. Another website's image waits for Load.

## Home and a project's overview

Both open with four counts, then Questions, Issues, Now and Next.

| Count | What it counts | Second line |
|---|---|---|
| Need you | Questions and issues | How many hold up work |
| Running now | Runs going, here or reported from elsewhere | How many wait |
| Late | Unfinished tasks past their due date | By how much |
| Due this week | Tasks not started and due by Sunday | How many today |

- **H1.** Pressing a count goes to its list on the page.
- **H2.** With a sprint running, a project's Due this week becomes the sprint: done of the total, a bar, days left.
- **H3.** A zero fades, and its second line says something useful, such as "Everything's on time". Need you
  shows no number until all of it is read.
- **H4.** Home lists the person's projects, each with what needs them, runs and late tasks, in place of pinned projects. On
  a phone it is below Questions and Issues.
- **H5.** The overview shows the next milestone, its date and progress, and its earlier date if that moved.
- **H6.** The overview shows the project's people, the lead labelled, and its agents with what each is doing.
- **H7. Now** is every task In progress, and what was done today. An agent can move a task there without a run. Home shows the
  first few of each project and the overview the first eight, then "Show more". One with nothing happening for three days says so.
  A task a connected agent last said it works on is there whatever its state, with when it was last heard from.
- **H8.** A task being run shows its agent and the run's state. One a person does by hand shows its owner.
- **H9.** Order: waiting for the reader, failed, running, waiting, the rest. Home groups by project.
- **H10.** A task with subtasks shows how many are done, and those In progress are listed with who has each.
- **H11.** A finished task's agent moves it to Done. If it needs a look first, it stays In progress and the agent asks.
- **H12. Next** is tasks not started, by due date: Today with late ones first, Tomorrow, This week, Later. On an
  overview with no sprint running, the first five undated To do tasks by priority follow, then "Show more". Backlog isn't in Next.
- **H13.** Home lists only dated tasks and never mentions sprints. It ends with each project's next milestone.
- **H14.** With a sprint running, the overview lists the sprint's tasks; those with no date follow the project's order.
- **H15.** A late or dated task outside the sprint shows there too, marked "Not in this sprint", in Now and on its own page too.
- **H16.** Home says when the person is around, with a way to change it (Y1).

## Sprints

- **P1.** The overview shows the running sprint's goal, counts and days left, and can finish it.
- **P2.** A sprint is planned in one place, the Plan Sprint page. An agent that wants a sprint looked at asks an ordinary
  question that links to the page.
- **P3.** Answering that question changes no sprint and no task.
- **P4.** Finishing a sprint starts none, as today. It finishes the sprint the person was looking at, and never one started since.
- **P5.** Finishing asks where unfinished tasks go, as today.
- **P6.** Tasks in progress stay in Now between sprints.
- **P7.** A project without sprints works in full, and nothing asks it to start one.

## Work reported from elsewhere

- **R1.** A run in Agenthix keeps its six states and their rings.
- **R2.** The connection that is a task's agent can report on it: running, needs you, or stopped, and where it runs. Agenthix
  shows when it last reported. A report on a task somebody else's agent has is refused, and says who has it. A report never
  moves the task: the agent does that itself, and the answer reminds it.
- **R3.** After 10 minutes of silence a running one reads "Last heard from". It is never shown as running on a guess. One that
  needs its person stays so until it reports again, since it is waiting and has nothing to say.
- **R4.** Agenthix can't stop or talk to it. The task links to it when the report gives an address. Such a task
  can't be run here while the connection is its agent. Choosing one of the project's agents instead asks first when the
  connection last said it was running, since it may carry on: two agents would do the same work.
- **R5.** Not started shows only on a task that has an agent.

## Who did it

Until now a change made through a person's connection was recorded as that person's own.

- **W1.** Such a change names both: "Claude Code, for Avery". The first part is the name the person gave the connection.
- **W2.** The task's history then says who finished it, with or without an Agenthix agent.
- **W3.** Wherever a name is shown: a task's history and comments, what was done today, a milestone's history, a page's
  history, a status update, events and questions.
- **W4.** The connection's name is saved with the change, so it still reads right once the connection is renamed or removed.
- **W5.** Changes made before this stay as they are: which connection made them was never saved.
- **W6.** Sessions that share a connection share its name.

## Status updates

- **S1.** Each project has one Status update page in its menu, for everyone who works in the project.
- **S2.** Each person has their own across their projects. Only they see it.
- **S3.** An agent writes and designs it: the outlook, risks, what was learned, why dates moved. It shows who updated it and when.
- **S4.** What needs someone is never copied into it; it would go out of date.
- **S5.** A routine can write it. It starts off, and one press turns it on. Until then the page says so.
  Then the page says which agent writes it and when, and it can be written now, moved or turned off. An agent writes it through a
  connection either way.

## Events

One page a project, newest first, with search and a filter for decisions. The test for an entry: would someone look this
up in three months?

| Added by Agenthix | Written by an agent or a person | Never |
|---|---|---|
| A milestone created, reached or moved | A decision, with its reason and who made it | A single task |
| A sprint started or finished | A release | A run |
| A person or an agent added or removed | An incident | A comment |
| The lead changed | A change of plan | A question |

- **E1.** Each says who did it, and opens where it was decided when that is known. A written one has a label: Decision, Release, Incident or Change of plan.
- **E2.** A decision names who made it: "Avery decided, recorded by Claude Code".
- **E3.** With an answer, the agent is reminded to record any decision it led to.
- **E4.** Never edited or removed. "Correct this" adds an entry and marks the old one replaced. An admin can blank text that
  should not be there, and the entry says so.

## The log

- **L1.** Daily, weekly and monthly reflections are ordinary pages in the project's Knowledge, written by its agent.
- **L2.** Listed by their own date, and edited by whoever may edit Knowledge.

## Working with you

- **Y1.** One page, two short texts: when the person is around, which their organisation sees, and how to work with them,
  Agents are given both.
- **Y2.** The person or their agent can change it. It shows the exact words agents are told, when each text last changed,
  and a warning to put nothing private there.
- **Y3.** Agenthix's agents get it with each prompt; a connection, in the reply when it asks a question.

## What a connection may do

- **C1.** Search, read, write and edit a project's Knowledge. Never delete a page.
- **C2.** List, read, publish and update a project's artefacts, the status update included. Never delete one, nor reach a
  conversation's.
- **C3.** List tasks by due date, each with its due date.
- **C4.** Send a page or an artefact from files. A larger artefact than a call holds has an upload of its own.
- **C5.** Two new permissions, **Read pages** and **Write pages**, over Knowledge, project artefacts and the status update.
  Off on every connection, existing ones included. Write turns on Read.
- **C6.** A connection's permissions can be changed after it is made.
  Asking questions, writing events, reporting work and changing *Working with you* come with **Change tasks**.
- **C7.** Never more than its person. One limited to some projects reaches only their pages, and can update its person's own
  status update only if it covers all their projects.
- **C8.** The organisation's Knowledge can be read, not written.
- **C9.** A save names the version it started from. If the page changed since, it is refused with the current version.
- **C10.** An artefact belongs to a conversation, a project, or, for one's own status update, a person.
- **C11.** Everyone who works in the project sees its artefacts and its status update; a Viewer and a Planner, who see only its
  tasks (ADR-0231), don't. They outlive the conversation. A person can delete one
  and restore it for 30 days.
- **C12.** A project's Artefacts lists its own first, then those of conversations the reader can read. The status update has
  its own place in the menu and isn't repeated.
- **C13.** "Copy to…" offers Project artefacts. The original stays where it is.
- **C14.** Earlier versions aren't kept.
- **C15.** No comments on a project's artefacts yet.
- **C16.** A publish sends only the files that changed: those sent are added or replaced, and the others stay. A file is removed
  only by naming it. Replacing every file is a choice of its own. The version it started from holds as in C9.
- **C17.** The data of a page can be a plain file of the artefact, such as `data.json`, which a script sends through the
  command-line client with no agent involved.
- **C18.** Someone who has the page open sees new data without losing their place, when only data files changed and the page is
  written to redraw itself. Otherwise the page loads again. The page still sends nothing out (ADR-0202); if that can't be kept in
  Chromium, Firefox and WebKit, C18 is dropped and the page always loads again.

## Choices that are easy to change

The owner may still overrule these. Each is one constant or one function, so changing it is a small edit.

| Choice | Where it is decided |
|---|---|
| Any member can change a task's owner (O4) | One access check |
| A quiet task says so after three days (H7) | One constant |
| A start time doesn't change the owner (O12) | The schedule operation |
| Both page permissions start off (C5) | The columns' default |
| "Last heard from" after 10 minutes (R3) | One constant |
| The status routine starts off (S5) | Its default |
| A task outside the sprint still shows (H15) | The overview's Next read |
| Status updates and project artefacts are for those who work in the project, not a Viewer or a Planner (C11) | One access check |
| New questions can notify in the browser (N4) | Its default |
| An agent moves a finished task to Done unless it needs a look (H11) | The words agents are given |
| A moved milestone shows its earlier date (H5) | One line on the overview |
| Questions and issues hold all that stops work; other notices stay in the bell (N6) | The reads that build them |
| A conversation's artefact is copied to the project, not moved (C13) | The copy operation |
| Project artefacts keep no earlier versions (C14) | The publish operation |
| A publish keeps the files it isn't sent (C16) | The publish operation, until this unit is released |
| The organisation's Knowledge is read-only for a connection (C8) | One access check |
| Which permission covers questions, events and reports (C5) | The list that places each tool |

## Data

The migration only adds: new tables, and new columns that are empty or off. Nothing is moved, narrowed or rewritten, so an
installation's rows stay as they are, and the upgrade assigns nothing to anyone. The screens do change for everyone at once.

## Not in this version

Requests between projects; goals; a review status or reviewer; starting an outside agent from Agenthix; events taken from GitHub; a client that watches for answers; a personal
log or tracked working hours.
