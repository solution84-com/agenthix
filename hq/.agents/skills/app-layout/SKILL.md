---
name: app-layout
description: Use when adding, modifying, or debugging any part of hq's app shell — the frame drawn once in the root (RootShell, ShellFrame), AppShell and what pages publish to it, the navigation (AppSidebar), the panel slot beside the rail and the places' panels in it, the screen bar, the mobile header and drawer, the docked conversation (the dock, ?c=, the draft), the Notifications and Runs panels, or the AppLayout / ProjectLayout wrappers pages render. Also use when adding a place's panel to the slot, wiring a new panel beside the navigation, or touching the URL parameters that open those panels or the conversation.
---

# App layout — the shell every screen shares

hq's shell is drawn **once**, in the app's root, around the routes: the navigation on the left, the screen
(a bar, then the page's content) in the middle, and the open conversation docked on the right. Going to
another page changes the content only; the navigation and the dock are never unmounted, which is what keeps a
conversation, its socket subscription and a streaming reply alive across navigation. There is **no global top bar**.

```
<RootShell>                                 src/shared/layouts/RootShell.tsx (in App.tsx, around the routes)
├── <ShellNotices />                        draws nothing: reads HQ's state once and hands RootShell the frame line's words
├── <ToastHost />                           the one toast, bottom centre, lifted above the message box (ui/attention)
└── <ShellFrame>                            src/shared/layouts/ShellFrame.tsx — the frame
    ├── <AppSidebar />                      the rail, full height, left; the panel slot beside it (`components/slot/`)
    ├── screen column (data-testid="shell-screen", position: relative)
    │   ├── <MobileHeader />                below lg only: ☰, the screen's title, the chat and the screen's ⋯
    │   ├── <ScreenBar />                   lg and up: breadcrumb (from Home or the space) left, the page's slot right
    │   ├── <VoiceBar />
    │   ├── frame line row                  only while HQ is not answering or read-only (words from ShellNotices)
    │   └── …the page (its AppShell draws only its content)
    ├── <ShellPanelHost fromRightRail />    the open Notifications or Runs panel, floating from the right rail
    └── <Dock />                            src/dock/ — the right panel (Chat, Conversations, New) and the right rail
```

**HQ's own state is said in the frame, not by a page.** `ShellNotices` draws nothing: it hands RootShell the frame
line's words (HQ not answering, or read-only during a move) and whether the screens hold back their own "could not be
read" (`ReadNudgesHeld`, provided around the frame). `ShellFrame` draws the words as the frame line, a row of its own
under the screen bar and the call bar while there are words, so it never covers a control. A scheduled change to a
site is not said here: it is a notification and a line on the project's site. A toast is never drawn by a page: it calls
`toast(words)`, and `ToastHost` shows it.

**`AppShell` publishes, it does not draw.** Every page still wraps itself in `AppShell` with `breadcrumbs`,
`screenBarRight` and `mobileHeader` (and, for a place's screen, `placeNav`). Under the root shell it passes the breadcrumbs up (`useShellPublisher`,
published by value in a layout effect) and portals `screenBarRight` and `mobileHeader` into slots the root
draws, so they keep the page's own context. The last published page is the active one; with none, only the
page is drawn (`framed` false) at the same place in the tree, so nothing remounts. Rendered with no root shell
above it (a page in a unit test), `AppShell` draws the whole `ShellFrame` itself. Inside an `AppShell`,
a nested one draws only its children (`InsideShellContext`).

Pages render one of the wrappers, or — a place's screens — `PlaceScreen`:

| Wrapper | Props | Adds |
|---|---|---|
| `AppLayout` | `breadcrumbs`, `title`, `subtitle`, `action` | A page title block under the screen bar; a scrolling `<main>` |
| `ProjectLayout` | `breadcrumbs` | For a project page. Drawn as a section of a place (`useInToolPanel`) it draws only the page's content; at a former page's address (`/projects/:key/tasks`, `/files`, `/github`, `/workspaces`, `/routines`, `/settings`) it redirects to the project on that section (`?tool=…`); otherwise (a board) a non-scrolling `<main>` |
| `PlaceScreen` (`src/places/components/`) | `place`, `breadcrumbs`, `mobileHeader`, `conversations`, `section`, `isPlace` | A place's screen: the chosen section across the canvas, with *Talk about <place>* in the screen bar. It hands the shell the place (`placeNav`), whose sections are the left panel's. `isPlace={false}` (Chat) hands none |

Because the frame lives above the pages, **anything that must survive navigation can live in the shell's
state**; what a page keeps in its own component state is lost when the person leaves it, so state a link must
restore goes in the URL.

## Navigation (`src/shared/components/AppSidebar.tsx`)

The main navigation never goes away. On `lg` and up it is a slim **rail** (56 px, icons only): the organisation's picture
(`OrgSwitcher`), then the places (`MAIN_GROUPS` in `sidebar/mainNav.tsx`) in three groups with a divider between,
each an icon named by its accessible name and, on hover and keyboard focus, by a tooltip (for a place with a panel only
while the slot is docked, below) — Home `/`, Chat `/chat`,
Spaces (the space last opened, else Your space `/space`), Roadmap `/roadmap` | Projects `/projects`, Boards `/boards`, Your tasks `/tasks`, Workspaces `/workspaces`, Routines
`/routines`, Workrooms | Agents `/agents`. Chat (`phoneOnly`) is drawn only in the phone's drawer: on a computer the
right rail holds the conversations. The left rail has **no foot** (polish round 1, G3): you, Manage, Notifications and
Runs are on the right rail (`dock/RightRail.tsx`, `dock/RailYou.tsx`). Your tasks carries no count: what needs the person lives in Runs only, whose badge counts
it (its tooltip says what is running). Workrooms has no screen yet and opens the Runs history (`WORKROOMS_HREF`). The
places' icons are drawn once (`sidebar/placeIcons.ts`), and a place's menu uses the same ones (`sectionIcons.ts`).
There are no pinned projects in the rail: they lead the Projects list and Find a project. The rail does not collapse.

- **Highlighting.** `aria-current="page"` marks one place, as the slot says (`litRail`, below): the page's own place
  (Projects inside a project, Agents on an agent's page), else the place the address is (Home on `/`, Chat on `/chat`
  and on `/sessions/:id`; Spaces on `/space` and `/spaces/…`), else the place chosen and kept in the slot. Spaces' link
  (`sidebar/spacesRailLink.ts`) opens the space kept in `localStorage` (`lastSpace`, by id) after checking on the press
  that `getSpaces` still lists it; otherwise Your space. There is no standing read of spaces on every screen. Runs is not a place: on the Runs page its
  foot icon is the one highlighted.
- **You** (`sidebar/YouMenu.tsx`): your initials, at the top of the right rail, open a menu (`role="menu"`, label
  *Account*) to their left (`FootPopover side="left"`) with who you are, Your settings, Your space, Organisation, the
  theme (Dark / Light theme), Help and the guide, and Sign out; Esc and a click outside close it and focus returns.
- **Phone** (below `lg`, `useIsMobile`): `<nav aria-label="Main">` is the **one drawer** (`sidebar/PhoneDrawer.tsx`,
  state in `NavDrawerContext`: open, and its second layer), 300 px from the left over a scrim. Its first layer: the
  organisation switcher with ✕, the places as 44 px rows in the same three groups (a place with a panel, and Agents,
  is a button with a chevron), and the foot (`sidebar/SidebarFooter.tsx`, `data-testid="sidebar-foot"`) in the right
  rail's order: you, Manage, then Notifications and Runs as rows with their counts in words (`ShellPanelRows`: "3 need
  you", "2 need you · 3 running"). A chevron row opens that place's panel, the
  same component the slot draws, as the **second layer** (`mode: 'drawer'`: `PanelChrome`, `PanelHeader` and their
  parts draw it with ‹ back and ✕, no keep-open and no pin, `slot/PhoneLayer.tsx`); Agents' layer
  (`slot/AgentsLayer.tsx`) is the agent's menu on an agent's page, else the agents. A space's or project's name ▾
  replaces that layer with its switcher (`usePhoneLayer().showSwitcher`), never a third. Choosing any link in the
  drawer closes it; ‹ back, the system back gesture and Esc go back one layer; ✕ and the scrim close it. While it is
  open the page has one more history entry at the same address, which the back gesture takes away (`sidebar/useDrawerBack.ts`).
  Closed any other way, the entry stays and is passed over (back from it carries on back; onto it from a page chosen in
  the drawer steps over it), so the page before is one back away. Never take it away on close: that races a choice's own move. The second layer is drawn only while
  the drawer is open, so it is read afresh on every open; ☰ opens on the places, a place's ⋯ › *<name> menu* straight
  on its layer (`openDrawer(layer)`). There is no right-hand project drawer.

**Inside a place** a place's screen gives `AppShell` a `PlaceNav` (`shared/layouts/placeNavTypes.ts`, built by
`placeNavOf` in `src/places/placeNav.ts`), and `ShellFrame` passes it to `AppSidebar` and `ScreenBar`. On a space's
address (`/spaces/<key>/<section>`, `/space/projects`) the root shell reads `getSpace` (`AddressSpaceNav`) and hands
the space as the place (`kind: 'spaceGroup'`, sections from `spaceNav.ts`), for the breadcrumb and the phone's header,
unless the page hands it a place; while it is read the phone keeps its frame (`pendingSpaceNav`).

