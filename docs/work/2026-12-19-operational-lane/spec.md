---
name: Operational work on the roadmap — spec
description: A third answer to what a task is due for, beside a milestone and none yet — operational, for work done whatever the plan says — with a short lane on the roadmap, a page that keeps all of it, open and done, and the rule that lets a patch carry it.
created: 2026-12-19
---

# Operational work on the roadmap — spec

**Status:** Approved by the owner, 19 December 2026.

## Purpose and outcome

Some work has to be done whatever the plan says: a patch release, a certificate, a backup. It belongs to no milestone,
and it isn't waiting to be planned either. Today hq can't say that. With no milestone, it stands among everything nobody
has planned yet; on a milestone, it changes a total it has nothing to do with. A milestone of its own would never be
reached, and would collect whatever had no other place.

Done when:

- A task is due for a milestone, is **operational**, or has no milestone yet: always exactly one of the three.
- The roadmap shows operational work in a short lane of its own that stays short however much there is.
- Everything operational, open and done, is on one page and can be searched.
- No operational task counts in any milestone's total, or in No milestone's.
- A release that waits on operational work says so.

Settled with the owner: the Milestone field as the way to choose it, at most five open rows on the roadmap, everything else
on a page of its own, shipping in 0.2.1, and the rule that a patch may add.

**What operational means**, in the user guide and under the choice itself: *work that has to be done whatever the plan
says*. A bug or a chore that can wait is not operational; it stays under its epic. hq doesn't enforce this.

## The three choices

