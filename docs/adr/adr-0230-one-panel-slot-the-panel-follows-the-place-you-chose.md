---
created: 2026-12-03
description: hq's shell has one panel slot beside the rail, owned by the shell and chosen by place. A panel floats on hover or is kept open with a keep-open control, kept in the browser; it shows the place the person chose, built from their access now. The rail is where you work; the organisation page is what the organisation is and has.
---

# ADR-0230: One Panel Slot; the Panel Follows the Place You Chose

**Date:** 2026-12-03
**Status:** Accepted

## Context

A place's menu sits beside the rail only inside a project, an agent or a person's own space, in three widths (full,
icons, hidden), with a hide toggle in the breadcrumb and a header pin that adds the project to a list. On a phone a
project's menu is a second drawer. Spaces and Service Requests add places and lists; each would otherwise get its own
navigation.

## Options considered

- **Keep today's menu and add places to it.** Rejected: three widths and two pin-like buttons stay, and every new
  place invents its own list page.
- **A page per place, with tabs.** Rejected: tabs split choosing from working and multiply per page.
- **One panel slot owned by the shell.** Chosen.

## Decision

**One slot beside the rail, owned by the shell, holds one place's panel at a time.** Pages never draw a panel; a page
sends only a project's sections.

**A panel floats on hover** (about 150 ms) **or is kept open** with the keep-open control in its header, a panel icon. *(Amended 5 Dec 2026, owner: kept open is one state for every place; while kept open, a hover on the rail shows only the place's name and floats nothing, and Home and Chat show no panel.)*
Kept open or not belongs to
the slot and is kept in the browser, so the navigation needs no schema. Click, keyboard and tap open a panel too.

**The panel shows the place the person chose, not the address.** On a deep link it is the place the page belongs to.
Every panel is built by the server for the viewer at each open and reload; a place they can't see answers "Not found"
and is never named. A requester on a request page never gets the providing project's panel.

**The rail is where you work; the organisation page is what the organisation is and has.** The organisation's mark
stays the organisation switcher; organisation-wide reference (Pages, Products, Service catalogue, All spaces, Teams,
Library, Knowledge) lives on the organisation page, not on the rail and not in a panel.

**Retired:** the icon-width menu, the breadcrumb's show/hide toggle, and the phone's second
drawer.

## What this binds

- New places add a panel to the slot, using the shared anatomy; none adds its own beside-the-rail menu.
- A panel's contents come from the server for the viewer; nothing kept in the browser names a place.
- A pin means one thing: keep this in my list (a project, an agent, a space). It shows on a switcher row only on
  hover, and on the item's own page beside its title; never in a panel header. Docking a panel is keep-open, a panel
  icon, never a pin; a panel header holds the name and keep-open only. *(Amended 4 Dec 2026, owner: the first version made the pin dock the panel and moved
  pin-to-list into the name ▾ menu; unit 1's switcher, built on pins, came first.)*
- A place's list panel is one shape: Find, Pinned, then everything the person opened, newest first by date, kept in HQ per person; never grouped by space. *(Added 5 Dec 2026, owner.)*
- Tabs are not used to navigate between sections.

## Consequences

### Positive
- One shape for every place; unit 3's screens are built once.
- A deep link never reveals a place the viewer lost.

### Negative
- On a tablet a tap always navigates; there is no peeking without leaving the page.
- On a phone a project section is one tap further away.

### Risks
- Hover panels can open by accident; the 150 ms intent and 300 ms grace exist for that, and are tuned if they
  annoy.

## Notes

- **2026-12-05 — implemented** by the navigation unit (its plan in `docs/work/2026-11-29-navigation/`): the slot, keep-open, the list panels, recording what each person opens, page-title pins, and the phone drawer.