- **The project's space** (`ProjectSpace.tsx`, from `getProjectSpaces`) replaces *Projects* at the start of a project's
  breadcrumb and is Find a project's first row; while it is unknown the breadcrumb keeps *Projects*.
- **Find a project** (`sidebar/FindProject.tsx`, logic in `sidebar/projectChoices.ts`): a search, your projects (the
  pinned ones) in their order, the other projects A–Z, *Add to / Remove from your projects*, *All projects →*.
  Choosing one lands on the same section (`?tool=`). It opens from the Projects panel's header (to the right of the
  panel), from the breadcrumb's project part (under it), and on a phone in place of the drawer's second layer.
- **Breadcrumb.** `drillCrumbs` gives the place's parents, the place (`list: 'projects'`, opening Find a project),
  then the section; `ScreenBar` puts *Home* first (`fromHome`), except on a breadcrumb that starts at a space
  (`startsAtSpace`): inside a project, whose *Projects* part becomes its space, and on a space's pages. It truncates
  from the middle: the project's name first, then the other middle parts (`data-crumb="middle"`), keeping the first
  part (the space) and the page you are on.
- **Phone top bar** (`shared/layouts/TopBar.tsx`, shared by `MobileHeader`, `PlaceMobileHeader` and
  `PlaceDrillMobileHeader`): what leads (☰, with a dot while something needs the person, or ‹ Back), the title (with
  the place's name small underneath inside a place), then the chat and one ⋯ — two icons at the right, never more.
  The ⋯ (`PhoneActionsMenu`) holds the screen's actions, the main one first with the selected fill: a screen puts them
  there with `usePhoneActions` (or `AppLayout`'s `phoneActions`, which then hides its `action` below `lg`); there is no
  row of actions under the top bar. Inside a place the ⋯'s last item, after a divider, is *<place> menu ›*, which
  opens the one drawer straight on the place's menu, its second layer (the only way to it where ‹ Back leads). Inside a project or an
  agent's page the top left is ‹ Back (to the list the place sits in); in your space it stays ☰.
- **A form on a phone** (`FormTopBar`) is a focused page: ✕ (Cancel), the title and one filled button (`formId`
  submits the page's own form).
- Chat (`/chat`) is not a page of its own any more: it opens the right panel's list (see the dock, below); on a computer it has no rail item, and the phone's drawer's Chat opens the list.

Counts come from `useShellCounts` (`src/shared/layouts/`): unread notifications, runs in progress, and what needs the
person (`runsNeedingYou`); their words and the ☰ dot are pure functions in `shellCountWords.ts`.

## The panel slot (`src/shared/components/slot/`)

One slot beside the rail, owned by the shell (navigation spec, ADR-0230): it holds **one place's panel at a time**.
Pages never draw a panel; they hand the shell only a place (`placeNav`), as above.

- **Which panel.** The registry (`slotPlaces.ts`, `SLOT_PLACES`) lists each place with a panel: its id, the rail item
  it belongs to (`railTo`), whether that item opens it (`fromRail`), and which pages are its (`owns`); `slotPanels.ts`
  names the component that draws each (kept apart, so the rail reads the places without loading the panels). Today: Spaces
  (`SpacesPanel`), Projects (`ProjectsPanel`), Roadmap (`RoadmapPanel`: a find box, All projects, then
  the projects pinned and opened last, the choice in the address, `?project=`; the View panel at the roadmap's right is the page's own), an agent's menu (`AgentPanel`, shown only on the agent's page; Agents
  has no panel), and the six list places, Boards, Your tasks, Your artefacts, Workspaces, Routines and Workrooms
  (`ListPanels.tsx`, one shape in `ListPanel.tsx`: Find, the place's own section (Your tasks' filters), Pinned on a
  raised block, Recent by date read from HQ's record of what the person opens (`useListPanel.ts`), the foot; the
  Projects panel before any project is the same list). A list place owns only its landing page, so a board or task
  opened under a project keeps whichever panel was chosen. The slot holds the place the person **chose** (`usePanelSlot`, `slotState.ts`): a press on a rail
  item, or a choice in a panel, sets it, and a navigation made from inside a panel keeps it (a Boards panel stays while
  a board opens under its project). Any other navigation (a deep link, a link in the main view) follows the page's own
  place, when it has one; any other page without one (Agents' list, Library) keeps the place chosen. **Home and Chat
  show no panel** (`noPanel`, worked out in `useRailSlot` from their rail links when the page hands no place): the slot
  is empty there, docked or not, the page takes its width and the rail lights Home or Chat; the place chosen is kept,
  so going back to a place brings its panel back as the slot was. A browser that has chosen no place shows no panel on
  a page without one (the rail at rest). A place whose panel cannot show (an agent's menu away from its
  page) shows the Projects panel instead, and a panel whose place is lost shows its own fallback (the Projects panel
  before any project, Your space).
- **Floating and docked.** While the slot floats (the kept choice is floating, or there is no room to dock), a rest of
  150 ms on a rail item floats its panel over the page (`left-14`, the pop-up shadow, `z-[15]`, under a medium window's
  dock); it closes 300 ms after the pointer leaves the item and the panel; a place with a panel shows no tooltip, since
  its panel names it (`RailLink`). A press opens the landing page and the panel, which then stays until a choice, Esc or
  a click outside. **Keep-open**
  (`KeepOpenButton`, a lucide `PanelLeft`, *Keep the panel open* / *Let the panel float*, `aria-pressed`) docks it in
  the layout, flat, `w-56`. Docked or not is one choice for every place, kept in `localStorage` as `panelSlotDocked`
  (`useDockedChoice`; default docked; a browser that had the old `placeMenuHidden` starts floating, read once and
  removed). **Docked is one state for the slot**: while the kept choice is docked and there is room
  (`keepOpen && canDock`), a rest on any rail place floats nothing, on Home and Chat too, and shows its name tooltip
  only; a press, Enter, → or Space swaps the docked panel for that place's (→ and Space without leaving the page; on
  Home and Chat they go to the place, as Enter does). The reducer's `hover` and `openAlone` take that choice, not
  whether a panel is in sight, and `press` docks by it, so a press from Home leaves nothing floating behind. Keep-open
  pressed in a panel floated over Home or Chat goes to that place's landing page (it clicks the rail item), so a docked
  panel is never out of sight.
  A press on a place with no panel (Home, Chat, Agents) is a choice too: `RailLink` calls `dismiss`, so a floating
  panel closes; and arriving on Home or Chat, however reached (Back, a link), dismisses one (`usePanelSlot`).
- **Widths.** Keeping open needs a wide window (`useDockWidth() === 'wide'`, 1280 px); below it keep-open shows as
  unavailable, its reason in the tooltip. A docked panel floats while the main view would be narrower than 600 px with
  it docked (`useRoomForPanel` measures the screen column; `leavesRoom` is the rule), and returns with the room.
  The full-screen workspace view (`ownBar`) draws no slot.
- **Manage organisation** (`/admin/*`, polish round 2 R2.1) is inside the shell: both rails, the dock and the glances as
  anywhere, its page behind `AdminGate` (drawn even before a page publishes). Its menu (`admin/components/AdminMenu.tsx`,
  `ADMIN_MENU`) is the slot place `admin` (`slotPlaces.ts`: `fromRail: false`, `alwaysDocked`): on its pages it is
  docked whatever the keep-open choice, with no keep-open in its header, and it is not a choice the slot keeps, so
  leaving shows what was chosen before. It lights no left-rail place; Manage on the right rail is lit, and pressed then
  goes back to the page before Manage (`admin/manageReturn.ts`, `sessionStorage`, this tab only; Home when unknown). A
  non-admin sees no menu. On a phone the one drawer lists its sections after the places (`ManageSection`).
  There is no icon-width menu and no show/hide toggle.
- **Keyboard.** Each rail item with a panel has `aria-expanded`; → or Space opens the panel alone and focuses its first
  control; Enter is a click. In the panel ↓/↑ move between its controls, Esc or ← close a floating one (focus back on
  the rail item), Esc in a docked one only returns focus, and Tab out of a floating one closes it (`PanelChrome`).
- **A panel's parts** (`PanelChrome.tsx`, `panelParts.tsx`): `PanelChrome` (the frame, with `data-testid="place-menu"`,
  labelled *<name> menu*, `data-mode` docked or floating, `data-slot-place`), `PanelHeader` (the name, the thing's own
  pin where it has one, keep-open), `PanelBody`, `PanelFoot`, `LoadingPanel`, and `FailedPanel`, whose read-failure
  words and Try again hold the panel open (`useHoldWhileFailed`) until Esc or a click outside. An open switcher holds
  it too (`useHoldWhileSwitching`). A panel reads what it shows from the server for the viewer on every open; the slot
  only keeps, for this page session, the last place of each kind a page showed (`remembered`), which a panel may show
  while it asks again, and drops (`forget`) when the server says it is gone.
