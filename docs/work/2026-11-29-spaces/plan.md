---
created: 2026-12-03
description: How spaces are built, phase by phase, from the unit's spec — the fail-safe first, then the record and the upgrade, the server rules, the screens on today's menu, and the documents.
---

# Implementation Plan · Spaces

**Status:** Approved by the owner on 3 Dec 2026: the fail-safe lands with the unit, and the whole unit is built before
the owner's walk.

## Goal

Build the unit's [spec](spec.md): spaces that group projects and own nothing, with the project still the trust
boundary, a third access level, project dates and Close, moving a project, org admins as the fail-safe, and the
upgrade that puts every project in a space — on today's menu.

**In scope:**
- everything in the spec and its two feature files, with a test for every security rule (SR1–SR14);
- ADR-0229, and the amendments it names to adr-0062, adr-0099 and adr-0100;
- the architecture, concepts, user guide and QA stories the work changes.

**Out of scope**, each for the reason the spec gives:
- the panel slot, "By space" panels and one phone drawer: unit 2, built on this unit's records;
- a space's Services, Requests and Pages, "a space" as an audience, and Close's and Move's refusals for services and
  open requests: unit 3, because they need services;
- fields a space defines (D1.19): later.

## Approach

**The contracts first, then the fail-safe.** The lead's record and upgrade come first, because every later phase
reads them and the unit carries one migration. Org admins as the fail-safe (S9b–S9d) follows at once: removing a
person always ends their access, and each project they were last admin of gets a next admin in the same act. It
lands with the unit (the owner, 3 Dec), and Close is built so as never to block it (S18).

**One record, added beside today's.** `Project.spaceId` is added next to `personalOwnerId` and `personalSpace` and
never replaces them (S4): every rule that reads the personal columns stays as it is, the site protocol doesn't move,
and the backfill is plain SQL. A person space is a real row, not a view, so a personal project's space is always
found the same way as anyone else's. The migration adds, backfills and then tightens (S26), and the migration check
proves on a copy of a populated database that every row is kept (SR8).

**One check, one view, one cap.** The risks of this unit are leaks, so each rule has one implementation that every
caller uses:
- `isOpenTo(project, viewer)`, with a database-filter form, replaces every `'OPEN'` access literal, in a comparison
  or a query (about twenty places in hq; core, site and console are checked too), and a repository check keeps the
  literal from coming back (S15);
- one server function builds every view of a space for a viewer (member, in through a project, neither, org admin)
  and every list that names spaces uses it (S16);
- Close is one cap in `projectStanding` and in the admin checks (S18).

The security tests are written with the rule they guard, in the same lane, not collected at the end.

**Screens on today's menu.** Unit 1 must work on its own, so spaces are drawn into today's sidebar, place menu and
drawers (spaces-screens.md). Unit 2 then moves them into the panel slot. The screen work is kept to what the spec
draws, so little is thrown away.

**No flag.** This is a change of architecture carried by a migration, so it lands whole (AGENTS.md: a flag is never
for a change of architecture).

**How the work is carried out.**
- **The lead** writes the shared contracts before any lane starts: the schema change and migration, the core types
  (the `SPACE` access value, the space and view shapes) and the client protocol's minor version. Lanes build against
  them.
- **Lanes**: one purpose, one agent, one branch and worktree each, landing squashed on
  `feature/spaces`, the lead merging. Lanes that may share a file run in sequence: `projects/membership.ts` is shared
  by the check sweep, Close and the fail-safe; the sidebar and place menu by every screen lane. The rest run in
  parallel.
- **Resources:** at most five agents running the app at once, each with its own hq and site; lanes run only their own
  tests and the typecheck of the modules they touched. The lead runs the migration check, integration and cross-app
  suites, and the image start tests.
- **Review:** a designer reviews each screen lane against the spec; the usability reviewer checks every refusal and
  failure is said where the rules say.
- **The owner walks the whole unit once**, when every phase is built and the lead and an independent advisor agree it
  is ready: every task done, every security test passing, the regression passing, and the screens reviewed. Findings
  are fixed before the unit closes.
- **Landing:** the close-out, the regroup (one migration), the full regression, the screenshot walkthrough on the
  final images, then the unit's own pull request into `main`. Unit 2 starts from `main` once it has landed.

## Decision records

| | Records |
|---|---|
| **Depends on** | ADR-0229 (Accepted); adr-0060 and adr-0079 (the project is the trust boundary); adr-0099 (an open project is open to join); adr-0062 (people are members, agents are assigned); adr-0100 (leaving) — all Accepted |
| **Implements** | ADR-0229; the amendments in place to adr-0062 (org admins see that every project exists and may take one over), adr-0099 (a third level, open to the space) and adr-0100 (removing a person is never refused) |
| **Revisits** | None |

