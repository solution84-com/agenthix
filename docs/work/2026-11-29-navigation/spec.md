---
name: Navigation — spec
description: One panel slot beside the rail, owned by the shell, floating on hover or kept open; the panel follows the place you chose; the places' list panels (Find, Pinned, an endless Recent); one phone drawer; the rail is where you work and the organisation page is what the organisation is and has. Unit 2 of three; its one schema change records what each person opens and lets more kinds of item be pinned.
created: 2026-12-03
---

# Navigation — spec

**Status:** Approved by the owner, 3 Dec 2026; amended 4 Dec for unit 1 as built (the switcher, and a pin means "keep in my list").

| # | Feature | File | In one line |
|---|---|---|---|
| 1 | The panel slot | [spec/panel-slot.md](spec/panel-slot.md) | One slot owned by the shell; hover and keep-open; click, keyboard, touch; widths; states; what is retired |
| 2 | The rail and each place | [spec/places.md](spec/places.md) | Rail versus organisation page; the Spaces and Projects panels; the places' list panels; one phone drawer |

## Purpose and outcome

Today a place's menu sits beside the rail only inside a project, an agent or your space; the menu has three
widths (full, icons, hidden) and two buttons that both look like pinning; and a phone has two drawers. With spaces
(unit 1) and Service Requests (unit 3) adding places and lists, every place needs the same shape, and unit 3's screens
should be built once, in that shape.

Done when:

- Every rail place with a panel opens it in one slot: floating on a 150 ms hover, docked with keep-open, by click,
  keyboard and tap; docked or not is kept per browser.
- The panel follows the place you chose; a deep link shows the panel of the place it belongs to, built from the
  viewer's access now.
- Boards, Your tasks, Your artefacts, Workspaces, Routines and Workrooms each have a list panel of one shape: Find, Pinned, then everything you opened, newest first, by date.
- A phone has one drawer, two layers at most.
- Library is a card on the organisation page; the icon-width menu and the show/hide toggle are gone.
- Every panel has its loading, empty and failed states, and each test in panel-slot.md passes, light and dark, at
  1440, 1280 and 1100 px, and at phone width.

## The shape

```mermaid
flowchart LR
    R["1 · Rail<br/>where you work"]
    S["2 · Panel slot<br/>one panel, floating or docked"]
    M["3 · Main view<br/>where you work on it"]
    D["4 · Dock<br/>conversations"]
    O["5 · Organisation page<br/>what the organisation is and has"]
    R -- "hover · click · keyboard" --> S
    S -- "choose" --> M
    R -. "your menu → Organisation" .-> O
    M --- D
```

**Key.** 1: the rail, as today plus Spaces, minus Library. 2: the one slot, owned by the shell; it shows the place
you chose. 3: the main view, with no tabs as navigation. 4: the dock, unchanged. 5: the organisation page, opened from
your menu.

## Rules every part follows

| # | Rule | Where |
|---|---|---|
| R1 | **One slot, owned by the shell.** Pages never draw a panel; they send only a project's sections | [panel-slot.md §1](spec/panel-slot.md) |
| R2 | **The panel follows the place you chose**, not the address; on a deep link, the place the page belongs to | [panel-slot.md P3–P4](spec/panel-slot.md) |
| R3 | **Built from access now.** A panel is built from the server for the viewer, on every open and every reload; nothing a viewer can't see is named in it | [panel-slot.md P4](spec/panel-slot.md) |
| R4 | **One meaning per icon:** a pin keeps a thing in your list; keep-open, a panel icon, docks the panel. Neither looks like the other | [panel-slot.md P6, P20](spec/panel-slot.md) |
| R5 | **The panel is where you choose; the main view is where you work.** No tabs as navigation | [panel-slot.md P21](spec/panel-slot.md) |
| R6 | **One additive schema change** (owner, 5 Dec): HQ records what each person opens, for Recent, and tasks, artefacts, workspaces, routines and workrooms can be pinned; nothing existing changes. Docked or not stays in the browser, as today's menu toggle is | [panel-slot.md P7](spec/panel-slot.md) |

## What it builds on and leaves

- **From unit 1:** spaces, a space's menu and switcher, who sees which space, the breadcrumb's space. This unit moves
  them into the slot; it changes none of their rules.
- **For unit 3:** a space's and a project's Services, Requests and Pages appear in these panels; the organisation page
  gains its Pages and Service catalogue cards.

## Not in this unit

No Organisation panel; no hidden spaces; no hover on touch; no per-place docked choice; no stored navigation on the
server. Unit 3 draws its own screens (the request page and the full-screen request form, which has no rail or panel)
in this shell.

## Records

- **New decision record:** [ADR-0230: One panel slot; the panel follows the place you chose](../../adr/adr-0230-one-panel-slot-the-panel-follows-the-place-you-chose.md).
- **User guide:** finding your way: the rail, panels and keeping one open, the organisation page, the phone.

## Decisions

| # | Status | Decision |
|---|---|---|
| D2.1 | Decided | The rail stays about you; one new item, Spaces (built in unit 1) |
| D2.2 | Decided | One panel slot; hover floats, keep-open docks; kept per browser; 1280 px |
| D2.3 | Decided | No tabs as navigation |
| D2.4 | Decided | The Spaces panel: one space at a time (built in unit 1, moved into the slot) |
| D2.5 | Decided | The Projects panel; its switcher's first row is the space |
| D2.6 | Decided | The places' list panels share one shape: Find, Pinned, an endless Recent by date (owner, 5 Dec); Home and Chat have no panel |
| D2.7 | Decided | The breadcrumb names space, project, section (built in unit 1) |
| D2.8 | Decided | Phone: one drawer, two layers |
| D2.9 | Decided | Click, keyboard, touch |
| D2.10 | Decided | Hover intent |
| D2.11 | Decided | The panel follows the place you chose; deep links; rebuilt on reload |
| D2.12 | Decided | Every space listed (built in unit 1) |
| D2.13 | Decided | Loading, empty and failed states |
| D2.14 | Decided | Icon width and the show/hide toggle retired |
| D2.15 | Decided (amended 4 Dec) | A pin means "keep in my list"; keep-open, a panel icon, docks the panel |
| D2.16 | Decided | Your space's menu (built in unit 1) |
| D2.17 | Decided | The rail is where you work; the organisation page is what the organisation is and has; Library moves; no Organisation panel |
| D2.18 | Decided | Spaces reached through a project (built in unit 1) |
| D2.19 | Decided | Notifications unchanged |