- **The Spaces panel** shows one space: the space of the address, else the one last opened (`lastSpace`), else Your
  space, read with `getSpace` (a space not there for the viewer is never named: Your space instead). Its header: the
  name ▾, the space switcher (`SpaceSwitcher.tsx`, order in `spaceChoices.ts`), opening to the right of the panel
  (`side="right"`); a team space's pin; keep-open. All spaces sits once, at the panel's foot. Your space's own page
  (`/space`) hands its menu, which wins.
- **The Projects panel** is the project of the page, else the last one opened in this page session (asked again with
  `getProjectByKey`), else, before any (`ProjectsBeforeAny`), Find a project and the projects `getProjects` lists, each
  with its space, then New project (its dialog drawn by the slot, `showDialog`) and All projects. The name ▾ is Find a
  project, to the right of the panel: the project's space first (choosing it opens the Spaces panel,
  `data-slot-place="spaces"`), your projects (the pinned ones), the others, and *Add to / Remove from your projects*
  (`YourProjectsToggle`).
- **A pin keeps a thing in your list** (a project, an agent, a space: *Pin <name>* / *Unpin <name>*); keep-open docks
  the panel. They never share an icon.
- **Lit on the rail** (`litRail`): the page's own place, else the rail item the address is, else the place the person
  chose and keeps in the slot.