## Key decisions

| Decision | Why |
|---|---|
| The schema contracts are phase 1, the fail-safe phase 2 | Every phase reads the record, and the unit carries one migration; the fail-safe needs the project changes table |
| The fail-safe lands with the unit | The owner's choice, 3 Dec |
| Close never blocks a take-over or Remove's handover | Otherwise a closed project would bring back the case the fail-safe exists for |
| `spaceId` is added beside the personal columns, never replacing them | No trust rule changes, the site protocol stays, the backfill is plain SQL |
| A person space is a row, made with the account and by the boot repair | One way to find any project's space; no special case in lists |
| Moves, take-overs, Close and Reopen are recorded in one new table of project changes (who, when, kind, from, to) | The spec asks each to be recorded; one table serves the project's history and the tests |
| Every organisation member becomes a member of General at the upgrade | "Open to the space" in General then reaches what "open to the organisation" reaches today |
| One `isOpenTo`, one view function, one Close cap, each with a repository or unit test | A leak in this unit is a missed caller; one implementation leaves nothing to miss |
| Screens on today's menu, not waiting for the panel slot | Unit 1 lands and works on its own |
| Decided against: a space as a trust boundary (its own storage, credentials or agents) | Weaker isolation; weighed and set aside when spaces were decided |
| Decided against: a flag around spaces | A change of architecture carried by a migration can't be held back by a switch |
| Decided against: the space in a project's key or address | Moving a project would change its key; keys stay as they are (S23) |

## Work breakdown

Five phases. Each seam is a layer that can be finished and tested before the next builds on it: the record and the
upgrade must be proven before any rule reads them; the fail-safe is the first rule built on them; the server rules before the
screens that call them; the documents last, describing what was built.

### Phase 1 — The record and the upgrade
**Delivers:** spaces, space members and the project columns exist; an upgraded installation has General and a person
space per person, with every row kept; a fresh install makes General at setup.
**Starts when:** —
**Execution plan:** none — by hand, by the lead (the contracts lanes build against; the backfill is four plain steps,
proven by the migration check and SR8)

- [x] 1.1 The schema: `Space`, `SpaceMember`, the project columns, `SPACE`, the project changes table
- [x] 1.2 The migration: add, backfill (person spaces, General and its members, Personal renamed), tighten. Done: the migration check passes from v0.1.0 (215 counts compared)
- [x] 1.3 Core types and the client protocol's minor version; older clients read `SPACE` as private (S28). Done: protocol 1.10 in core; hq sends it through to clients in 3.3, before `SPACE` can be set
- [x] 1.4 Every creation path lands in a space, setup makes General (S26a); every test harness, fixture and seed gets a default space. Done: General is made when the first admin is accepted; the New project dialog makes organisation projects again in 4.3
- [x] 1.5 Tests SR8, SR9, SR11, and the migration check on a populated copy. Done: hq integration 4,485 passed

### Phase 2 — Org admins as the fail-safe
**Delivers:** removing a person always ends their access and hands on each project they were last admin of; org
admins see that every project exists and can take one over, visibly.
**Starts when:** phase 1 is merged.
**Execution plan:** none — lanes (one lane; the rules are in spaces.md S9b–S9d and the steps follow from the code)

- [x] 2.1 Org admins see every non-personal project's facts (name, key, admins, member count, last activity), never its work (S9b)
- [x] 2.2 Take over administration: the act, its record, the notification to members (S9c)
- [x] 2.3 Remove never refused: the org admin takes over each last-admin project in the same act (S9d)
- [x] 2.4 The take-over on a project's card and facts, and the Remove dialog's list of projects taken over (N21a, N21b)
- [x] 2.5 Tests SR13 and SR14, and the refusal that named private projects removed. Done: hq integration 4,500 passed

### Phase 3 — The server rules
**Delivers:** every rule of spaces.md on the server, each security rule with its test.
**Starts when:** phase 2 is merged.
**Execution plan:** none — lanes

- [x] 3.1 Spaces and their people: create, rename, members and admins, at least one admin (S6–S9a, S8)
- [x] 3.2 The one view function and every list that names spaces (S11, S12, S16)
- [x] 3.3 `isOpenTo` and its filter form; every `'OPEN'` literal replaced; the repository check (S13–S15)
- [x] 3.4 Only a team space's admins create its projects (S7)
- [x] 3.5 Project dates, Close and Reopen, the cap in `projectStanding` and the admin checks, runs stopped (S17–S19)
- [x] 3.6 Moving a project: preview, notice, record (S20–S24)
- [x] 3.7 Tests SR1–SR7, SR10, SR12; SR13 and SR14 again on a closed project. Done: every list and count that names projects is asked from each role before and after a private project appears, and answers only what that viewer may see

