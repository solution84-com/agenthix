---
name: v0.2.0 release — closing note
description: How v0.2.0 was prepared and cut on release/v0.2.0 — the dependency updates, the QA audit and its fixes, the container suites at release, the release candidate proved on a real installation, and what was carried forward.
created: 2026-12-18
---

# v0.2.0 release — closing note

`v0.2.0` was published on **18 December 2026, 04:45 UTC**, from `release/v0.2.0`, cut from `main` at `9a537a412`
(December's dependency updates, #446). Every release is prepared and cut on its own branch (ADR-0194); this note is
the branch's record, written after the installations the maintainers run were moved to it and before the branch
merges back into `main`.

## What the branch carried

Fixes only, on top of what `main` held at the cut:

- **The QA audit before release** — [`../2026-12-18-v0.2.0-qa-audit/report.md`](../2026-12-18-v0.2.0-qa-audit/report.md),
  accepted with conditions. Two runs: a targeted pass, then every scenario and acceptance criterion added since
  `v0.1.0` read against the code by four reviewers. No critical finding; both high findings and every medium code
  defect fixed here:
  - an upgrade from 0.1 into 0.2, a line installed fresh, is refused in words and never offered (F-001), and CI's
    upgrade test skips that crossing;
  - a Share snapshot is read-only to agents, and Share checks who can see the post under the conversation's lock;
  - on a phone, the system back gesture steps back through the drawer;
  - the admin gate holds on every spelling of an admin address; a Viewer's refusal names the Planner role;
  - a product delete refuses rather than removing what names the product; product names and states are checked;
    races in task, milestone and product changes are closed;
  - the hold on words a member hasn't read covers a task's labels, its milestone's name, and a move onto a milestone
    or under a parent written by someone who can't see the work;
  - New space starts with its maker chosen as an admin, and through a tool naming nobody makes the caller its admin.
- **The QA contract** reconciled with the code, with scenarios added for the OpenCode plugin, the refused upgrade and
  tool paging, and every test tagged with the scenario it proves.
- **The guide's conversation recipes** brought in line with the right rail.
- **The container suites at every release** (#447): a stage of the Release workflow runs the site's and the host
  service's container suites on Linux against the candidate's own images, before the tag, and a test that should have
  run but was skipped fails it. Their teardown no longer leaves a root-owned folder behind.

## How it was proved

- **CI on the branch:** every module's typecheck, unit and integration suites, the browser suites on four shards, the
  cross-app suite, the migration check, every image built and started, the install and upgrade tests: all passed.
- **The container suites on Linux**, first by hand on one of the maintainers' machines, then in a Release dry run:
  the site suite 166 of 166, the host suite 32 with its `HOST_E2E` tests skipped by design. The failures on Docker
  Desktop for Mac (#426) are that tool's, not the code's.
- **The guide's screenshots**, every recipe captured on the final branch.
- **`v0.2.0-rc.1`** (03:35 UTC) installed fresh on the maintainers' own installation, where a real plan of 648 tasks
  was loaded through the command-line client and read back item by item, all checks passing; the installation was then
  upgraded in place to `v0.2.0` and checked again.

## The installations

The maintainers' own HQ and the public demo are on `0.2.0`, each installed fresh: 0.2 is not upgraded to from 0.1. The
HQ the app stores' reviewers use stays on `0.1.0` until the mobile app catches up with 0.2.

## Carried forward

None of these holds a release:

- the audit's remaining low findings, each its own issue: #448 to #461;
- #440 (some controls show twice between 768 and 1023 px), #171 and #299 (untagged scenarios and coverage debt);
- #305: the container suites run at release only, not on pull requests;
- three `morgan` alerts in hq, deferred until Wasp 0.26 (`scripts/deps/deferred.json`).

Two follow-ups from the release itself: the release stage leaves the test agents' address range at its default (#462),
and its skip check has no scenario yet (#463).
