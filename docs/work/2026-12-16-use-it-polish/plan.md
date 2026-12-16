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
- **Implements:** None.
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

- [ ] 1.1 The description as a bordered card: header "Description · edited … by …" with Edit and ⋯; padded body in hq's markdown style; no avatar
- [ ] 1.2 The editor as the same card: header becomes the toolbar, focus border, same text size and position, opens at the text's full height and grows, Save reachable at the bottom while scrolling
- [ ] 1.3 Comments as the same card on a thread line, each with its author's avatar
- [ ] 1.4 Tests and the user guide's task page

#### G2 · Conversations dock

- [ ] 2.1 The right panel opens only from the rail, remembers whether it was shown and which view, and never fills itself
- [ ] 2.2 Chat, Conversations and New as docked views of one panel, one at a time, each keeping its state; tapping the lit one hides the panel; ⌘J hides it or brings back the last view
- [ ] 2.3 The Conversations list: Find, places as groups (pinned first), counts adding up from row to place to the total on the rail; its search and scroll kept
- [ ] 2.4 New: WITH and WHERE prefilled, the draft kept with a dot on New, one draft at a time; send switches to Chat, Discard ends it
- [ ] 2.5 Pinned place tiles removed from the rail
- [ ] 2.6 Tests and the user guide's conversations pages

#### G3 · The right rail and the left rail

- [ ] 3.1 You (your menu) and Manage at the top of the right rail
- [ ] 3.2 Notifications and Runs on the right rail, floating over the dock or the screen
- [ ] 3.3 The left rail's foot emptied, and Chat removed from it on desktop
- [ ] 3.4 The phone's drawer in the same order: places, then you and what's for you
- [ ] 3.5 Tests and the user guide's navigation pages

#### G4 · Maximise

- [ ] 4.1 ⤢ makes Chat or the list the whole content area, with a breadcrumb and Back; restore returns it beside the screen it came from
- [ ] 4.2 Tests and the user guide

## Deviations

None yet.
