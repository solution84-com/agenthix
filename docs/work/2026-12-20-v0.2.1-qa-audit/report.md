---
name: Audit report — v0.2.1
scope: story + scenario · accuracy + coverage + regression · accuracy on what changed since v0.2.0 (hq, core, site, ui, host), coverage on every module
branch: release/v0.2.1
started: 2026-12-20
updated: 2026-12-20
label: v0.2.1
runs:
  run-01: 2026-12-20 07:41
verdict: accepted with conditions
---

# Audit report — 2026-12-20-v0.2.1

## Summary

This is the QA audit required before v0.2.1. It ran on `release/v0.2.1` at 1a1c17433 and
covers what changed since v0.2.0: the roadmap's Ungrouped tasks, the coloured statuses, and operational work as a third
answer to what a task is due for.

**Nothing found blocks this patch.** There is no critical or high finding: two are medium and seven low. The owner accepted
it with conditions on 20 December 2026.

**What was decided.** F-001, F-003 and F-004 are fixed on the branch, each with a test that failed before it. F-002 is settled as
wording: the design has a row for the top task of each piece of work, so the contract and the guide now say that. F-007 to
F-009 are applied. F-005 is deferred as #467, since its fix changes a screen, and F-006 is deferred as a product choice.

**What was looked for and not found:**
- **Who sees what.** The lane, its counts, its page, the list of ungrouped tasks and the tools all start from the
  projects whose tasks the reader sees, narrowed to a connection's or a run's own. Agents are offered as a filter only
  where the reader sees the work.
- **Reads that ask for "no milestone".** Every such read was followed. None still counts operational tasks.
- **A milestone and operational together.** The four places that write a task's milestone (making a task, changing its
  plan, putting tasks on a milestone, taking them off) never write both, so the database's check isn't met in use.
- **The migration.** It adds one empty column, an index and a check that every existing row passes.
- **Version 0.2.0 beside 0.2.1.** The site and client protocols each move by a minor, and what is new is optional. This was
  read, and the unit tests of the version rule pass; no run of hq at 0.2.1 with a site or client at 0.2.0 was found.

**Condition:** the host's and the site's container suites pass in the Release workflow, on the commit it tags. A dry run of it on
1a1c17433, before the fixes here, passed: the site's 166 of 166, and the host's 32, with its 13 `HOST_E2E` tests skipped by
design.

The accuracy pass ran inline, since no subagent tool was available. It read all 8 acceptance criteria and 10 scenarios
added or changed since v0.2.0, and not the rest. The QA model is at 1.0.0, the same as the template.

## Runs

| Run | Scratch | Datetime | Purpose | Findings | Outcome |
|---|---|---|---|---|---|
| run-01 | `execution/runs/2026-12-20-run-01/` | 2026-12-20 07:41 | The audit before v0.2.1 | F-001 – F-009 | 0 critical, 0 high, 2 medium, 7 low. Seven settled on the branch, two deferred |

## Measurements

| Run | typecheck | unit | integ | e2e | cov (lines) | story cov | scenario cite | findings | accuracy verdict |
|---|---|---|---|---|---|---|---|---|---|
| v0.2.0 (recounted from its tag) | — | — | — | — | — | 1687 / 1716 (29 uncovered) | 1961 / 2196 (235 uncited) | — | — |
| run-01 | passed in CI | passed in CI | passed in CI | passed in CI (hq, cross-app); container suites passed in a Release dry run | unavailable | 1694 / 1723 (29 uncovered) | 1970 / 2205 (235 uncited) | 9: 2 medium, 7 low | what changed: 7 of 8 criteria accurate; of 10 scenarios, 6 accurate, 2 with an exception (F-004, F-005), 2 misstated (F-002, F-008) |

v0.2.0 was counted again with the same script, so the two rows compare. The v0.2.0 report's own figures (1699 / 1744 and
1940 / 2188) were taken before that audit's fixes, and its way of counting retired criteria may differ.