- **Adding a place's panel:** add the place to `SLOT_PLACES` and its component to `SLOT_PANELS`, drawn from
  `PanelChrome` and its parts; the slot and the rail are not edited.

## Notifications and Runs panels

They are twins: each **floats from the right rail** (`ShellPanelHost fromRightRail`: `right-14`, full height, 420 px),
over the dock or the screen, so nothing narrows for a glance, and closing it leaves the person exactly where they were.
Its click-away layer leaves the right rail free. Opening one (`?panel=`, `?runs=`) is not a move of the canvas for the
dock. On a small screen the panel
fills the screen instead.

- **State lives in the URL**, read and written by `useShellPanels` (`src/shared/context/useShellPanels.ts`):
  `?panel=notifications`, `?panel=runs`, and `?runs=<sessionId>` for one run opened inside the Runs panel
  (the older deep link, kept). Writes use `replace`, so opening a panel adds no history entry. Leaving the
  page drops the parameters and so closes the panel — a panel that navigates (Open task, a notification's
  action) just navigates; it must not call `close()` afterwards, which would write the old page's URL back.
- **`ShellPanelHost`** chooses the content: `NotificationPanel`, `RunsPanelList`, or `RunsPanelSession`.
  On a wide screen it also renders a click-outside layer; Escape closes it too.
