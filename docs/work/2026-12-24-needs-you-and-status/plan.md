---
created: 2026-12-24
description: Builds one list of what needs a person, and what feeds it, in ten phases from who made a change to Home itself, beside the work on clusters and Computers.
---

# Implementation Plan · Home and Questions

## Goal

A person opens Agenthix and sees what needs them, what is running, what is late and how each project is going, and an
agent outside Agenthix can keep all of it through its person's connection. The [spec](spec.md) is the acceptance.

**In scope:** everything in the spec. **Out of scope:** what it leaves out; the mobile app's screens, which keep working.

## Approach

**From what records to what shows.** Home and Needs you only read. Questions, reports and the name of who made
a change have to exist first, so the lists come last and are built once, on real data.

**Who is calling is answered in one place.** Every tool already asks one function who its caller is, and gets a person or
an agent. It gains the connection's name, which then travels with the person to each history that is written. No tool
changes, and none can forget it. The name is copied, not referenced, since it must outlive the connection.

**New things get tables of their own.** A question is not a notification, a reported run is not an Agenthix run, and a
project's artefact is not a conversation's. Each would otherwise loosen a rule the existing table relies on: that a run is
a site's, that an artefact's reader is its conversation's.

**A connection is added beside the agent.** `assignedAgentId` stays and keeps its meaning for the queue and dispatch. A
connection has columns of its own, and a check in the database allows one of the two. So the code that starts runs is not
rewritten: a task a connection works on simply has no agent to start.

**Whose turn it is, is never stored.** It follows from the open questions on a task, so it can't be left wrong.

**Beside the work on clusters and Computers.** Each unit is built on `main` by itself, and neither waits for the other. Whichever
lands second fits in what both share. Until then:

- each tool, schema and query is in a file of its own, with one line in each shared list;
- the protocols' versions and core's snapshots are one commit, made again by whichever lands second;
- the migration only adds and names nothing of that unit's, so that either may run first;
- changes in `core/`, `hq/src/agents` and `hq/src/runs` are small additions, agreed first; none in `site/`, `host/` or `console/`;
- the check for overlaps is repeated before each phase that touches what both change.

**How it is carried out.** One branch and one pull request, commits grouped by phase. Each phase is built and tested on
its own. The lead runs the heavier suites one at a time.

**Every screen passes a review before the owner sees it.** For each piece with a screen:

1. it runs in a browser with realistic data, and is photographed at desktop and phone width, light and dark, empty, busy
   and failing;
2. a reviewer who didn't build it judges the pictures against the approved wireframes, the spec and the design system:
   the match, what is clear at a glance, wording, spacing, consistency, keyboard use and contrast;
3. what it finds is fixed and photographed again, until nothing serious is left. A disagreement that matters goes to the
   owner;
4. the owner sees one finished piece at a time: the pictures beside the wireframes, what differs and why, what the review
   found, and the one or two things only they can judge.

## Decision records

Numbers are taken when this lands.

