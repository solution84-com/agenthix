---
created: 2026-12-16
description: How the command-line client is built from its spec, in three phases — the fixes of today's hq it stands on, the client and what hq adds for it, and the rehearsal of a real move that accepts it.
---

# Implementation plan · The command-line client

**Status:** Draft, 16 December 2026, from the approved [spec](spec.md).

## Goal

Bring the command-line client onto `main` as the spec describes, fill what a bulk move needs, and accept it by loading the
maintainers' own plan into a development hq, cleanly, twice.

**In scope:** the spec's *How it runs* and *What changes in hq*; the client's tests, its check in CI and in the local
regression; the user guide's page on connections; the QA scenarios; and the gaps the rehearsal finds.

**Out of scope**, for the reasons in the spec's *Not in this unit*: publishing to npm and the one-command install, the move
onto the production hq, the frozen unit's live pages, requests and approval group, and dependency updates.

## Decision records

- **Depends on:** adr-0090 (a connection to hq is a person's own), adr-0146 (a release is a proven build given a name),
  adr-0236 (a flag is in development or in preview). All Accepted.
- **Implements:** None.
- **Revisits:** None.

## Approach

**Two branches.** Faults of today's hq go on `fix/0.2-fixes` (its own worktree), one commit each; this unit's branch,
`feature/command-line-client`, is rebased onto it as each lands. The fix branch's pull request merges first, then this
unit's. A gap the rehearsal finds is placed by one test: would it be wrong without the client? Then it is a fix.

**Port, then extend.** The client is taken from the frozen branch as it is (its code depends on nothing of that unit), so
its own tests pass on `main` before anything is added. Only then do the new parts go in, each with its tests first.

**hq stays one item per tool.** Bulk is the client's `--input`; hq gains no bulk tool. hq's changes are small and in
places the client reads: list rows, filters, a cursor, an error's kind, and which tools a connection is offered.

**Lanes.** Phase 1 runs in the fix worktree, one fix after another, by a unit lead. Phase 2 is one lane in the main
checkout. They run at the same time; phase 2's paging task waits for 1.2. Each lane runs its own files' tests and the
typecheck of what it touches; CI runs the rest when a branch is pushed. The rehearsal is the lead's, with the owner at the
map and at each gap that needs a decision.

**Landing.** Each branch is regrouped before its pull request: the fix branch one commit per fix, this unit's a few by
part. The fix branch lands first; this unit's branch is rebased onto `main` and lands after the rehearsal has run clean
twice. Pushes go to the private mirror until a branch's pull request.

## Work breakdown

### Phase 1 — Fixes of today's hq (`fix/0.2-fixes`)

**Delivers:** the faults the client and the move stand on, fixed on `main`'s side. **Starts when:** now.
**Execution plan:** none — lanes; each fix's issue states its direction.

- [x] 1.1 Finishing a sprint names the sprint, and finishes it only while it is current
- [x] 1.2 `list_tasks` pages past 200 with a cursor; other capped lists without paging get the same shape
- [x] 1.3 A connection is offered only the tools its groups allow
- [x] 1.4 Each fault the rehearsal finds in today's hq (numbered as found) — none: its one difference was the load script's own

### Phase 2 — The client, and what hq adds for it (`feature/command-line-client`)

**Delivers:** the client as the spec describes, on this branch, with its tests and checks. **Starts when:** the spec is
approved (done); 2.7 needs 1.2. **Execution plan:** none — one lane; the frozen code is the starting point.

- [x] 2.1 Port `cli/` from the frozen branch: source, tests, package check, README; its test names no longer cite the frozen unit's tools
- [x] 2.2 The client's check in Checks and in the local regression; the host command's help names the client
- [x] 2.3 A tool's error carries its kind beside its text
- [x] 2.4 `list_tasks` rows carry labels, and `list_tasks` takes a `label` filter
- [x] 2.5 `auth login` and `auth status`, and the token file they keep
- [x] 2.6 Output: a table by default, `--json` and `--json` with chosen fields
- [x] 2.7 `--limit` and `--all`, following hq's cursor
- [x] 2.8 `--input` from a file or standard input: a call per line, a result line each, a summary and its exit code
- [x] 2.9 The user guide's page on connections and the client; the QA scenarios; `AGENTS.md`'s line on the client
- [x] 2.10 Organisation task types, defined once with their statuses and offered in every project, reachable through tools and the client only (the move's issue types)

### Phase 2b — What the move needs of hq (`feature/command-line-client`)

**Delivers:** the hq features the move can't do without. **Starts when:** phase 1 is built. **Execution plan:** none —
lanes. The product tree has its own [spec](../2026-12-16-product-tree/spec.md) and [plan](../2026-12-16-product-tree/plan.md), whose tasks are tracked there.

- [x] 2b.1 `create_project` takes a key and a space by key or id; `list_spaces` names the spaces
- [x] 2b.2 `create_space`, with the screen's checks
- [x] 2b.3 The product tree: records, rules, tools, the roadmap by product and the screens (its plan's phases 1 and 2)
- [x] 2b.4 The product tree's decision record and documents (its plan's phase 3)
- [x] 2b.5 `list_projects` names each project's team space (key, id and name)

### Phase 3 — The rehearsal

**Delivers:** the unit's acceptance — the maintainers' plan loaded into a development hq, clean twice. **Starts when:**
phases 1 and 2 are built (1.4's gaps join phase 1 as they are found). **Execution plan:** none — the lead, step by step
with the owner.

- [x] 3.1 The map, redrawn for what hq has today, agreed with the owner
- [x] 3.2 The load script (one-off, outside the repository): the source issues read with `gh`, written as JSON lines in parent order
- [x] 3.3 A fresh development hq and a connection of the owner's; the first load
- [x] 3.4 The second load changes nothing; counts, labels, parents and milestones read back and checked
- [x] 3.5 Each gap found fixed in its place (phase 1 or this branch), and the load run again until clean twice

## Deviations

| When | What changed | Why |
|---|---|---|
| 16 Dec | Phase 2b added: `create_project` with a key and a space, `list_spaces`, `create_space`, and the product tree | The map showed the load can't make spaces or keyed projects, and the owner kept the product tree for the move. The owner's rule (16 Dec): a feature the unit depends on is part of its requirement and goes on its branch; only faults of today's hq go on the fix branch. The three tools were first put on the fix branch and moved here at the regroup; the product tree was first a branch of its own |
| 16 Dec | 2b.5 added: `list_projects` names each project's space | The rehearsal's read-back could check the space of only the projects whose products name it: no tool said which space a project is in. The owner agreed to add it here (16 Dec) |
| 16 Dec | 2.10 added: organisation task types, through tools and the client only | The move loads GitHub's issue types as real types, and hq's types belong to one project each. The owner chose to fill the gap here as work for the client only, and to raise the full feature (screens included) as an issue at the unit's close |

## Closing note (16 Dec 2026)

**Accepted** by the owner on 16 Dec, by the rehearsal: the maintainers' plan (648 tasks in 6 projects, with spaces,
products, organisation task types, milestones, parents and waits) loaded through `agenthix-cli` into an empty
development hq; a second and a third run changed nothing; the read-back check passed all 20 of its checks. The map's
652 was 648 because four issues it planned to close were still open; that is the plan's data, not the load.

**Open items.** None stays open in the unit. Closed in it: the organisation task types' tests strengthened where
removing a behaviour went unnoticed; the dead product mode of the Organisation page's groups removed; the agents'
capability list given `set_project_products`. Deferred as issues: organisation task types on the screens (raised
outside this repository, as a feature, with whether it supersedes adr-0174); what a connection's tools can't do yet,
found by the rehearsal (renaming or moving a space or project, the fields `list_tasks` rows lack, the type icons,
priority's case; raised outside this repository); browser tests near the 30-second limit (#433); three browser tests
that fail by chance (on #365). None blocks a release.

**QA.** The client's scenarios (`docs/qa/scenarios/cli.md`), the product tree's and the space tools' (SC-2505–SC-2520)
are written from the code with their tests tagged. No QA audit ran at this close: these entries await the audit before
the next release.

**Decision records.** adr-0237 written (supersedes adr-0061); adr-0174 carries a dated note on the organisation's task
types. The three records this plan depends on still stand.

**The fixes** (phase 1) land first, on their own pull request: a finished sprint starts none and a repeated finish is
refused, `list_tasks` and `get_task_details` page past their caps, and a connection is offered only the tools its
permissions cover.

