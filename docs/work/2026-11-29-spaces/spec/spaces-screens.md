---
name: Spaces — the screens, on today's menu
description: How people reach and use spaces in this unit: the Spaces place on the rail, a space's menu in today's place menu with its switcher, its pages, the space in breadcrumbs and in Find a project, and the phone. Unit 2 replaces the shell around these pages.
created: 2026-12-03
---

# Spaces — the screens, on today's menu

This unit adds spaces to **today's shell**: the rail, a place's menu beside it (today's project menu, with its pin and
its show/hide toggle), and on a phone the menu drawer and the place drawer. Unit 2 (navigation) replaces that shell
with one panel slot; the pages drawn here stay as they are inside it.

The examples use the organisation **Fernhill** (`hq.fernhill.example`): the spaces Shop, Finance and Leadership;
Dana works in Shop; Sam and Priya are Finance's admins; Robin is an org admin; Jo joined today.

## 1. The rail

- **N1.** **Spaces** replaces **Your space** on the rail, in the same place (first group: Home, Chat, Spaces). Your
  space is the first of your spaces, so it needs no item of its own. Spaces and Projects get clearly different icons
  (layers and briefcase).
- **N2.** The rail stays about you: your conversations, projects, tasks and everything you can see across the
  organisation. Nothing else on it changes in this unit.
