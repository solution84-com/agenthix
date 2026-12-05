---
name: Navigation — the panel slot
description: One panel slot beside the rail, owned by the shell; hover intent, keeping the panel open, click, keyboard and touch; widths and the dock; which panel shows on a deep link; loading, empty and failed states; what is retired.
created: 2026-12-03
---

# Navigation — the panel slot

The examples use the organisation **Fernhill** (`hq.fernhill.example`): Sam works in Finance, Dana in Shop.

## 1. One slot, owned by the shell

- **P1.** There is **one panel slot** beside the rail. Every rail place with a panel shows it there: Spaces,
  Projects, Boards, Your tasks, Your artefacts, Workspaces, Routines, Workrooms. Home and Chat have no panel (Chat's
  list is the dock): on their pages the slot is empty and the page takes its width, docked or not; going back to a
  place brings its panel back, docked as the slot was (owner, 5 Dec). Agents has no panel of its own: an agent's page shows that agent's menu in the slot, as today.
  Manage and Notifications keep their own pages and popover ([places.md](places.md)).
- **P2.** **The shell owns the slot** and chooses its panel by place. A page never draws a panel; it sends only the
  Projects panel's sections (today's `PlaceNav`), as pages do today.
- **P3.** **The panel shows the place you chose, not the page's address.** Opening the board Platform from a docked
  Boards panel keeps the Boards panel, although the board lives under Shop product; the breadcrumb still names space,
  project, section and board. Opening a card in a space's Projects swaps the slot to that project's panel.
- **P4.** **A deep link** (a notification, a pasted address) shows the panel of the place it belongs to, built from
  the viewer's access now. A place they can no longer see answers "Not found", and its panel is never shown. A docked
  panel is rebuilt from the server on reload, never from what the browser kept. With no place to show (the place was
  lost, or none was ever opened), the slot shows the Projects panel before any project ([places.md](places.md) L10).
- **P4a. A request page** (unit 3) shows the panel of the place the viewer came from or works in, never the providing
  project's panel or the providing space's Requests unless the viewer is a member of that project.
- **P4b. Refreshing.** While a panel is open and its read is refreshing, it keeps showing the last answer it had in this
  page session; it never keeps one across a reload. A read that answers "Not found" removes the place at once.

## 2. Floating and docked

- **P5. Floating.** Resting the pointer on a rail place for about **150 ms** brings up its full-height panel
  floating over the page, 224 px wide, with the pop-up shadow and a raised edge. The page is never dimmed. It closes
  **300 ms** after the pointer leaves both the rail item and the panel; there is no gap between them. Crossing the rail
  opens nothing.
- **P6. Keep open.** The panel header holds the place's name (▾ where it switches) and a **keep-open** control, a
  panel-sidebar icon, never a pin, and nothing else. Pressing it docks the panel in the slot: flat, with a hairline
  edge, and the page moves over beside it. Its label says what it does: "Keep the panel open" / "Let the panel float";
  it is a toggle button (`aria-pressed`). In this spec "docked" means kept open.
- **P7.** **Docked or not belongs to the slot**: one choice for every place, kept in this browser and restored on
  reload, as today's menu toggle is; it needs no schema. The default is **docked**; someone whose browser
  had today's menu hidden starts **floating** (today's stored choice is read once and replaced by the slot's).
- **P7a.** Clicking another rail place while a panel is docked replaces the docked panel with that place's, still
  docked. Esc and a click outside close a floating panel only; nothing but the keep-open control undocks.
- **P8. Switching.** Docked is one state for the whole slot: dock one place's panel and every place's panel is docked
  (P7). While docked, hovering another rail place shows only its name (P9) and floats nothing over the docked panel;
  clicking it swaps the docked panel for that place's (P7a). Hover opens a panel only while the slot is floating
  (owner, 5 Dec).
- **P9.** While the slot is floating, a rail place with a panel shows **no tooltip** on hover: its panel opens after the
  hover delay and its header names the place, so no name appears and vanishes first (owner, 5 Dec). While docked, the
  same hover shows the name tooltip only. Places with no panel (Home, Chat) show their tooltip at once. Every rail item
  keeps its accessible name.