- **OP1. Where it is chosen.** The Milestone field, wherever it is today (a task's details, New task), offers
  **Operational**, "Outside the plan, done as needed", above the milestones. Choosing it takes the milestone off, and
  choosing a milestone takes Operational off. Whoever may change a task's milestone may choose it, and no one else.
- **OP2. What is under it follows.** A task with neither of its own takes the nearest above it that has one, a milestone
  or Operational, as milestones work today. So a patch's bugs are operational because the patch is.
- **OP3. Its own choice wins.** A task under an epic on a milestone may be operational; it and what is under it then
  leave that milestone's total. The epic's own count still has it, as it has a subtask due for another milestone today. A
  task under an operational one may have a milestone, and counts there.
- **OP4. Any type** may be operational. An operational epic is one row in the lane, not a card.
- **OP5. Activity** records the change as it records a change of milestone. Where an agent is told a task's milestone,
  it is told that the task is operational, and a task reworded this way is treated as one whose milestone changed.

## The lane

- **OP6. Where.** After the milestones and before No milestone, in Cards, Flow and Timeline. By project, each project
  has its own; by date and by product there is one, for all the projects looked at. The same rows stand in Cards and
  Flow; in Timeline they are rows like any other, with their dates.
- **OP7. Its head:** "Operational", then "38 open · oldest 74 days". No bar and no "of": it is never finished. Days are
  counted from when the task became operational, not from when it was made: an old task chosen today would
  otherwise be the oldest at once. With nothing open it says "Nothing open". The lane isn't there for a project that
  has never had an operational task.
- **OP8. At most five rows**, those in progress first, then the oldest. What is still open under something finished is a row
  of its own. A row is the top operational task of each piece
  of work: its key, title, how many of its subtasks are done when it has any, status and age. It opens the task.
- **OP9. "Show all 38, and 212 done"** is under them and opens the lane's page. It is there whenever there is anything
  done, or more open than the rows show.
- **OP10. Counts are of rows**: a patch with two bugs under it is one. Subtasks show on its row.
- **OP11. Filters.** Milestones from narrows the lane to the projects chosen. The View panel has **Operational work**,
  ticked to start with, beside Tasks with no milestone. The filters that choose cards don't change the lane, as they
  don't change Ungrouped tasks.
- **OP12. Adding and moving.** **+** in its head adds a Task that is operational, for whoever could add one there. A card
  dragged to the lane becomes operational, as one dragged to No milestone loses its milestone. Rows aren't dragged.
- **OP13. What the person can't see** isn't counted or listed: the lane is only of projects whose tasks they see.

## Its page

- **OP14. One page**, for one project or for all the projects looked at, opened from the lane, with an address that can
  be shared. It is built like the list of ungrouped tasks with no milestone.
- **OP15. Two tabs, Open and Done**, each with its count. Open is in the lane's order. Done is newest first under the
  month each was finished, "December 2027 · 9 done". Each is read a page at a time.
- **OP16. Done keeps everything finished**, with tasks archived since: a finished task is archived after a day unless the
  organisation chose otherwise, and must still be found here. One archived unfinished is on neither tab.
- **OP17. Search** by title or number, and **Filter** by status, agent and priority, work on both tabs.
- **OP18. On a phone**, one row a task, with its status and age or day under the title.

## What else changes

- **OP19. No milestone** no longer has operational tasks: not in its cards, its total, Ungrouped tasks, or the list that
  opens from it.
- **OP20. Flow.** A card that waits for an operational task shows it with a dashed edge, as today, and "Operational"
  where it would say "On no milestone"; what an operational task holds up, and is held up by, says the same. It still holds the card up, and still isn't in the milestone's total.
- **OP20a. Elsewhere.** Tasks' **＋ Filter** has Operational. A product's page lists its operational epics and initiatives
  under Operational, not under No milestone. Adding an existing task to a milestone says "moves here from Operational".
- **OP21. Tools and the command-line client.** Creating and changing a task take `operational: true`; with a milestone in
  the same call it is refused, saying the two can't go together. Reading a task and listing tasks say whether it is
  operational, its own or from above, and listing can ask for only those. `get_roadmap` gives the lane's count, its oldest and its rows.
- **OP22. The guide** explains the three choices, the lane and its page.

## Data

- **OP23. One column** on a task, `operationalSince`: when it became operational, empty for every task there is. It says
  both whether and how long. A check in the database refuses a task that has both it and a milestone.
- **OP24. The migration only adds.** Nothing is removed, narrowed or rewritten, so by
  [versioning](../../architecture/versioning.md) it breaks nothing, and the release before it runs on the same database.
- **OP25. Labels are not converted.** A label is an organisation's own word, and hq gives none a meaning.
- **OP26. Mixed versions.** What gains a field follows versioning.md: additive, so no major number moves. A site keeps a
  copy of the planning tools' shapes, so until a site is on 0.2.1 its agents can't set operational, and everything else
  they do is unchanged. The plan names each number that moves.

## A patch may add

It ships in **0.2.1**, with the two roadmap fixes already made for that patch, whose changes to No milestone it builds on.
Those land on `main` first, this is built on its own branch from there and lands on `main` too, and `release/v0.2.1` is cut
from `main`. Until then nothing breaking lands on `main`.
The rules today say a patch holds fixes only, and no database migration (ADR-0146, and the `releasing` skill).

- **OP27. The new rule, until `1.0.0`:** a patch may add a small feature, and a migration that only adds. It never
  removes, narrows, rewrites or breaks anything. Such a patch may be cut from `main`, while `main` holds nothing since
  the release before it that a patch may not carry; otherwise it is cut from that release's tag, as today. From `1.0.0`, a feature waits for a minor, as semantic versioning says.
- **OP28. Where it is written:** a new decision record that replaces that line of ADR-0146 and the matching words of
  ADR-0194 (a patch "carries nothing new", and a release branch takes fixes only); the `releasing` skill;
  `feature-flags.md`; the guide's *Automatic fixes*; and the words of the host service's command line, which calls every
  new patch a fix.
- **OP29. What already guards it:** Release refuses any break in a patch, a migration that drops or narrows among them,
  and the migration check proves that no row is lost. An automatic update is backed up first, and goes back by itself if
  it doesn't come up healthy.

## How it is proved

- Which of the three a task is, with its own choice and from above, at several levels and across projects.
- Every total with operational tasks in and around it: a milestone's, No milestone's, Ungrouped tasks, in all three views
  and each Group by.
- The database refuses both at once; each way of changing one clears the other.
- The lane with none, one, five, six and several hundred tasks; its reads don't grow with the plan.
- Done with tasks archived by the sweep, by hand, and unfinished.
- A reader who sees only some of the projects is told nothing of the others.
- An installation of 0.2.0 with data upgrades to 0.2.1, and goes back. hq at 0.2.1 works with a site and a command-line
  client still at 0.2.0.

## Left out

- A limit on how much may be operational, or a warning when it grows: the head's count and age say it.
- Repeating operational work: routines do that.
- Charts of operational work over time.
