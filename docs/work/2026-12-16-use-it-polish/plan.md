# Polish from using hq with a real plan — implementation plan

**Kind:** feedback loop. The owner uses hq with the maintainers' real plan loaded (648 tasks in 6 projects) and lists
what gets in the way; each finding is agreed before it is built, built, and tried again.

## Goal

Make hq comfortable to work in every day, found by using it rather than by review. The work runs in **rounds**. A round
is a set of findings agreed as one future state, built in groups that can be tried on their own, and iterated until the
owner accepts each group. Only then does the next round start.

**Round 1** (agreed 17 Dec) changes the shell's right side and the task page:

- **The rails' jobs.** The left rail is where you go: the organisation and its places. The right rail is you and what
  comes to you: your account and Manage; your conversations (Chat, Conversations, New); notifications and runs.
- **Conversations.** Chat, Conversations and New are docked views of the one right panel, one shown at a time, each
  keeping its own state. Tapping the lit one hides the panel. The panel opens only when asked, is remembered, and never
  fills itself. Pinned places become groups in the Conversations list; its counts add up from a conversation to its
  place to the total on the rail.
- **Glances.** Notifications and Runs float from the right rail over whatever is there.
- **Maximise.** Chat or the list can take the whole content area, and be restored beside the screen it came from.
- **The task page.** The description is a bordered card that the editor reuses in place; comments are the same card on
  a thread line.

**Out of scope for round 1:** anything not on the agreed board, including Conversations as a place on the left
(decided against), objectives, and the roadmap's View panel (unchanged).

## Decision records

- **Depends on:** adr-0096 (a conversation belongs to a place). Accepted.
- **Implements:** adr-0238 (the right panel is opened only by the person, and maximising is a state of the page),
  written at the close.
- **Revisits:** adr-0128 (the open conversation is docked, and navigation never closes it). Round 1 keeps its core —
  one open conversation, docked, never closed by navigating — but changes what shares its panel (the list and a new
  conversation as docked views beside it) and may change how a maximised conversation is addressed (group 4). If the
  work changes what adr-0128 decided, a new record supersedes it at the close.

## Approach

**Groups, each tried on its own.** Round 1 is split into groups that touch different parts of the code, so each can be
built, tried by the owner in the rehearsal hq, and changed without disturbing the others:

| Group | What | Depends on |
|---|---|---|
| G1 · Task page cards | Description card, the editor as the same card, comments as cards on a thread line | — |
| G2 · Conversations dock | Chat, Conversations, New as docked views with their own state; remembered; no self-filling; counts; pinned places folded into the list | — |
| G3 · The right rail and the left rail | You and Manage at the top right; Notifications and Runs floating from the right; the left rail's foot and Chat removed; the phone drawer's order | G2 (both change the right rail) |
| G4 · Maximise | Chat or the list as the whole content area, and restore | G2 |

**Order (owner, 17 Dec):** G1 first, built and accepted on its own, then committed as one commit to lock it in. G2, G3
and G4 are reviewed together, as one piece, because they are related; before G2 is built, the folded Conversations
list is designed properly with the owner, so the builder has a settled design.

**How a group is iterated.** A group is built and lands on the branch as **one commit**. The owner tries it in the
rehearsal hq; each finding is written in `execution/feedback.md` under its group, in the owner's words, and agreed
before it is changed. A fix is made as a `fixup!` commit of the group's commit, so trying it again needs nothing
special. When the owner accepts the group, its fixups are folded in (`rebase --autosquash`) and the group stays one
commit. **Iterations of round 1 belong to round 1:** a finding that changes a round-1 group is folded into that group,
never carried as a new commit or a later round.

**Testing.** Each group updates the unit and browser tests of what it changes, and runs them with the typecheck of the
modules it touched; CI runs the rest on the pull request. The user guide pages a group changes are updated in the same
commit.

**How the round lands.** When all four groups are accepted, round 1 is regrouped (one commit per group, one migration
per app if any), its QA contract written, and landed through a pull request. Round 2 then starts on a new branch with
its own findings.

## Key decisions