## 3. Click, keyboard, touch

- **P10. Click or tap** a rail place: its landing page opens in the main view (each place keeps the one it has today;
  Spaces lands on the space you were last in, else Your space, at its Overview; Projects on the projects list, as today) and its panel opens with it.
  A floating panel opened this way stays until you choose something, press Esc or click outside.
- **P11. Keyboard.** The rail is a navigation landmark ("Main"); each rail item with a panel carries `aria-expanded`.

| Key | Where | Does |
|---|---|---|
| Enter | Rail item | As a click (P10); focus stays on the rail item |
| Right arrow or Space | Rail item | Opens the panel alone; focus moves to its first control (the name ▾, else the first item) |
| ↓ / ↑ | In the panel | Next / previous item: name ▾, keep-open, menu items, the foot's links |
| Left arrow or Esc | In a floating panel | Closes it; focus returns to the rail item |
| Esc | In a docked panel | Focus returns to the rail item; the panel stays |
| Tab | In the panel | Moves on in page order; leaving a floating panel by Tab closes it |
| Enter or ↓ | Name ▾ | Opens the switcher; its search takes focus; Esc closes only the switcher and returns to the name |

  No focus trap. The focus ring is hq's accent outline. After Try again (P17), focus stays on the panel's body.
- **P12. Widths and touch.** At **1024 px and narrower** the phone drawer replaces the rail ([places.md](places.md) §5),
  as today. Wider than that the rail shows; panels float, and dock from 1280 px (P13). With touch and no hover, a tap
  always navigates and opens the panel (P10); there is no peeking without leaving the page; that is accepted.

## 4. Widths and the dock

- **P13.** Docking is offered at **1280 px and wider**. Below that, panels only float; keep-open shows as unavailable,
  its reason in the tooltip ("Needs a wider window to keep the panel open").
- **P14.** At 1440 px the rail, a docked panel and an open dock sit side by side and the page keeps about 760 px; at
  1280 px with a 400 px dock, about 600 px. When the main view would be **narrower than 600 px**, a docked panel floats
  instead, until there is room again; the same when the window narrows below 1280 px. Its docked choice is kept and
  returns with the room.
- **P15.** Below 1280 px the dock slides over the page from the right, above a floating panel, as today, so a hover
  never hides a conversation. When the dock is expanded over the whole page, choosing in a panel first returns the dock
  to its side.

## 5. States

