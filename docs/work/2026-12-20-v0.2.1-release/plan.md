---
name: v0.2.1 release — closing note
description: How v0.2.1 was prepared and cut on release/v0.2.1 — what it carries, the QA audit and its fixes, how it was proved, the installations, and what was carried forward.
created: 2026-12-20
---

# v0.2.1 release — closing note

`v0.2.1` was published on **19 December 2026, 23:20 UTC** (20 December in Sydney, the day its changelog names), from
`release/v0.2.1`, cut from `main` at `1a1c17433`. It is the first patch cut from `main` and not from the tag before it, as
[ADR-0239](../../adr/adr-0239-until-1-0-0-a-patch-may-add.md) allows until `1.0.0`: nothing `main` held since `v0.2.0` breaks
anything. This note is the branch's record, written before it merges back into `main`.

## What it carries

- **Two fixes to the Roadmap** (#465): tasks in no epic and no milestone are counted and listed, and a status has a colour.
- **Operational work** (#466): a third answer to what a task is due for, with a lane on the Roadmap and a page of its own. Its
  migration adds one empty column, an index and a check. Its unit is
  [`../2026-12-19-operational-lane/`](../2026-12-19-operational-lane/plan.md).
- **The QA audit's fixes**, made on the branch:
  [`../2026-12-20-v0.2.1-qa-audit/report.md`](../2026-12-20-v0.2.1-qa-audit/report.md), accepted with conditions. Nothing critical
  or high. Timeline covers the days of operational work; a product's plan has the epics that are operational from a task
  above; a released milestone keeps a task also where its own parent is named with the change; and the contract and the
  guide say what the page of operational work lists.

## How it was proved

- **CI:** every suite, the images, the migration check and the upgrade from `v0.2.0` on #466, whose tree `main` had at the cut;
  then, on the branch with the audit's fixes, the suites those reach.
- **A Release dry run** before the fixes, and **the release run** after them: both passed at the first attempt. In each, the
  site's container suite passed 166 of 166 and the host service's 32, with its 13 `HOST_E2E` tests skipped by design. The audit's one
  condition, that these pass on the commit that is tagged, is met.

## The installations

The maintainers' own HQ was upgraded in place from `0.2.0` on 20 December: its backup taken first, the health check passed, and
its tasks the same before and after.

The public demo is on `0.2.0` and takes fixes by itself, in its next maintenance window. The HQ the app stores' reviewers use
stays on `0.1.0` until the mobile app catches up with 0.2.

## Carried forward

None of these held the release:

- #467: a filter that leaves no card hides Operational and Ungrouped tasks;
- whether a task just added to the Operational lane should show there at once, a product choice;
- three `morgan` alerts in hq, deferred until Wasp 0.26 (`scripts/deps/deferred.json`).