- **Panel components** (`NotificationPanel/`, `RunsPanel/`) are `flex flex-col h-full` and own their header,
  with a close button calling `close` from `useShellPanels`. There is no maximise or full mode.
- **Opening one from elsewhere:** call `openRunsSession(id)`, `openRuns()` or `openNotifications()` from
  `useShellPanels` — for example the task view's "view transcript".

## The screen bar (`src/shared/layouts/ScreenBar.tsx`)

A slim bar across the top of each screen's content, `lg` and up. The breadcrumb starts at Home, or at the space
inside a project or a space (spaces screens N18); its links are router
`<Link>`s: they navigate inside the app and never reload the page. The last crumb is marked as the current
page. The right-hand slot is the screen's; the shell puts nothing there.

Below `lg` the screen bar is hidden and `MobileHeader` shows the last crumb as the screen's title.

## Places: sections in the left panel

A place — a project, the person's own space (`/space`), or an agent's page — is one thing in the client
(`src/places/`): the Overview and the sections' views are built once and given a `Place`
(`placeTypes.ts`), which carries its facts, its grouped tools, `sectionOrder` and the agents its conversations may
use. A project's is built by `useProjectPlace` (`src/projects/place/`), the person's space by `useChatPlace`
(`src/chat/`), an agent's by `useAgentPlace` (`src/agents/pages/place/`).

