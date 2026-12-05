---
created: 2026-12-04
description: How the navigation unit is built from its spec — the panel slot first, then the places' panels, the phone drawer and the organisation page in parallel, then the documents, one review round and the owner's walk.
---

# Implementation Plan · Navigation

**Status:** Closed 6 Dec 2026 (see the closing note). The owner asked on 4 Dec for the unit to run unattended until their walk the next morning; this plan is
carried out on that word, and the walk is its acceptance.

## Goal

Build the unit's [spec](spec.md): one panel slot beside the rail, owned by the shell, floating on hover or kept open;
the panel follows the place you chose; the Spaces and Projects panels and the list panels of six places; one
phone drawer; the organisation page with Library as a card. One additive schema change, from the owner's walk: HQ
records what each person opens, and more kinds of item can be pinned.

**In scope:** everything in the spec and its two feature files, with the tests T1–T10; ADR-0230 as amended; the user
guide and QA stories the work changes.

**Out of scope:** unit 3's Services, Requests and Pages (they appear in these panels when unit 3 builds them); an
Organisation panel, hidden spaces, hover on touch and stored navigation (the spec's *Not in this unit*). The leftovers
from unit 1 are settled at this unit's end, after the walk, as the owner decided.

## Decision records

| | Records |
|---|---|
| **Depends on** | ADR-0229 (spaces, Accepted); ADR-0128 (the open conversation is docked, Accepted) |
| **Implements** | ADR-0230 (Accepted, amended 4 Dec: a pin keeps a thing in your list; keep-open docks the panel) |
| **Revisits** | None |

## Approach

**The slot first.** Every panel depends on the shell owning one slot, so phase 1 builds it with the two panels that
exist today moved into it (Spaces and Projects, and an agent's menu), and retires the icon-width menu and the
breadcrumb's show/hide toggle. Phase 2's three lanes then build on a working slot in parallel: the "By space"
panels, the phone drawer, and the organisation page. They touch different files; the sidebar's place list
(`mainNav.tsx`) is shared, and its owner is named in each brief.

**Access is the server's.** Every panel's contents come from a read built for the viewer (R3); the "By space" panels
reuse unit 1's visible-projects filter, never a list kept in the browser.

**How it is carried out:** lanes from short briefs (one purpose, one agent, one worktree each), merged by the lead
into `feature/navigation`; lanes run their own tests and typechecks; the lead runs the end-to-end, integration and
full regression suites. One design and usability review round, then the screenshot walk on a test installation of
the final images, then the owner's walk. Fixes go in as single commits until the owner accepts, then the branch is
regrouped into commits that each build, and lands through its own pull request.

## Work

### Phase 1 · The slot

**Delivers:** one shell-owned slot with floating, keep-open, hover intent, click and keyboard, widths and the dock,
states, deep links; the Spaces and Projects panels and an agent's menu in it; the retired modes gone.
**Starts when:** the spec is amended for unit 1 as built (done, 4 Dec). **Execution plan:** none — lanes.

- [x] 1.1 The slot in the shell: floating and docked, keep-open, hover intent, click and keyboard (P1–P11)
- [x] 1.2 Widths and the dock: docking from 1280 px, floating when the page would be under 600 px (P12–P15)
- [x] 1.3 States and deep links: loading, empty, failed that stays; a panel rebuilt from the server (P4, P16–P17)
- [x] 1.4 The Spaces and Projects panels and an agent's menu in the slot; the switchers open to the right (L5–L10)
- [x] 1.5 Retire the icon-width menu and the show/hide toggle; the breadcrumb truncates from the middle (P18–P22)

### Phase 2 · The places, the phone and the organisation page

**Delivers:** the "By space" panels, one phone drawer, the organisation page. **Starts when:** phase 1 is merged.
**Execution plan:** none — lanes, three in parallel.

- [x] 2.1 The "By space" anatomy and its reads, for Boards, Your tasks, Your artefacts, Workspaces, Routines and
      Workrooms (L11–L13)
- [x] 2.2 One phone drawer, two layers at most; the project drawer retired (L14–L16)
- [x] 2.3 The rail is where you work; the organisation page with Library as a card (places.md §1, §6)

### Phase 3 · The documents and the proof

**Delivers:** the guide, QA stories and scenarios, the end-to-end specs, the review round and the walk evidence.
**Starts when:** phase 2 is merged. **Execution plan:** none — by the lead, with a docs lane.

- [x] 3.1 The user guide's finding-your-way pages; the QA stories and scenarios; tags on the tests
- [x] 3.2 End-to-end specs for T1–T10, at 1440, 1280 and 1100 px and phone width, light and dark

### Phase 4 · From the owner's walk

**Delivers:** the owner's 5 Dec decisions on pins, switchers and the places' panels. **Starts when:** the walk raises
them. **Execution plan:** none — lanes.

- [x] 4.1 A pin keeps an item in your list: rows carry only the name, the pin on hover (none on a phone), the page
      carries the pin right of its title; panel headers hold the name and keep-open (P6, P20)
- [x] 4.2 HQ records what each person opens; tasks, artefacts, workspaces, routines and workrooms can be pinned
      (L12, L13; the one migration)
- [x] 4.3 The places' list panels: Find, the place's own section, Pinned, the endless Recent by date, the foot
      (places.md §4, L10–L13b)
- [x] 4.4 The page carries the pin for a board, task, artefact, workspace, routine and workroom (L12)
- [x] 4.5 Both switchers search from eight items (L6, L9)
- [x] 4.6 Both switchers read Recent from HQ's record, so every device shows the same (L13)
- [x] 4.7 A list panel's Pinned on a raised block; item rows say where they live on a quiet second line; one shared
      group heading in the design system (L11)
- [x] 4.8 While docked, a rail rest shows only the name and floats nothing; while floating, no name flashes before the
      panel; Home and Chat show no panel and a floating panel closes on moving to a page (P1, P8, P9, P10)
- [x] 4.9 Unit 1's leftovers settled: the twelve still true fixed (counts, words, dates, person pickers, Appoint,
      Remove, phone cards), the rest closed as made moot

## Deviations

| Date | What changed, and why |
|---|---|
| 4 Dec | Owner's answer B: a pin keeps a thing in your list; the docking control is keep-open, a panel icon (spec P6, P20, R4; ADR-0230 amended). The space switcher is Pinned and Recent, as unit 1 built it. |
| 5 Dec | At 1280 px with the chat dock open the panel stays docked (the mockup's screen 9); T9 corrected to match P14. |
| 5 Dec | Projects on the rail opens the projects list, as today (P10). Workrooms' panel foot is All workrooms alone, since a Workroom comes with its project (P16). |
| 5 Dec | Review round 1 (design and usability) fixed before the walk: focus through Loading… and Try again, failures naming their space, Your space's one menu, names in headers, the lit rail place, the Projects panel's Pinned group with Pin / Unpin. Left for the owner: the phone's system back gesture, Try again's button size, two pins on a space's own pages. |
| 5 Dec | Owner's walk: pins (P6, P20; ADR-0230's rule) — rows carry only the name, the pin on hover, never on a phone, the page carries it; switchers are Pinned then Recent for spaces and projects. Phase 4 added. |
| 5 Dec | Owner's walk: the six places' panels are not grouped by space (a space with a thousand items can't unfold). They become list panels — Find, Pinned, an endless Recent by date — while switchers stay small (places.md §4 rewritten, L9, L10, L13; spec R6). This needs the unit's one schema change, additive: HQ records what each person opens, and more kinds can be pinned. |
| 5 Dec | Owner's walk: Pinned on a raised block and a quiet "where it lives" line under each item (L11), since every project's "Task state" made a name-only list unreadable and a phone has no tooltip; the switchers stay one line. The switchers' Recent moved to HQ too (L13), the same on every device. |
| 5 Dec | Owner's walk: docked is one state for every place; while docked a rail rest shows the name only, and Home and Chat show no panel (P1, P8, P9, L4; T3a). Replaces P8's float-over-docked and the decision to let a chosen place follow onto Home and Chat. |
| 5 Dec | Unit 1's leftovers settled here, as the owner decided at unit 1's close: twelve fixed, two moot (one already fixed in unit 1, one removed by the new Find a project), one dropped as not reproducing, and unit 3's spec wording corrected on its own branch. Task 4.9. |

## Closing note

**6 Dec 2026.** Accepted by the owner after their walk of the final build on a test installation (5 Dec), with the
changes it asked for built and walked again (phase 4).

- **Open items:** every item the work recorded was checked against the code at head. 31 were closed in the unit
  (fixed, or no longer true), the close's documentation fixes among them; none was critical. 22 are deferred as their
  own issues: #385–#406 (three Medium bugs: #396, #397, #398; the flaky browser tests, #388). Two questions of product
  scope were raised outside this repository. No item blocks a release.
- **QA:** the unit wrote its stories and scenarios and tagged the tests that cover them. No QA audit ran at the close,
  by the owner's choice; these entries await the audit that runs before the next release.
- **Decision records:** ADR-0230 (Implements) amended with the owner's walk decisions and given its implementation
  note; ADR-0229 (Depends on) still Accepted; ADR-0128 (Depends on) still Accepted. No record was created.
- **Leftovers from the spaces unit:** settled here, as the owner decided at that unit's close (task 4.9).