Scenarios cited, by module: hq 1402 / 1596 (1393 / 1587 at v0.2.0); and, unchanged, site 156 / 173, host 137 / 144,
core 113 / 114, ui 41 / 57, console 45 / 45, console-web 39 / 39, relay 29 / 29, cli 8 / 8.

CI is PR #466, whose checks all passed on 8d323fcc5. Its tree is the same as 1a1c17433's (4c0f3eee558d). They include
*Migrations keep every row* and *Upgraded from the newest release*.

## Findings & decisions

### hq

| ID | Run | Source | Type | Severity | Finding | Recommendation | Decision | Route |
|----|-----|--------|------|----------|---------|----------------|----------|-------|
| F-001 | run-01 | scenario-accuracy | code defect | medium | **Timeline doesn't span the lane's dates.** `hq/src/projects/planning/roadmapRead.ts:179` works out `covers` from the milestones and No milestone, and not from the lane's rows. No row of the lane reports its own days either (`TimelineTask.tsx` does so only for rows opened beneath another). With nothing else that far back or ahead, the chart in Week starts 8 days before today and ends 24 days after, at 1200 px wide. A certificate due three weeks ago then has no bar in reach, and no notice that something is cut off. Confirmed by reading and by running the chart's range function, not on a rendered page. No test reads `covers` with a lane | fix now, not blocking | fix now | fixed in abd88ae0e (+test) |
| F-002 | run-01 | story-accuracy | code defect | medium | **The page doesn't have all of it.** `hq/src/projects/planning/operationalRead.ts:65` lists and searches only the top task of each piece of work. With a patch open and two bugs under it, one done, the done bug isn't under Done, and searching for either by its number says "Nothing matches." AC-555d ("all of it, open and done"), SC-2606 ("every operational task") and the guide ("a page with everything … Search there by title or number") say otherwise. The two counts are of top tasks by design | fix now, not blocking: search every operational task, or say in all three that it lists the top one of each | fix now, as wording: the rows are the top of each piece of work by design | contract and guide edits in abd88ae0e |
| F-003 | run-01 | scenario-accuracy | code defect | low | **An epic can be missing from its product's plan.** `hq/src/projects/planning/operationalLane.ts:80` takes only epics operational by themselves. One that is operational because the plain task above it is, is in neither Operational nor No milestone on the product's page, in `get_product`, or in the count of cards. No test calls this read with any operational task | fix now | fix now | fixed in abd88ae0e (+test) |
| F-004 | run-01 | scenario-accuracy | code defect | low | **A released milestone can let a task go.** `hq/src/projects/taskPlanService.ts:67` skips that check whenever the call names a parent, even the one the task has already. `update_task` with that parent and `operational: true` takes a task out of a released milestone it has from above, which SC-2603 says can't happen. v0.2.0 has the same gap for `milestoneId`; the screens never send both | fix now: ask whether the parent changed (`placed.length`) | fix now | fixed in ec35c82cb (+test, in abd88ae0e) |
| F-005 | run-01 | scenario-accuracy | code defect | low | **Filters can hide the lane and Ungrouped tasks.** `hq/src/projects/planning/components/roadmap/RoadmapView.tsx:98` puts "Nothing matches the filters" in place of the roadmap when no card is left. A project with only plain and operational tasks loses both as soon as a priority is chosen, though SC-2601 and SC-2605 say no filter of cards changes them. The rule is older than both | fix now | defer: it changes a screen, so its design is agreed first | #467 |
| F-006 | run-01 | scenario-accuracy | code defect | low | **A task added in the lane may not show.** The lane's rows are those in progress, then the longest operational (`operationalLane.ts`, `readLanes`). One made with **+** is the newest, so with five older ones open it isn't listed; only the count moves | defer: a product choice | defer: a product choice | queued with the maintainers' planned work |
| F-007 | run-01 | scenario-accuracy | contract defect | low | **The next free ids were not moved.** `docs/qa/scenarios/hq.md` says `next-sc: SC-2548` while SC-2601 to SC-2609 are in use, and `docs/qa/stories/hq.md` says `next-us: US-554` while US-555 is. The second new story from here would take US-555 again | fix now: SC-2610 and US-556 | fix now | applied in abd88ae0e |
| F-008 | run-01 | scenario-accuracy | contract defect | low | **Contract entries left behind.** `getOperationalTasks` isn't in `docs/qa/domains/hq.md`. SC-2507 doesn't say that a product's plan has Operational. SC-2605 puts the lane before No milestone, but by product it comes last, after it. No scenario has Add existing's "moves here from Operational". SC-2604's test doesn't group by product | fix now | fix now | applied in abd88ae0e, with the test grouped by product; Add existing's words for operational are left to SC-2446, which says each names where it moves from |
| F-009 | run-01 | scenario-accuracy | contract defect | low | **The guide misstates No milestone's count.** `docs/guide/projects/plan-across-projects.md:138` says it is "of the tasks you can see", and `docs/concepts/tasks/planning.md:130` "among the projects looked at". It also counts what is beneath its cards in projects the reader can't see (`roadmapRead.ts`, `totalOf`), as each card's own count does | fix now | fix now | corrected in abd88ae0e |