| Decided | Why | Decided against |
|---|---|---|
| Conversations docked, notifications and runs floating | You work beside a conversation; you glance at notifications and runs | Everything docked (a glance shouldn't narrow the screen); the list floating over the chat (the owner tried it and rejected it) |
| Three conversation items, each with its own state | The list keeps its search, Chat its conversation, New its draft; they are separate needs | One button with the list hidden in the panel (the list became a navigation you had to back out of); four segments in the screen bar (too much load beside the left panel) |
| The count on the list; places and rows add up to it | A count belongs to what it counts | A count on the chat button |
| Account and Manage at the top right | Where people look for their account; frees the left rail | Left rail's foot (crowded) |
| Pinned places as groups in the Conversations list | Tiles on the rail made it a second set of places | Places as a strip in the panel |
| Description and comments as the same bordered card; the editor reuses it | Shown and editing line up; long agent text stays readable | No border (didn't sit well); restyling the author's markdown to fix our layout (never) |

## Work breakdown

### Round 1

#### G1 · Task page cards

- [x] 1.1 The description under a header "Description · edited (or written) … by …" with Edit, flush with the title at rest; no avatar; the same on a milestone
- [x] 1.2 The editor as a bordered card: Cancel and Save in its header, a box of half the window that drags to any height and expands to the content area, ⌘↵ saves; the title edited in a bordered box with Cancel and Save below
- [x] 1.3 Comments flush on a thread line, each with its author's avatar, a line between topics, Reply a button; written and edited in the same editor card
- [x] 1.4 Tests and the user guide's task page

#### G2 · Conversations dock

- [x] 2.1 The right panel opens only from the rail, remembers whether it was shown and which view, and never fills itself
- [x] 2.2 Chat, Conversations and New as docked views of one panel, one at a time, each keeping its state; tapping the lit one hides the panel; ⌘J hides it or brings back the last view
- [x] 2.3 The Conversations list: newest first, unread bold with a count; a place selector (All, Your space, Pinned, Recent, all projects) showing one place's conversations by home; a search icon opening a search view; the rail's count is conversations with something unread; its place, search and scroll kept
- [x] 2.7 One bar per panel view (place, search, maximise, ⋯; Chat's title, maximise, ⋯), and both ⋯ menus in one grouped shape
- [x] 2.8 In the list's ⋯: agents (several, remembered, a line while chosen), Archived, Select (mark read, archive, unarchive) and Mark all as read; /chat opens the list, and the Chat page's own list goes
- [x] 2.4 New: WITH and WHERE prefilled, the draft kept with a dot on New, one draft at a time; send switches to Chat, Discard ends it
- [x] 2.5 Pinned place tiles removed from the rail
- [x] 2.6 Tests and the user guide's conversations pages

#### G3 · The right rail and the left rail

- [x] 3.1 You (your menu) and Manage at the top of the right rail
- [x] 3.2 Notifications and Runs on the right rail, floating over the dock or the screen
- [x] 3.3 The left rail's foot emptied, and Chat removed from it on desktop
- [x] 3.4 The phone's drawer in the same order: places, then you and what's for you
- [x] 3.5 Tests and the user guide's navigation pages

#### G4 · Maximise

- [x] 4.1 ⤢ makes Chat or the list the whole content area, with a breadcrumb and Back; restore returns it beside the screen it came from
- [x] 4.2 Tests and the user guide

### Round 2

#### R2.1 · Manage the organisation inside the shell

- [x] 5.1 Managing the organisation opens inside the shell, both rails kept, so leaving it is like leaving any page (design agreed on a board first)
- [x] 5.2 Tests and the user guide's admin pages

## Deviations

| Group | What changed and why |
|---|---|
| G1 | The description and comments are not cards at rest: tried on the real page, the owner found the edge a weight that separated nothing (17 Dec). They sit flush with the title, topics divided by one line, and the editor alone is a bordered card. The editor's height is bounded, not grown to the text, so Save stays in reach; Cancel and Save are at its top |
| G1 | A milestone's description header says who last edited or wrote it, from its Activity, as a task's does |
| G2 | The Conversations list has no place groups: newest first, places as a filter by home (board agreed 17 Dec). Collaboration made a conversation span places, so grouping by one misled |
| G2 | One conversation list: the Chat page's Archived, Select and agent filter moved into the dock's list (2.8), and /chat opens it. Two lists that differed were one too many once Chat left the rail. Agents are several at once and live in ⋯ with Select and Archived, so the bar stays Place, search, maximise, ⋯ |
| G2 | Every panel view has one bar, ⤢ and ⋯ at its edge, and both ⋯ menus share one grouped shape (2.7): a heading over the controls said what the rail already said, and Chat's taller header made the two views read as different things |
| G2 | A project's Conversations tab lists by home only, as the list's place does; a conversation that only worked in a project is found from its home |
| G4 | Maximise is `?full=chat` or `?full=list` on the page it came from, not a `/chat/…` address: `/chat/t/<id>` already meant docked beside the page. This revisits adr-0128's addresses; a record is written at the close |
| R2.1 | Manage's menu stays docked beside the left rail on its pages even when a person has panels set to float: a floating panel comes up from its left-rail button, and Manage's button is on the right rail, so floating would have left the admin pages without a menu. Between 1024 and 1279 px the page is narrower for it |
| R2.1 | On a phone, /chat opens the list full screen (`/?full=list`): showing the list and then going Home counted as a move of the page and hid it again |

## Closing note

**Closed 17 Dec 2026.** Accepted by the owner, round by round, on the rehearsal hq with the real plan loaded: round 1
(G1 the task page; G2–G4 the conversations panel, the rails and maximise, and the one conversation list) and round 2
(R2.1, managing the organisation inside the shell). The owner then said the unit was complete.

- **Open items closed in the unit:** the phone `/chat` list hiding itself; the phone drawer opening out of sight of the
  Manage section on admin pages; the sample comments used for review, deleted from the rehearsal installation.
- **Deferred, as issues** (none blocks a release): agenthix#438 (a description's header can say "written" when it was
  changed earlier than the Activity read), agenthix#439 (⌘J may not hide the panel a second time while the caret is in
  the message box), agenthix#440 (between 768 and 1023 px four buttons show twice). Agent conversations crowding the
  list is queued outside this repository.
- **Decided and not deferred:** Runs in Chat's ⋯ has no count; Undo after Archive is a line under the bar, not a toast;
  a draft is not kept across a reload.
- **Decision records:** adr-0238 written and accepted; adr-0128 annotated (its addresses refined by adr-0238; the admin
  area now renders inside the shell); adr-0096 still holds.
- **QA:** the contract is written: SC-2521 to SC-2538 added, 27 scenarios rewritten for the changed behaviour, SC-1031
  retired; US-552 and US-553 added; the covering tests tagged. No QA audit ran at the close: these entries await the
  audit before release.
- **Testing:** the pull request's checks are the regression (CI first); the unit tests and the changed screens'
  browser specs passed on the branch.

The plan is frozen from here.