### Phase 4 — The screens on today's menu
**Delivers:** spaces reached and used on a wide screen and a phone, every state of spaces-screens.md.
**Starts when:** phase 3's rules for what a screen calls are merged (a screen lane may start as soon as its own rules
are in).
**Execution plan:** none — lanes

- [x] 4.1 The rail's Spaces item, a space's menu and its switcher (N1–N6)
- [x] 4.2 Overview, Projects, People, Settings and the landing page, per view (N7–N17)
- [x] 4.3 New space and New project dialogs; the access level's three choices
- [x] 4.4 Breadcrumbs, Find a project, project facts, the project list by space (N18–N22)
- [x] 4.5 Close and Reopen, Move with its preview (N20, N21)
- [x] 4.6 Phone: the drawer's Spaces and a space's menu (N23–N25)
- [x] 4.7 Every loading, empty, failed and refused state (spaces-screens.md §6)

### Phase 5 — The documents
**Delivers:** the system's documents describe spaces as built.
**Starts when:** phase 4 is merged.
**Execution plan:** none — by hand

- [x] 5.1 The amendments to adr-0062, adr-0099 and adr-0100, and ADR-0229's note of what acted on it
- [x] 5.2 Concepts and architecture: the space, the views, the fail-safe
- [x] 5.3 User guide: spaces, Your space, creating and closing a project, the three access levels, taking over a project, removing a person
- [x] 5.4 QA stories and scenarios, and their tags on the tests

## Deviations

| Phase | What changed | Why |
|---|---|---|
| 1, 2 | The record and upgrade became phase 1 and the fail-safe phase 2, before any work started | The fail-safe records each take-over in the new table, and the unit carries one migration; with no patch release, nothing gained from building it first |
| 2 | On Remove, the org admin becomes each last-admin project's admin by a take-over; Remove names no project's members (the owner, 3 Dec) | Offering its remaining members by name let an org admin read who is in a private project without removing anyone, unrecorded |
| 2 | An org admin can no longer add themselves to a private project through Add people; the take-over (S9c) is the way in | Adding themselves was recorded nowhere and told nobody, which SR13 forbids; adr-0062 is amended in 5.1 |
| 4 | Your space keeps today's `/space` page as its Overview (it is the Personal project's place, linked from about twenty places); its Projects page is `/space/projects` | Making `/space` a separate space Overview would leave Personal with no address; unit 2's panel slot revisits Your space |
| 4 | The owner's walk, 4 Dec: the switcher is Pinned and Recent (N6, N6a). Pinned is Your space then the spaces pinned, kept in HQ as `Pin` rows of the new kind `SPACE`; Recent is the last three opened in the browser that are not pinned; the search covers every space; "Your spaces", "Other spaces" and the "needs you" order, with its read `getSpacesNeedingYou`, are gone | Moving a space up because something needs the person, with no reason shown, read as random on the walk; waiting work belongs to notifications and the cards' "N need you" count |
| 4 | Inside a place the breadcrumb has no Home: it starts with the space (N18); All spaces and Your space's `/space` keep Home first | N18 starts every place's breadcrumb with its space, read as leaving Home out (the lead, at the first design review); `/space` is Personal's place until unit 2 |
| 4 | New project shows where it runs even with one site, as text (N14) | N14 lists the site with no condition; the first review found it missing with one site, so the person now sees where its files will be kept before it is made |
| 4 | "No admin" is told only to org admins; anyone else sees no admin named and reads "Ask an organisation admin." (S8, N12a, N15) | Only org admins can appoint one, so only they are told; anyone else is given someone who can help |
| 4 | New project refuses a space the person no longer administers, keeping the dialog open with what they typed and choosing no other space for them (N14a) | A person made a member while the dialog was open is told why, in the dialog, and their typing is kept |
| 4 | The owner's walk, 4 Dec: projects an agent or a template makes start Private. `create_project` takes an optional access (`PRIVATE`, `SPACE`, `OPEN`), Private when left out; the Workforce Assembly project and a workforce template's projects are Private; the column's default stays `OPEN` | A project made by an agent's request or a template was open to everyone in the organisation by the column's default, which the person who asked had not chosen; the creator stays its first admin, so it is still reachable |
| 4 | The owner's walk, 4 Dec: applying a template asks which space. Applying a workforce template that makes projects, and Confirm & Apply on an agent's proposal, ask which team space they go in, from New project's list (General first, never a person space); the operations take an optional `spaceId`, General when left out, checked through that space's gate when applied | The projects always went in General, so an org admin who was not General's admin could not apply a template that makes projects |