core, site, ui and host have no findings. Coverage has none of its own: every criterion and scenario added since v0.2.0 is
covered and cited, and the older gaps are #299.

Sweeps:
- **What else leaves the lane out, as F-001 does.** Every place that gathers milestones and No milestone together was
  read. F-005 is the only other one that matters.
- **Reads that follow a task upward or downward for its milestone.** Those in `planRead.ts`, `milestones.ts` and
  `taskWords.ts` stop at an operational task, or leave it to the one shared rule in `progress.ts`.
- **The other writes of a task.** None sets a milestone or operational.

## Pre-existing issues

Only those this patch touches were looked at again. The rest are unverifiable in this scope.

| Item | State | Note |
|---|---|---|
| [#299](https://github.com/solution84-com/agenthix/issues/299) Contract coverage | Open | Unchanged by this patch: 29 criteria with no scenario, 235 scenarios with no citing test |
| [#415](https://github.com/solution84-com/agenthix/issues/415) The roadmap's reads over many tasks | Open, escalate | Cards and Flow now read every task with no milestone too (`planRead.ts:72`), as only Timeline did at v0.2.0. Not measured here |
| [#307](https://github.com/solution84-com/agenthix/issues/307) Nothing checks the contract's own shape | Open | F-007 is what such a check would catch. 14 retired criteria are still named by live scenarios, as at v0.2.0 |
| [#461](https://github.com/solution84-com/agenthix/issues/461) No test pages `list_tasks` as a Viewer or a Planner | Open | Its new `operational` filter isn't tested for them either |
| [#447](https://github.com/solution84-com/agenthix/issues/447) Container suites in the Release workflow | Closed | They passed in the dry run, and run again in the release |

## Framework gaps raised

None was filed. The accuracy pass ran inline over what changed, as no subagent tool was available to it.

## Exit criteria

| # | Criterion | Status | Notes |
|---|---|---|---|
| 1 | Every in-scope check has run or is accounted for | met | Accuracy on what changed; coverage on every module; regression by CI, the container suites by the Release workflow's dry run |
| 2 | Every finding is decided: fix now, defer or ignore | met | 20 December 2026 |
| 3 | Story coverage gaps in scope are decided | met | None is new; the older ones are #299 |
| 4 | Scenario coverage gaps in scope are decided | met | None is new; the older ones are #299 |
| 5 | Decided contract remedies are applied | met | abd88ae0e |

## Outstanding items

| F | Description | Severity | Decision |
|---|---|---|---|
| F-005 | A filter that leaves no card hides Operational and Ungrouped tasks | low | Deferred: #467 |
| F-006 | A task just added in the lane may not show | low | Deferred: a product choice |
| — | The container suites on the commit that is tagged | — | Run by the Release workflow before the tag |

## Verdict

**[ ] Accepted** — all in-scope exit criteria met.
**[x] Accepted with conditions** — met; outstanding items carried forward knowingly.
**[ ] Not accepted** — one or more not met; run remains open.

Accepted by the owner on 20 December 2026. The condition is the last outstanding item.