- **Sections.** `placeSections(place)` gives Overview, Conversations, then the tools in `sectionOrder`; another address for
  a tool (`aliasOf`, e.g. `?tool=people`) has no section of its own. The chosen section is the address's `?tool=`
  (`usePlaceUrl`; none is Overview; `chosenSection`, `sectionHref`). Choosing one replaces the query, so what one section
  kept in the address is dropped. `navSections` (`placeNav.ts`) gives them to the panel with their group labels.
  A section's view is today's page drawn inside `PlaceToolView`/`ToolPanelBoundary` (`toolPanelContext`), which is
  what `ProjectLayout` reads. There is no header or row of tabs in the canvas.
- **Overview** (`PlaceOverview`) shows the facts, a row for Members, then the tool groups; a row opens its section.
- **Routes.** A project is `/projects/:key`; your space is `/space`. Conversation addresses
  (`/projects/:key/t/:id`, `/chat/t/:id`) still exist; the shell reads them (below). Chat (`/chat`, `ChatPage`)
  is only the list of your space's conversations, with the main navigation (`isPlace={false}`). `/sessions/:id` opens
  a task's session, and sends any other session to Chat.
- **Navigation.** *Spaces* is the main navigation's entry under Chat; it opens Your space until another space is opened.
- **Small screens.** The header (`PlaceDrillMobileHeader`: ‹ Back, the section's name over the place's) opens the
  place's sections in the drawer's second layer from the ⋯'s last item; a section's add (`usePlaceTopBarAdd`) is the ⋯'s first.
- **Talk about <place>.** `TalkButton` in the screen bar calls `dock.startNew(place)` (a project, or your
  space); on an agent's page, *Talk to <agent>* calls `dock.startNew(yourSpace, agentId)`. With no dock it opens
  the place's Conversations section instead.