- **P16.** Every panel has **loading** (hq's quiet "Loading…"), **empty** and **failed** states, in its own body:

| Panel | Empty | Foot action · All link |
|---|---|---|
| Spaces | Your space only: its menu, as always | All spaces (New space for org admins on that page) |
| Projects | "Projects you pin or open show here." (before any project, L10) | New project · All projects |
| Boards | "Boards you pin or open show here." | New board · All boards |
| Your tasks | Its filters, then "Tasks you pin or open show here." | New task · Your tasks |
| Your artefacts | "Artefacts you pin or open show here." | — · Your artefacts |
| Workspaces | "Workspaces you pin or open show here." | — · All workspaces |
| Routines | "Routines you pin or open show here." | New routine · All routines |
| Workrooms | "Workrooms you pin or open show here." | — · All workrooms (a project's Workroom comes with the project) |

  A place's switcher (name ▾) and Find a project have the same three states inside their pop-up; unit 1 gives the
  Spaces switcher's words.
- **P17.** A **failed** panel uses hq's read-failure words ("Your boards could not be read." "HQ did not answer.") and
  a secondary Try again, and stays open until Esc or a click outside, even when floating and the pointer leaves, so
  the error doesn't vanish before it can be acted on. Its header keeps only the name and keep-open; there is no ✕.

## 6. Retired

- **P18.** The **icon-width** menu mode (a medium window's 64 px menu): gone. Below the docking width a panel floats.
- **P19.** The **show/hide menu toggle** in the breadcrumb: gone. Keep-open replaces it; floating, the panel is out of
  the way until hovered.
- **P20. A pin means "keep this in my list"** (owner, 4 and 5 Dec). It is drawn in two places only:
  - **On a switcher's rows, on hover.** At rest a row shows nothing on its right, pinned or not; hovering a row (or
    focusing it) shows the indicator in its state, the pin to pin or the crossed-out pin to unpin, and pressing it
    toggles without opening the item or closing the switcher. The same in Pinned, Recent and search results, for
    spaces and projects alike. On a phone, with no hover, rows show no pin at all: the room is the name's, and an
    item is pinned from its own page.
  - **On the item's own page, to the right of its title**, for a space, a project and an agent: it shows the state
    (filled when pinned) and toggles it.
  No panel header shows a pin, and no switcher has a separate Pin / Unpin row. Docking a panel is keep-open, the
  panel-sidebar icon (P6); pinning an item is the pin icon; the two never swap.
- **P21.** **No tabs as navigation.** The panel is where you choose; the main view is where you work. Switching views
  within one item (a task's comments and activity) stays.
- **P22.** The breadcrumb truncates from the middle, keeping the space and the current page. Its space opens that
  space's Overview with the Spaces panel at that space, docked or floating as the slot is (unit 1 draws the link).

## Rules and their tests

| # | Rule | Tested by |
|---|---|---|
| T1 | A panel is never built from a place the viewer can no longer see (P4) | Remove Sam from 2027 audit, then open a notification linking into it: "Not found", no audit panel, no name in the slot |
| T2 | A docked panel is rebuilt from the server on reload (P4) | Dock a project's panel, lose access, reload: the slot shows the fallback, not the old project |
| T3 | Hover intent (P5) | Pointer crossing the rail in under 150 ms opens nothing; resting opens; leaving both closes after 300 ms |
| T3a | Docked hover (P8, P9) | Docked: hovering another rail place shows its name only and floats no panel; a click swaps the docked panel. Floating: hovering a place with a panel shows no tooltip before its panel opens |
| T4 | Keyboard reaches every panel and returns (P11) | Rail → Right arrow → name ▾ → ↓ → Esc returns focus to the rail item; no trap |
| T5 | Failed panel stays (P17) | Make the panel's read fail; move the pointer away: the panel and Try again stay until Esc |
| T6 | A requester never gets the provider's panel (P4a) | Dana opens FINOPS-R12 from Shop product: the slot shows Shop product's panel; no Finance operations panel, no Finance Requests |
| T7 | Docked default and old choice (P7) | A fresh browser starts docked; a browser with today's menu hidden starts floating; reload keeps either |
| T8 | Pins and keep-open apart (P6, P20) | A project's, an agent's and a space's panel header holds the name ▾ and keep-open (the panel icon) only; a switcher row shows its pin only on hover; the item's page shows its pin right of the title |
| T9 | Room (P14) | At 1280 px with the dock open the page keeps 600 px and the panel stays docked; narrow the window below that room: it floats; widen it: docked again. At 1440 px it stays docked |
| T10 | Empty and loading (P16) | Each panel in the table, for a new member with nothing: its empty words and foot action; a slow read shows Loading… |
| T11 | The places' list panels (places.md §4, L10–L13b) | For each of the six places and the Projects panel: Find searches what the place's page lists; Pinned in pin order; Recent by date, more as you scroll, never a pinned one, its order kept while the panel is open; an item the viewer loses access to drops out; a pin from a row on hover and from the item's page |

## Decisions this rests on

| # | Status | Decision |
|---|---|---|
| D2.2 | Decided | One panel slot; hover floats, keep-open docks; docked is the slot's, kept in the browser; switching; 1280 px |
| D2.3 | Decided | The panel is where you choose; no tabs as navigation |
| D2.9 | Decided | Click and keyboard; a tap always navigates (accepted) |
| D2.10 | Decided | Hover intent 150 / 300 ms; tooltip suppressed; floating vs docked look |
| D2.11 | Decided | The panel follows the chosen place; deep links; the shell owns the slot; rebuilt on reload |
| D2.13 | Decided | Loading, empty and failed states; a failed panel stays |
| D2.14 | Decided | Icon width and the show/hide toggle retired; middle truncation; floats when the dock leaves no room |
| D2.15 | Decided (amended 4 Dec) | A pin means "keep in my list"; docking a panel is keep-open, a panel icon, never a pin |
