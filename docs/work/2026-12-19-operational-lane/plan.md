---
created: 2026-12-19
description: Builds operational as a third answer to what a task is due for, with a short lane on the roadmap and a page that keeps all of it, and lets a patch carry it.
---

# Implementation Plan · Operational work on the roadmap

## Goal

Work that has to be done whatever the plan says has a place of its own: chosen in the Milestone field, five rows on the
roadmap, and everything, open and done, on one page. Released in 0.2.1.

**In scope:** everything in the spec (OP1 to OP29), the decision record that lets a patch add, and the release.
**Out of scope:** what the spec leaves out; converting anyone's labels (a label is an organisation's own word); the mobile
app's screens, which keep working and don't show operational until they are changed.

## Approach

**One question is answered in one place.** What a task is due for is worked out by `milestoneOf` in `progress.ts`, from its
own milestone or the nearest above. That becomes one answer with three values: a milestone, operational, or none. Every
total, card and section already goes through it, so a section can't count what another has left out.

**What reads "no milestone" from the database is the risk.** Several reads ask for `milestoneId: null` before that rule is
applied, and each would otherwise bring operational tasks back under No milestone. Task 3 finds and changes them all.

**The lane's read is its own**, beside the roadmap's, and bounded: a count, the oldest and five rows. The page reads a
page at a time. Neither reads the whole plan, so the roadmap costs the same with five operational tasks or thousands.
The page starts from the list of ungrouped tasks that 0.2.1's fixes add.

**How it is carried out.** On its own branch and worktree, cut from `main` once 0.2.1's two fixes are on it. One lane does tasks 1 to 4
first, since the rest stands on them. Then two lanes run side by side, the screens (5 to 9) and the tools with the rule
(10 to 13), and merge in that order. Each lane runs the tests of what it changed; the lead runs the heavier suites one at
a time, then the screenshot walkthrough. The owner reviews that and tries it in a local hq before the release. Nothing
is pushed, released or merged without the owner's yes, each time. The branch lands on `main` through its
pull request, then `release/v0.2.1` is cut from `main`. Until then nothing breaking lands on `main`.

## Decision records

| | Records |
|---|---|
| **Depends on** | ADR-0235 (nothing is removed without a deprecation mark once stable) |
| **Implements** | A new one, written in task 12: until `1.0.0` a patch may add, and may then be cut from `main` |
| **Revisits** | ADR-0146 (a patch holds fixes only, and no migration) and ADR-0194 (a patch is cut from the tag it fixes and carries nothing new): each is annotated where the new record replaces it |

## Key decisions

| Decision | Why |
|---|---|
| A time, `operationalSince`, not true or false | It says both whether and for how long, which the lane shows |
| The database refuses operational with a milestone | Several paths write a task; a rule kept only in code would be missed by one |
| Against a label | No screen shows labels, a task could have the label and a milestone at once, and a product can't give meaning to an organisation's own word |
| Against the type Chore | A type says what work is, not whether it is planned |
| Against a milestone that never ends | It would collect whatever has no other place, and its total would mean nothing |
| Against listing all of it on the roadmap | It would bury the milestones as the work grows |
| Against an exception for this one patch | The same question would come back with the next small addition |

## Work breakdown

One phase, 14 tasks. **Starts when:** 0.2.1's two fixes are on `main`.
**Execution plan:** none, by lanes. The migration adds one empty column and a check, so no step is costly to get wrong.

- [x] 1. The column, its check and the migration, proved on an installation with data
- [x] 2. What a task is due for has three answers, with its own choice and from above
- [x] 3. Every total, section and read of "no milestone" leaves operational tasks out, the product page's too
- [x] 4. Setting and clearing it, with who may, its activity, and what an agent is told
- [x] 5. Operational in the Milestone field, on a task and in New task
- [x] 6. The lane in Cards and Flow, for each Group by, with its View tick, + and dragging
- [x] 7. The lane in Timeline
- [x] 8. Its page: Open and Done by month, archived tasks included, search, filters and phone
- [x] 9. "Operational" in Flow's links, in Add existing, and as a filter in Tasks
- [x] 10. The tools and the command-line client, with the site's copy of the tool shapes
- [x] 11. The version numbers that move (site and client protocol, a minor each), and hq working with a site and client at 0.2.0
- [x] 12. The decision record that a patch may add until `1.0.0`, and every place that says otherwise
- [x] 13. The user guide, the concepts document and the changelog
- [x] 14. The stories and scenarios for it, with the tests that cover them tagged

## Deviations

| Phase | What changed | Why |
|---|---|---|
| 1 | Started from the fixes' branch before it was on `main`, and moved onto `main` once it was | The owner asked for the build to start at once |
| 1 | Built by one agent, not by lanes | The screens, reads and tools stand on the same few files |
| 1 | What is still open under finished operational work is a row of its own | The spec had it counted nowhere |
| 1 | The migration check's rows were rewritten for v0.2.0's schema | They were of the release before, so the check failed on any new migration |