## The dock: the right panel and the right rail

`src/dock/` (polish round 1, G2–G4). `<Dock>`, drawn by `RootShell` beside the canvas whether or not a page is framed,
is one `<aside>`: the right panel, then **the right rail** (`RightRail`, not on a phone): you and Manage (`RailYou`),
then the panel's three docked views — **Chat** (`DockChat`: the open conversation in `ConversationThread`, or with none
"No conversation is open" and buttons to the list and New), **Conversations** (`DockConversationList`, with the count
of conversations with something unread, `CountBadge`) and **New** (`DockNewView`, a dot while a draft waits) — then
Notifications and Runs (`ShellPanelButtons`), which float. One view shows at a time; each stays mounted while another
shows, so the list's place, search and scroll, the thread and the draft's text are kept. A press on a view shows it; a
press on the lit one hides the panel. It provides `CardPlaceContext` (the conversation's place, from `useDockPlace`).

- **State** is `useOpenConversation()` (held by `RootShell`, provided as `DockContext`, read with `useDock()`):
  `open`, `draft`, `view` (`chat | list | new`), `width`, `position`, and `openConversation`, `startNew`, `close`,
  `show`, `toggleView`, `toggle` (⌘J), `maximise`, `restore`, `setPosition`. `useDocked()` says a root shell is above.
  **Never remount to change layout:** width and position only change the one `<aside>`'s classes (`dockClasses`).
- **Opens only when asked; remembered** (`dockMemory.ts`, `localStorage` `dock-panel`: shown, view, the conversation
  last in Chat). Written only by the person's choices (the rail, ⌘J, opening or closing a conversation, an address that
  names one), never when the panel gives way. On load it shows what was left, on a wide window only; a draft is not
  kept across a reload (New comes back as Chat). **It never fills itself**: nothing is opened or drafted by itself.