| | Records |
|---|---|
| **Depends on** | ADR-0090 (a person's connections), ADR-0095 (a run is for who started it), ADR-0175 (nothing starts by moving a task), ADR-0200 (hq keeps conversation files), ADR-0231 (roles in a project). All Accepted |
| **Implements** | Three new ones: a task has one owner and an optional agent, and any member may change either; an artefact belongs to a conversation, a project or a person; a change made through a connection names it |
| **Revisits** | ADR-0089, that setting a start time makes that person the task's; ADR-0201, that every artefact belongs to its conversation |

## Key decisions

| Decision | Why |
|---|---|
| The connection's name is copied into each history | It has to read right after a rename or a removal |
| Against treating a connection as an agent | It has its person's access and no settings of its own; every rule about agents would need an exception |
| A question has its own table | Against a kind of notification: it has options, an answer and an asker who reads it back, and a notification is cleared by being read |
| Against a "Waiting for review" status | A review is a question about a task, and a status would need its own rules in every board |
| Reported work has its own table | Agenthix can't check it, so it must never be counted as a run of its own |
| Project artefacts have their own table | Against making the conversation optional: every read of an artefact decides who may see it from its conversation |
| Against a second person on a task, and against handovers | Shared work is subtasks, and a person needed for an answer is asked a question. A second name and a note to write answered nothing those two don't |
| Page permissions are two, not one per kind | A status update, the log and artefacts are kept together by the same agent |
| A save says which version it started from | Several sessions can share one connection, so what "it" last read isn't known |

## Work breakdown

**Execution plan:** none for any phase. The migration only adds, and the steps follow from the code.

### Phase 1: Who did it, and changing a connection
**Delivers:** W1 to W6 for tasks and milestones, C6. Later phases do the same for what they add. **Starts when:** now.

- [x] 1.1 The connection's name on a task's history, a comment and a milestone's history
- [x] 1.2 The caller's name carried from the connection to each of them
- [x] 1.3 "Claude Code, for Avery" wherever those are shown
- [x] 1.4 Changing a connection's permissions, on its own page

### Phase 2: Knowledge through a connection
**Delivers:** C1, C3, C5, C7 to C9 for Knowledge, L1, L2. **Starts when:** phase 1's caller carries the connection.

- [x] 2.1 Read pages and Write pages, off on every connection
- [x] 2.2 Search, read, write and edit for a connection, with the version a save started from, and its name on a page's history
- [x] 2.3 The client sends a page from a file
- [x] 2.4 Knowledge pages listed by their own date
- [x] 2.5 Tasks listed by due date, each with it

### Phase 3: A project's artefacts and the status update
**Delivers:** C2, C4, C7 and C9 for these pages, C10 to C15, S1 to S5. **Starts when:** 2.1 is in.

- [x] 3.1 The record, who sees it, and its files in hq's store
- [x] 3.2 Publishing from a connection, and the upload for larger ones
- [x] 3.3 The project's Artefacts page, delete and restore, and Copy to… Project artefacts
- [x] 3.4 The project's Status update page, and a person's own
- [x] 3.5 Publishing by Agenthix's own agents during a run
- [x] 3.6 The routine, off until turned on

### Phase 4: Questions, and working with you
**Delivers:** Q1 to Q10, Y1 to Y3. **Starts when:** phase 1 is in.

- [x] 4.1 The question, and who may ask, see and answer it
- [x] 4.2 The tools: ask, list, read answers, close
- [x] 4.3 The question's card, and a task's own questions
- [x] 4.4 One notice for a new question, in the bell
- [x] 4.5 Working with you: the page, its tool, and its words in prompts and replies

### Phase 5: Owner, Assigned to and handovers
**Delivers:** O1 to O13. **Starts when:** phase 1 is in, and the additions in `hq/src/agents` are agreed.

- [x] 5.1 A person or a connection as a task's holder
- [x] 5.2 Handovers with a note, and Worked on by
- [x] 5.3 Owner and Assigned to on every screen and in the tools
- [x] 5.4 A start time leaves the owner alone
- [x] 5.5 Back to the owner after a day, for runs that end after the upgrade, and an agent's handover at the end of its run
- [x] 5.6 A task held by a person is never queued

### Phase 5b: One owner and an optional agent
**Delivers:** O1 to O14 as they are now, Q4, Q11 to Q13. **Starts when:** the owner agreed to it (25 December). What is only
added comes first, what is taken out last.

- [x] 5b.1 A task's questions above its subtasks, and in Activity with their answers
- [x] 5b.2 "Waiting for…" on a task's page and wherever it is listed
- [x] 5b.3 *Not me*, and "Open where this was asked" for the asker's person only
- [x] 5b.4 Any member changes the owner, as a line in Activity, and a start that would use a new owner's access waits
- [x] 5b.5 Assigning to a person, the note, the handovers and the return after a day are taken out; a connection stays as a task's agent

### Phase 6: Events
**Delivers:** E1 to E4. **Starts when:** phase 1 is in.

- [x] 6.1 The record, and what Agenthix adds itself
- [x] 6.2 Writing, correcting and blanking one, by a person and by tool, and the reminder given with an answer
- [x] 6.3 The page

### Phase 7: Work reported from elsewhere
**Delivers:** R1 to R5, and O9 for Agenthix's own agents. **Starts when:** 5.1 is in. The clusters and Computers
work doesn't clash with 7.4 to 7.6.

- [x] 7.1 The report and its tool
- [x] 7.2 Its state wherever a run's is shown, with "Last heard from"
- [x] 7.3 Reporting makes the connection the task's agent where it has none, and choosing another agent while it runs asks first
- [x] 7.4 An Agenthix agent asks a person a question during a run of a task, and reads the answers
- [x] 7.5 The task waits for the answer when the run ends, and a new run carries on with it, for the same person
- [x] 7.6 A question says which agent asked it, wherever it is shown

### Phase 8: Sprints and milestones
**Delivers:** P2 to P5, and H5's earlier date. **Starts when:** 4.1 to 4.3 are in.

- [x] 8.1 A plan for the next sprint inside a question (built, then removed)
- [x] 8.2 Finishing one and starting the next in one action (built, then removed)
- [x] 8.3 A milestone's earlier date

### Phase 8b: Updating part of an artefact
**Delivers:** C16, C17. **Starts when:** phase 8 is in. The owner added it on 25 December, so it needs no release of its own.

- [x] 8b.1 A publish keeps the files it isn't sent, removes by name, and can replace them all, for a connection and a run
- [x] 8b.2 The client sends a file by its path, and the guide shows a script that does

### Phase 9: Questions, issues and tasks on Home and the overview
**Delivers:** N1 to N7, H1 to H16, P1, P6, P7. **Starts when:** phases 4, 5, 7 and 8 are in. It doesn't wait
for the clusters and Computers work, which adds one kind of notice and one reason a task is held; both are fitted in when
the second of the two lands.

- [x] 9.1 Questions and Issues, a project's "Waiting for others" and *Answered*, and what stays in the bell
- [x] 9.2 Estimates, and what holds up work
- [x] 9.3 The four counts, Now and Next
- [x] 9.4 Home
- [x] 9.5 A project's overview, with and without a sprint
- [x] 9.6 Browser notifications

### Phase 9b: An open page redraws in place
**Delivers:** C18. **Starts when:** phase 9 is in. It changes shared code for pages in `core/`. Dropped if the page's rules
don't hold in all three browser engines.

- [x] 9b.1 The viewer hands an open page its new files, and the page redraws or loads again
- [x] 9b.2 Browser tests in Chromium, Firefox and WebKit: the place is kept, every way it can fail loads again, nothing goes out

### Phase 10: Documents and proof
**Delivers:** the guide, the records, the QA contract, and the full day's trial. **Starts when:** phase 9 is in.

- [x] 10.1 The guide, architecture and concepts
- [x] 10.2 The three decision records, and notes on the two they change
- [x] 10.3 Stories and scenarios, with their tests tagged
- [x] 10.4 An outside agent keeps a project for a full day through the command-line client alone: its tasks
  move to In progress and Done as the agent starts and finishes the work, and no status is corrected or copied by hand
  (done on 27 December, not passed whole: of six conditions four were met; one partly, since two hourly checks were not
  recorded; one failed, since four commands misled, all four fixed the same day. The proof is a test with several projects)
- [x] 10.5 Questions on the right rail, answered from any page (spec N4a)
- [x] 10.6 A question that holds up work says about how much (spec N2)
- [x] 10.7 An agent withdraws a question that needs no answer any more (spec Q5)

## Deviations

- **A question may let its person choose several options, and its options are rows in one card.** The owner asked for both on
  28 December, on looking through the finished work. Before that a question took one option, and each option was a box of its own.
- **Built on `main` alone again.** On 26 December this unit was joined with the one on clusters and Computers, which was to land first.
  On 27 December the owner had the join undone, so that the two go on side by side. What joins the two goes with whichever lands second:
  a machine that is away and a Computer that can't save its work as issues, the Computers page's place in the menu, and one way for a
  task to go on after a wait.
- **The final review found nothing critical and four things to fix**, three of them about people who leave: a question nobody could
  answer any more, a start left by someone who had gone, and connection names kept after an erasure. All are fixed, and the spec's
  Q14 says what happens. New task also no longer moves while someone writes.
- **The design review of phases 5b to 9b took its two rounds and still found serious problems in the second** (one critical, nine to fix).
  All ten are fixed and tried in the running app by whoever made them. The owner is asked whether that is enough. Either way the
  final review checks those ten by name.
- **An owner's column and filter on a project's Tasks**, added on 26 December after the review asked for them. The column is off until someone
  adds it, and stands before Agent. *Your tasks* has neither, since every task there is the reader's own.
- **Not built: changing the owner of several tasks at once.**
- **Phase 9b: only data files that changed keep an open page in place.** A changed page, script or style, a file added or taken away, or an
  artefact of a conversation loads the page again, as before. Its browser tests pass in Chromium, Firefox and WebKit.
- **Phase 9: Late leaves out what is in Backlog**, since nobody has agreed to do that yet.
- **Phase 9: an issue is dismissed by the action the board already had**, not a new one.
- **Phase 8: the plan for the next sprint inside a question was built, then removed by the owner on 26 December** (tasks 8.1 and 8.2). It made a
  second place to plan a sprint, and agreeing it silently replaced what was planned by hand. A question now stands alone (Q15, adr-0250): it
  links to the Plan Sprint page, and P2 to P4 say so. Links in a question (Q16) were added for this. A question that holds a small form is an
  idea for after this one.
- **Status update, Artefacts and Events stay closed to Viewers and Planners**, agreed by the owner on 25 December for the first two: an update is
  detailed and can give away what is private, and whoever wants one asks. Home's and the overview's questions follow the same rule. How people use the update, which they can shape themselves, is watched after the release.
- **Phase 8: a finish says which sprint the person was looking at.** Until now a second finish found none in progress. Now someone may
  have started the next one meanwhile, which the second press would have finished.
- **Phase 8: a milestone's earlier date is the one before its last move**, not its first. A milestone in a project the reader can't open shows none.
- **Phase 7: *Stop waiting* leaves a person's question open.** It is theirs to answer, so only the task stops waiting, and what comes
  of the question goes to the agent's next run.
- **Phase 7: the Execution board leaves out a task no agent has or had**, and puts a connected agent's where that agent last said
  it was. One silent for ten minutes sits under Not started, since nobody knows that it runs.
- **Phase 5 is built again (5b).** Seeing it, the owner asked what a handover was for: nobody opens a task to find one, and it
  competed with the subtasks. Worked out in wireframes, a second person on a task turned out to be a subtask, and a person's turn a
  question. So a task has one owner and an optional agent, the note and the return after a day go, and "Needs you" becomes
  Questions and Issues, with a person's own tasks in Now and Next. The lines below about notes and assigning to a person describe
  the first version.
- **Phase 5b: no words of their own for a connected agent in the tools.** `assignedTo` and `note` go, never released, and
  `assignedAgentId` also takes "me": a connection's own way to put itself on a task, and a filter for what it has.
- **Phase 10: Questions on the right rail**, added by the owner on 27 December from a wireframe: from any page but Home a question was
  a number among other notices, and led away from the page. It goes in only if it is built and reviewed before the branch is rebased.
- **Phase 5b: while a colleague's change is refused by name, a page keeps the others ticked.** Assigning several tasks at once is
  the plain dialog again, without a note, and what was not reached stays ticked with the agent it has now.
- **Agenthix's own agents ask questions in this unit too** (O9), agreed by the owner on 25 December. The plan had left it for later, but
  with nobody to assign a task to, a stuck run had no way to reach a person: a run can't comment either. It is 7.4 to 7.6.
- **Phase 5: no tool of its own for handing a task on.** `update_task`, `change_tasks` and `create_task` take `assignedTo` and
  a `note`. A separate tool would have been a second way to do the same.
- **Phase 5: a run at a start time is whoever set it's, not the owner's.** Since a start time no longer changes the owner, the
  run would otherwise have had the access of someone who didn't ask for it. If they can no longer work in the project it doesn't
  start, and says so.
- **Phase 5: the tick boxes on a project's Tasks stand on every line of a wide list**, not only in Backlog, as the guide already
  said. Without them nobody found how to assign several tasks.
- **Phase 5: Your tasks lists what is assigned to the person too**, not only what they own (spec O14). Otherwise whoever is
  handed a task would not find it there.
- **Phase 5: a start time is refused on a task a person or a connection has** (spec O6). Nothing would have run, unsaid.
- **Phase 5: a change made over a colleague's is refused** (spec O4), and a note for whoever has the task already is kept as a
  handover to them. Both came from the design reviews: a colleague's change was undone unnoticed, and a note was lost.
- **Phase 5: the Agent filter of a saved board and of the roadmap still offers agents only.**
- **Phase 7: a report is kept apart from a run's state.** It is four optional columns on the task, written only by the connection
  that is its agent and cleared in the same write as the agent. What is shown is worked out when it is read, because "Last heard
  from" comes with time and not with a write. Lists, boards' cards, sprints and the task's page show it. A board by execution
  state, the filter by it, the list of active runs, the Workroom and an agent's results don't: those are about Agenthix's own runs.
- **Phase 7: a report that it needs its person isn't counted under "Need you".** What is counted is a question, which can be
  answered; the report only says so on the task, with the link to it.
- **Phase 7: running such a task here is refused, not asked about** (R4 as first written). Since 5b the task has one agent, so
  the question moved to choosing another one.
- **Phase 6: the two event tools are offered to a person's connection only.** The agents Agenthix runs itself aren't offered
  them in this unit, as with questions: that would change what a run is given, which another unit is changing too.
- **Phase 6: a correction keeps who decided** unless its writer names somebody else, and an event can be corrected once: the
  correction is what gets corrected next.

## Closing note, 28 December 2026

**Accepted by the owner** on 28 December, on the pictures and the evidence, with one change asked for and made: a question may take
several options, shown as rows in one card.

- **Known and accepted at the close:** a status update keeps no earlier version, so one written over can't be brought back. The fix, keeping
  the version before, comes next. An agent must recommend an option whenever it offers some, even when that is a guess.
- **Deferred:** the small findings of the reviews and the trial are queued as work of their own. None is critical, and none blocks a
  release.
- **Not proven here:** twelve of the site's container tests need Linux, and run there before a release is published. Nobody has used a
  screen reader on the new screens.
- **The screens were walked on the real build**, on desktop and phone, and not on an installation of the final images.
- **No QA audit ran.** The stories and scenarios this unit wrote (tagged on their tests) wait for the one before the release.
- **Records:** adr-0247, adr-0248 and adr-0250 are accepted and carried out by this unit.
