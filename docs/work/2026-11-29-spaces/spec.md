---
name: Spaces — spec
description: Spaces group an organisation's projects by department, product line or person. The project stays the trust boundary; a space owns nothing and a space role counts in no project. Unit 1 of three; it lands first, with its own migration.
created: 2026-12-03
---

# Spaces — spec

**Status:** Draft for the owner's review, 3 Dec 2026.

| # | Feature | File | In one line |
|---|---|---|---|
| 1 | Spaces | [spec/spaces.md](spec/spaces.md) | The record, its two kinds, who may do what, the new access level, dates and Close, moving, the upgrade |
| 2 | The screens | [spec/spaces-screens.md](spec/spaces-screens.md) | Spaces on today's menu: the rail item, a space's menu and switcher, its pages, breadcrumbs, phone |

## Purpose and outcome

Today "project" means two things: the **trust boundary** (storage, credentials, agents, members) and a **plan** with a
start and a finish. One record carries both, so a product line's project becomes a pile of everything, and an
organisation has no way to say which projects are a department's. Spaces take the grouping; projects keep the
boundary and can become real projects, with dates and an end.

Done when:

- Every project is in exactly one space; every person has their own space holding Personal and their personal
  projects; an upgraded organisation finds every other project in General, with nothing anyone can see or do in a
  project changed.
- An org admin creates team spaces, appoints their admins and moves projects between them; a space's admins manage
  its people and create its projects; nobody gains anything inside a project from a space role.
- Every space is listed to everyone, and each viewer sees exactly what spaces.md S16 says: a member, someone in one
  of its projects, or neither.
- A project can be private, open to its space, or open to the organisation, through one shared check.
- A project can have dates, and can be closed (read-only, kept) and reopened.
- Spaces are reached from the rail, a space's menu and switcher, the breadcrumb and Find a project, on a wide screen
  and a phone.
- Robin, an org admin, removes someone who was the last admin of a private project: Remove hands it to a next admin
  and their access ends; Robin can take over any project, and its members are told.
- Every security rule in spaces.md has its test.

## The shape

```mermaid
flowchart TB
    O["1 · Organisation<br/>org admins create spaces,<br/>appoint their admins, move projects"]
    subgraph T["2 · Team space: Finance (groups, owns nothing)"]
        P1["3 · Finance operations<br/>private · ongoing"]
        P2["3 · 2027 audit<br/>private · Feb–May"]
        P3["3 · Launch costing<br/>open to the space"]
    end
    subgraph Y["4 · Person space: Dana's (Your space)"]
        P4["3 · Personal"]
        P5["3 · Conference talk"]
    end
    O --> T
    O -. "one per person, made with the account" .-> Y
```

**Key.** 1: the organisation. 2: a team space, whose admins manage its people and create its projects. 3: projects,
each the trust boundary as today; who may read or act in one is decided only by its own members. 4: a person space,
which only its person ever sees.

## Rules every part follows

| # | Rule | Where |
|---|---|---|
| R1 | **The project is the trust boundary; a space owns nothing.** Storage, credentials, agents, routing and who may act stay with the project. A run never acts as a space | [spaces.md §1](spec/spaces.md) |
| R2 | **A space role counts in no project.** Space admins and members gain no read, act or admin right inside any project | [spaces.md §3](spec/spaces.md) |
| R3 | **A private project is never named or counted to a non-member**, in any list, card, count or search, except that org admins see that it exists, never its work (spaces.md S9b); unit 3 adds one exception (S13) | [spaces.md §4](spec/spaces.md) |
| R4 | **One function builds every view of a space** (member, in through a project, neither), and every list that names spaces uses it | [spaces.md S16](spec/spaces.md) |
| R5 | **One check decides "open"** for a viewer; privacy is tested as "is private", never "is not open" | [spaces.md S15](spec/spaces.md) |
| R6 | **The upgrade keeps every row** and changes nothing anyone can see or do inside a project | [spaces.md §8](spec/spaces.md) |

## What this unit leaves to the next two

- **Unit 2, navigation:** the panel slot, hover and pin, the "By space" panels, one phone drawer, and retiring the
  icon-width menu and the show/hide toggle. This unit draws spaces inside today's shell.
- **Unit 3, Service Requests:** a space's Services, Requests and Pages; "a space" as an audience for published
  knowledge and pages; Close's and Move's refusals while a project works a service or is a side of an open request;
  the audiences a move gains and loses.
- **Later:** fields a space defines for its projects (D1.19).

## Records

- **New decision record:** [ADR-0229: A space groups projects and owns nothing; the project stays the trust
  boundary](../../adr/adr-0229-a-space-groups-projects-and-owns-nothing.md).
- **Amended:** adr-0099 (a third access level, open to the space); adr-0062 (a space role confers nothing in a
  project; an org admin sees that every project exists and may take one over, visibly); adr-0100 (removing a person
  is never refused: each project they were last admin of gets its next admin in the same act).
- **Client protocol:** a minor version for the new access value (spaces.md S28).
- **User guide:** spaces, Your space, creating and closing a project, the three access levels.

## Decisions

All module 1 decisions, and the navigation decisions this unit carries, with their status. Each feature file lists
the ones it rests on.

| # | Status | Decision |
|---|---|---|
| D1.1 | Decided | A space groups projects; the project stays the trust boundary; spaces land first, as their own unit and migration |
| D1.2 | Recommended | A run never acts as a space |
| D1.3 | Recommended | Team spaces (made by org admins) and person spaces (one per person); personal projects move into the person's space |
| D1.4 | Recommended | Optional start and finish dates; Close |
| D1.5 | Superseded | (Services belonged to a space.) A service belongs to the project that works it; unit 3 |
| D1.6 | Recommended | The upgrade: General per organisation; personal projects into their owner's space |
| D1.7 | Recommended | Products and programmes unchanged, across spaces |
| D1.8 | Decided | A space role never counts inside a project; space admins manage its projects and people; always one admin |
| D1.9 | Recommended | Close caps standing at read-only; Reopen; Personal can't be closed |
| D1.10 | Recommended | Moving a project: an org admin's act, previewed, notified, recorded |
| D1.11 | Decided | Space lists name only what the viewer can see; a person space has one person |
| D1.12 | Recommended | The personal-project trust columns stay; `spaceId` beside them |
| D1.13 | Recommended | "A space" as an audience: unit 3 |
| D1.14 | Recommended | A space's ongoing project is named for what it does |
| D1.15 | Decided | Only a space's admins create its projects |
| D1.16 | Decided | What being in a space gives; project members need not be space members |
| D1.17 | Decided | Open to the space, through one shared check |
| D1.18 | Decided | "Your space"; Personal; Your tasks unchanged |
| D1.19 | Later | Space-defined fields |
| D1.20 | Decided | Org admins are the fail-safe: they see that every project exists, take one over visibly, and Remove always hands a last-admin project to a next admin |
| D2.1 | Decided | The Spaces rail item; Your space leaves the rail |
| D2.4 | Decided | One space at a time; its name ▾ the switcher |
| D2.5 | Decided | Find a project's first row is the project's space |
| D2.7 | Decided | The breadcrumb starts with the space |
| D2.8 | Decided | Phone: today's two-layer limit |
| D2.12 | Decided | Every space listed; the landing page |
| D2.16 | Decided | Your space's menu |
| D2.18 | Decided | Spaces reached through a project |