- **Position** (`DockPosition`): `collapsed` (hidden: the rail alone; on a phone out of sight), `docked` (beside the
  page), `expanded` (maximised, below). A move of the canvas (`useGiveWay`; not `?c=`, `?full=`, the file viewer or a
  glance's `?panel=`) drops `expanded` to `docked` (wide), or hides an open panel (medium and narrow).
- **The address.** While Chat is shown, the conversation is `?c=<id>` on whatever page is open, written back onto every
  location by replacing; hidden or another view shown, the address names none. An address naming a conversation opens
  it in Chat. `threadAddressOf` reads `/chat/t/<id>` and `/projects/<key>/t/<id>`; `DockGuard` blocks a navigation to one
  under a data router so the canvas stays; from outside hq it is replaced by `?c=` on the place's Conversations section.
- **Maximise** (G4): ⤢ in the conversation's header (`ConversationHeaderTools`, from `usePanelPlacement`) or in the
  list's header pushes `?full=chat|list` and sets `expanded`: the screen column is hidden (`screenCovered`), the panel
  takes its place beside the left rail with a breadcrumb bar (`MaximisedBar`: *Chat / title*, or *Conversations*), the
  view in a centred column. Back, or ⤡, restores it beside the page; a row picked in the maximised list replaces
  `full=list` with `full=chat`, so Back returns to the list. No ⤢ on a phone.
- **The list** (`DockConversationList`, the one list of conversations): every conversation in `getConversationInbox`,
  newest first under day headings, unread bold with its count (never `!`: what needs the person is Notifications'),
  never reordered by state. **One bar** (`DockListBars`), 48 px like Chat's (`HeaderInPanel` makes the conversation's
  header the panel's bar) and New's: Place ▾ (`DockPlacePicker`, `listPlace.ts`, kept in `localStorage`
  `dock-list-place`; one place lists the conversations **homed** there) · ⌕ (the search view in the bar, scoped to
  the place and agents, *Search all conversations instead*) · ⤢ · ⋯. The ⋯ (`DockListMenu`, the same `MenuRow` shape as
  the conversation's ⋯): Agents (several, any of them; `agentChoices`, kept as `dock-list-agents`; a quiet line *With …
  · Show all* and a dot on ⋯ while chosen) and Archived conversations (with its count: `useConversationInbox(true)`),
  then Select conversations and Mark all as read. Archived is a view of its own (← Archived); Select puts the select
  bar in the bar's place (Mark read, Archive or in Archived Unarchive, Cancel; `listChoosing.tsx`, the Chat page's
  operations and its "n of m could not be changed" line), with *n archived · Undo* for a few seconds. Esc inside the
  list leaves Select, then a view. A project's Conversations tab lists by home too (`useProjectConversations`).
- **`/chat`** (`ChatPage`) is no longer a list: on a computer it opens the list maximised over Home (`/?full=list`),
  on a phone the list full screen; `?c=` opens that conversation beside Home, `?agent=` starts a draft in your space.
  The phone drawer's Chat (`opensList`) shows the list without moving the page. `/chat/t/<id>` opens beside Home.
- **The draft** (New): `startNew(place, agentId?, task?)` (New on the rail with no draft, *Talk about*, `?agent=`) puts
  one draft in New, replacing any; switching views keeps it (`draftKey` keys a fresh box only for a new ask).
  **Discard** ends it (Chat if a conversation is open, else hidden); Esc never does. Sending calls the box's
  `onStarted`, which ends the draft, and the new conversation's address opens it in Chat. The area is
  `DockNewConversation`: *With*, *Where* (`DockPlaceList`, `placeList.ts`) and `NewConversationBox`.
- **Width** (`useDockWidth`): `wide` ≥ 1280 px (beside the canvas), `medium` 768–1279 px (slides over it; a click on
  the page hides it), `narrow` < 768 px (no rail: the panel full screen, `DockHeader` with ⌄ to fold and ⋮ for the
  menu sheet, `DockPhoneMenu`: Chat, Conversations, New; `DockPhoneButton` in the phone's top bar opens it).
- **Resizing** (`dockSize.ts`, `DockResizeHandle`): the docked width is dragged from the dock's left edge (pointer,
  arrow keys, double-click resets), stored in `localStorage` (`dock-width`), between 400 px and the smaller of 720 px
  and half the window.
- **What is going on** comes from one query, `getConversationInbox`, read again on `notifications:changed`,
  `needsYou:changed` and `runs:changed`. The conversation in sight in Chat is marked read (`useMarkShownRead`).

- **One place to write.** Pages have no message box of their own. Home draws `FloatingComposer`
  (`conversations/components/`) over their foot only while the panel is hidden (`showsFloatingComposer`); they keep
  `FLOATING_COMPOSER_ROOM` at the foot of what they scroll whether it shows or not, so nothing moves. A project's or
  your space's Conversations list (`NewConversationsList`) is a list and *New conversation here*. A list's `?agent=<id>` starts a draft with that agent
  (`useStartFromAddress`). *Talk about this task* (`TaskThreadSection`) opens the task's conversation in the dock, or
  a draft about the task (`DockDraft.task`) whose first message creates it.

During a voice call on a conversation, the voice controls take the message box's place
(`composerReplacement` on `PanelChatView`); the shell's `VoiceBar` keeps it across pages.

## Adding a panel beside the navigation

A place's panel goes in the panel slot (above, *Adding a place's panel*). This section is for the other kind:
only for something ambient that every screen needs, as Notifications and Runs are; anything about one
place belongs in that place's sections.

1. Add its name to `ShellPanel` in `useShellPanels.ts`, with open and toggle functions.
2. Create `src/shared/components/YourPanel/YourPanel.tsx` — `flex flex-col h-full`, its own header and a
   close button.
3. Render it from `ShellPanelHost`.
4. Add its button to `ShellPanelButtons`, with its count if it has one.

Colours in every shell file come from the design tokens (`bg-surface-*`, `text-text-*`, `border-border*`,
`bg-accent`, …); never a hex value or a dark-only utility such as `text-white/40`. See `ui/DESIGN-SYSTEM.md`.