- **N3.** Pressing Spaces opens the space you were last in, at its Overview; before you've opened one, Your space.
  `/space` (today's Your space address) keeps working and opens Your space.

## 2. A space is a place: its menu and switcher

A space opens like a project: its page in the main view and its menu beside the rail, in today's place menu.

- **N4.** The menu's header is the **space's name ▾**, the space switcher. Today's pin and show/hide toggle stay
  where they are; the menu's header has no pin for a space (a space is pinned from the switcher or its page header, N6).
- **N5.** The menu below it depends on the space and the viewer (spaces.md S16):

| Space | Menu |
|---|---|
| A team space you're a member of | Overview, Projects, People, Settings |
| A team space you're in through a project | Overview, Projects |
| A team space you aren't in | Overview (its landing page) |
| A team space you aren't in, as an org admin | Overview, Projects (every project, private ones as facts only), Settings |
| Your space | Overview, Projects, Settings: no People, since only you are in it |

  Unit 3 adds Services, Requests and Pages to a team space's menu.
- **N6. The switcher** (the name ▾) lists **Pinned**, then **Recent**, and nothing else (the owner's walk, 4 Dec).
  **Pinned** is Your space, always first and never unpinned, then the team spaces you pinned, in the order you pinned
  them, as many as you like. Pins are kept in HQ, as a project's are, so they follow you to every device; a pinned
  space you can no longer see stays pinned and unshown. **Recent** is, of the team spaces you last opened (kept in HQ, the same on every device; navigation places.md L13),
  most recent first, the first three that are not pinned: pinning one takes it out of Recent, and unpinning puts it
  back if it is among them. Recent is hidden when empty, so a new person sees only Your space. From eight spaces a
  search field searches **every** space you can see, in one list A to Z, in place of both groups. **All spaces** sits
  once, at the switcher's foot. What waits for you is told by notifications and the "N need you" count on project
  cards, never by the switcher's order.
- **N6a. The pin** is an icon, never words. On a switcher row it shows only on hover or keyboard focus (never on a
  phone, where a space is pinned from its page), in its state: the pin on a row not pinned, the crossed-out pin on a pinned one, named "Pin Finance" or
  "Unpin Finance" for screen readers and in its tooltip; at rest a row shows nothing, pinned or not. Your space has
  none. A team space's own page shows its pin to the right of its title, filled when pinned, whatever your standing
  there, so a space found through All spaces can be pinned. Pressing a row's pin neither opens the space nor closes the
  switcher; a pin that fails says so, with Try again, as a project's pin does (navigation unit, owner, 5 Dec).
- **N7.** Nothing is folded away: a space the switcher does not list is one search, or All spaces, away.

## 3. The pages

Addresses: `/spaces` (All spaces), `/spaces/<key>` (Overview), `/spaces/<key>/projects`, `/spaces/<key>/people`,
`/spaces/<key>/settings`. Your space is `/space`.

### All spaces

- **N8.** Every team space as a card: its name, description, its admins, and what you have there ("a member", "in 1
  project", or nothing). Only an org admin sees **New space**. Reached from the switcher's foot.
- **N9. New space** (org admins only): a name, a key (suggested from the name), an optional description, and at least
  one admin. Creating it opens the new space's Overview, with no projects yet. The dialog says that its admins add its
  people and create its projects.

### Overview

- **N10.** For a member: the space's description and admins; its projects as a short list with their dates and
  access (closed ones folded away); its people in one line ("Admins: Sam, Priya. 6 people"); a reminder of what being
  in the space gives ("You see its projects that are open to the space or the organisation. Being here never opens a
  project by itself."). Space admins see **New project**.
- **N11.** For someone in it through a project (Dana, added to one Finance project): the description and admins, and
  the projects S16 allows. A line says how they're in it: "You're in Finance through Launch costing."
- **N12. The landing page**, for someone not in it: name, description, its admins ("Ask Sam or Priya to join"), and
  its projects open to the organisation. Never its people, other projects, or a count of them.
- **N12a. No admin.** A team space with no active admin (S8) is told only to org admins: "No admin." where its admins
  are named, on its card, Overview and Settings, with Appoint in Settings (N17). Everyone else sees no admins named,
  and where a page names whom to ask, it says "Ask an organisation admin."

### Projects

- **N13.** The projects the viewer can see in this space as cards: name, dates (or "Ongoing"), access level, and
  "You're a member" where true. Closed projects are folded under **Closed**. A card opens the project.
- **N14.** Space admins see **New project**. The dialog: the space (filled in from where you started; changeable to
  another space you administer, never to someone else's person space), the name (with the hint "Name it for what it
  does: Finance operations, not Finance"), optional start and finish dates, who can find it (private; open to the
  space; open to the organisation), and where it runs: the site, shown even when there is only one (as text), and a
  choice starting on the space's default when there are more. With only one space to make it in (Jo: Your space), the
  space is shown as text, not a choice. The creator becomes its first admin and only member. Applying a workforce
  template that makes projects (the review page, and Confirm & Apply on an agent's proposal) asks the same: the team
  spaces the person administers, General first, never a person space, as text when there is one; with none, it says
  so before anything is made, with whom to ask as New project does, and nothing is made. A space hq refuses when it is
  applied is said under the space field, as N14a, with nothing made.
- **N14a.** New project refuses a space the person no longer administers. If they stop being its admin while the
  dialog is open, on the space they opened it on or one they chose, the dialog stays open with what they typed: the
  Space field names that space with the refusal under it (states table, *Refused*), Create says no project was made
  there and nothing was changed, with no Try again, and no other space is chosen for them. The page under the dialog
  stays until it is closed.
- **N15.** Empty: "No projects here yet." plus New project for its admins; for others, "Nothing here you can see yet.
  Ask Sam or Priya." ("Ask an organisation admin." when it has none, N12a). Loading and a failed read use hq's
  usual words and Try again.

### People

- **N16.** Space members, admins first. Space admins add people (anyone in the organisation), make or unmake admins,
  and remove people. Removing or demoting the last admin is refused: "Finance needs at least one admin. Make someone
  else an admin first. Nothing was changed." The page says once, at the top, that being here gives nothing inside a
  project.

### Settings

- **N17.** For space admins: name, description, default site. For org admins, additionally: the key, and appointing
  an admin when the space has none. Members read it. A person space's Settings holds what Your space's settings hold
  today.

## 4. Projects: where the space shows

- **N18. Breadcrumb.** Every place's breadcrumb starts with its space: **Finance / Finance operations / Tasks / FINOPS-41**,
  and a space's own pages **Finance / Projects**. Inside a place there is no Home: nothing comes before the space.
  The space opens that space's Overview (unit 2: and the Spaces panel at that space). A personal project reads
  **Your space / Conference talk / …**. All spaces, a list and not a place, keeps **Home / Spaces**; Personal's place
  (`/space`, plan Deviations) reads **Home / Your space ▾ / Overview** until unit 2.
- **N19. Find a project** (the project menu's name ▾): its first row is the project's space ("Finance"), which opens
  the space. Then Find a project and recent projects, as today. No separate "back to the space" row.
- **N20.** A project's facts and Settings show its space, its dates, and its access level with the three choices. Org
  admins see **Move to another space…** in Settings (spaces.md S20–S23), with the preview.
- **N21. Close and Reopen** are in the project's Settings, for its admins (spaces.md S18–S19). A closed project shows
  a banner, "Closed on 30 Nov 2026 by Sam. Everything is kept and read-only." with Reopen for its admins. To someone
  not in it, the banner names no one, and Join project is shown disabled; pressing it says "It is closed: no one joins
  it until one of its admins reopens it." A closed project's card offers no Join.
- **N21a.** An org admin outside a project sees its card with name, space, admins, member count and last activity, and **Take over
  administration…** (spaces.md S9c). Opening it shows those facts and the same action, nothing else.
- **N21b.** Manage › People › Remove: when the person is the last admin of projects, the dialog lists them by name
  and says the org admin becomes each one's admin, its members told, before Remove (spaces.md S9d). It names no
  project's members.
- **N22.** Today's project list (`/projects`) groups by space, Your space first, then yours, closed projects folded.

## 5. Phone

- **N23.** The menu drawer (☰) shows **Spaces** where Your space was.
- **N24.** A space's menu opens in today's place drawer from the right, like a project's: its name ▾ on top, then its
  sections. The name brings up the space switcher as the drawer's second and last layer, with ‹ back, as Find a
  project does today. Choosing a section or a space closes the drawer.
- **N25.** Unit 2 replaces both drawers with one drawer whose rows open their place's menu as its second layer.

## 6. Every state

| Screen | Empty | Loading | Failed | Refused |
|---|---|---|---|---|
| Switcher | Pinned holds Your space alone and Recent is hidden | "Loading…" in the list; until the pins are read, Pinned is Your space alone | "Spaces could not be read." with Try again, the list kept open; a read of the pins that kept failing leaves Pinned as Your space alone and says "Your pins could not be read." under it, with Try again | — |
| Overview, Projects, People | As N15 | Page skeleton | hq's read-failure words with Try again | A space key that doesn't exist, or a person space not yours: "Not found" |
| New space, New project, People changes, Move, Close | — | Button busy | The dialog stays open with the reason; nothing changed | The reason and who holds the right, e.g. "Only Finance's admins create its projects. Ask Sam or Priya." |

## Decisions this rests on

| # | Status | Decision |
|---|---|---|
| D2.1 | Decided | The rail stays about you; one new item, Spaces; Your space goes from the rail |
| D2.4 | Decided | One space at a time, its name ▾ the switcher, its menu below |
| D2.5 | Decided | Find a project's first row is the project's space |
| D2.7 | Decided | The breadcrumb names space, project, section |
| D2.8 | Decided | Phone: today's two-layer limit kept (one drawer arrives in unit 2) |
| D2.12 | Decided | Every space is listed; a space you aren't in opens to its landing page |
| D2.16 | Decided | Your space's menu: Overview, Projects, Settings |
| D2.18 | Decided | Spaces you're in through a project, and what they show |
| D1.15 | Decided | Only a space's admins create its projects |
| D1.18 | Decided | "Your space"; its default project is Personal |
