---
name: User Stories — hq
description: Business-level requirements for Agenthix's hq web app and the Execution Site machine owner (projects, tasks, boards, agents, sessions, skills, products, org, people and roles, model access, integrations, machines). Written for business readers.
updated: 2026-12-26
verified: 2026-12-18
next-us: US-572
---

# User Stories — `hq/`

> Business-level requirements for hq's users, and for the person who owns an Execution Site machine (stories US-182 to US-185).
> Audience: business readers — no implementation detail.
> This file was named `site.md` until 2026-09-26. The baseline is the 2026-06-19 story review; the stories from US-162 upward and the criteria added on 2026-09-26 come from the user-journey catch-up mapped in [`../coverage.md`](../coverage.md). `verified` is the date the accuracy pass last ran against the whole code; the 2026-09-26 catch-up checked only what it touched. The stories from US-199 upward, and the criteria changed on 2026-10-07, were written from the finished code at the close of the unit that made hq conversation-first; the stories from US-220 upward, and the criteria changed on 2026-10-12, at the close of the unit *Agenthix is usable — every screen reviewed*; the stories from US-329 upward, and the criteria changed on 2026-10-18, at the close of the unit *the desktop shell*; the stories from US-355 upward (US-356 is in [`host.md`](host.md)), and the criteria changed on 2026-10-23, at the close of the unit *models from one place*; the stories from US-383 upward, and the criteria changed on 2026-10-26, at the close of the unit *agent knowledge*; the stories from US-390 upward (US-396 is in [`console.md`](console.md), US-397 in [`cross-cutting.md`](cross-cutting.md)), on 2026-10-27, at the close of the unit *seeing the agents' work*. The stories from US-398 upward, on 2026-10-28, at the close of the unit *skills and the asset layer*. The stories from US-410 upward (US-422 is in [`console.md`](console.md), US-423 in [`host.md`](host.md)), on 2026-11-02, at the close of the unit *live preview*. The stories from US-430 upward, and the criteria changed on 2026-11-08, at the close of the unit *tasks, runs, boards and routines*. The stories from US-456 upward (US-456 and US-457 are in [`cross-cutting.md`](cross-cutting.md)), and the criteria changed on 2026-11-11, at the close of the unit *a softer, more polished design system*. The stories from US-468 upward (US-477 is in [`host.md`](host.md), US-478 in [`cross-cutting.md`](cross-cutting.md)), on 2026-11-12, at the close of the unit *a live demo of hq*. The stories from US-479 upward, and US-055 as rewritten, on 2026-11-12, at the close of the unit *generated avatars and covers*. The stories from US-486 upward (US-490 is in [`cross-cutting.md`](cross-cutting.md)), and the criteria changed on 2026-11-14, at the close of the unit *0.1.0-alpha.4*. The stories from US-491 upward (US-494 is in [`cross-cutting.md`](cross-cutting.md)), and the criteria changed on 2026-11-14, at the close of the unit *what agents can do*. The stories from US-512 upward, and the criteria changed on 2026-12-04, at the close of the unit *spaces*. The stories from US-521 upward, and the criteria changed on 2026-12-05, at the close of the unit *navigation*. The stories from US-530 upward, and the criteria changed on 2026-12-14, at the close of the unit *planning across projects*. The stories from US-545 upward, and the criteria changed on 2026-12-16, at the close of the unit *the product tree*.
> A retired story or criterion keeps its number; nothing is renumbered. Which scenarios fulfil each criterion is recorded on the scenarios ([`../scenarios/hq.md`](../scenarios/hq.md), [`../scenarios/site.md`](../scenarios/site.md)), never here.

---

## Authentication & Invites

### US-001 — Sign in

As a member, I want to sign in with my username and password, so that I can reach my workspace.

**Acceptance criteria:**
- AC-001a: valid username and password sign me in and land me on the workspace.
- AC-001b: invalid credentials are rejected and I stay on the sign-in screen.
- AC-001c: the sign-in screen states access is invite-only — there is no self-service sign-up.

---

### US-002 — Remember my credentials

As a member, I want to be remembered on a device, so that I do not retype my credentials each visit.

**Acceptance criteria:**
- AC-002a: ticking "Remember me" pre-fills my username (never my password) on the next visit on that device.
- AC-002b: leaving it unticked clears any saved username on submit.

---

### US-003 — Sign out

As a member, I want to sign out, so that my session ends on a shared or public device.

**Acceptance criteria:**
- AC-003a: signing out ends my session and returns me to the sign-in screen.

---

### US-004 — Issue an invite

As an admin, I want to invite a teammate with a chosen role, so that they can join the workspace.

**Acceptance criteria:**
- AC-004a: I choose an organisation role (Admin / Member) and an optional note and receive a shareable invite code.
- AC-004b: the invite expires seven days after creation.
- AC-004c: only admins can create invites.
- AC-004d: the invite link I copy opens on my colleague's computer — it uses hq's configured public address — I am warned when that address is one only my own machine can reach, and the invitation names the projects the invitee joins.

---

### US-005 — Revoke an invite

As an admin, I want to revoke an outstanding invite, so that its code can no longer be used.

**Acceptance criteria:**
- AC-005a: revoking an unused invite stops its code working.
- AC-005b: an invite that was already consumed or already revoked cannot be revoked.
- AC-005c: only admins can revoke invites.

---

### US-006 — Review issued invites

As an admin, I want to see all invites and their status, so that I can manage who has pending access.

**Acceptance criteria:**
- AC-006a: I see all invites newest-first with role, note, expiry, and whether each is consumed or revoked.
- AC-006b: only admins can view the invite list.
- AC-006c: an invited person who has not yet signed up cannot sign in, shows in the pending list with the days left, and is not counted as a person.

---

### US-007 — Validate an invite code

As an invitee, I want to check my invite code, so that I know the role I will join as before creating an account.

**Acceptance criteria:**
- AC-007a: a valid code shows the role I will join as, who invited me, and when the code expires.
- AC-007b: an invalid, revoked, used, or expired code is rejected with a clear reason.
- AC-007c: repeated bad attempts are rate-limited.

---

### US-008 — Accept an invite and create my account

As an invitee, I want to redeem my invite, so that I get an account and join the workspace.

**Acceptance criteria:**
- AC-008a: with a valid code I choose a username and a password (at least 8 characters) and an account is created with the invite's role.
- AC-008b: a username already taken is rejected.
- AC-008c: the invite is marked consumed so the same code cannot be reused.
- AC-008d: after acceptance I am signed in and taken to the workspace.
- AC-008e: opening an invite link while signed in as someone else warns me who is signed in and lets me continue as the new person or cancel; my session is never replaced silently (AC-273d).

---

### US-009 — Bootstrap the first admin

As the first operator of a new deployment, I want to create the founding admin account, so that the workspace can be set up before any invites exist.

**Acceptance criteria:**
- AC-009a: while HQ has no people, a one-time first-admin link from HQ's own address lets the first admin make their account, and the sign-in page points to it instead of asking for a code.
- AC-009b: the new Admin is signed in and taken into setup.
- AC-009c: the link no longer works once an account exists, and says HQ is already set up; no route other than an invite or an admin's create-account action can create an account, so a stranger cannot take the first place or add a person before me.
- AC-009d: two people using the key at the same moment cannot both become admin.

---

## Onboarding & Setup

### US-010 — Run the setup wizard

As an admin, I want a guided first-run wizard, so that I can configure the workspace step by step.

**Acceptance criteria:**
- AC-010a: on first login an admin sees setup in four steps — You, Your organisation, AI and a last look — with a progress indicator (US-271). *(Changed 2026-11-10)*
- ~~AC-010b: I can move forward and back between steps, and skip the flow.~~ *(Retired 2026-10-12 — Back and Skip for now replace it; there is no "I'll set up later")*
- AC-010c: once onboarding is complete the wizard no longer appears and I am taken to Home.
- AC-010d: the last look says what is set up and what is not, and where agents will run while HQ's own site is not connected, and never asks for something already done (AC-271c, AC-271d). *(Changed 2026-11-10: the three defaults are chosen and changed on the AI step, AC-447b)*

---

### US-011 — ~~Test runtime connectivity during setup~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** The runtime checks (validate a key, a "hello" check, the sign-in command) were removed from setup; model access is set on its own page (US-163, US-164). Its criteria are retired with it.

As an admin, I want to verify the AI runtime is reachable, so that I know agents will be able to run.

**Acceptance criteria:**
- ~~AC-011a: I can validate an Anthropic API key and see a pass/fail result with the provider's error on failure.~~ *(Retired 2026-09-26 with US-011)*
- ~~AC-011b: I can run a "hello" check that sends a message to the runtime and shows the response or an error.~~ *(Retired 2026-09-26 with US-011)*
- ~~AC-011c: the wizard shows the exact sign-in command for my environment (local or Docker).~~ *(Retired 2026-09-26 with US-011)*

---

### US-012 — Review the organisation and kernel agent during setup

As an admin, I want to set up my organisation profile and the built-in kernel agent, so that the workspace starts with the right identity.

**Acceptance criteria:**
- AC-012a: the organisation step is pre-filled with the current name, vision, and mission and saves my edits; the name is required to continue.
- AC-012b: ~~the kernel step shows the built-in kernel agent with an elevated-access warning and lets me rename its display name.~~ *(Retired 2026-09-26 — the setup wizard no longer has a kernel step)*

---

### US-013 — Complete onboarding and seed the workspace

As an admin, I want finishing setup to leave me ready to work, so that I am not staring at an empty workspace.

**Acceptance criteria:**
- AC-013a: completing marks onboarding done so the wizard will not reappear.
- AC-013b: ~~an "Onboarding" project with a starter board and a kernel-assigned task is seeded the first time.~~ *(Retired 2026-09-26 — setup no longer seeds an Onboarding project)*
- AC-013c: ~~I land in a new chat session with the kernel agent, pre-seeded with a welcome.~~ *(Retired 2026-09-26 — setup no longer opens a kernel chat)*

---

## Dashboard & Navigation Shell

### US-014 — ~~View the operations dashboard~~ *(Retired 2026-10-12)*

> **Retired 2026-10-12.** The dashboard page is gone; its totals are Today on the Organisation page (US-257), and `/org/dashboard` leads to the Organisation page (AC-255d). Its criteria are retired with it.

As an admin, I want an at-a-glance dashboard of the organisation, so that I can see the state of the workspace when I need it.

**Acceptance criteria:**
- ~~AC-014a: I see totals for agents, projects, live sessions, and open tasks.~~ *(Retired 2026-10-12)*
- ~~AC-014b: I see recent projects, a task overview, a runs overview, a recent-activity feed, agent cost, a financial overview, and top agents.~~ *(Retired 2026-10-12)*
- ~~AC-014c: clicking a recent project or a top agent navigates to it.~~ *(Retired 2026-10-12)*
- ~~AC-014d: the dashboard is a page of its own, reached from Organisation, and only admins see it; after signing in I land on Home (US-204).~~ *(Retired 2026-10-12)*

---

### US-015 — ~~See the dashboard update live~~ *(Retired 2026-10-12)*

> **Retired 2026-10-12.** There is no dashboard page to update; Today refreshes every 30 seconds. Its criteria are retired with it.

As an admin, I want the dashboard to refresh itself, so that I see current activity without reloading.

**Acceptance criteria:**
- ~~AC-015a: the dashboard updates in place as activity changes while it is open.~~ *(Retired 2026-10-12)*
- ~~AC-015b: updates stop when I leave the dashboard.~~ *(Retired 2026-10-12)*

---

### US-016 — Navigate via the side nav

As a member, I want one navigation on every screen, so that I can move between the places I work.

**Acceptance criteria:**
- AC-016a: the navigation lists the places I work — Home, Chat, Spaces, Roadmap, Projects, Boards, Your tasks, Your artefacts, Workspaces, Routines, Workrooms and Agents — with no foot; on a computer Chat is on the right rail, which also holds me (my initials opening Your settings, Your space, Organisation, the theme, Help and Sign out), Manage (organisation admins), Notifications and Runs (US-521). *(Changed 2026-12-05: the rail replaced the navigation; Library is a card on the Organisation page, and there is no Pinned row)* *(Changed 2026-12-17: the foot moved to the right rail)*
- AC-016b: the place whose panel is open, or whose page I am on, is lit. *(Changed 2026-12-05: a pin no longer marks the place; US-521)*
- ~~AC-016c: I can collapse the navigation to a strip of icons, which keeps Notifications, Runs, my pins, Organisation and Settings, and expand it again; it stays as I left it.~~ *(Retired 2026-12-05 — the icon-width navigation and its collapse are gone: the rail is always icons and a panel floats or is kept open (US-522))*
- AC-016d: Organisation leads to the Organisation page (US-255), which groups People, All spaces, Agents, Teams, Knowledge, Products, Programs and the Library; an admin also has Edit and Manage there, and Today is on the Manage Overview. *(Changed 2026-12-05: Library moved from the rail to a card; US-528)*

---

### US-017 — Read breadcrumbs and the page header

As a member, I want breadcrumbs and a clear page header, so that I know where I am and can step back up.

**Acceptance criteria:**
- AC-017a: every screen has a bar with its breadcrumb, and a crumb takes me there without reloading the page.
- AC-017b: the page header shows a title, optional subtitle, and an optional action control.

---

### US-018 — Open Notifications and Runs from any screen

As a member, I want what needs me and what agents are doing a click away from any screen, so that I can act without leaving what I am doing.

**Acceptance criteria:**
- AC-018a: two buttons beside the logo open Notifications and Runs as a panel beside the navigation, one at a time; closing it returns me to exactly where I was.
- ~~AC-018b: the chat panel can cycle between closed, side, and full width.~~ *(Retired 2026-10-07 — chat is a place in the navigation, not a panel; how a conversation and its tools share the screen is US-202.)*
- AC-018c: the Notifications button counts what needs me that I have not seen, and the Runs button counts my runs going now.

---

### US-019 — Link straight to a panel

As a member, I want to link directly to a panel or a run, so that I can return to it.

**Acceptance criteria:**
- ~~AC-019a: I can drag-resize the side panel within bounds and the width persists across reloads.~~ *(Retired 2026-10-07 — there is no side panel to resize; four named layouts replace dragging, US-202.)*
- AC-019b: opening a panel or a run is reflected in the page's address, and loading that address opens it again.

---

### US-020 — ~~Check system status~~ *(Retired 2026-10-12)*

> **Retired 2026-10-12.** The debug page that held the status view is gone; replaced by Health under Logs and diagnostics, for admins (US-278). Its criteria are retired with it.

As a member, I want to see backend health, so that I can tell whether the platform is operating normally.

**Acceptance criteria:**
- ~~AC-020a: a status view reports database connectivity, worker availability, and the agent engine's online state with active and maximum concurrency.~~ *(Retired 2026-10-12)*

---

### US-021 — Inspect an activity entry

As a member, I want to open a run from a link, so that I can see what happened in detail.

**Acceptance criteria:**
- AC-021a: a link to a run opens it in the Runs panel — agent, task context, transcript, and the latest run's status.
- AC-021b: an unknown item shows a not-found state.

---

## Projects

### US-022 — Create a project

As an admin, I want to create a project, so that I can organise work and its boards and tasks.

**Acceptance criteria:**
- AC-022a: I create a project with a name and optional description, program, and key; the products it works on are chosen in its Settings (AC-546a). *(Changed 2026-12-16: a project's products are its admins', US-546)*
- AC-022b: a project key is auto-derived from the name when I omit it, and must be 2–6 uppercase letters.
- AC-022c: a duplicate name or an in-use key is rejected with a clear message.
- AC-022d: on success the project appears in the list and its workspace is provisioned.
- AC-022e: only an admin can create a project; the person who creates it becomes its first project admin, and anyone else is told the role needed.

---

### US-023 — Browse and open projects

As a member, I want to find projects, so that I can get to the one I need.

**Acceptance criteria:**
- AC-023a: the projects list shows each project with board count and done/total task counts.
- AC-023b: I can filter by product and program with clearable filter chips.
- AC-023c: an empty state prompts first-project creation, and a "no matches" message shows when filters exclude everything.
- AC-023d: opening a project takes me to its conversations by key, and an address of one of its former tabs opens it with that tool; an unknown key shows not-found.

---

### US-024 — Edit project settings

As a member, I want to edit a project's details, so that I can keep its metadata accurate.

**Acceptance criteria:**
- AC-024a: I edit name, description, the products it works on and its program. *(Changed 2026-12-16: a project works on several products, US-546)*
- AC-024b: the project key can be changed only while the project has no tasks; once any task exists the key is locked with an explanation.
- AC-024c: a changed key is validated (2–6 uppercase letters, unique) and rejected on collision.

---

### US-025 — Delete a project

As an admin, I want to delete a project, so that I can remove work that is no longer needed.

**Acceptance criteria:**
- AC-025a: deletion requires a confirmation step.
- AC-025b: confirming permanently removes the project together with all its boards and tasks.
- AC-025c: after deletion I am returned to the projects list.
- AC-025d: deleting stops the project's running work first, names what will be lost, and removes the project's storage on its site.

---

### US-026 — Manage a project's agent members

As a project admin, I want to assign and unassign agents on a project, so that the right agents can work in it.

**Acceptance criteria:**
- AC-026a: I add an agent as a project member from a picker that excludes existing members.
- AC-026b: I remove an agent from the project's members.
- AC-026c: adding the same agent twice is idempotent (no duplicate membership).

---

### US-027 — ~~Run all queued tasks in a project~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** Run all is replaced by an agent's Start and Start all agents; see US-439. Its criteria are retired with it.

As a member, I want to run every queued task in a project at once, so that I can kick off all ready work.

**Acceptance criteria:**
- ~~AC-027a: every queued task that has an assigned agent is dispatched.~~ *(Retired 2026-11-08)*
- ~~AC-027b: the action reports how many tasks were dispatched.~~ *(Retired 2026-11-08)*
- ~~AC-027c: tasks without an assigned agent are skipped.~~ *(Retired 2026-11-08)*

---

## Boards & Kanban

### US-028 — ~~Create a board~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** A board is a saved view, made by saving a view; see US-435. Its criteria are retired with it.

As a member, I want to create a board under a project, so that I can track tasks through columns.

**Acceptance criteria:**
- ~~AC-028a: I name the board and optionally pick a board template.~~ *(Retired 2026-11-08)*
- ~~AC-028b: creating from a template seeds the board's columns from it; without one I get default To Do / In Progress / Done columns, none starting work.~~ *(Retired 2026-11-08)*
- ~~AC-028c: a stale or deleted template reference falls back to default columns.~~ *(Retired 2026-11-08)*

---

### US-029 — ~~View and browse boards~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** Boards are saved views of the project's tasks; see US-435. Its criteria are retired with it.

As a member, I want to browse boards, so that I can find and open the one I need.

**Acceptance criteria:**
- ~~AC-029a: a project's boards page lists its boards; an org-wide boards page lists all boards with their project.~~ *(Retired 2026-11-08)*
- ~~AC-029b: a project's Boards tool lists its active boards and shows its archived ones behind a button.~~ *(Retired 2026-11-08)*
- ~~AC-029c: opening a board shows its columns with their tasks and its Backlog.~~ *(Retired 2026-11-08)*

---

### US-030 — ~~Move a task across columns~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** A card is dragged on a board of a kind; see US-435 and US-430. Its criteria are retired with it.

As a member, I want to drag a task between columns, so that I can track and trigger its progress.

**Acceptance criteria:**
- ~~AC-030a: moving a task to another column updates its column and state, and live-updates for other viewers.~~ *(Retired 2026-11-08)*
- ~~AC-030b: moving a task that has an agent into a column with auto-queue enabled queues it, for its agent's line; a task with no agent, or with a start time still to come, is not queued.~~ *(Retired 2026-11-08)*
- ~~AC-030c: moving a task into a done column un-archives it.~~ *(Retired 2026-11-08)*

---

### US-031 — ~~Edit a board's columns and settings~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** A type's columns are edited with the type; see US-433. Its criteria are retired with it.

As a member, I want to edit a board's columns, so that the board matches how the team works.

**Acceptance criteria:**
- ~~AC-031a: I can rename the board and add, remove, reorder and relabel its columns; Project Tasks cannot be edited.~~ *(Retired 2026-11-08)*
- ~~AC-031b: enabling auto-queue on a column immediately queues the tasks already in it that have an agent and no run pending.~~ *(Retired 2026-11-08)*
- ~~AC-031c: disabling auto-queue on a column returns its queued tasks to no run pending.~~ *(Retired 2026-11-08)*

---

### US-032 — ~~Run a board~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** Work starts per agent from the Workroom; see US-439. Its criteria are retired with it.

As a member, I want to run a whole board, so that all its ready tasks start at once.

**Acceptance criteria:**
- ~~AC-032a: every queued task on the board that has an assigned agent is dispatched.~~ *(Retired 2026-11-08)*
- ~~AC-032b: the action reports how many tasks were dispatched.~~ *(Retired 2026-11-08)*
- ~~AC-032c: tasks without an assigned agent are skipped.~~ *(Retired 2026-11-08)*

---

### US-033 — ~~Complete a board and roll over~~ *(Retired 2026-10-12)*

> **Retired 2026-10-12.** A board is archived, not completed, and a sprint is finished — see US-220 and US-221. Its criteria are retired with it.

As a member, I want to complete a board, so that finished work closes out and the next cycle begins.

**Acceptance criteria:**
- ~~AC-033a: completing marks the board Completed with a completion time.~~ *(Retired 2026-10-12)*
- ~~AC-033b: any task not in a done stage is moved back to the project backlog.~~ *(Retired 2026-10-12)*
- ~~AC-033c: a new board is created in the same series with the next sequential name and the same sprint duration.~~ *(Retired 2026-10-12)*

---

### US-034 — ~~View a board's series history~~ *(Retired 2026-10-12)*

> **Retired 2026-10-12.** There are no series; past sprints are read from the board (AC-221d). Its criteria are retired with it.

As a member, I want to see a board's prior cycles, so that I can trace a series over time.

**Acceptance criteria:**
- ~~AC-034a: on a board belonging to a series I see the other boards in that series with name, status, completion time, and project, newest-first.~~ *(Retired 2026-10-12)*

---

### US-035 — ~~Delete a board~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** A board is a saved view, and deleting it deletes no task; see US-435. Its criteria are retired with it.

As a member, I want to delete a board, so that I can remove one that is no longer used without losing its tasks.

**Acceptance criteria:**
- ~~AC-035a: deleting removes the board.~~ *(Retired 2026-11-08)*
- ~~AC-035b: the board's open tasks go to Project Tasks' Backlog and its done tasks to its Done column, rather than being deleted.~~ *(Retired 2026-11-08)*

---

### US-036 — ~~Create a board template~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** Board templates are replaced by task templates; see US-443. Its criteria are retired with it.

As a member, I want to save a column layout as a template, so that I can reuse it for new boards.

**Acceptance criteria:**
- ~~AC-036a: I create a template by naming it and defining its columns.~~ *(Retired 2026-11-08)*
- ~~AC-036b: a template must include at least one column for each of To Do, In Progress, and Done, or creation is rejected.~~ *(Retired 2026-11-08)*

---

### US-037 — ~~Edit a board template~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** Board templates are replaced by task templates; see US-443. Its criteria are retired with it.

As a member, I want to edit a board template, so that I can keep a reusable layout current.

**Acceptance criteria:**
- ~~AC-037a: I update a template's name, description, and columns.~~ *(Retired 2026-11-08)*
- ~~AC-037b: column changes re-validate the To Do / In Progress / Done coverage rule.~~ *(Retired 2026-11-08)*
- ~~AC-037c: built-in (system) templates cannot be modified.~~ *(Retired 2026-11-08)*

---

### US-038 — ~~Delete a board template~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** Board templates are replaced by task templates; see US-443. Its criteria are retired with it.

As a member, I want to delete a board template, so that I can remove one I no longer use.

**Acceptance criteria:**
- ~~AC-038a: I delete a non-system template.~~ *(Retired 2026-11-08)*
- ~~AC-038b: built-in (system) templates cannot be deleted.~~ *(Retired 2026-11-08)*

---

### US-039 — ~~Browse board templates~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** Board templates are replaced by task templates; see US-443. Its criteria are retired with it.

As a member, I want to browse available board templates, so that I can choose one when creating a board.

**Acceptance criteria:**
- ~~AC-039a: I list available board templates and view one with its columns.~~ *(Retired 2026-11-08)*

---

## Tasks

### US-040 — Create a task

As a member, I want to add a task, so that I can capture work for an agent or the backlog.

**Acceptance criteria:**
- AC-040a: I create a task with a title and optional description, board, column, assigned agent, priority, and labels.
- AC-040b: the task receives a per-project sequential key (e.g. `DASH-42`).
- AC-040c: a task created with no column starts in Backlog, on its type's Backlog column, last in the project's order; one added from a board column starts in that column.

---

### US-041 — Edit a task's details

As a member, I want to edit a task, so that I can keep it accurate as work evolves.

**Acceptance criteria:**
- AC-041a: I rename the task, edit its description, and change its priority, labels, and its type, column or state.
- AC-041b: I assign or unassign the task's agent.
- AC-041c: changes persist and update the task views (and the board, live).

---

### US-042 — Delete a task

As a member, I want to permanently delete a task, so that I can remove work captured in error.

**Acceptance criteria:**
- AC-042a: deletion is confirmed before it runs.
- AC-042b: the task is removed from all task lists.

---

### US-043 — Archive a task

As a member, I want to archive a task, so that I can hide completed or stale work without deleting it.

**Acceptance criteria:**
- AC-043a: an archived task is hidden from default task views.
- AC-043b: archived tasks reappear when "show archived" is toggled on.

---

### US-044 — ~~Revive a task~~ *(Retired 2026-10-12)*

> **Retired 2026-10-12.** Boards are never completed. Its criteria are retired with it.

As a member, I want to revive a task from a completed board, so that I can pick work back up in a later cycle.

**Acceptance criteria:**
- ~~AC-044a: reviving a task whose board is completed returns it to the project backlog.~~ *(Retired 2026-10-12)*
- ~~AC-044b: reviving a task whose board is not completed is rejected.~~ *(Retired 2026-10-12)*

---

### US-045 — Run a task with its assigned agent

As a member, I want to run a single task, so that its agent starts work on it now.

**Acceptance criteria:**
- AC-045a: running requires the task to have an assigned agent, else it is rejected.
- AC-045b: the task goes into its agent's line and starts as soon as the agent is free; if the agent is still working on another task in the project, the task says it is waiting for it.

---

### US-046 — ~~Return a task to the backlog~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** A task has a Backlog state, not a board's Backlog; see US-430. Its criteria are retired with it.

As a member, I want to return a task to the backlog, so that it leaves its column but stays with the board's project.

**Acceptance criteria:**
- ~~AC-046a: the task's column and sprint are cleared and its state reset to To do, while it stays on the board.~~ *(Retired 2026-11-08)*

---

### US-047 — ~~Move a task to another board~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** A task is on no board; see US-430. Its criteria are retired with it.

As a member, I want to move a task to another board, so that it follows the work it belongs to without being deleted.

**Acceptance criteria:**
- ~~AC-047a: the task lands in the other board's Backlog and a run queued for it is withdrawn.~~ *(Retired 2026-11-08)*
- ~~AC-047b: the task survives; it is never on no board.~~ *(Retired 2026-11-08)*

---

### US-048 — Clear a task's chat session

As a member, I want to clear a task's conversation, so that I can reset its agent context.

**Acceptance criteria:**
- AC-048a: clearing removes the task's session, its transcript, and its run history.
- AC-048b: clearing is blocked while the task is running.

---

### US-049 — Comment on a task

As a member, I want to comment on a task, so that I can collaborate with others and the agent.

**Acceptance criteria:**
- AC-049a: my comment is recorded against the task and attributed to me.
- AC-049b: the comment appears live to everyone on the task's page, whoever sees the project's tasks may comment, and a run never comments (US-540).

---

### US-050 — Attach a file to a task

As a member, I want to attach files to a task, so that I can share context with its agent and others.

**Acceptance criteria:**
- AC-050a: I can upload a file of any type, up to a 10 MB limit (larger files are rejected), into the task's folder from the file manager.
- AC-050b: the file is listed in the task's Files tab with its name and size, and can be downloaded.
- AC-050c: every download needs me signed in and re-checks that I see the task's project's work; holding the link grants nothing, and a private project's attachment answers not-found to anyone else.

---

### US-051 — Browse and find tasks

As a member, I want to search and filter tasks, so that I can locate work in a project or the work done for me anywhere.

**Acceptance criteria:**
- AC-051a: I view a project's tasks in its Tasks tool, and in Your tasks the tasks done on my behalf in every project I can see.
- AC-051b: I search by title or key and filter by agent, board, priority and project.
- AC-051c: I open a single task by its key; an invalid key format is rejected.

---

## Agents

### US-052 — Create an agent

As a member, I want to create an agent, so that I can put it to work on projects and in chat.

**Acceptance criteria:**
- AC-052a: I create an agent with a name, handle, role, and default model; the handle auto-generates from the name when left blank.
- AC-052b: a duplicate handle is rejected, and the reserved kernel handle cannot be used.
- AC-052c: the new agent appears in the shared agent list.

---

### US-053 — Edit an agent's configuration

As a member, I want to configure an agent, so that it behaves the way the work needs.

**Acceptance criteria:**
- AC-053a: I change the agent's name, handle, role, default model, runtime, approval, allowed tools, and allowed command patterns.
- AC-053b: renaming the handle is rejected on collision or for the reserved kernel handle.
- AC-053c: on the kernel agent the handle is fixed while other fields remain editable.

---

### US-054 — Delete an agent

As a member, I want to delete an agent, so that I can retire one that is no longer needed.

**Acceptance criteria:**
- AC-054a: deletion requires confirmation and removes the agent along with its sessions, runs, and transcripts.
- AC-054b: the kernel agent cannot be deleted.

---

### US-055 — Set an agent's avatar and cover image

As an organisation admin, I want to give an agent a face and a cover, so that it is recognisable in lists and detail views.

**Acceptance criteria:**
- AC-055a: I choose a picture of any type my browser can open for an avatar or a cover, move and zoom it under a frame of the shape it will be shown in, and save it; what is not a picture, or is over 5 MB once cropped, is rejected with its reason.
- AC-055b: I can instead choose a generated look for the avatar (a robot or a face, fine-tuned part by part, with Surprise me and Mirror) and a generated cover, in one dialog that previews both before I save.
- AC-055c: I can remove an uploaded picture and the agent goes back to a generated one.

---

### US-056 — Edit an agent's prompt documents

As a member, I want to edit an agent's profile and responsibilities documents, so that I can shape its behaviour.

**Acceptance criteria:**
- AC-056a: I edit the agent's instructions (its one `instructions.md`) and the content persists.
- AC-056b: only that document is editable; other files are refused.

---

### US-057 — Preview an agent's assembled prompt

As a member, I want to preview the prompt an agent will run with, so that I can check its configuration before using it.

**Acceptance criteria:**
- AC-057a: I preview the system prompt and user message for chat or task mode.
- AC-057b: the preview shows the prompt broken into labelled sections, with editable sections marked.

---

### US-058 — ~~Configure an agent's heartbeat and pulse it~~ *(Retired 2026-10-05)*

> **Retired 2026-10-05.** An agent has no schedule of its own; automation belongs to a project or a person's own tasks (US-187), and what the heartbeat did for an agent is now a routine (US-192). Its criteria are retired with it.

**Acceptance criteria:**
- AC-058a: ~~I toggle the heartbeat on or off and set its interval from the agent card or detail page.~~ *(Retired 2026-10-05)*
- AC-058b: ~~I can fire a one-off manual pulse.~~ *(Retired 2026-10-05)*
- AC-058c: ~~the detail page shows the last-heartbeat time, a countdown to the next pulse, and recent heartbeat runs.~~ *(Retired 2026-10-05)*

---

### US-059 — Stop an agent

As a member, I want to stop an agent, so that I can halt its activity immediately.

**Acceptance criteria:**
- AC-059a: stopping cancels all of the agent's pending and running runs; it switches nothing off, because an agent has no schedule of its own.
- AC-059b: the action reports how many runs were cancelled.

---

### US-060 — Export an agent

As a member, I want to export an agent, so that I can back it up or move it elsewhere.

**Acceptance criteria:**
- AC-060a: I export an agent to a downloadable archive named after its handle.
- AC-060b: the archive contains the agent's configuration, prompt documents, and skills, as they are now.

---

### US-061 — Import an agent

As a member, I want to import an agent archive, so that I can recreate or clone an agent.

**Acceptance criteria:**
- AC-061a: importing an archive whose handle is new creates an agent; a matching handle updates the existing one.
- AC-061b: the result reports whether the agent as a whole was created or updated.
- AC-061c: an invalid archive is rejected with a clear message.

---

### US-062 — View the agent list and detail

As a member, I want to browse agents and open one, so that I can see and manage the team of agents.

**Acceptance criteria:**
- AC-062a: I see all agents as cards with avatar, name, handle, role, task and session counts, model, and the work it has queued and running.
- AC-062b: opening an agent shows its place — my conversations with it, what it is doing now, its projects, runs, usage, instructions, memory and my settings for it — and its page under Organisation › Agents holds its instructions, skills, settings, permissions summary, projects and usage (AC-228b).
- AC-062c: an unknown handle shows a not-found state.

---

## Agent runs, approvals & logs

### US-063 — Approve a pending safety manifest

As a member, I want to approve an agent's requested tools, so that a restricted run can proceed.

**Acceptance criteria:**
- AC-063a: a run that asks for tools or command patterns outside its allowance is refused them, and they are listed as requests for review; a deferred run carries on with the rest of its work, an immediate run stops.
- AC-063b: approving starts the next run of the task or conversation, and that run alone is given what I approved (US-250); no run waits or resumes.
- AC-063c: approving a run that is not awaiting approval is rejected.

---

### US-064 — Reject a pending safety manifest

As a member, I want to reject an agent's requested tools, so that I can stop a run I do not authorise.

**Acceptance criteria:**
- AC-064a: rejecting records my supplied reason.
- AC-064b: a rejected task run posts a rejection comment and blocks the task until a person acts on it; a rejected conversation request starts its next run, told what was denied (AC-250d).

---

### US-065 — Cancel a running run

As a member, I want to cancel a run in progress, so that I can stop work that is no longer wanted.

**Acceptance criteria:**
- AC-065a: cancelling aborts the run and marks it cancelled with a "cancelled by user" reason.
- AC-065b: a run already finished is unaffected.

---

### US-066 — Stop all running sessions org-wide

As an admin, I want to stop all running agent activity, so that I can halt the workspace in an emergency.

**Acceptance criteria:**
- AC-066a: stopping cancels every pending and running run across the organisation.
- AC-066b: the action reports how many runs were cancelled.

---

### US-067 — ~~Clear my run history~~ *(Retired 2026-10-12)*

> **Retired 2026-10-12.** The Runs screen is a record that cannot be cleared; `clearAgentRuns` was removed with the debug page. Its criteria are retired with it.

As a member, I want to clear my run history, so that I can tidy up my past activity.

**Acceptance criteria:**
- ~~AC-067a: clearing removes the run records belonging to my own chat sessions.~~ *(Retired 2026-10-12)*

---

### US-068 — View run history

As a member, I want to see recent and per-task runs, so that I can review what agents have done.

**Acceptance criteria:**
- AC-068a: my runs, on the Runs screen, newest first (US-251).
- AC-068b: a per-task view lists that task's runs newest-first.

---

### US-069 — Inspect a run's tool-call log

As a member, I want to audit what an agent did during a run, so that I can verify its actions and risk.

**Acceptance criteria:**
- AC-069a: the tool-call log lists every tool call for a run in order, each showing the tool, its target, a risk level, and whether it was blocked with a reason.
- AC-069b: I can see the tools and command patterns awaiting approval for a session, and a run's current approval status.

---

### US-070 — Risk-rate and gate tool calls during a run

As the platform, I want to rate and gate every tool call against risk rules, so that dangerous actions are blocked or surfaced for approval.

**Acceptance criteria:**
- AC-070a: each tool call is assigned a risk level using the site's custom risk rules first, then built-in defaults.
- AC-070b: tools or command patterns set to "never" are blocked and logged with a reason.
- AC-070c: with Immediate approval the first out-of-allowance call stops the run and asks at once; with Deferred approval such calls are refused and listed, and the run carries on (AC-234a).

---

## Skills

> *Changed 2026-10-28:* the skills unit made every Library item an installed, versioned asset. Installing pins a version rather than copying (US-071 to US-075 as they read below are met by US-398 to US-401), editing an installed skill makes a draft and then a version, and an agent's skills are had from the installed set (US-403).

### US-071 — Browse the skills library

As a member, I want to browse available skills, so that I can see what capabilities I can give agents.

**Acceptance criteria:**
- AC-071a: I browse bundled (built-in) skills and org-created skills in Library › Skills, each marked by where it comes from, and filter by it.
- AC-071b: selecting a skill shows its rendered content.

---

### US-072 — Create an org skill

As a member, I want to author an org skill, so that the team has a reusable capability.

**Acceptance criteria:**
- AC-072a: I create a skill with a slug, name, description, and content; the slug is derived and validated.
- AC-072b: the new skill becomes browsable in the org library.

---

### US-073 — Edit an org skill

As a member, I want to edit an org skill, so that I can keep its content current.

**Acceptance criteria:**
- AC-073a: editing updates the skill's name, description, and content.
- AC-073b: bundled (platform) skills are read-only.

---

### US-074 — Delete an org skill

As a member, I want to delete an org skill, so that I can remove one the team no longer needs.

**Acceptance criteria:**
- AC-074a: deleting removes the skill from the org library.

---

### US-075 — Install a skill onto the organisation

As a member, I want to install a library skill, so that agents pick it up at runtime.

**Acceptance criteria:**
- AC-075a: installing a library skill makes it active for the organisation, carried with provenance information.
- AC-075b: active skills are made available to agent runs.

---

### US-076 — Author a custom skill on an agent

As a member, I want to add a skill directly to an agent, so that it has a capability without going through the library.

**Acceptance criteria:**
- AC-076a: I create or update a named skill on a specific agent and it appears in that agent's skill list.
- AC-076b: I delete a skill from an agent.

---

## Agent & workforce templates

### US-077 — Browse agent templates

As a member, I want to browse agent templates, so that I can start from a pre-built role.

**Acceptance criteria:**
- AC-077a: the Agents tab lists available agent templates, each with a suggested handle.

---

### US-078 — Apply an agent template

As a member, I want to apply an agent template, so that I get a fully configured agent in one step.

**Acceptance criteria:**
- AC-078a: I enter or accept a handle and apply the template, creating a fully configured agent (workspace, identity, runtime config, bundled skills).
- AC-078b: a handle that already exists is rejected and no agent is created.

---

### US-079 — Browse workforce templates

As a member, I want to browse workforce templates, so that I can stand up a whole team at once.

**Acceptance criteria:**
- AC-079a: Library › Teams lists each workforce template with its name, description and where it comes from.
- AC-079b: selecting one opens its review page.

---

### US-080 — Review and tailor a workforce template

As a member, I want to customise a workforce bundle before applying, so that I create only what I want.

**Acceptance criteria:**
- AC-080a: I see the bundle's teams, agents, skills, projects, and boards, all included by default, and can toggle any in or out (disabling a team disables its agents and skills).
- AC-080b: handle collisions against existing agents are detected and pre-resolved, and I can edit any agent's handle before applying.

---

### US-081 — Apply a workforce template directly

As a member, I want to apply a tailored workforce bundle, so that its agents, teams, projects, and boards are created together.

**Acceptance criteria:**
- AC-081a: applying creates all included agents, teams, projects, and boards.
- AC-081b: teams are created disabled, and no task starts by itself until the project's automation is on.
- AC-081c: on failure an error is shown and nothing is left partly created.

---

### US-082 — Review an agent-proposed workforce template

As a member, I want to review a workforce an agent proposed, so that I can decide before it is assembled.

**Acceptance criteria:**
- AC-082a: an agent-proposed bundle opens in review with its proposal context and any previously saved draft restored.

---

### US-083 — Save review progress on a proposed workforce

As a member, I want to save my in-progress review, so that I can return to it later.

**Acceptance criteria:**
- AC-083a: I save my current selections as a draft, confirmed with a saved-time indicator.
- AC-083b: the draft is restored when I return to the review.

---

### US-084 — Confirm and queue a proposed workforce

As a member, I want to confirm a reviewed proposal, so that it is queued for assembly.

**Acceptance criteria:**
- AC-084a: confirming applies the proposal at once and finishes it, with no run queued.
- AC-084b: I am returned to the organisation page.

---

### US-085 — See pending workforce proposals

As a member, I want to see proposals awaiting review, so that I can act on what agents have suggested.

**Acceptance criteria:**
- AC-085a: pending proposals are listed with their title so I can open each for review.

---

## Sessions & Chat

### US-086 — Start a chat session

As a member, I want to start a chat with an agent, so that I can work with it conversationally.

**Acceptance criteria:**
- ~~AC-086a: I create a session with a chosen agent; it opens active with a default title.~~ *(Retired 2026-10-18 — the `conversations` flag and the chat path it kept are removed; conversations are held in hq and start as AC-316a says)*
- ~~AC-086b: creating a session against a non-existent agent is rejected.~~ *(Retired 2026-10-18 — the `conversations` flag and the chat path it kept are removed; conversations are held in hq and start as AC-316a says)*
- AC-086c: when a chat cannot start — its site is unreachable, my role is refused, no credential is usable — I am told the reason where I tried to start it.

---

### US-087 — Send a message and get a reply

As a member, I want to message an agent and get a response, so that I can collaborate in real time.

**Acceptance criteria:**
- AC-087a: I send a message into a session and the agent responds, with the reply streaming in rather than appearing all at once.
- AC-087b: I can only send into a session I own.
- AC-087c: my message is kept whatever happens, and when a reply fails I can still see why after reloading.
- AC-087d: when my run has to wait behind someone else's in the same project, I am told it is waiting.

---

### US-088 — Auto-name a new conversation

As a member, I want a new chat to name itself, so that I can recognise it later without renaming it.

**Acceptance criteria:**
- AC-088a: a session still titled "New Conversation" is renamed from the first user message.
- AC-088b: the generated title is the first few words of that message.

---

### US-089 — Rename a session and change its model

As a member, I want to rename a session and switch its model, so that I can organise chats and control which model answers.

**Acceptance criteria:**
- AC-089a: I rename a session inline.
- AC-089b: I change the model used for the session, and the new model takes effect on the next message.
- AC-089c: these changes apply only to my own sessions.

---

### US-090 — Archive a session

As a member, I want to archive a session, so that I can keep my active list focused.

**Acceptance criteria:**
- AC-090a: archiving sets the session aside and it can be filtered out of the active list.
- AC-090b: archiving applies only to my own sessions.

---

### US-091 — Browse and open my chat sessions

As a member, I want to see my chats, so that I can return to past conversations.

**Acceptance criteria:**
- ~~AC-091a: in each place I see my own conversations there, newest activity first, grouped by day, each showing the agent, its title, a preview, and the time or that it is working.~~ *(Retired 2026-10-18 — chat sessions are no longer listed; a place's conversations are listed as AC-327d says)*
- ~~AC-091b: opening a session shows its full transcript in order.~~ *(Retired 2026-10-18 — chat sessions no longer open; a conversation opens in its thread)*

---

### US-092 — Stop my running session

As a member, I want to stop a session that is running, so that I can halt its agent's current work.

**Acceptance criteria:**
- AC-092a: stopping a session cancels its pending and running runs and reports how many were cancelled.

---

### US-093 — Delete a session

As a member, I want to delete a session, so that I can remove a chat I no longer need.

**Acceptance criteria:**
- AC-093a: deleting cancels any active runs on the session and then removes the session and its transcript.

---

### US-094 — Use voice input in a session

As a member, I want to dictate messages by voice, so that I can talk to an agent hands-free.

**Acceptance criteria:**
- AC-094a: I can dictate messages by voice when a speech-to-text provider is configured, into the message box and in voice (see US-325, US-326).
- AC-094b: a clear error is shown when no listening provider works or it is unreachable (AC-361a). *(Changed 2026-10-23)*

---

## Products, Programs & Wiki

### US-095 — Create a product

As a member, I want to create a product, so that I can group projects under a product line.

**Acceptance criteria:**
- AC-095a: I create a product with a name, slug, and optional description, vision, and status.
- AC-095b: the new product appears in the products list and opens to its detail page.

---

### US-096 — Edit a product

As an admin, I want to edit a product, so that I can keep its details current.

**Acceptance criteria:**
- AC-096a: I edit the product's name, slug, description, vision, and status.
- AC-096b: ~~I set a wiki sync interval, which must be off or at least five minutes.~~ *(Retired 2026-09-26 — the product wiki was never built)*

---

### US-097 — ~~Delete a product~~ *(Retired 2026-12-16)*

> **Retired 2026-12-16.** Deleting a product no longer takes it off its projects quietly: one nothing uses is deleted, and one in use is retired or force-deleted (US-550).

As a member, I want to delete a product, so that I can remove a product line without losing its projects.

**Acceptance criteria:**
- AC-097a: ~~deleting removes the product but detaches (keeps) its projects rather than deleting them.~~ **Retired 2026-12-16** — a product in use is retired or force-deleted instead (US-550).

---

### US-098 — Browse products

As a member, I want to browse products, so that I can navigate the product portfolio.

**Acceptance criteria:**
- AC-098a: I view the products as product trees, each product with what is under it (US-545). *(Changed 2026-12-16: it was a list with each product's project count)*
- AC-098b: I open a product to its page (US-548) and settings, or directly by its slug; a product owns no files, members or wiki (adr-0237). *(Changed 2026-12-16: it showed only the projects filed under it)*

---

### US-099 — Create a program

As a member, I want to create a program, so that I can group projects under an initiative.

**Acceptance criteria:**
- AC-099a: I create a program with a name and optional slug, description, and status.
- AC-099b: a supplied slug must be unique; otherwise one is derived from the name.

---

### US-100 — Edit a program

As a member, I want to edit a program, so that I can keep its details current.

**Acceptance criteria:**
- AC-100a: I edit the program's name, slug, description, and status.

---

### US-101 — Delete a program

As a member, I want to delete a program, so that I can remove an initiative without losing its projects.

**Acceptance criteria:**
- AC-101a: deleting removes the program but detaches (keeps) its projects rather than deleting them.

---

### US-102 — Browse programs

As a member, I want to browse programs, so that I can navigate initiatives.

**Acceptance criteria:**
- AC-102a: I view a list of programs with each program's project count.
- AC-102b: I open a program to its detail and linked projects, or directly by its slug.

---

### US-103 — ~~Manage product members~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** Products group projects and own nothing, and the product wiki was never built as a feature (ADR-0061, ADR-0039). Its criteria are retired with it.

As a member, I want to manage a product's member agents, so that the right agents have access to its wiki and context.

**Acceptance criteria:**
- AC-103a: I add an agent as a product member and remove one.
- AC-103b: I view the current list of product member agents.

---

### US-104 — ~~Create a wiki repo for a product~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** Products group projects and own nothing, and the product wiki was never built as a feature (ADR-0061, ADR-0039). Its criteria are retired with it.

As a member, I want to create a wiki for a product, so that agents have a shared knowledge base.

**Acceptance criteria:**
- AC-104a: I create a new private wiki repository for a product, seeded with starter files, requiring GitHub to be configured first.
- AC-104b: if a matching repository already exists it is linked instead of failing.
- AC-104c: the repository is cloned locally and access is provisioned so agents can use it.

---

### US-105 — ~~Link an existing wiki repo~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** Products group projects and own nothing, and the product wiki was never built as a feature (ADR-0061, ADR-0039). Its criteria are retired with it.

As a member, I want to link an existing repository as a product's wiki, so that I can reuse an existing knowledge base.

**Acceptance criteria:**
- AC-105a: I link an existing repository URL as the product's wiki when none is linked and GitHub is configured.
- AC-105b: the repository is cloned locally and access provisioned; if any step fails the link is rolled back.

---

### US-106 — ~~Unlink a wiki repo~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** Products group projects and own nothing, and the product wiki was never built as a feature (ADR-0061, ADR-0039). Its criteria are retired with it.

As a member, I want to unlink a product's wiki, so that I can detach a knowledge base.

**Acceptance criteria:**
- AC-106a: unlinking clears the product's wiki, revokes access, and removes the local copy.
- AC-106b: unlinking is rejected when no wiki is linked; the repository itself is not deleted.

---

### US-107 — ~~Browse a product's wiki~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** Products group projects and own nothing, and the product wiki was never built as a feature (ADR-0061, ADR-0039). Its criteria are retired with it.

As a member, I want to read a product's wiki, so that I can find shared knowledge.

**Acceptance criteria:**
- AC-107a: I browse the wiki's folder and file tree with breadcrumbs.
- AC-107b: I open a file and read its rendered content with its title and metadata.
- AC-107c: I see a helpful state when no wiki is linked or it has not yet synced.

---

## Teams & Organisation

### US-108 — Create a team

As a member, I want to create a team of agents, so that I can organise the workforce.

**Acceptance criteria:**
- AC-108a: I create a group of people and agents with a name and purpose and choose who is in it (AC-258a).
- AC-108b: the new team appears in the teams list with its members and count.

---

### US-109 — Edit a team

As a member, I want to edit a team, so that I can keep its details and membership current.

**Acceptance criteria:**
- AC-109a: I rename a team, change its purpose, and add or remove member agents.
- AC-109b: changes persist and update the team's member list and count.

---

### US-110 — Delete a team

As a member, I want to delete a team, so that I can remove one no longer used.

**Acceptance criteria:**
- AC-110a: I delete a team from the list or its detail page; the detail page asks for confirmation.
- AC-110b: member agents are unaffected by the deletion.

---

### US-111 — View teams and members

As a member, I want to view teams and their members, so that I can see how the workforce is organised.

**Acceptance criteria:**
- AC-111a: I see all teams as cards and open a team to its people, agents and projects (AC-258b).
- ~~AC-111b: a banner warns when agents are not assigned to any team.~~ *(Retired 2026-10-12 — the banner about agents on no team is gone)*

---

### US-112 — View the organisation profile

As a member, I want to see the organisation profile, so that I understand its identity and direction.

**Acceptance criteria:**
- AC-112a: I see the organisation name, vision, mission, and agent/team/project counts.

---

### US-113 — Edit the organisation profile

As an admin, I want to edit the organisation profile, so that its identity and direction are accurate for the team and its agents.

**Acceptance criteria:**
- AC-113a: I edit the organisation name, vision, and mission and the changes are reflected on the organisation page.
- AC-113b: the saved profile is mirrored to a file that agents can read for organisation direction.

---

## GitHub integration

### US-114 — ~~Configure the GitHub connection~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** GitHub is connected through a GitHub App, not a personal access token (US-150). Its criteria are retired with it.

As an admin, I want to connect GitHub, so that the workspace can create and access repositories.

**Acceptance criteria:**
- AC-114a: I enter a personal access token and verify it; verification returns the GitHub login and accessible organisations.
- AC-114b: I choose whether new repositories are created under the personal account or a selected organisation, and save.
- AC-114c: an invalid or insufficient token shows an authentication error.

---

### US-115 — ~~Disconnect the GitHub connection~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** GitHub is connected through a GitHub App, not a personal access token (US-150). Its criteria are retired with it.

As an admin, I want to disconnect GitHub, so that I can remove the workspace's GitHub access.

**Acceptance criteria:**
- AC-115a: disconnecting clears the configured token after a confirmation that warns syncing and access provisioning will stop.

---

### US-116 — ~~See the GitHub connection status~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** GitHub is connected through a GitHub App, not a personal access token (US-150). Its criteria are retired with it.

As a member, I want to see whether GitHub is connected, so that I know if repository features are available.

**Acceptance criteria:**
- AC-116a: the page shows whether GitHub is configured and under which account or organisation repositories are created.

---

### US-117 — ~~Create a repository for a project~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** A repository is connected to storage (a person's files, a project or a workspace), not to a project record; no deploy keys are provisioned (US-150). Its criteria are retired with it.

As a member, I want to create a GitHub repository for a project, so that its agents have a codebase to work in.

**Acceptance criteria:**
- AC-117a: creating makes a private repository named after the project, initialised and with access provisioned automatically.
- AC-117b: if a matching repository already exists it is linked instead of failing.
- AC-117c: creating is rejected when GitHub is not configured or the project already has a repository.

---

### US-118 — ~~Link an existing repository to a project~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** A repository is connected to storage (a person's files, a project or a workspace), not to a project record; no deploy keys are provisioned (US-150). Its criteria are retired with it.

As a member, I want to link an existing repository to a project, so that its agents work in our existing codebase.

**Acceptance criteria:**
- AC-118a: I link an existing repository URL and access is provisioned automatically.
- AC-118b: if access provisioning fails the link is rolled back so the project is never linked without working access.
- AC-118c: linking is rejected when the project already has a repository or GitHub is not configured.

---

### US-119 — ~~Unlink a project's repository~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** A repository is connected to storage (a person's files, a project or a workspace), not to a project record; no deploy keys are provisioned (US-150). Its criteria are retired with it.

As a member, I want to unlink a project's repository, so that I can detach a codebase.

**Acceptance criteria:**
- AC-119a: unlinking revokes the project's access and clears the link; the repository itself is not affected.
- AC-119b: unlinking is rejected when no repository is linked.

---

## US-150 — GitHub integration via a GitHub App

As an operator, I connect GitHub once through a GitHub App so the platform and its
agents can create repos, push approved workflows, manage secrets, dispatch runs, and
do git — without a long-lived personal access token and without per-repo SSH keys.

- AC-150a — Connecting GitHub registers (or links) a GitHub App; its private key is stored encrypted at rest, never in plaintext.
- AC-150b — Every GitHub credential is a short-lived token scoped to a single repository, minted on demand.
- AC-150c — All operations (workflows, runs, secrets, dispatch) use the App, not a PAT. *(Changed 2026-10-25: a secret reaches GitHub only through the approved `set-github-secrets` workflow, and every token goes through one gate with only the permissions asked for — AC-382a, AC-382f)*
- AC-150d — Git access (clone/push) never persists a credential in the repo's git config.
- ~~AC-150e — An agent doing git in its container receives a repo-scoped short-lived token and holds no durable credential.~~ *(Retired 2026-10-25 — the agent's container receives no GitHub token at all; it shares commits through the approved `push` workflow, AC-377c)*

---

## US-151 — Preview project files in-app (read-only)

As a user, I open a project's Files and view a file's content in-app — markdown rendered,
code syntax-highlighted, images shown — without leaving the app or editing it.

- AC-151a — Selecting a file renders its content by type: markdown rendered, code highlighted, images displayed.
- ~~AC-151b: Reading is read-only and path-safe; non-previewable files (binary / too large) show a clear notice instead of rendering.~~ *(Retired 2026-11-04 — the frame's states, AC-390a to AC-390c, replace it)*

---

## Settings, Users & Voice

### US-120 — View my profile

As a member, I want to view my profile, so that I can see my account details.

**Acceptance criteria:**
- AC-120a: I see my user id, role, and member-since date.

---

### US-121 — Set my voice preferences

**Retired 2026-10-17** — voice is one way, hands-free and sent on a pause; the input modes, the turn-detection modes and their settings were removed (US-325).

- ~~AC-121a: I choose a voice input mode, a turn-detection mode, and the related trigger word or silence threshold.~~ Retired 2026-10-17.
- ~~AC-121b: saving persists my choices and confirms.~~ Retired 2026-10-17.

---

### US-122 — Manage members and roles

As an admin, I want to manage members' roles, so that people have the right level of access.

**Acceptance criteria:**
- AC-122a: I see all members with username, role, and joined date.
- AC-122b: I change another member's role; I cannot change my own role.
- AC-122c: non-admins cannot access member management.
- AC-122d: only an admin can invite, revoke, list, change a role, remove a person or create an account by hand; anyone else is told the role needed.
- AC-122e: a role change applies to the person's very next action.
- AC-122f: removing a person from the organisation deactivates them and deletes nothing, is refused, naming the projects, while it would leave a project without an admin, and asks where their open tasks go; erasing is a separate act on someone who has left.

---

### US-123 — Edit HQ's identity

As an admin, I want to edit HQ's name and description, so that the installation is identified correctly.

**Acceptance criteria:**
- AC-123a: I edit HQ's name and description; an empty name is rejected.

---

### US-124 — Manage tool risk rules

As an admin, I want to define risk rules for tool calls, so that the platform gates agent actions to our policy.

**Acceptance criteria:**
- AC-124a: I add, edit, and remove rules that map a pattern to a risk level.
- AC-124b: rules are evaluated before the built-in defaults, first match wins.

---

### US-125 — View environment and version status

As an admin, I want to see environment and version status, so that I can diagnose configuration and confirm the build.

**Acceptance criteria:**
- AC-125a: I see each server environment variable with whether it is set (never its value).
- AC-125b: I see the build version, commit, and build timestamp.

---

### US-145 — ~~Test an external LLM provider~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** Testing a provider key from settings was removed; a stored key is not tested when saved. Its criteria are retired with it.

As an admin, I want to test an external LLM provider's key from settings, so that I can verify or rotate model credentials outside the setup wizard.

**Acceptance criteria:**
- AC-145a: I test an external LLM provider key from settings and see a pass/fail result, with the provider's error on failure.

---

### US-126 — ~~Configure voice providers~~ *(Retired 2026-10-23 — US-355)*

As an admin, I want to configure speech-to-text and text-to-speech providers, so that voice chat works.

**Acceptance criteria:**
- ~~AC-126a: I add or replace the speech-to-text and text-to-speech provider keys; each key is verified against the provider before it is stored.~~ *(Retired 2026-10-23 — providers are added on Providers; US-355)*
- ~~AC-126b: a rejected key surfaces the provider's error.~~ *(Retired 2026-10-23 — providers are added on Providers; US-355)*
- ~~AC-126c: I see only a masked key and a status, never the full key.~~ *(Retired 2026-10-23 — providers are added on Providers; US-355)*

---

### US-127 — Preview and browse voices

As an admin, I want to preview available voices, so that I can choose how agents sound.

**Acceptance criteria:**
- AC-127a: I list available voices from the configured provider and play a sample for a chosen voice.
- AC-127b: listing and preview fail clearly when no text-to-speech provider works. *(Changed 2026-10-23)*

---

### US-128 — ~~Remove a voice provider~~ *(Retired 2026-10-23 — US-355)*

As an admin, I want to remove a voice provider, so that I can disable voice or rotate providers.

**Acceptance criteria:**
- ~~AC-128a: removing a provider deletes its configuration and returns the section to "not configured".~~ *(Retired 2026-10-23 — a provider is removed on Providers; US-355)*

---

### US-129 — Set an agent's voice

As a member, I want to give an agent a voice, so that it can speak in voice chat.

**Acceptance criteria:**
- AC-129a: every agent has a voice, chosen from the provider's list on its page, and nothing can turn it off (AC-360b, AC-360e). *(Changed 2026-10-23)*

---

## Mobile, MCP & HQ integration

### US-130 — Pair a mobile device

As a member, I want to pair a mobile device, so that I can use the mobile app against this HQ.

**Acceptance criteria:**
- AC-130a: generating a pairing code produces a single-use code shown as a QR code and a copyable link.
- AC-130b: the code is valid for five minutes with a visible countdown and can be regenerated when expired.

---

### US-131 — Complete mobile pairing

As the mobile app, I want to exchange a pairing code for a session, so that the device is signed in.

**Acceptance criteria:**
- AC-131a: exchanging a valid code creates a long-lived device session and signs the device in.
- AC-131b: a used, expired, or unknown code is rejected with the corresponding reason.

---

### US-132 — ~~Generate the MCP key~~ *(Retired 2026-10-05)*

> **Retired 2026-10-05.** The org-wide key is gone; a person creates their own connection to hq instead (US-195). Its criteria are retired with it.

**Acceptance criteria:**
- AC-132a: ~~generating mints a key and shows it once with a warning it will not be shown again, plus a copyable client configuration.~~ *(Retired 2026-10-05)*
- AC-132b: ~~once a key exists, only its prefix and creation time are shown.~~ *(Retired 2026-10-05)*

---

### US-133 — ~~Re-issue the MCP key~~ *(Retired 2026-10-05)*

> **Retired 2026-10-05.** There is no org-wide key to re-issue; a connection is renewed or revoked by its person (US-195). Its criteria are retired with it.

**Acceptance criteria:**
- AC-133a: ~~re-issuing prompts a confirmation that the existing key stops working immediately.~~ *(Retired 2026-10-05)*
- AC-133b: ~~on confirm a fresh key is minted and shown once, and the old key is invalidated.~~ *(Retired 2026-10-05)*

---

### US-134 — Authenticate an MCP client

As an external MCP client acting for a person, I want to authenticate with that person's connection, so that I can reach the tools that person has allowed me.

**Acceptance criteria:**
- AC-134a: a request with a valid connection token is served; a missing, unknown, expired or revoked token is rejected.
- AC-134b: a tool outside the connection's permissions is refused, naming the permission to turn on.

---

### US-135 — Propose a workforce template via MCP

As an external MCP client, I want to propose a workforce template, so that a human can review and assemble it.

**Acceptance criteria:**
- AC-135a: I list available workforce templates and propose one by id.
- AC-135b: proposing creates an item awaiting review with the proposal attached and a review link.
- AC-135c: proposing an unknown template id returns a not-found error.

---

### US-136 — ~~Connect this site to an HQ instance~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** The browser-approval link to a central service was removed; a site now registers by device approval (US-179, US-183) or is paired by configuration (US-162). Its criteria are retired with it.

As an admin, I want to connect the site to HQ, so that it can be managed and aggregated centrally.

**Acceptance criteria:**
- AC-136a: I start a connection with a preset or custom HQ URL and am taken to HQ to authorize it.
- AC-136b: an invalid URL is rejected; starting a connection clears any existing one.
- AC-136c: the page tracks the connection advancing to active.

---

### US-137 — ~~Redeem an HQ invite~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** The browser-approval link to a central service was removed; a site now registers by device approval (US-179, US-183) or is paired by configuration (US-162). Its criteria are retired with it.

As an admin, I want to redeem an HQ invite, so that I can connect the site from an invite instead of a URL.

**Acceptance criteria:**
- AC-137a: I upload or paste an invite and see a preview of the HQ, organisation, sender, and expiry before submitting.
- AC-137b: an invalid invite shows an error; a valid one links the site and starts the connection.

---

### US-138 — ~~Cancel an in-flight HQ authorization~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** The browser-approval link to a central service was removed; a site now registers by device approval (US-179, US-183) or is paired by configuration (US-162). Its criteria are retired with it.

As an admin, I want to cancel a pending HQ connection, so that I can abandon a connection I started by mistake.

**Acceptance criteria:**
- AC-138a: cancelling removes a connection still being authorized while leaving an active connection untouched.

---

### US-139 — ~~Unlink or change the HQ connection~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** The browser-approval link to a central service was removed; a site now registers by device approval (US-179, US-183) or is paired by configuration (US-162). Its criteria are retired with it.

As an admin, I want to disconnect from HQ, so that I can detach the site or move it to another HQ.

**Acceptance criteria:**
- AC-139a: disconnecting, after confirmation, notifies HQ, clears the link, and stops the connection.

---

### US-140 — ~~Force an HQ reconnect~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** The browser-approval link to a central service was removed; a site now registers by device approval (US-179, US-183) or is paired by configuration (US-162). Its criteria are retired with it.

As an admin, I want to force a reconnect, so that I can recover a degraded HQ connection.

**Acceptance criteria:**
- AC-140a: triggering a reconnect restarts the HQ connection.

---

### US-141 — ~~View HQ connection and sync status~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** The browser-approval link to a central service was removed; a site now registers by device approval (US-179, US-183) or is paired by configuration (US-162). Its criteria are retired with it.

As an admin, I want to see the HQ connection and sync status, so that I can confirm the site is connected and in sync.

**Acceptance criteria:**
- AC-141a: I see the current status with the site's identity and the HQ instance.
- AC-141b: an active connection shows live per-entity sync totals, pending counts, and last sync times.

---

### US-142 — ~~Provision and broker a session for an HQ user~~ *(Retired 2026-09-26)*

> **Retired 2026-09-26.** The browser-approval link to a central service was removed; a site now registers by device approval (US-179, US-183) or is paired by configuration (US-162). Its criteria are retired with it.

As HQ, I want to provision a user and broker a session on this site, so that an HQ user can act on the site directly.

**Acceptance criteria:**
- AC-142a: provisioning ensures a site-local user exists for the HQ user, idempotently.
- AC-142b: brokering mints a real session for that user so the HQ-directed browser can call the site.
- AC-142c: requests without a valid connection token are rejected.

---

## Notifications

### US-143 — View my notifications

As a member, I want to see my notifications, so that I keep track of what needs my attention.

**Acceptance criteria:**
- AC-143a: I see my own notifications, those that need me first and the rest under Earlier, newest first within each, with dismissed ones excluded and read ones still visible.
- AC-143b: each is two lines and one action: what it is, then why, with its time and one button.
- AC-143c: a task appears once, by its latest request.
- AC-143d: a request leaves what needs me by itself once its run moves on or someone answers it.
- AC-143e: when a task done on my behalf stops and needs me, I am told, once.
- AC-143f: I approve a request with its one button, or open it in the panel to read what the agent wants to run and why, then approve or deny it.

---

### US-144 — Mark notifications read and dismiss them

As a member, I want to clear my notifications, so that I can manage what I have seen.

**Acceptance criteria:**
- AC-144a: what has been in view in the open panel is marked seen by itself, without my scrolling, and stays visible.
- AC-144b: I dismiss an earlier notification and it no longer appears in my list; one that needs me stays until it is handled.

---

## Responsive / mobile

### US-146 — Use HQ from a phone browser

As an operator away from my desk, I want HQ to work in my phone's browser, so that I can reach and direct my agent without the native app.

**Acceptance criteria:**
- AC-146a: on a phone-width screen the authenticated HQ app is single-column with no horizontal overflow.
- AC-146b: below 1024 px the rail gives way to one menu behind a hamburger, with each place's panel as its second layer; choosing a destination navigates and closes it (US-527). *(Changed 2026-12-05: one drawer)*
- AC-146c: Notifications and Runs are reachable at the top right of the phone's header and open full screen, closed from the panel's own header.
- AC-146d: table-style list views are readable on a phone (rows stack into cards); the desktop table layout is unchanged on large screens. *(No scenario since 2026-11-11: SC-222 retired with its component.)*
- AC-146e: the core remote loop — open chat, message an agent, view a board, open a task — is fully usable on a phone.
- AC-146f: the responsive work introduces no desktop regression — at large screens the full shell (the navigation inline, the screen bar and the screen, a panel beside the navigation) renders, not the phone's header and drawer.
- AC-146g: the Notifications and Runs buttons sit beside the logo on a wide screen and in the header on a phone; there is no top bar and no right rail.
- ~~AC-146h: on a phone, a place's facts and tools open as a full-screen page, and each tool as its own screen.~~ *(Retired 2026-10-18 — a place shows the same sections in the drawer on a phone; US-329)*

## US-147 — ~~Preview an agent's web app before it deploys~~ *(Retired 2026-11-02)*

> **Retired 2026-11-02.** The old preview, a process in the boundary's container served through hq, is gone. A live preview of a branch replaces it: US-416 to US-421. Its criteria are retired with it.

As an operator, I want to open a private URL and see the running web app the agent is building, so that I can review its work from anywhere before anything goes live.

**Acceptance criteria:**
- ~~AC-147a: starting a preview returns a private, unguessable URL surfaced in chat.~~ *(Retired 2026-11-02 — an app's address is its own and cannot be guessed, AC-416d)*
- ~~AC-147b: opening the URL serves the live app with hot-reload; an unauthorized requester is refused.~~ *(Retired 2026-11-02 — the app shows beside the conversation and reloads, AC-416b, AC-416c, AC-416d)*
- ~~AC-147c: the preview runs as a process inside its storage boundary's existing container, never in a second container, and publishes no port.~~ *(Retired 2026-11-02 — a live preview runs in a container of its own that binds only the branch's copy, AC-421a)*
- ~~AC-147d: idle previews are torn down automatically.~~ *(Retired 2026-11-02 — an unused live preview stops after its site's idle time, AC-420c)*

---

## US-148 — Operate a project's GitHub Actions from Agenthix

As an operator, I want to see and run my project's GitHub Actions workflows and manage their secrets from Agenthix, so that I can run deployments and operations without leaving the platform.

**Acceptance criteria:**
- AC-148a: I can see the project's GitHub Actions workflows and recent runs (status, run number, commit), each linking to the run on GitHub. *(Changed 2026-10-25: a connected workspace's About lists each GitHub workflow with its last run, AC-380e)*
- ~~AC-148b: I can trigger a workflow run from Agenthix.~~ *(Retired 2026-10-25 — there is no Run button for a GitHub workflow; one is started by an approved workflow, with `actions: write`, or on GitHub)*
- ~~AC-148c: I can set a secret value that is stored in GitHub; Agenthix keeps no copy and never displays the value.~~ *(Retired 2026-10-25 — a secret is kept in the place's Secrets and reaches GitHub only as an environment secret, through the approved `set-github-secrets` workflow, AC-376a, AC-382c, AC-382f)*
- AC-148d: I can see which secrets are set on the repo (name + last-updated) without ever seeing their values. *(Changed 2026-10-25: each also says whether it came from Secrets or was set outside HQ, AC-380e)*

> Approval/promotion of GitHub workflow *changes* is via GitHub's own PR review + branch protection, not Agenthix. *(Changed 2026-10-25: the platform's own workflows, which use a place's secrets, are approved in Agenthix, US-375.)*

## US-149 — Organise storage as files + workspaces per owner

As an operator, I want each project, product, program — and myself — to have a **files** area for documents plus the **workspaces** (code units) it owns, so storage has a clear, permanent home and the agent can work in the right place. *(Implements `adr-0039`.)*

- AC-149a: Each project, and I personally, have a **files** area for documents and notes; a product groups projects and owns no files of its own (AC-098b), and there is no wiki.
- AC-149b: I can create named **workspaces** owned by a project or by me and browse them in the place's Workspaces tool; a workspace's address opens it there. Ownership is permanent.
- AC-149c: I can connect a GitHub repo to a files area **or** a workspace (back up / connect) and disconnect it; Operations (Actions) run against the connected repo.
- AC-149d: I can find any workspace of my projects and of my own Chat in the Projects screen's **Workspaces** view, with its place (AC-253c).
- AC-149e: An agent works in the files area or workspace I point it at; what it builds is kept where it is owned and never orphaned.

## US-153 — Chat sessions are private to their owner

As a member, my 1:1 chat sessions with agents are readable by me alone, so that no other user — including an org admin — can open my conversations. Task sessions are agent activity on org work rather than private correspondence, so they are readable by the members of the project they belong to. (Decision recorded in ADR-0041.)

- AC-153a — Another user, whatever their role, cannot open my chat session or read its transcript.
- AC-153b — A task session is readable by the members of its project; someone who is not a member of that project cannot open it.
- AC-153c — Activity and run listings never include another user's chat-session runs.

## US-154 — My hq login works on an Execution Site

As a member, I sign in once on hq and an Execution Site trusts that identity without holding any accounts or passwords of its own, so that the site can act for me even when it runs on a different machine. (hq/site split spec §2/§2a.)

- AC-154a — The site accepts an hq-issued signed token as proof of identity and authorization, verified locally with no per-request call to hq.
- AC-154b — A long-running session keeps its authorization without interruption — renewal happens invisibly before expiry.
- AC-154c — If hq is unreachable at renewal time, in-flight work continues under the current authorization until it actually expires.

## US-155 — Register an Execution Site with my org

As an admin, I register the machines that run my org's agents, so that every project
and every personal chat has a known place to execute, and no unknown machine can join.

- AC-155a — I can see every Execution Site registered to the org, with its label, when it was registered, and whether it has connected yet.
- AC-155b — ~~I generate a one-time registration token for a new machine; it expires, and it stops working once used.~~ *(Retired 2026-09-26 — a site registers by device approval (US-179), not by a token)*
- AC-155c — ~~A new Execution Site presents that token once and receives a lasting credential of its own, generated at that moment and never retrievable afterwards.~~ *(Retired 2026-09-26 — a site registers by device approval (US-179), not by a token)*
- AC-155d — ~~Registering with a token that is expired, already used, or wrong is refused, and the refusal says nothing about which.~~ *(Retired 2026-09-26 — a site registers by device approval (US-179), not by a token)*
- AC-155e — I can revoke a registered site, after which its credential no longer works.
- AC-155f — Creating a project lets me choose which Execution Site it runs on — with no choice it goes on HQ's own built-in site — and the project records the site it was placed on.
- AC-155g — ~~My first chat that belongs to no project places my personal files on a site — chosen by me when the org has several, silently when it has one.~~ *(Retired 2026-09-26 — a first personal chat never prompts for a site; storage is placed once at the default site)*
- AC-155h — An access token issued for one Execution Site is not accepted by another.

---

## US-156 — Know that my Execution Sites are reachable

As an admin, I can see which of my org's Execution Sites are connected right now, so that
I know where work can run, and I am told plainly when it cannot.

- AC-156a — A machine can only join as an Execution Site by presenting the credential it was issued at registration; a revoked or wrong credential is refused.
- AC-156b — A machine whose connection protocol is two or more major versions from hq's, or that states none, is refused, told that is the reason and which side must upgrade, and shown in hq as needing an upgrade; one a major version apart still works.
- AC-156c — The registry shows each site as registered, online or offline, and when it was last heard from.
- AC-156d — I can ask a connected site to report its own details, and see the answer.
- AC-156e — Asking anything of a site that is not connected fails immediately with a plain reason, rather than waiting.

---

## US-157 — An agent acts only with borrowed authority

As an org member, when I chat with an agent it can do no more than I can do myself,
and when an agent runs unattended it can act only inside its task's project — so
granting an agent a tool never widens anyone's permissions.

- AC-157a — Chatting with an agent grants the conversation my role, nothing more.
- AC-157b — Unattended runs cannot perform org-level mutations at all.
- AC-157c — A workspace can limit which tools a run working in it may use — a guardrail for runs in that workspace, enforced by the platform's own tool check, that leaves runs working elsewhere in the project unaffected.
- AC-157d — Agent containers hold no permanent org-wide credential.
- AC-157e — An unattended run stays inside its task's project.

---

## US-158 — Org data is served to the execution layer, never reached into

As an org, the execution layer obtains org data only through hq's own authorized
interface — so moving execution to another machine never changes what a run can
reach, and no gate exists only in one transport's wiring.

- AC-158a — Every control-plane operation an agent's tools use is served by hq with authorization enforced in the service itself, identically over every transport.
- AC-158b — A site's calls are accepted only with its machine credential and a capability minted for that site.
- AC-158c — An unattended run cannot read or write outside its task's project, and an agent always acts as itself, across the whole tool surface.
- AC-158d — A person's role limits them identically in the browser and through an agent.
- AC-158e — A workspace's tool restriction is configurable, and invalid configurations are refused before they take effect.

---

## US-159 — Work runs where its data lives

As an org, every workspace and every agent is anchored to one Execution Site, work
is only arranged where those anchors agree, and a workspace's records live on the
site that holds its files — so nothing is scheduled onto a machine that lacks the
data, and no stale copy of that data exists anywhere else.

- AC-159a — Every workspace records which Execution Site holds it.
- AC-159b — ~~An agent lives on one Execution Site; joining a project or taking a task anchored to a different site is refused with an explanation.~~ *(Retired 2026-09-26 — a run is placed on the site that holds its storage, whichever agent runs it)*
- AC-159c — A person never chooses a "home site"; their files exist on whichever site they work on.
- AC-159d — A run's site is the site that holds its storage — its project's site, its workspace's recorded placement or the person's own placement — never a per-user setting.
- AC-159e — Workspace records live only on the owning site; hq keeps an index of where, never a copy.
- AC-159f — When a site is unreachable, its workspaces are explicitly unavailable — nothing serves stale data and no run widens.

---

## US-160 — A run's container reveals and reaches only what that run should

As an org, each storage location (one person's or one project's) has its own container, whose mounts are the whole of what a run in it
can reach and whose paths reveal nothing about the machine it runs on — so one person's
context can never leak into another's run, and losing write permission means losing it
at the filesystem, not by convention.

- AC-160a — Each storage location gets its own container, shared by the sessions working in it, torn down when idle and capped in memory and process count.
- AC-160b — An agent's memory of a person is delivered by hq into that person's own chat runs and nowhere else; unattended runs carry nobody's memory.
- AC-160c — No path visible inside a container or a prompt reveals the site's host directory layout.
- AC-160d — A run whose effective toolset has no write tools cannot modify mounted work locations, whatever the agent's approval.
- AC-160e — Project runs share the project's knowledge; what one agent writes there, others on the project can read, through the knowledge tools. *(Changed 2026-10-26 — knowledge is no longer a folder mounted into runs.)*

---

## US-161 — Agents execute on the Execution Site

As an org, my agents execute on my Execution Site while HQ remains the source of
truth for org data, so the execution layer can live on its own machine without a
second identity store or a second copy of my data.

- AC-161a — Starting agent work from HQ (chat message, task run) executes the run on the owning Execution Site; HQ acknowledges dispatch quickly and never waits on the channel for the run to finish.
- AC-161b — The runtime obtains control-plane data only through dispatch context or the authenticated data path — never by reading HQ's database directly — and tokens minted for one site are refused by another.
- AC-161c — When the site is unreachable, interactive work fails with an explicit error naming the site; queued task work holds and dispatches when the site reconnects; neither side serves stale runtime data.
- AC-161d — Chat privacy (owner-only) keeps being enforced by HQ from its own data even though transcripts live on the site.
- AC-161e — A dead or expiring seeded runtime credential is detected by the site and surfaced to an HQ administrator, instead of silently failing every run.
- AC-161f — The session copy stays consistent across the two databases: exactly one side writes each field, and a half-completed cross-database delete is detected, never silently orphaned.
- AC-161g — hq treats the site as untrusted on the push path: stream frames are validated before reaching any browser.

---

## Installing and first use (added 2026-09-26)

### US-162 — Start hq and its own site and see that they are connected

As a first-time installer, I want hq and the site that comes with it to find each other from the settings I gave them, so that I can tell at once that agents can run and know what to fix when they cannot.

**Acceptance criteria:**
- AC-162a: with the same secret in both settings files, the Execution Sites page shows the site as online within moments of starting, with no registration or approval.
- AC-162b: when they are not connected, the page says which case it is — no secret, a secret that is too short, the site not running, the site refusing to pair, hq's address unreachable from the site — with the fix.
- AC-162c: a missing required setting stops hq and names the setting, rather than leaving a broken page.
- AC-162d: the commands the screens and the guide give me for the site work as printed.
- AC-162e: hq creates its organisation, its own site record and the built-in Kernel agent at the first start, once, so there is an agent to talk to straight away.

---

### US-163 — Give the organisation model access *(Changed 2026-10-23: the keys are managed as providers, US-355; only AC-163d stays)*

As an admin, I want to give the organisation an API key, so that shared runs — tasks and project runs — can start.

**Acceptance criteria:**
- ~~AC-163a: the key I save is stored encrypted, is never shown back to me or anyone, and the page tells me a key is stored.~~ *(Retired 2026-10-23 — the organisation, project and person keys are gone; US-355)*
- ~~AC-163b: only an org admin can set the organisation's credential, only a project's admin a project's, and a person only their own; anyone else is told what is needed.~~ *(Retired 2026-10-23 — the organisation, project and person keys are gone; US-355)*
- ~~AC-163c: a credential is deleted with its owner — a person who is removed, a project that is deleted.~~ *(Retired 2026-10-23 — the organisation, project and person keys are gone; US-355)*
- AC-163d: I am told before I spend a sign-in code, or try to save a key, that the install cannot store it, and the guide says the secrets key is required.

---

### US-164 — Sign in with my Claude subscription

As a person, I want to use my own Claude subscription for my work, so that I do not need an API key.

**Acceptance criteria:**
- AC-164a: I am warned first that a subscription covers one person's own use, I accept, and I sign in on Claude's own page and paste back the code it gives me.
- AC-164b: I see that the login is stored and when it expires; nothing of it stays on the machine that helped me sign in, and if no site is connected I am told so.

---

### US-165 — ~~Know which credential a run uses, and be told when none is usable~~ *(Retired 2026-10-23 — US-359)*

As a person who starts runs, I want the credential rules to be predictable, so that a run does not fail for a reason I cannot see.

**Acceptance criteria:**
- ~~AC-165a: a run uses the model access of the person it is for, as US-269 sets out (AC-269a to AC-269d).~~ *(Retired 2026-10-23 — one rule chooses a model through a provider; US-359)*
- ~~AC-165b: a run with nothing usable is refused with a sentence, where I am looking, saying what to do and who can do it.~~ *(Retired 2026-10-23 — one rule chooses a model through a provider; US-359)*
- ~~AC-165c: an invited person who has not signed up is not counted; an account made by any route is.~~ *(Retired 2026-10-23 — one rule chooses a model through a provider; US-359)*
- ~~AC-165d: in a project chat and on a task I am told which credential will be used.~~ *(Retired 2026-10-23 — one rule chooses a model through a provider; US-359)*

---

### US-166 — Be warned when shared runs cannot start

As an admin, I want to be told when the organisation has no usable credential for shared runs, so that I fix it before anyone's task fails.

**Acceptance criteria:**
- AC-166a: I am told when no model works: the person who cannot talk sees a line under Home's message box, and an organisation admin sees a Needs attention item and a notice about the provider that stopped (AC-256e, AC-277a, AC-355g). *(Changed 2026-10-23)*
- ~~AC-166b: a subscription that has expired counts as missing, and the item says to sign in again.~~ *(Retired 2026-10-23 — only a person's own subscription can expire; US-359)*

---

### US-167 — Change or recover my password

As a person, I want to change my password and get back in if I forget it, so that I am never locked out of my own organisation.

**Acceptance criteria:**
- AC-167a: I change my own password by giving my current one.
- AC-167b: an admin makes a one-hour, one-use reset link for me, and I choose my own password through it; setting it ends every sign-in I had (AC-275b, AC-275c).
- AC-167c: a command on HQ's machine, `agenthix hq reset-password <username>`, makes the same link for any person, including the last admin; the first-admin link is never a way back (AC-276b).

---

## Roles, refusals and privacy (added 2026-09-26)

### US-168 — Know what my role lets me do

As any person, I want to be told what my role allows and why I was refused, so that I never guess.

**Acceptance criteria:**
- AC-168a: the invitation's accept page and my profile tell me my role and what it allows.
- AC-168b: I am not offered an act my role cannot do, or I am shown why it is disabled.
- AC-168c: a refusal says in plain words which role or membership is needed, on screen where I acted, and an action that fails never just re-enables its button.
- AC-168d: an account with no role record has the least authority, never more.

---

### US-169 — A project's Viewers read, but never start or change work

As a project's Viewer, I want to read what the agents did there, and be unable to start or change work in that project however I try.

**Acceptance criteria:**
- AC-169a: I cannot start a run in the project by any route, and I am told I am its Viewer and whom to ask.
- AC-169b: I cannot cause work there indirectly — putting a task in an agent's line, a start time, a routine, a workflow, a repository secret.
- AC-169c: I cannot stop, rename, delete or reconfigure a run, session, transcript, board, task or workspace of the project, nor approve; a Viewer comments on tasks, and what they cannot change is refused telling them which role it takes.

---

### US-170 — Agents and templates are shaped by admins

As an admin, I want to be the only one who shapes the organisation's agents and templates, so that they change by decision and are recorded.

**Acceptance criteria:**
- AC-170a: creating, renaming, deleting, stopping, changing and importing agents, and removing from the Library, need the admin role; the Library's skills and templates may also be written by its maintainers; the kernel agent stays protected.
- AC-170b: ~~each change to how an agent behaves is a new recorded version, and runs record the version they used.~~ *(Retired 2026-09-27 — an agent is one current definition edited in place, with no versions (ADR-0072); see AC-170c)*
- AC-170c: a change to an agent is saved in place and used by its next run, with nothing to publish; a run already under way keeps what it started with; each run records exactly which content it used.

---

### US-171 — Private projects stay private

As a person, I want a private project to be invisible to everyone not on its list, so that its work stays confidential.

**Acceptance criteria:**
- AC-171a: a non-member cannot open, run in, read or write anything of a project, anywhere, in any count; an open project shows a non-member only its preview.
- AC-171b: a private project's key, or a task key in it, answers exactly like one that does not exist.
- AC-171c: reading what I may not see never confirms it exists; acting on what I can see but may not change tells me what is needed.

---

### US-172 — Decide who is in a project

As a project admin, I want to decide who is in my project and whether it is open or private, so that the right people work in it.

**Acceptance criteria:**
- AC-172a: I decide members, their roles, the access setting, the agents and the repository; an org admin can add people, appoint an admin, file the project and delete it in any project they can see, and reads a private project only by taking it over, visibly. *(Changed 2026-12-04: joining it through Add people is no longer the way in, US-519.)*
- AC-172b: a project always has an admin, on every path that could remove one.
- AC-172c: I can make a project private when I create it, and I am told who loses access when I switch one.
- AC-172d: the New project dialog starts with only its people (*Who can see its tasks*), with me as its admin and first listed member.

---

### US-173 — Lose access when removed from a project

As an operator, I want to lose access the moment I am removed from a private project, and the organisation to know I have.

**Acceptance criteria:**
- AC-173a: once removed, or once the project turns private, I cannot send a message or start a run that touches it, including from an old chat.
- AC-173b: I can still read my own old chats there, which are mine alone.

---

### US-174 — See only what I may see, with numbers that agree

As a person, I want every page and number to match what I am allowed to open, so that nothing hidden leaks through a total.

**Acceptance criteria:**
- AC-174a: product, program and agent pages, and site lists and counts, include only projects I may open.
- AC-174b: ~~dashboard totals count only what I may open, and a machine that did not answer is named rather than counted as zero.~~ *(Retired 2026-10-13 — the dashboard is gone, and SC-403 with it; Today is organisation-wide and for admins only)*
- AC-174c: if I am on no project, the empty page says I have no access yet.

---

## Working with tasks (added 2026-09-26)

### US-175 — Follow a task to its outcome

As a person on a project, I want to see a task's state, why, and what the agent concluded, so that I can act on it.

**Acceptance criteria:**
- AC-175a: the task shows its column and, apart from it, what its agent is doing with it — not started, waiting, running, needs me, failed or finished — and the reason when it needs me, failed or is waiting, after a reload too.
- AC-175b: the task shows the agent's result, and I can always find the download control for an attachment.
- AC-175c: a task held for an unreachable or outdated site says so and runs by itself when the site returns.

---

### US-176 — Stop work that should not run

As a person, I want Stop to stop, so that a runaway does not go on spending.

**Acceptance criteria:**
- AC-176a: Stop halts the real run from every place that offers it, and the task then says it was stopped, not failed.
- AC-176b: an admin's stop-everything asks first, then reports how many runs it stopped and which machines it could not reach.
- AC-176c: stopping everything stops the runs and takes waiting tasks out of line, back to Not started, so nothing starts afterwards until someone runs it.
- AC-176d: I can cancel only my own chats' runs, and task runs in projects I belong to.

---

### US-177 — Never lose work by an accidental click

As a person, I want deleting anything of value to ask first, so that I never lose work by mistake.

**Acceptance criteria:**
- AC-177a: deleting a session, a workspace or a project asks me, names what will be lost, works without a mouse, and never pretends it worked when it did not.

---

### US-178 — Know when a machine cannot be reached

As a person, I want an unreachable machine to say so, so that I never mistake silence for "nothing there".

**Acceptance criteria:**
- AC-178a: every screen that reads from a machine says which machine is unreachable, revoked or needs an upgrade, instead of showing an empty list.
- AC-178b: anyone signed in can see whether each machine is online.
- AC-178c: the machines page explains each state in a sentence and names every cause it can know.

---

## Machines (added 2026-09-26)

### ~~US-179 — Approve a machine that wants to join~~ *(Retired 2026-12-29)*

As an admin, I want to approve a machine only when the person at it and I agree, so that no unknown machine runs my organisation's work.

**Acceptance criteria:**
- ~~AC-179a: I approve a request by typing the code shown on that machine; a wrong or used code gets one refusal; only admins can see or decide requests.~~ *(Retired 2026-12-29)*
- ~~AC-179b: I am shown what the machine says about itself beside what hq saw, and warned when it registered before.~~ *(Retired 2026-12-29)*

---

### US-180 — Revoke a machine's credential

As an admin, I want to cut off a machine at once, so that a lost or misbehaving machine is safe.

**Acceptance criteria:**
- AC-180a: revoking refuses the machine at once, fails its work with a stated reason, and tells me how many projects sit on it first.
- AC-180b: ~~rotating disconnects the old credential's holder and the machine reconnects with the new one unaided.~~ *(Retired 2026-10-21 — a machine's credential is never rotated; it gets a new one by leaving the fleet and joining again)*
- AC-180c: the machine that comes with hq cannot be removed or leave by any route, and every message about it says so.

---

## What agents remember (added 2026-09-26)

### US-181 — Control what agents remember about me

As a person, I want to see and curate what agents remember about me, so that nobody else can read it and it stays true.

**Acceptance criteria:**
- ~~AC-181a: what an agent knows about me is held in two layers — everything I've told any agent, and what only one agent knows — delivered to my chats, and never to tasks or other people.~~ Retired 2026-10-17 — see AC-323a.
- AC-181b: I can list my own memory, promote it and forget it, and nobody else can; an agent saves and forgets only what its scope allows (see AC-323c). *(Changed 2026-11-12: a person no longer adds, edits or pins a memory; the word is Forget.)*

---

## Owning an Execution Site machine (added 2026-09-26)

### US-182 — Install a site on my machine

As the owner of a machine, I want the site to refuse an unsafe setup and to expose nothing, so that I can lend the machine to my organisation safely.

**Acceptance criteria:**
- AC-182a: the site refuses an unsuitable data folder or Docker setup, says what is wrong and the fix, and never takes ownership of a folder it refused.
- AC-182b: a deployed site publishes no port and serves nothing that could register or reconfigure it.
- AC-182c: it comes back by itself after a reboot, keeps its identity, and the guide warns me not to delete it.

---

### US-183 — Register my machine with an organisation

As the owner of a machine, I want to join an organisation only when I and one of its fleet admins both agree, so that nothing binds my machine without me.

**Acceptance criteria:**
- ~~AC-183a: one command prints an address and a short code and waits; the machine joins only after I ran it and an admin approved; interrupting leaves nothing behind.~~ *(Retired 2026-12-29 — the site's command has no `register`: a machine joins HQ through its host service, with a one-time code a fleet admin makes in the Fleet Console)*
- ~~AC-183b: when it cannot finish it says what happened and what to do.~~ *(Retired 2026-12-29 — with AC-183a)*
- AC-183c: my credential never travels over plain http to a public address, and the connection to HQ never follows a redirect.
- AC-183d: when the machine that comes with hq cannot pair, the machine says why in its log and status.
- AC-183e: my machine's site has the name a fleet admin gives it, or my machine's, and no other site has the same, so it is not mistaken for another.

---

### US-184 — See my machine's status, and leave

As the owner of a machine, I want to know where it stands and to leave cleanly, so that I am never left guessing.

**Acceptance criteria:**
- AC-184a: status works with hq down, never prints a secret, and says in a sentence what is wrong and what to do next.
- AC-184b: if my machine was revoked while off, it tells me to register again, not that the network is faulty.
- AC-184c: unregistering tells hq, says what stays on the machine and how to remove it, and never claims a machine can leave when it cannot.
- AC-184d: it reconnects by itself when hq returns, reports an upgrade as an upgrade, and reports runs cut short by a restart as failed.

---

### US-185 — Know and limit what agents may do on my machine

As the owner of a machine, I want to know what the agents can reach and use, and to set limits, so that I accept the risk knowingly.

**Acceptance criteria:**
- AC-185a: the limits, their defaults and how to change them, and what containers can reach, are stated where I install the site.
- AC-185b: one place lists what is stored on the machine, my responsibilities and what to do if the credential leaks.
- AC-185c: the upgrade instructions say that runs in progress fail and how to let them finish.

---

## Agents defined once (added 2026-09-27)

### US-186 — Give every agent in a project or my own space a skill

As a project admin, or as a person in my own space, I want to place a skill once where every agent working there receives it, so that the conventions of that place do not have to be copied into each agent.

**Acceptance criteria:**
- AC-186a: a skill I place once in a project's shared skills folder reaches every agent working in that project, and one in my own space's folder reaches every agent working there for me.
- AC-186b: such a skill sits beside the agents' own skills of the same name and replaces none of them, and it never reaches an agent working somewhere else.

## Agents on their own schedule (added 2026-10-05)

### US-187 — ~~Turn on automation for a project, or for my own tasks~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** There is no automation switch, pulse or throttle; work starts only by an explicit act, see US-438 and US-439. Its criteria are retired with it.

As a project admin, or as a person in my own tasks, I want to turn on automation, so that the agents keep their queued tasks moving without anyone pressing Run.

**Acceptance criteria:**
- ~~AC-187a: automation is off until I turn it on, and no agent wakes itself — nothing starts by itself except through automation, a start time or a routine.~~ *(Retired 2026-11-08)*
- ~~AC-187b: I can only make a value stricter than the organisation's — a lower depth or queue limit, the throttle on, a longer interval, a smaller batch — and I see where the organisation limits my choice.~~ *(Retired 2026-11-08)*
- ~~AC-187c: with it on, each agent works through its own queued tasks one at a time, highest priority first, starting the next as soon as one ends, while different agents work in parallel.~~ *(Retired 2026-11-08)*
- ~~AC-187d: I can turn the throttle on, so that agents' tasks start in rounds with a gap between them; it is off by default, a task queued after a quiet spell starts at once, and a restart does not reset the gap.~~ *(Retired 2026-11-08)*

---

### US-188 — Set the organisation's automation limits

> **Criteria a, b retired 2026-11-08.** The organisation sets only the maximum depth and whether agents may set start times; see US-444. Criterion c stands.

As an admin, I want to set how far automation may go in the organisation, so that no project can let agents do more than I have allowed.

**Acceptance criteria:**
- ~~AC-188a: I can turn automation off for the whole organisation in one place, and every pulse, scheduled start and routine round stops at once and cannot be turned back on by anyone below me; settings and queues are kept.~~ *(Retired 2026-11-08)*
- ~~AC-188b: I set the maximum depth, the queue limit, whether every project must throttle, the interval, the batch size and whether agents may set schedules when asked; each is where projects start and the furthest they may go.~~ *(Retired 2026-11-08)*
- AC-188c: I set the organisation's run limits and how long finished tasks stay on a board; the first is the furthest a project may go, the second only where projects start.

---

### US-189 — Follow what automation is doing

> **Criteria a, b, c, e, f retired 2026-11-08.** The execution state, the Workroom and Runs replace them; see US-437, US-439 and US-440. Criterion d stands.

As a member of a project, I want to see why a task has not started and what automation did, so that waiting never looks like a fault and I can step in.

**Acceptance criteria:**
- ~~AC-189a: a task's run state is set by the system alone and never by an agent; however an agent moves the task, the end of its run settles it and starts the agent's next queued task.~~ *(Retired 2026-11-08)*
- ~~AC-189b: work agents cause is bounded — a task an agent queues in an unattended run counts one step deeper, and past the project's maximum depth it is created but waits for a person, and the agent is told.~~ *(Retired 2026-11-08)*
- ~~AC-189c: agents may hold only so many queued tasks in a project; past that, a task they create waits for a person and the agent is told. A queued task says why it waits.~~ *(Retired 2026-11-08)*
- AC-189d: I can run a task again over a failed or blocked run, or dismiss it back to no run pending.
- ~~AC-189e: the board updates by itself whenever a task's run state changes.~~ *(Retired 2026-11-08)*
- ~~AC-189f: the project's Automation tool says how much is running and in line, when the next round may begin, and what is stuck and how to fix it.~~ *(Retired 2026-11-08)*

---

### US-190 — Limit what one run can do

As an admin, or as a project admin for my project, I want every run to be limited, so that a loop or a stuck run cannot go on for ever.

**Acceptance criteria:**
- AC-190a: every run, a chat included, stops after the time limit; a project may only shorten the organisation's.
- AC-190b: a run nobody started by hand — from automation, a start time, or an agent's `run_task` — also stops after the turn limit; a run a person started has only the time limit.
- AC-190c: the limits hold even if hq restarts, and a stopped run says which limit stopped it and its task needs me rather than retrying.
- AC-190d: when a machine is running as many runs as it allows, the next waits for a slot and its task says so.

---

### US-191 — Start a task at a time I choose

As a person, I want a task to start at a time I set, so that it begins when I expect without my pressing Run.

**Acceptance criteria:**
- AC-191a: the task starts once, at its time, as if I had pressed Run, in whichever column it is; until then it is Waiting, and if it has no agent it says so.
- AC-191b: nothing but its time starts it: no column, board or switch starts it earlier, and clearing the time takes it out of Waiting.
- AC-191c: only the person the task is done for, or an admin of its project, can set or change a start time.

---

### US-192 — ~~Keep a routine going~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** A routine is a repeatable run, not a round of tasks; see US-441 and US-442. Its criteria are retired with it.

As a person, I want a routine that keeps the next round of repeating work ready, so that work I do every week is on the board before I need it.

**Acceptance criteria:**
- ~~AC-192a: I set a schedule and a task template, and the routine creates its first round, then the next as each round's time comes, so one round is always waiting.~~ *(Retired 2026-11-08)*
- ~~AC-192b: a round with an agent starts at its time whatever its column (AC-261a).~~ *(Retired 2026-11-08)*
- ~~AC-192c: I can edit a routine, pause it, delete it, skip the waiting round by deleting it, or unlink a round.~~ *(Retired 2026-11-08)*
- ~~AC-192d: I can make an existing task a routine from its page.~~ *(Retired 2026-11-08)*
- ~~AC-192e: if I lose access to the project, the routine pauses and its round is blocked until a project admin takes it over.~~ *(Retired 2026-11-08)*
- ~~AC-192f: a routine opens inside its place's Automation tool and the Routines view lists routines across places (AC-262a, AC-262e).~~ *(Retired 2026-11-08)*

---

### US-193 — Answer for the work done on my behalf

As a person, I want to be the one asked when work done for me needs a decision, so that agents never act for nobody.

**Acceptance criteria:**
- AC-193a: every task records the person it is done for, and who queued it, however it came about.
- AC-193b: when a run I started, or one done for me that nobody started, asks for a tool it was not allowed, I am notified with a link to the request, and anyone on the project who may start runs can approve it.
- AC-193c: if I lose access to a project, my unfinished tasks there that have an agent, a run or a start time are blocked at once with a reason, until someone who works in the project gives them to someone else; they are never given to anyone automatically.

---

### US-194 — Have a project of my own tasks

As a person, I want a private project for my own tasks, so that scheduled and repeating work for me has somewhere to live.

**Acceptance criteria:**
- AC-194a: I have one from the day my account exists, named "Personal" (it was called "My tasks"), with a board ready to use.
- AC-194b: it is private to me, I cannot add others, leave it or delete it, and its tasks stay on its own board.
- AC-194c: its runs are mine — my storage, my credentials, my agent settings — and nobody else can see them.

---

### US-195 — Connect my own tools to hq

As a person, I want to connect my own tool, such as my own coding assistant, to hq, so that it can read and change my work as me and no more.

**Acceptance criteria:**
- AC-195a: I create a connection with a name, the permissions I choose (reading only by default), all my projects or a list, and an expiry; its token is shown once.
- AC-195b: I see my connections with their permissions, projects, last use and expiry, and can renew or revoke any at once; nobody else can see or change them.
- AC-195c: a connection acts as me with my current role and my projects, narrowed by its own permissions; what it changes is recorded as done by me through it.
- AC-195d: an unknown, expired or revoked connection, and the retired organisation key, are refused alike.

---

### US-196 — Have agents read times in my timezone

As a person, I want agents to understand a time I say in my own timezone, so that "tomorrow at nine" means my nine.

**Acceptance criteria:**
- AC-196a: my timezone is taken from my browser until I choose one, and I can clear my choice.
- AC-196b: a time an agent sets for me is read in my timezone unless it names another, and agents are told my local date and time.

---

### US-197 — Have finished tasks tidy themselves

As a project admin, I want finished tasks to leave the board by themselves, so that routines and busy boards do not bury the live work.

**Acceptance criteria:**
- AC-197a: a task that has sat in a done column with nothing pending for longer than my project's setting (off, 1, 7 or 30 days) is archived, still searchable; the organisation's setting is only where projects start.

---

### US-198 — Ask an agent to start or schedule work

As a person, I want to ask an agent in my chat to start a queued task or to set a time or a routine, so that I can arrange work by talking.

**Acceptance criteria:**
- AC-198a: an agent can start a task only in a run I started, in my own project; the run it starts is limited like any unattended run and cannot start others.
- AC-198b: an agent can set a start time or a routine only when I asked it, only where the project lets agents set schedules, and only in a run I started; it does so on my behalf, and never from automation.

---

## Conversation-first hq (added 2026-10-07)

A **place** is where a conversation belongs: a project, or my own space, shown as **Chat**. Its **tools** — tasks, boards, runs, automation, files and the rest — sit beside the conversation.

### US-199 — Pin what I come back to

As a member, I want to keep the projects, boards and agents I use in my navigation, so that I reach them in one click on any device.

**Acceptance criteria:**
- AC-199a: I pin and unpin a project, a board or an agent from its header; my pins follow me to any device, and nobody else sees them.
- AC-199b: my pins show with their avatars, in the order I choose with the earlier and later buttons while I edit them on the Projects page. *(Changed 2026-10-18: they are in the foot's Pinned row and its list, US-329)*
- AC-199c: a pin to something I can no longer see is not shown, and I cannot pin what I may not see.
- AC-199d: a project and a board have an avatar of their own even when nobody has chosen one.

---

### US-200 — Talk about a project in the project

As a member of a project, I want my conversations about a project to live in it, so that I pick them up where the project's work is.

**Acceptance criteria:**
- AC-200a: a project's Conversations section lists my conversations there, grouped by day, with a filter by agent and a search. *(Changed 2026-10-18: a project opens on its Overview, US-329)*
- AC-200b: the message box at the bottom starts a conversation with my primary agent — the project's default when mine is not on the project — or one I pick, and opens it. *(Changed 2026-10-18: it began with the project's default agent)*
- ~~AC-200c: a project's conversations use only that project's agents.~~ *(Retired 2026-10-18 — it described chat sessions; a conversation held in hq keeps the same rule, as AC-316a's scenario says)*
- ~~AC-200d: nobody else sees my conversations in a project.~~ *(Retired 2026-10-18 — it described chat sessions; a conversation held in hq is private to its person by its home's rule)*
- AC-200e: a conversation opens beside the page, in the dock; I rename it in place, its message box names its agent, and a closed one lets me start a new one in the same place. *(Changed 2026-10-18: it replaced the list; US-330)*

---

### US-201 — Keep a place's state and tools beside the conversation

As a member, I want a place's facts and tools beside my conversation, so that I can check or change the work while I keep talking.

**Acceptance criteria:**
- AC-201a: an agent's Overview shows its facts and its sections in groups, with a count where there is one, and each opens that section; a project's sections, with their counts, are in the left panel. *(Changed 2026-10-18: the tools panel is gone; a place's sections are in the left panel, US-329)*
- AC-201b: when the first agent is added to a project, it becomes the project's default agent.
- AC-201c: a project may name a lead, shown in its facts, who has no rights of their own.
- AC-201d: Run all starts every queued task in the place, and Stop all stops the place's runs and queued work after asking me.
- ~~AC-201e: on a phone, the facts and tools open as a full-screen page.~~ *(Retired 2026-10-18 — a place shows the same sections in the drawer on a phone; US-329)*

---

### US-202 — ~~Choose how the conversation and the tools share the screen~~ *(Retired 2026-10-18)*

> **Retired 2026-10-18.** The layout control and its four layouts are gone: a place's section fills the canvas and one conversation is docked beside every page (US-329, US-330). Its criteria are retired with it.

As a member, I want to give the conversation or the tools the room, so that I can read either comfortably.

**Acceptance criteria:**
- ~~AC-202a: one control offers four layouts: the conversation alone, side by side, the tool in focus, and the tool alone.~~ *(Retired 2026-10-18)*
- ~~AC-202b: my choice is remembered for me, on every device.~~ *(Retired 2026-10-18)*

---

### US-203 — Have a space of my own, shown as Chat

As a person, I want one place of my own for conversations and work that belong to no project, so that I can ask any agent anything without choosing a project first.

**Acceptance criteria:**
- AC-203a: in Chat I can talk to any agent in the organisation, and the conversation works in my own storage.
- AC-203b: Your space has my own tasks, boards, runs, automation, files, workspaces, Vault and Settings as its sections, an Overview of my work, and says which site holds my storage once it has one; Chat lists its conversations. *(Changed 2026-10-18: Chat had them beside it)* *(Changed 2026-11-12: Your space is a project place, with Settings and a Vault; it cannot be renamed or deleted.)*
- AC-203c: links into my personal project lead to Your space. *(Changed 2026-10-18: a chat from before no longer opens; they led to Chat)*

---

### US-204 — Start from Home

As a member, I want Home to be where I start talking, so that I can get going at once and see whether anything waits on me.

**Acceptance criteria:**
- AC-204a: Home greets me, and my first message, in the chat beside it or in the box at its foot while the chat is hidden, starts a conversation in my own space with my primary agent and opens it beside Home. *(Changed 2026-10-18: not the agent I used last; and it opens in the dock, Home staying)*
- AC-204b: it tells me how much needs me, runs now, is late and is due this week, each opening where I deal with it.
- ~~AC-204c: it lists my most recent conversations from every place, each naming its place.~~ *(Retired 2026-10-18 — Jump back in listed chats only and is gone; a list across places is later work)*

---

### US-205 — ~~Check, pause and shape a place's automation~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** The Automation tool is gone; see US-439 and US-441. Its criteria are retired with it.

As a project admin, or as a person in my own space, I want to see at a glance whether automation is running and what it will do, so that I can pause it or change what starts work.

**Acceptance criteria:**
- ~~AC-205a: I see whether automation is running and can pause or resume it; pausing stops new automated starts only.~~ *(Retired 2026-11-08)*
- ~~AC-205b: I see what is running and in line now, anything stuck with its fix, and what will start later, in time order.~~ *(Retired 2026-11-08)*
- ~~AC-205c: I reach the routines and the rules — the limits with the organisation's maximum, and the columns that start work — from the same tool.~~ *(Retired 2026-11-08)*

---

### US-206 — Act on a place's tasks beside the conversation

> **Criteria a, b retired 2026-11-08.** The Tasks list counts task states and the Workroom shows runs; see US-445 and US-439. Criteria c, d and e stand.

As a member, I want a place's tasks beside the conversation, so that I can act on what needs me and see what is being worked on without leaving it.

**Acceptance criteria:**
- ~~AC-206a: the Tasks tool groups the work as Needs you, Working on and Up next, each task with its one action.~~ *(Retired 2026-11-08)*
- ~~AC-206b: I add a task by its title into the backlog, and reach Backlog and Done from the top.~~ *(Retired 2026-11-08)*
- AC-206c: a task shows what waits in its session, its comments and its facts, with one action for its state; reached from anywhere but the tool, it opens as its own page.
- AC-206d: I open the task's session beside the conversation and send into it.
- AC-206e: Your tasks lists the tasks done on my behalf in every project, grouped the same way.

---

### US-207 — Work on a shared task on equal footing

As a member of a project, I want to step into a task's work as an equal with my colleagues, so that a task is the project's and not one person's.

**Acceptance criteria:**
- AC-207a: anyone who works in the project — its Members and Admins — can send into a task's session and start, interrupt or stop its run; its Viewers and Planners do not see it; a message into an idle session starts a run.
- AC-207b: every message in a session shows who sent it.
- AC-207c: a run I start is on my behalf: my access is checked first, and its requests come to me.
- AC-207d: anyone on the project who may start runs can approve a task's request, whoever it is for.
- AC-207e: the agent reads the comments written since its last run on the task.
- AC-207f: a run's record says who stopped or interrupted it.

---

### US-208 — See my runs

As a member, I want to see the runs I started or that work for me, so that I know what agents are doing for me and can step in.

**Acceptance criteria:**
- AC-208a: the Runs panel groups my runs as Waiting for you, Running, Queued and Finished, each in two lines with one action — Approve, Stop or Cancel.
- AC-208b: I narrow it to the runs I started or those done on my behalf; a run says who started it only when it was not me; opening one takes me to its task or conversation.
- AC-208c: a run waiting for me is approved from the panel, the same request as in Notifications, and answering it in one clears it in the other.
- AC-208d: All runs opens a screen of them, where an admin can stop every run in the organisation.

---

### US-209 — Read hq in light or dark

As a member, I want to choose a light or a dark look, so that hq is comfortable where I work.

**Acceptance criteria:**
- AC-209a: hq is light unless I choose dark, and my choice is remembered in this browser.

---

### US-210 — Keep my settings apart from the organisation's

As a member, I want my own settings in one place and the organisation's elsewhere, so that I find mine without wading through what only admins change.

**Acceptance criteria:**
- AC-210a: Settings is one page of my own — profile, appearance, conversations, my primary agent, my Claude subscription, which models may run for me, my memory, my phone and connections, and signing in — with nothing for admins. *(Changed 2026-10-23)*
- AC-210b: I change my password by typing my current one and the new one twice; everywhere else I was signed in is signed out, and here I stay signed in.
- AC-210c: an admin finds the organisation's settings and what HQ runs on under Manage organisation (US-358); anyone else is told only admins can see them. *(Changed 2026-10-23)*
- AC-210d: the Organisation page groups its entries as the workplace — People, Agents, Teams, Products, Programs and Library — and, for an admin, Needs attention, Today, Where it runs and Settings, showing me only those I may open.

---

## Boards, plans and the timeline (added 2026-10-12)

The unit *Agenthix is usable — every screen reviewed* (adr-0097, adr-0098). A board is a lasting workflow of a project, not a cycle that ends; a task's plan is kept apart from the time an agent starts it. Written from the finished code at the close of the unit.

### US-220 — ~~Keep every task on a board that lasts~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** Boards are saved views and a task is on none; see US-430 and US-435. Its criteria are retired with it.

As a member, I want every task of a project on a board that does not end, so that work is never lost between cycles and I always know where a task is.

**Acceptance criteria:**
- ~~AC-220a: every project has Project Tasks, made with it, and a task is always on a board: a task made without naming one lands in Project Tasks' Backlog, by whatever route it was made — the form, an agent's tool, a connection or a routine.~~ *(Retired 2026-11-08)*
- ~~AC-220b: Project Tasks cannot be renamed, given other columns, archived or deleted by anyone, and has no column that starts work.~~ *(Retired 2026-11-08)*
- ~~AC-220c: every board has a Backlog besides its columns; a task in it is waiting to be placed and starts nothing; I cannot name a column "Backlog".~~ *(Retired 2026-11-08)*
- ~~AC-220d: I move a task to a column of its board, to its board's Backlog, or to another board, where it lands in that board's Backlog; a column the board does not have is refused, naming the ones it has.~~ *(Retired 2026-11-08)*
- ~~AC-220e: a board is archived instead of completed: an archived board is read-only and listed only when I ask, and can be brought back; deleting a board sends its open tasks to Project Tasks' Backlog, withdrawing any run queued for them, and its done tasks to Project Tasks' Done.~~ *(Retired 2026-11-08)*
- ~~AC-220f: next to a board's own Backlog I can show the Backlogs of the project's other boards, and my choice is remembered for me.~~ *(Retired 2026-11-08)*

---

### US-221 — ~~Run work in sprints~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** A sprint belongs to the project; see US-436. Its criteria are retired with it.

As a member, I want a board of sprints I can finish one at a time, so that a team can work in short rounds without losing what was not finished.

**Acceptance criteria:**
- ~~AC-221a: a Sprints board starts in Sprint 1, of the length I asked for (two weeks if none); a task placed in one of its columns is in the current sprint, one in its Backlog is in none, and the columns show the current sprint's tasks.~~ *(Retired 2026-11-08)*
- ~~AC-221b: Finish sprint makes me choose where the unfinished tasks go — the next sprint or the Backlog — and offers no default; the done tasks stay recorded in the finished sprint.~~ *(Retired 2026-11-08)*
- ~~AC-221c: the next sprint starts the day the last was finished, with the same length; unfinished tasks sent to the Backlog have their queued runs withdrawn; finishing twice at once finishes it once.~~ *(Retired 2026-11-08)*
- ~~AC-221d: I can name a sprint, which keeps its number ("Sprint 12 · Pricing push"), and read past sprints and their tasks.~~ *(Retired 2026-11-08)*
- ~~AC-221e: a Viewer of the project can finish and rename nothing.~~ *(Retired 2026-11-08)*

---

### US-222 — Plan a task with dates, epics and milestones

As a member, I want to give a task a plan — a start day and a finish day — and group tasks into epics and milestones, so that I can see when work is meant to happen without starting it.

**Acceptance criteria:**
- AC-222a: a task's plan is its start day and finish day, set or cleared by day, apart from the time an agent starts it; a finish before the start is refused.
- AC-222b: changing a plan, a parent or a milestone never starts, stops, queues or moves a run; only someone who plans the project (a Planner, Member or Admin) may change it.
- AC-222c: a task has at most one parent, any task in any project I can open, and any task may have a milestone, in any project I can open (US-530, US-533).
- AC-222d: deleting a milestone keeps its tasks and deleting a parent keeps its subtasks.
- AC-222e: a task's span is its own plan, else the span of its subtasks' plans, and nothing when neither has one.
- AC-222f: on a task I read and change the plan, the parent, the milestone and what it waits on, and read the server's refusal when a rule is broken; someone who may not plan reads them only.
- AC-222g: an agent reads and sets views, sprints, plans, epics and milestones through its tools, under the rules the browser applies to the person it works for, and a plan that breaks a rule creates nothing.

---

### US-223 — ~~See and work a project's boards~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** Boards are saved views with kinds and filters; see US-435. Its criteria are retired with it.

As a member, I want a Boards tool in a project, so that I see every board and move work across them.

**Acceptance criteria:**
- ~~AC-223a: the tool lists Project Tasks first, marked Default, then the other boards, each with its columns' counts, its Backlog count, how many tasks need a person, and its current sprint and days left; archived boards are behind a button with their count.~~ *(Retired 2026-11-08)*
- ~~AC-223b: New board asks for a name, Workflow or Sprints, and columns from a template, in place, and waits for a name.~~ *(Retired 2026-11-08)*
- ~~AC-223c: an open board shows its columns side by side with room, stacked with the Backlog first and Done folded when narrow, and as chips on a phone; each card shows its key, title, agent and state, and opens the task.~~ *(Retired 2026-11-08)*
- ~~AC-223d: a column that starts work says so and I switch it from the column's own menu; Project Tasks has none.~~ *(Retired 2026-11-08)*
- ~~AC-223e: a card's menu moves it to another column, the Backlog or another board; Edit columns, Archive and Delete are under the board's menu, and Project Tasks offers none of them; a Viewer is offered no change.~~ *(Retired 2026-11-08)*
- ~~AC-223f: Edit columns refuses a column named Backlog and refuses to remove a column that still holds tasks.~~ *(Retired 2026-11-08)*
- ~~AC-223g: I can fold the Backlog away and my choice is remembered for that board.~~ *(Retired 2026-11-08)*
- ~~AC-223h: the tool's screens are in the address, so a link opens the same board, view or task.~~ *(Retired 2026-11-08)*

---

### US-224 — See the project's work over time

As a member, I want a timeline of planned work, so that I see what is planned, running and due, and can move it.

**Acceptance criteria:**
- AC-224a: the timeline shows the roadmap's milestones, each a flag on its date, with their epics and initiatives under them, down to every subtask I can see, and the tasks in none of them; in one project's, its sprints too. *(Changed 2026-12-14: the timeline is the roadmap's)*
- AC-224b: it reads at Week, Month or Quarter scale; a plan is a bar from its first to its last day, a date alone a mark with the date, what has subtasks a lighter bar over theirs; in one project's, for who sees the work, a start time is a marker and the runs are darker slices. *(Changed 2026-12-14: the timeline is the roadmap's)*
- AC-224c: I drag a bar to move the plan, an end to change one end, a start-time marker to change only the start time; a routine's round, an epic whose span comes from its tasks, and anything I may not change cannot be dragged.
- AC-224d: clicking a bar opens the task; a drag does not.
- AC-224e: when the runs could not be read, or older work is left out, it says so quietly.
- AC-224f: on a phone the same rows stand without the chart, each with its dates in words. *(Changed 2026-12-14: the timeline is the roadmap's)*
- AC-224g: the timeline is the roadmap's third view, of one project or of all; the address a project's own Timeline had opens it there. *(Changed 2026-12-14: it was a section of a project)*

---

## Agents in projects and in the organisation (added 2026-10-12)

An agent's state is kept per project and across projects (adr-0062 as amended by the unit).

### US-225 — Assign agents to a project and remove them

As a project admin or an organisation admin, I want to assign agents to a project and remove them, so that a project has the agents it needs and nothing is orphaned.

**Acceptance criteria:**
- AC-225a: a project's admin assigns an agent to it; an organisation admin assigns to any project, including a private one they are not in, but never to a person's own space; anyone else is refused.
- AC-225b: removing an agent makes me choose what happens to its open tasks and routines there — another agent of the project, or no agent — and removes nothing without the choice.
- AC-225c: removal leaves its done tasks and everything in other projects alone, and is a project admin's alone.
- AC-225d: removing the project's default agent also makes me choose the new default, or none.

---

### US-226 — Work with a project's agents

As a member, I want an Agents tool in a project, so that I see what each agent is doing here and give it work.

**Acceptance criteria:**
- AC-226a: the list names what every agent follows, what each is doing — needs you, running, or idle with what starts next — its tasks here by state and its model, marked when narrowed here; the whole row opens the agent.
- AC-226b: an opened agent shows In this project to every member, with Edit and Remove from this project for the project's admin only, and Permissions here to every member; an agent that is here only through a team offers no Remove.
- AC-226c: I start a conversation with the agent, or give it a task with the title typed, from the agent.
- AC-226d: ＋ Assign is offered only to those who may assign, and lists the organisation's agents that are not here.
- AC-226e: a project I am not in answers as missing, and so does an agent that is not assigned to it.
- AC-226f: the agent's instructions here are the organisation's, then the project's AGENTS.md, skills and the agent's own file, each opening in Files.

---

### US-227 — Know an agent from where I am

As a member, I want to open an agent's card wherever I meet it and use it where I am, so that I do not have to find it first.

**Acceptance criteria:**
- AC-227a: an agent's name or picture opens its card beside what I tapped (a sheet on a phone), showing who it is, what it is doing, its projects and its model, closing on Escape or a click outside.
- AC-227b: in a project the card offers Permissions here and Its tasks here with their counts, and New conversation opens the project's message box with the agent picked; in Chat it offers Your permissions in Chat; elsewhere New conversation opens Chat's message box with the agent picked; Open its place goes to the agent. *(Changed 2026-10-18: Your conversations with it is gone)*
- AC-227c: an agent's place shows a box to start a conversation with it, and its tools: Now, Projects, Runs, Usage, Your instructions, Memory and Your settings. *(Changed 2026-10-18: my conversations with it from every place are no longer listed)*
- AC-227d: Usage shows two rows, mine and the organisation's, each with its estimate, saying when a model had no price.
- AC-227e: Chat's Agents fact and tool list the organisation's agents, each opening in the panel.
- AC-227f: the Agents and Projects screens share one card: a cover and avatar, name, a line, what it is doing led by its state, its facts and one action; on a phone a compact row of three lines.

---

### US-228 — Manage the organisation's agents

As an organisation admin, I want Organisation › Agents, so that I see every agent, where it works, and what it costs.

**Acceptance criteria:**
- AC-228a: only an organisation admin sees it; anyone else is told so and sees nothing of it, and nothing is shown while the role is not yet known.
- AC-228b: an agent's page holds its instructions, skills and settings, each with Edit, its permissions summary, the projects it is in with Assign, and usage by project.
- AC-228c: the projects listed are those I am a member of; every other project it is in that is not personal is counted without being named, and of personal projects only my own are counted, never another person's. *(Changed 2026-12-04.)*
- AC-228d: Assign offers only the projects I am a member of, never a person's own space.
- AC-228e: ⋯ offers Stop its runs and Delete; the built-in agent cannot be deleted.
- AC-228f: usage is counted for a run's person, its project and the organisation, within the period, priced by model; a project I am not on gives me no usage, and private projects I am not on are summed into one line without being named.

---

## Membership, people and leaving (added 2026-10-12)

Membership is the only gate (adr-0099); leaving deactivates and erasing is separate (adr-0100).

### US-229 — Be in a project to work in it

As a member, I want only those listed in a project to act in it or read its work, so that a project's work is its people's.

**Acceptance criteria:**
- AC-229a: in an open or a private project only a listed member reads its work or acts in it; an organisation role gives no access to it.
- AC-229b: an organisation admin does not reach a private project they are not in, except to take it over, visibly (US-519). *(Changed 2026-12-04: adding themselves through Add people is no longer possible.)*
- AC-229c: a person's own project is theirs alone while they are here.
- AC-229d: reading something I may not see answers as if it did not exist, in the same words.
- AC-229e: nobody joins a project by themselves: where its tasks are open to me I see them as a Viewer, and the work comes only from being added by one of its admins (US-538).
- AC-229f: I can leave a project, my open tasks there waiting; never as its last admin.
- AC-229g: Projects lists the projects whose tasks are open to me (open to the organisation, or open to a space I am a member of) and the private ones I am in, marking which I am in. *(Changed 2026-12-04: it listed every open project before spaces.)*

---

### US-230 — Look after a project's people

As a project admin, I want to add people, change their roles and remove them, so that the right people work in the project.

**Acceptance criteria:**
- AC-230a: People in a project lists its members, admins first, each with their role, what waits on them and what they are doing; a project always has an admin.
- AC-230b: I add people from everyone still in the organisation, searching by name or @handle, as Member, Viewer or Admin; an invitation is offered only to those who may invite.
- AC-230c: an organisation admin manages the people of any project they can see; in a private project they are not in they can do nothing, but take it over (US-519).
- AC-230d: removing someone makes me choose where their open tasks go — a member I pick or waiting — and removes nobody without the choice; the last admin cannot be removed, demoted or made a Viewer.
- AC-230e: someone who is here only through a team cannot be changed or removed from the project, and the page says where to change it.
- AC-230f: ending someone's access tells each site holding their home, leaves their tasks waiting, and never blocks on a slow site.
- AC-230g: I read a person's card — who they are, their local time, the projects we share and their place here — from their picture.
- AC-230h: a person's name and picture are set by them or an organisation admin; before they set a name, their login name shows; an erased person reads as a former member.

---

### US-231 — Look after the organisation's people

As an organisation admin, I want Organisation › People, so that I see everyone, invite people and decide who stays.

**Acceptance criteria:**
- AC-231a: it lists everyone with their state, those here first and those who left at the foot, with a search by name or handle, and the invitations waiting before those earlier.
- AC-231b: one person shows their organisation role as Admin or Member (never changeable for myself), their profile, and the projects I can see with their role, Viewer among them and open tasks; private projects I am not in are counted, not named.
- AC-231c: it says who invited a person, and that someone came in from HQ's machine when so.
- AC-231d: I invite with an organisation role and projects as chips; the invitation names who it is for, keeps only projects I can see, and accepting it joins each as a Member, skipping any deleted since.
- AC-231e: Reset password makes a one-time link only when asked, and warns when its address works only on this machine.
- AC-231f: anyone who is not an organisation admin sees nothing of it.

---

### US-232 — Remove someone from the organisation, and erase them

As an organisation admin, I want to remove a person, bring them back, or erase them, so that leaving deletes nothing by accident.

**Acceptance criteria:**
- AC-232a: Remove deactivates: it ends their sign-ins, phone pairings and connections, takes them out of every project and team, tells each site, and keeps their account, conversations and the tasks and runs they leave behind.
- AC-232b: I cannot remove myself or someone who has already left; a project they alone administer no longer blocks it: I become its admin in the same act (US-520). *(Changed 2026-12-04.)*
- AC-232c: for every project with open tasks on their behalf I choose a member to take them or let them wait, and nothing changes until I do; in a private project I am not in they wait.
- AC-232d: Reactivate restores the same account without its projects; signing in is refused while they have left.
- AC-232e: Erase is for someone who has left; I confirm by typing their name or handle; it deletes their conversations, own project, memory, connections, logins, name, picture and sign-in, and keeps the project tasks, comments and runs, now naming a former member.
- AC-232f: the page says what happens and what stays before I confirm.

---

## Permissions and who a run is for (added 2026-10-12)

An agent's permissions are an organisation's, narrowed by a project and by a person; approval replaces autonomy (adr-0101, adr-0102).

### US-233 — Narrow an agent's permissions without ever widening them

As an organisation admin, a project admin or a person, I want to narrow what an agent may do where I am responsible, so that nobody can give it more than the organisation allows.

**Acceptance criteria:**
- AC-233a: permissions are held at three levels — the organisation's, a project's and a person's in their Chat — each with a state per tool (Always, Ask or Never), command patterns and an approval level.
- AC-233b: for each tool and approval the strictest level wins; a narrower Always never loosens the organisation's Ask or Never, and a narrower level never grants a tool the organisation leaves out.
- AC-233c: for a command, the strictest level wins; a command no pattern matches follows the Bash tool's own state at that level.
- AC-233d: a run gets its project's narrowing in a project and the person's own in their Chat, never the other.
- AC-233e: a model that costs more than the agent's own cannot be chosen at any level.
- AC-233f: a project's admin changes the project's narrowing and every member reads it; a person changes only their own; anyone outside the project is refused, an organisation admin included.

---

### US-234 — Choose how much an agent asks first

As an organisation admin, I want to set an agent's approval, so that I decide whether it asks before it acts.

**Acceptance criteria:**
- AC-234a: approval is Bypassed (asks for nothing), Deferred or Immediate (asks first); a project or a person may only choose a stricter one than the organisation's.
- AC-234b: Bypassed is marked as a warning and asks me to confirm before it is saved, and hides the tool list because every tool is Always.
- AC-234c: when the organisation bypasses, the organisation's Never no longer holds, platform tools included, and a narrower level that sets Deferred or Immediate brings the tools back from Always; a workspace's own cap still applies.

---

### US-235 — See and set an agent's permissions in one view

As an organisation admin, a project member or a person, I want one permissions view wherever I reach it, so that I know what the agent may do here.

**Acceptance criteria:**
- AC-235a: the view puts approval first as three cards, then presets, then every tool in groups; the preset that matches is selected, and Custom once a tool is changed.
- AC-235b: at a project or a person, it offers only the organisation's choice and stricter ones, shows the organisation's setting under each, marks a change as narrowed and counts it at the top, and saves only what it narrows.
- AC-235c: it is read-only to someone who may not change it.
- AC-235d: I reach it as a section of an agent under Organisation › Agents, as Permissions here in a project's Agents tool, and as Your permissions in Chat from Chat's Agents fact; the agent's card links to it where I am.

---

### US-236 — Hold a run to the person it is for

As an organisation admin, I want every run bounded by the person it is for, so that an agent can never do what its person may not.

**Acceptance criteria:**
- AC-236a: every operation an agent performs through the platform is checked against its person's current role and membership, read live: a project's Viewer is refused every change, a Member allowed, an outsider refused.
- AC-236b: a run is on behalf of the person who started it; a run nobody started is on behalf of its task's person; a person who steps into another's task is checked as themselves.
- AC-236c: a person removed from the project, who has left the organisation or has been made a Viewer is refused from the next call.
- AC-236d: organisation-wide tools are open only to a chat in its person's own storage and to the person's organisation role at that moment, never to a run in a project.
- AC-236e: a run on behalf of no one is refused everything but its own runtime support.
- AC-236f: a bypassed agent changes nothing its person may not.

---

### US-237 — Give someone a read-only place in a project

As a project admin, I want a Viewer role, so that someone can follow the work without changing it.

**Acceptance criteria:**
- AC-237a: organisation roles are Admin and Member; project roles are Admin, Member, Planner and Viewer (US-536).
- AC-237b: a Viewer sees the project's tasks and comments on them, and changes and starts nothing else, by any route; a refusal of a change of the plan tells them which role it takes; an organisation admin who is its Viewer is refused the same.
- AC-237c: a person's own Chat is theirs to work in, whatever their roles.
- AC-237d: making someone a Viewer or a Planner leaves their open tasks there that have an agent or a run waiting, and pauses their routines; work is never done on behalf of a Viewer or a Planner.
- AC-237e: I add someone as a Viewer or a Planner, and the last admin cannot be made one.
- AC-237f: the controls a Viewer may not use are disabled or absent for them; they show as "Name · Viewer".

---

## Execution Sites (added 2026-10-12)

### US-238 — Be told what needs me, and have it stay told

As an organisation admin, I want problems that need me to stay in my notifications until they are fixed, so that nothing important is dismissed by accident or lost on a restart.

**Acceptance criteria:**
- AC-238a: a notification of a persistent kind is raised for each organisation admin under Needs you, once per subject however often it is raised again, and it counts on the bell when its title changes.
- AC-238b: it clears itself when its subject is addressed, and if the problem returns the same notification reopens as new.
- AC-238c: it has no ✕ unless its kind may be dismissed; a dismissed one stays dismissed for that subject.
- AC-238d: only organisation admins who are still here are told; one made admin later is told at the next pass.
- AC-238e: the notification survives a restart of HQ and cannot be left stuck by a missed event.

---

### US-239 — Know when a site needs me

As an organisation admin, I want to be told when a site needs me, so that work does not stall unseen.

**Acceptance criteria:**
- AC-239a: I am told, once per site and problem, when a machine asks to connect (several requests are one notification), when a site needs upgrading (at once, with its version and what it stops), when a site is not connected while work waits on it (saying what waits), when HQ's own site is not running, and when a connected site's Docker is not running or its disk is nearly full.
- AC-239b: the not-connected alerts wait past a short grace counted from HQ's own start, so a restart or a blink tells no one; a site away with nothing waiting is not alerted.
- AC-239c: Docker and the disk are judged from a connected site's latest report only; a malformed report is dropped and the last good one stays.
- AC-239d: an expired request stays as an expired one, which I can dismiss, until the machine asks again.

---

### US-240 — ~~Let machines ask to connect, without letting them flood HQ~~ *(Retired 2026-10-16)*

> **Retired 2026-10-16.** A machine no longer asks HQ to connect, and no organisation admin approves it: a fleet admin adds a site in the Fleet Console with a one-time code and the machine's fingerprint (US-301). Its criteria are retired with it.

As an organisation admin, I want a machine to ask to connect and me to decide, so that only machines I approve become sites.

**Acceptance criteria:**
- ~~AC-240a: at most 20 requests may wait in total and 5 from one address; the machine is told in a plain sentence, and the same machine asking again replaces its waiting request, which another address cannot cancel.~~ *(Retired 2026-10-16)*
- ~~AC-240b: an expired or decided request does not count against the caps.~~ *(Retired 2026-10-16)*
- ~~AC-240c: a request that would replace an existing site says so before I approve.~~ *(Retired 2026-10-16)*
- ~~AC-240d: I approve with the code read off the machine, and deny with or without it; I never approve without it; a non-admin changes nothing; a code that opens a different request than the one I clicked is refused.~~ *(Retired 2026-10-16)*
- ~~AC-240e: approving a removed machine again lets it back in, recording who approved it.~~ *(Retired 2026-10-16)*

---

### US-241 — See and manage the Execution Sites

As an organisation admin, I want the list of sites and a page for each, so that I know what is running where. (Acting on a site — adding, moving, removing it — is a fleet admin's, in the Fleet Console: US-299 onward.)

**Acceptance criteria:**
- AC-241a: the list says each site's standing in one sentence — available, busy, unavailable and since when, never connected, removed (folded) — with its projects, what each run gets and its load, and opens the site's page; there is no action on a site, only where fleet admins look after them. *(Reworded 2026-10-16: sites are no longer approved or connected here.)*
- ~~AC-241b: requests are approved in place with the typed code, with a plain warning when approving would replace a site.~~ *(Retired 2026-10-16 — no request reaches HQ to approve)*
- AC-241c: HQ's own site is named "HQ · Built-in site" wherever it is shown.
- AC-241d: a site's page shows what is on it, what is happening now, a scheduled change and when members were told, and for HQ's own site what stopped it and who acts; it has no control. *(Reworded 2026-10-16: Check connection is gone.)*
- ~~AC-241e: Replace credential and Remove each say what they do and ask to confirm; Remove counts private projects without naming them; HQ's own site offers neither; a removed site offers nothing and says who removed it and when, and removing twice is refused.~~ *(Retired 2026-10-16 — a site is removed, and a machine's credential replaced, only in the Fleet Console)*
- AC-241f: a site that never reported health says so.
- AC-241g: anyone who is not an organisation admin is told only admins can see it and sees no site.

---

## A project's Settings (added 2026-10-12)

### US-242 — Change what I may in a project's Settings

As a project member, I want each part of a project's Settings to be a field only if I may change it, so that I know at a glance what is mine to change.

**Acceptance criteria:**
- AC-242a: a project's own fields, and the products it works on, are its admins' to change; filing it under a program, and deleting it, are organisation admins'; a member or a Viewer reads text, with the project's admins named. *(Changed 2026-12-16: the products it works on are its admins', US-546)*
- AC-242b: the key is a field until the project has a task and fixed text, with the reason, once it has; a key is 2 to 6 letters.
- AC-242c: each part saves on its own when I leave the field, saying Saved; a refusal shows beside the part and keeps what I typed; a value that fails its check is not sent; nothing is sent when nothing changed.
- AC-242d: the default agent is chosen among the project's own agents, or none; any other is refused and the default stays.
- AC-242e: a person's own project keeps only its key, description, run time limit and archiving.
- AC-242f: Delete is offered to organisation admins only; a project admin who is not one is told so.

---


---

## Approvals, runs and the Runs screen (added 2026-10-12)

### US-250 — Approve a tool request for the next run only

As a person who works in a project, or who talks to an agent, I want an approval to cover only the run it starts, so that I never leave an agent with more freedom than I gave it.

**Acceptance criteria:**
- AC-250a: approving a request starts the next run of the task or the conversation, and that run alone is given what I approved; the run after it asks again.
- AC-250b: a request that something newer replaced — a new message, Run again, Dismiss, a newer run — cannot be answered; hq says so in plain words and starts nothing.
- AC-250c: a replaced request leaves Notifications, the Runs panel and the Runs screen, and the conversation shows it as not answered.
- AC-250d: denying a conversation's request starts its next run, told what was denied, so the agent carries on without it.
- AC-250e: when a run stopped at its time or turn limit as well as asking for approval, the task shows both reasons.

---

### US-251 — Look through my runs

As a member, I want one screen with all the runs I started or that were done for me, so that I can find what an agent did and step in.

**Acceptance criteria:**
- AC-251a: Show all in the Runs panel opens the Runs screen, which lists my runs newest first, grouped as Waiting for you, Running, Queued and Finished, 25 at a time with Older runs ›.
- AC-251b: I narrow the list by whose doing it was, by place, by agent, by how it ended and by when, and I search it, including by a task's key; with nothing to show it says so and offers to clear the filters or to start a conversation.
- AC-251c: I approve a waiting run from its row.
- AC-251d: on a wide screen the newest run opens beside the list on arrival; on a phone I see the list, then one run at a time with a way back.
- AC-251e: a site that could not be asked is named once, and the rest of the list still shows.
- AC-251f: an admin can stop every run in the organisation from the screen.

---

### US-252 — See what one run did

As a member, I want to open a run and see what it was for, who and what it ran as, how it ended, and every tool call it made, so that I can check an agent's work.

**Acceptance criteria:**
- AC-252a: a run has its own address; it shows the task or conversation it belongs to with a way to open it, its agent and place, who started it and for whom, its site, runtime and model, usage and error.
- AC-252b: it says what the run asked for and how that was answered — waiting for me, approved by whom and when for the next run, denied, or replaced.
- AC-252c: it lists every tool call with a risk label, narrows to the High and Flagged ones, and opens a call to its input and the output it printed, cut to its first lines when long.
- AC-252d: I can stop a run that is going, and approve or deny a request that can still be answered, where I may work.
- AC-252e: a run that is not mine to see, or does not exist, reads the same: not available.

---

## The Projects screen (added 2026-10-12)

### US-253 — See my boards, workspaces and routines across projects

As a member, I want the Projects screen to show my boards, workspaces and routines from all my projects, so that I find them without opening each project.

**Acceptance criteria:**
- AC-253a: Projects, Boards, Workspaces and Routines are four views of one screen; the view and its filters are in the address, and Back returns to where I was.
- AC-253b: Boards lists the boards of the projects I am in, with their project and how many tasks need me, active ones first and archived ones behind Archived, narrowed by project and by search; a board opens in its project's Boards tool.
- AC-253c: Workspaces lists the workspaces of my projects and my Chat with their place, repository, preview and site, narrowed by place and search; a site that does not answer is named in one quiet line.
- AC-253d: a project card's "N boards" opens Boards for that project.
- AC-253e: the old Boards and Workspaces addresses, a workspace's own address, and a project's Files and Workspaces sections lead to the same place in the new screens.
- AC-253f: the browser tab names each screen.

---

### US-254 — Add a board, workspace or routine from the Projects screen

As a member, I want to add a board, a workspace or a routine from wherever I am on the Projects screen, so that I do not have to find the right project first.

**Acceptance criteria:**
- AC-254a: ＋ New project ▾ is on every view, and its arrow offers New board, New workspace and New routine.
- AC-254b: it offers only the places where I may add that thing — not a project where I am a Viewer — and my Chat for a workspace.

---

## The Organisation (added 2026-10-12)

### US-255 — See my organisation at a glance

As a member, I want the Organisation page to show who we are and what we have, so that I find my way around the workplace.

**Acceptance criteria:**
- AC-255a: the page opens with the organisation's name, handle, picture, cover, vision, mission and when it began.
- AC-255b: I see cards for People, Agents, Teams, Products, Programs and the Library, each with its count and what matters in it now, opening its page.
- AC-255c: an admin changes the identity — name, handle, vision, mission, picture and cover — and a member cannot.
- AC-255d: the old Dashboard address leads to the Organisation page.
- AC-255e: Products and Programs show what we make and what we work towards, with one opened beside them: a product's page (US-548) beside the product trees, and a program's projects beside the list of programs. *(Changed 2026-12-16: Products is the product tree)*

---

### US-256 — Know what needs me as an admin

As an organisation admin, I want one list of what needs me across the workplace and what it runs on, so that I deal with it first.

**Acceptance criteria:**
- AC-256a: Needs attention is at the top of the Organisation page, for admins only, and says so when nothing needs me.
- AC-256b: it lists a site in trouble, model access failing, approvals waiting (as one item), invitations unanswered for a week, a team the built-in agent proposed and skill changes waiting for review, each with one action.
- AC-256c: handling an item here or in Notifications clears it in both.
- AC-256d: the agents with approval set to Bypassed are one lasting item that I acknowledge, not dismiss; it comes back when another agent is set to Bypassed.
- AC-256e: while agents cannot answer anyone, model access is on the list with a link to the fix.

---

### US-257 — See how the organisation is doing today

As an organisation admin, I want today's numbers on the Organisation page, so that I see load and spend without a separate dashboard.

**Acceptance criteria:**
- AC-257a: Today shows runs going now against the most at once across the sites, runs since midnight, tasks done this week and an estimate of this month's spend.
- AC-257b: spend is estimated at list price, and tokens of a model with no price are counted apart, never as free.
- AC-257c: a site whose answer is missing from a number is named.
- AC-257d: Where it runs shows a card for each site with its runs, disk and Docker, opening the site, and a way to connect another.

---

### US-258 — Gather people and agents into teams

As an organisation admin, I want a team to be a group of people and agents with a purpose, so that I can bring them into a project together.

**Acceptance criteria:**
- AC-258a: Teams lists a card for each team with its purpose, its mix of people and agents and where it works; a team's page shows its hero, its people and agents with what each is doing, and the projects it works in that I can see, a project I cannot see neither named nor counted. *(Changed 2026-12-04: organisation admins included.)*
- AC-258b: an admin creates, changes and deletes teams, gives each a picture, cover and handle, and chooses its people and agents; a member can only read.
- AC-258c: a team that is still in a project cannot be deleted; deleting one otherwise leaves its people and agents where they are.

---

### US-259 — Bring a team into a project as one member

As a project admin, I want to add a team to a project as a single member, so that the project follows the team as it changes.

**Acceptance criteria:**
- AC-259a: adding a team writes each of its people in with the team's role and each of its agents in; a Viewer team lets its people read and change nothing.
- AC-259b: someone who is also a member in their own right, or in another team, has the highest role they hold, and taking a team away gives back exactly what they had on their own.
- AC-259c: when the team's people or agents change, every project it is in follows; a project is never left without an admin.
- AC-259d: someone there only through a team is changed through the team, not on their own.
- AC-259e: removing a team removes those there only through it, after I choose what happens to their open tasks.
- AC-259f: a project's Members view lists its teams as cards, then its people, then its agents, names the team beside someone there through it, and filters and searches; only those who may manage a project's people can add or remove.

---

### US-260 — Keep ready-made agents, boards, skills and teams in a Library

As an organisation admin, I want a Library of items I can use again, share and import, so that good work is not rebuilt.

**Acceptance criteria:**
- AC-260a: the Library lists agents, boards, skills and teams, each marked Built in, Made here or Marketplace with its version and publisher, and I filter by source and search.
- AC-260b: an admin exports any item as one package that records what it is, where it came from, its version and its publisher; members cannot.
- AC-260c: an admin imports a package: it becomes an item made here, or stays marked as from a marketplace, with its version and publisher kept; a built-in item is never replaced and a file that is not a package is refused.
- AC-260d: a team template holds agents only; one naming people is refused.
- AC-260e: the Marketplace tab says Coming soon; the old Skills address leads to the Library's Skills.

---

## Routines (added 2026-10-12)

### US-261 — ~~Have a routine's round start at its time~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** A routine fires on its schedule and starts one run; see US-441. Its criteria are retired with it.

As a project member, I want a routine to start its round at its time whatever column it is in, so that a routine runs without a board built for it.

**Acceptance criteria:**
- ~~AC-261a: at its time, a round with an agent starts as if its person pressed Run, once however many checks reach it; it waits for its agent when that agent is busy in the project.~~ *(Retired 2026-11-08)*
- ~~AC-261b: a round with no agent waits for a person and says so; with automation off for the project it is queued with the reason; the next round is still made either way.~~ *(Retired 2026-11-08)*
- ~~AC-261c: a time missed while hq was down makes its round once, not once per missed time.~~ *(Retired 2026-11-08)*
- ~~AC-261d: a failed round stays failed, to be run again, and never stops the next.~~ *(Retired 2026-11-08)*

---

### US-262 — ~~Manage a routine from Automation~~ *(Retired 2026-11-08)*

> **Retired 2026-11-08.** A routine is managed from Routines; see US-441 and US-442. Its criteria are retired with it.

As the person a routine runs for, or a project admin, I want to see and steer a routine where I look at automation, so that I need no separate place.

**Acceptance criteria:**
- ~~AC-262a: a routine opens inside Automation at its own address; it says in one sentence what happens, with its time zone and who set it up, and shows its last rounds as squares and each round with its state.~~ *(Retired 2026-11-08)*
- ~~AC-262b: Run now starts the waiting round at once, with a fresh one waiting for the same time; Skip this time removes it; each says why when it cannot.~~ *(Retired 2026-11-08)*
- ~~AC-262c: I edit a routine in place, pause it with its switch and delete it after a second question; someone who may not manage it sees none of these.~~ *(Retired 2026-11-08)*
- ~~AC-262d: after three failed rounds in a row the person it runs for is told once, and is not told again until a round has succeeded and a new streak of failures begins.~~ *(Retired 2026-11-08)*
- ~~AC-262e: the Routines view of the Projects screen lists routines across my places with their repeat, person, last rounds and switch, narrowed by place and by On or Paused.~~ *(Retired 2026-11-08)*

---

## What a conversation shows (added 2026-10-12)

### US-263 — See who replied and what the agent did

As a person in a conversation, I want each reply to say who wrote it and what the agent did to write it, so that I can trust it and check it.

**Acceptance criteria:**
- AC-263a: each reply is headed by the agent and its time, and a change of model is marked once, where it happened.
- AC-263b: under a reply are Copy, Usage and Details; Usage opens a popup, and Details opens the run.
- AC-263c: what the agent did is one folded line naming it, which opens to every step in the order it happened, with a way to the run.

---

### US-264 — Recover when a reply fails or is stopped

As a person in a conversation, I want a failed or stopped reply to stay where it was and tell me why, so that I can try again without retyping.

**Acceptance criteria:**
- AC-264a: a failed run stays in the conversation with its reason in plain words, and offers one Try again while it is the latest reply.
- AC-264b: Try again sends the same message again, which the agent is told failed the first time; it is refused once something newer was said and while the agent is working.
- AC-264c: once a newer message is sent, a failure folds to a line with no button; a stop folds to a line saying who stopped it.

---

### US-265 — Send a message while the agent is busy

As a person in a conversation, I want a message sent while the agent works to wait or to interrupt as I chose, and to change my mind, so that I never lose what I wrote.

**Acceptance criteria:**
- AC-265a: the message box stays open while the agent works, with Stop beside Send.
- AC-265b: a message sent into a busy conversation waits behind the reply, or stops it first, as my Conversations setting says.
- AC-265c: a waiting message offers Send now, which stops the running reply for it, and Cancel, which takes it back; neither is possible once the agent has started on it.

---

### US-266 — Answer an approval inside the conversation

As a person in a conversation, I want an agent's request for approval in plain words in the conversation, so that I decide without leaving it.

**Acceptance criteria:**
- AC-266a: the request names what the agent wants to do in plain words, shows the first two items with "+ N more", and says Approve allows all.
- AC-266b: once answered it folds to a line saying who answered and when, and opens to the same card with "for this run only" and a link to the run.
- AC-266c: a request a newer message replaced says it was not answered, without a reload.

---

### US-267 — Know how much the agent remembers

As a person in a conversation, I want to see how full the agent's memory of the conversation is and to make room, so that a long conversation does not fail without warning.

**Acceptance criteria:**
- AC-267a: the conversation's popup shows when it started, its replies and how many failed, its total usage, and the agent's memory as a share of its window, with where it summarises by itself.
- AC-267b: from 90% the conversation says the memory is nearly full; Summarise now starts a summary at once and is refused while the agent works.
- AC-267c: a summary is marked in the conversation, opens to what the agent remembers now, and says who asked for it.
- AC-267d: the figure is the agent's runtime's own, never counted from the transcript.

---

### US-268 — See a run's conversation the same way everywhere

As a member, I want a task's session, the activity view and the Runs panel to draw a run as a conversation does, so that I read it the same wherever I open it.

**Acceptance criteria:**
- AC-268a: each shows who replied and when, the work as one folded line, approvals, failures and usage as a conversation does.
- AC-268b: a view that only reads shows an approval without its buttons, a failure without Try again and a waiting message without Send now.

---

## Which model access a run uses (added 2026-10-12)

### US-269 — ~~Have a run use the model access of the person it is for~~ *(Retired 2026-10-23 — US-359)*

As a person whose organisation uses subscriptions, I want an agent working for me to use my own model access, so that project work runs without an organisation-wide key.

**Acceptance criteria:**
- ~~AC-269a: a run uses its project's own model access when the project holds one, then the person's own login, then their own key, then the organisation's — in a project as in Chat.~~ *(Retired 2026-10-23 — the one rule of US-359 replaces the order of credentials)*
- ~~AC-269b: the person is whoever started the run, or sent the message, or else the task's or routine's person.~~ *(Retired 2026-10-23 — the one rule of US-359 replaces the order of credentials)*
- ~~AC-269c: a person's login goes only to a run that runs as them; a task's run in a project gets their key instead, and one person's login is never given to another's run.~~ *(Retired 2026-10-23 — the one rule of US-359 replaces the order of credentials)*
- ~~AC-269d: a subscription held by the organisation or a project is used only while the organisation has one person.~~ *(Retired 2026-10-23 — the one rule of US-359 replaces the order of credentials)*
- ~~AC-269e: a run with nothing usable is refused with the order it tried and where to fix it.~~ *(Retired 2026-10-23 — the one rule of US-359 replaces the order of credentials)*

---

## Getting in (added 2026-10-12)

### US-270 — Install HQ and get its first-admin link

As the person who runs an organisation's HQ, I want one command to install it and give me the link to become its first admin, so that I need no secrets or keys of my own.

**Acceptance criteria:**
- AC-270a: `agenthix install` asks two questions, makes every secret, writes both settings files already paired, builds and starts HQ and its site, and prints the first-admin link; running it again changes nothing.
- AC-270b: the link is from HQ's own address, works once, lasts 24 hours, and a newer link ends the older.
- AC-270c: once HQ has a person the link no longer works, and says HQ is already set up.
- AC-270d: HQ no longer needs a standing first-admin key to start.

---

### US-271 — Set up the organisation once, in four steps

As the first admin, I want a short setup that names the organisation and gets agents answering, so that I end on a working conversation.

**Acceptance criteria:**
- AC-271a: setup is You, the organisation, AI and a last look; the step is in the address so a refresh and Back keep it, and the buttons stay in reach on a long step (AC-357c). *(Changed 2026-11-10)*
- AC-271b: the organisation needs a name; vision, mission, picture and cover are optional, and the sign-in page it makes follows what I type.
- AC-271c: a line about HQ's own site shows only when it is not connected, and never holds setup open; models and voice can be left for later (AC-357d). *(Changed 2026-10-28)*
- AC-271d: the last look shows what HQ holds and what is set up, lets me edit a step, and finishing lands me on Home. *(Changed 2026-11-10)*
- AC-271e: setup runs once for the first admin; an admin invited later is never sent through it.

---

### US-272 — Sign in to my organisation

As a member, I want the sign-in page to be my organisation's, so that I know I am in the right place.

**Acceptance criteria:**
- AC-272a: the page shows the organisation's cover, name, handle and vision, as much as an admin chose to show before sign-in.
- AC-272b: a wrong username or password gives the same words whichever was wrong; after ten wrong passwords from one place it asks me to wait, even for a right one.
- AC-272c: signing in returns me to the address I first opened.
- AC-272d: a person who was removed sees their own page, not an error.
- AC-272e: a fresh HQ with no admin points to the setup link instead of asking for a code.
- AC-272f: an admin chooses how much of the organisation shows before sign-in.

---

### US-273 — Join through an invitation

As an invited person, I want the invitation page to tell me who invited me and what I am joining, so that I can accept with confidence.

**Acceptance criteria:**
- AC-273a: an invitation is a link at `/invite/<code>`; its page names the organisation, who invited me, my role, any note and when it closes, the projects I join and a few people already there.
- AC-273b: accepting asks my name, username and password, makes my account, joins and pins each named project, signs me in and takes me on.
- AC-273c: an expired, used, withdrawn or unknown invitation says so, names who to ask, and offers Sign in; too many wrong codes from one place are refused.
- AC-273d: opening an invitation while signed in as someone else asks first, naming who is signed in, and Cancel leaves them where they are.
- AC-273e: an admin makes an invitation naming projects they can see, as a link from HQ's address, and is warned when it opens only on HQ's own machine.

---

### US-274 — Get started after joining

As an invited person, I want a short guided start, so that I land in my work set up.

**Acceptance criteria:**
- AC-274a: onboarding is Join, You, then a last look, in the organisation's identity; it never asks for model access. *(Changed 2026-10-23)*
- AC-274b: You sets my picture and time zone, filled in from the browser.
- AC-274c: Start working lands me in the first project I was invited to, or Home, with a welcome line once.
- AC-274d: the first admin is sent to setup, never through onboarding.

---

### US-275 — Get back in when I forget my password

As a member, I want a way back that needs no email, so that a forgotten password does not lock me out.

**Acceptance criteria:**
- AC-275a: Forgot your password? says HQ keeps no email and to ask an admin for a reset link, with the command for HQ's machine for the only admin.
- AC-275b: an admin makes a one-hour, one-use link for another person in Organisation › People, and is warned when it opens only on HQ's own machine; there is none for their own password.
- AC-275c: setting the password through the link signs the person in and ends every sign-in and phone pairing they had; a short password is refused without spending the link.
- AC-275d: a newer link ends the older, and an old or unknown one is refused.

---

### US-276 — Recover access from HQ's machine

As the person who runs HQ's machine, I want commands there that print an admin link or a reset link, so that I can get an organisation back when no admin can sign in.

**Acceptance criteria:**
- AC-276a: `agenthix hq invite-admin` prints a fresh first-admin link while HQ has nobody; once it has people it makes an admin invitation recorded as from HQ's machine and tells the admins.
- AC-276b: `agenthix hq reset-password <username>` prints a one-hour link and tells every other admin; an unknown username makes nothing.
- AC-276c: `agenthix status` gives HQ's version and commit, how many people it has and whether its own site is connected.
- AC-276d: only a process on HQ's machine can use these.

---

### US-277 — Know why agents cannot answer me

As a person who cannot talk to agents yet, I want to be told so where I start, so that I know what to fix.

**Acceptance criteria:**
- AC-277a: Home says under its message box that agents cannot answer yet and, for an organisation admin, links to Providers, or says an organisation admin can set one up. *(Changed 2026-10-23)*
- AC-277b: nothing shows once I can talk.
- AC-277c: Home offers first suggestions, each starting a conversation with the built-in agent. *(Changed 2026-10-18: offered always, since Home has nothing to return to)*

---

## Logs and diagnostics (added 2026-10-12)

### US-278 — See what is wrong without a terminal

As an organisation admin, I want one page showing how HQ and each site are and what has gone wrong, so that I can act without a terminal on each machine.

**Acceptance criteria:**
- AC-278a: Organisation › Infrastructure › Logs and diagnostics is for admins only; anyone else is told so, and the Infrastructure page says how things stand.
- AC-278b: Health shows HQ's own facts and a card for each site; Check again asks every connected site now.
- AC-278c: Recent errors are grouped by what failed, with how often, when last and what to do, for 24 hours or 7 days.
- AC-278d: a task run's error links to its run; a conversation's error shows only the error, the agent and the site.

---

### US-279 — Read the logs of HQ and its sites

As an organisation admin, I want to read and download the logs of HQ and of each site, so that I can follow a problem.

**Acceptance criteria:**
- AC-279a: I choose a source — HQ or a site — and see its errors and warnings newest first, or everything, narrowed by time and search, a page at a time.
- AC-279b: a site's lines are read from the site when I ask and kept nowhere in HQ; a site that is not connected says so.
- AC-279c: I can open a line in full, copy it and open the run it names, and download what I chose as text.
- AC-279d: no line holds a secret.

---

### US-280 — Hand support a bundle that holds no secrets

As an organisation admin, I want a file I can send when asking for help, so that the person helping sees what I see without seeing our work.

**Acceptance criteria:**
- AC-280a: the bundle holds versions, the names of settings and whether each is set, health, recent errors and logs.
- AC-280b: it never holds what people wrote or agents replied, files or secrets, and people, projects and agents appear as numbered placeholders.
- AC-280c: I see every file in it before anything is downloaded.

---

### US-281 — Keep the public health check quiet

As the person who runs HQ, I want the public health check to say only that HQ is up, so that it tells an attacker nothing.

**Acceptance criteria:**
- AC-281a: `/health` answers its status and nothing else; admins read the version on Infrastructure › HQ.
- AC-281b: the old debug page is gone, with no forwarding.

---

### US-282 — Know which site is HQ's own, and see every site

As an organisation admin, I want HQ's own site named plainly and a way to list every site, so that I do not mistake it for HQ.

**Acceptance criteria:**
- AC-282a: HQ's own site reads "HQ · Built-in site" wherever it is shown — the list of sites (AC-241c), a run's facts, setup, Where it runs, errors and log sources.
- AC-282b: the Execution Sites heading on Infrastructure links to All sites.

---

### US-283 — Keep seeing a problem that is still open

As an organisation admin, I want the bell to stay lit while a problem that needs me is open, so that looking at it once does not make me forget it.

**Acceptance criteria:**
- AC-283a: the bell counts the items under Needs you that I have not seen and every lasting one that is still open, seen or not, and a comment that names me until I have seen it, which is not under Needs you; it goes out once the problem is handled; the Needs you heading keeps the total. (How lasting notifications are raised, cleared and kept is US-238.)

## The user guide's screenshots and printed compose commands (added 2026-10-12)

### US-284 — Write guide pages and screenshots that stay in step

As a maintainer writing guide pages and the recipes that capture their screenshots, I want a check that pages and recipes agree and that the capture can never touch my own data, so that the guide never shows a missing or stray picture and my development data is safe.

**Acceptance criteria:**
- AC-284a: the name check fails, naming the page or the recipe, when a page refers to a screenshot no recipe saves or a recipe saves one no page uses.
- AC-284b: it fails for a name that is not lowercase words joined by hyphens and for two recipes saving the same name; a recipe's name comes from its file name.
- AC-284c: the screenshots are made from guide databases of their own, and the capture is refused unless they are named `_guide`.

---

### US-285 — Give each release its new and changed screenshots, and see what changed

As a maintainer preparing a release, I want each capture compared with the picture the guide links, the links to new and changed screenshots pointed at the release being prepared, and only those carried by that release once it passed, so that I review what changed, each version's pages show that version's pictures, and nothing a release already holds is overwritten.

**Acceptance criteria:**
- AC-285a: the comparison lists the screenshots that changed, are new or were removed since the last release, and ignores differences too small to see.
- AC-285b: before the first release it has nothing to compare with and says so.
- AC-285c: a release carries exactly the screenshots its pages link to its tag, from the capture of the release build that passed for its commit, and refuses to publish when that capture lacks one.
- AC-285d: a step run while preparing a release points the links to every new or changed screenshot at the upcoming tag and keeps the others at the release that holds them, for a maintainer to commit.

---

### US-286 — Copy a printed command and have it work

As a self-hoster following the commands HQ and the installer print, I want each Docker command to name its settings file, so that it works when I paste it from the repository root without remembering a flag.

**Acceptance criteria:**
- AC-286a: every `docker compose` command HQ prints for its site includes `--env-file` naming the site's settings file. *(Reworded 2026-10-16: the bash installer was removed.)*

---

## Host management, as members and organisation admins see it (added 2026-10-16)

Written from the finished code at the close of the host management unit. The machine admin's stories are in [`host.md`](host.md) and the fleet admin's in [`console.md`](console.md).

### US-314 — Know ahead when maintenance touches my work

As a member, I want to be told ahead of maintenance on the site my work runs on, or on HQ itself, and have my runs pause and carry on by themselves, so that nothing I do is lost and I never have to act.

**Acceptance criteria:**
- AC-314a: I am told, from the moment it is planned, what will happen, when in my own zone, for how long and which of my projects pause — everyone is told when it is HQ itself — and told again when it moves, is cancelled or fails; I am never told who planned it.
- AC-314b: from a few minutes before, nothing new starts on what it affects and what runs pauses after its current step, and carries on afterwards.
- AC-314c: while HQ moves to another machine, every screen says it is read-only, and nothing I try to change is half done.

---

### US-315 — See where work runs without being able to change a machine

As an organisation admin, I want to see each site's standing and load but not control the machines, so that someone who takes over my account, or HQ itself, cannot take over a machine.

**Acceptance criteria:**
- AC-315a: I see each site's standing and load; a machine's figures, versions and logs are for fleet admins only, and I have no operation that admits, removes or re-keys a site.

---

## The conversational experience (added 2026-10-17)

Written from the finished code at the close of the unit *The conversational experience*. A **conversation** is held in hq and answered by the agent at the speed of conversation; **work that takes longer** is handed to the agent's own session in the place, and comes back as a result. A **place** is the person's own space (Chat) or a project; a **task** has a conversation of its own, the team's.

### US-316 — Talk to an agent and get an answer at once

As a member, I want to say something to an agent and see the answer written as I watch, so that I can think out loud without waiting for the work to finish.

**Acceptance criteria:**
- AC-316a: I start a conversation by sending a first message in Chat or in a project; it begins with my primary agent, and a first message sent twice starts one conversation.
- AC-316b: the reply is written as I watch, and when it cannot be written it says why in words I can act on, keeping what was written.
- AC-316c: I can send while a reply is being written, and it waits or stops the reply as my setting says; I can stop a reply, take a waiting message back or send it now.
- AC-316d: my conversation is mine: nobody else reads it, an organisation admin included, and in a project it is mine while I am on the project; the agent acts with my permissions, not another's.
- AC-316e: a conversation I can no longer speak in — I left the project, or it was deleted — stays readable to me, says why, and offers a new one with the same agent.

---

### US-317 — Choose the agent and the model I talk with

As a member, I want to choose which agent I talk to and which model it talks with, so that I get the answer I need at a price I accept.

**Acceptance criteria:**
- AC-317a: I choose my primary agent in Settings, and any agent the place offers before my first message, searching by name, handle or role, with my recent agents first.
- AC-317b: I pick the conversation's model, each shown with its provider, from only those my organisation's lists let run, before the first message and at any time after, and the switch is noted in the conversation. *(Changed 2026-10-23)*
- AC-317c: the conversation uses the provider I picked, and when it stops working I am told and offered the same model through another provider, and nothing is switched behind my back (AC-359f). *(Changed 2026-10-23)*
- ~~AC-317d: my organisation, a project and I can set which models are used for talking, for light work and for heavy work, within the organisation's limits, and work runs on the model the rules say.~~ *(Retired 2026-10-23 — the organisation, an agent, a project and I set lists and defaults; US-359, US-360)*

---

### US-318 — Let an agent do longer work while I keep talking

As a member, I want to hand an agent a job and keep talking while it works, so that I am never left watching it.

**Acceptance criteria:**
- AC-318a: the agent starts the work in my space or a project we both work in, and says in its own words what it started, in the same reply; I can keep talking.
- AC-318b: when the work ends I am told in the conversation, and by a notification when I am away, with a result I can open; the agent reports it once, and goes on to a next step only when I authorised it and everything still permits it.
- AC-318c: all my live work is in one bar at the end of the conversation, where I can see what it is doing and stop it.
- AC-318d: work starts only where I and the agent are both allowed, and a refusal says why in words the agent can pass on.
- AC-318e: a reply that needs many lookups hands the rest to the background by itself, so that I get an answer, not a wait.
- AC-318f: nothing is lost or done twice when HQ restarts or a result is told twice.

---

### US-319 — Put a task to work now, later or at a time

As a member, I want to ask an agent to create a task for now, for later or for a time, so that the work lands on the board the way I meant.

**Acceptance criteria:**
- AC-319a: for now, the task is created and queued for its agent, and I hear back when its run ends.
- AC-319b: for later, the task waits in the backlog until someone queues it, and nothing comes back to the conversation.
- AC-319c: for a time, the task starts then, in my timezone, and the conversation says when; its runs do not come back to the conversation.
- AC-319d: a run says what it achieved, and that result is on the run and on the task; a run that said nothing is shown as having said nothing.

---

### US-320 — Say okay to what an agent wants to do

As a member, I want an agent's request for my okay shown in one place, with what and why, so that I decide knowing what I am agreeing to.

**Acceptance criteria:**
- AC-320a: a request says what the agent would do and why, and waits in the work bar, taking no turn of its own.
- AC-320b: Approve lets it go ahead once, as me; Decline stops it with my note; answering twice does nothing more.
- AC-320c: only someone who passes the same checks as the agent's person can answer, and the answer names who gave it.
- AC-320d: I can say yes aloud, but only after the agent has read the action back, and the record says it was spoken.

---

### US-321 — Talk about a task with my team

As a member of a project, I want a conversation on a task that the whole project can read and speak in, so that the thread is the task's running story.

**Acceptance criteria:**
- AC-321a: anyone on the project can start and read a task's conversation from its page; a Viewer only reads; someone off the project is told it does not exist.
- AC-321b: its agent is the task's agent now, so when the task changes hands the conversation carries on with the new agent and says so; with no agent it can be read but not spoken in.
- AC-321c: work from the thread is a run of the task, every run of the task shows in it as a card, and anyone allowed can answer a request, named on the answer; the project pays.
- AC-321d: the board shows a mark with how much is unread; the thread goes with its task, and only a project admin deletes it, never the task.

---

### US-322 — Keep a long conversation going

As a member, I want a long conversation to carry on without losing what mattered, so that I do not have to start again.

**Acceptance criteria:**
- AC-322a: when a conversation grows long, the older part is folded into a summary at the start of a turn, never mid-turn, and the newest part stays word for word.
- AC-322b: a summary is marked in the thread, opens to its full text and from there to the messages it covers, and the agent may offer a new conversation when the subject moves on.
- AC-322c: I can summarise now, and it returns at once.
- AC-322d: decisions, approvals and open work survive every summary, and the agent can look back at a summary or at the exact words.
- ~~AC-322e: I can continue a chat from before in a new conversation with the same agent in the same place, seeded with a summary.~~ *(Retired 2026-10-18 — chats from before the new conversations are no longer shown or continued; nothing has been released, so there are none to carry on)*

---

### US-323 — Be remembered by the agents I work with

As a member, I want agents to remember what I have told them and to find it when it matters, so that I do not repeat myself, and to be able to correct them.

**Acceptance criteria:**
- AC-323a: what an agent knows about me is memory I own — for every agent or one, everywhere or in one place — saved by the agent where it works, reached only by work done for me, and a run starts with what a search on its brief found. *(Changed 2026-11-12: it was three scopes, the agent's in one place without a person, and a run started with what I pinned.)*
- AC-323b: agents remember a fact only when it stands alone, do not keep duplicates, and find a memory by its meaning when it matters, with what they relied on measured.
- AC-323c: I see my memory on one screen in Settings, filter it, open a memory in a dialog, promote it to every agent or everywhere, and forget it; I tell an agent to remember or correct something in conversation, and the agent shows a line only when I asked. Nobody else can see it. *(Changed 2026-11-12: no adding, editing or pinning.)*
- AC-323d: an organisation admin sees how well recall works and switches the model that reads memory. *(Changed 2026-11-12: a project admin no longer curates what agents learned in a project; that is the place's Knowledge.)*
- AC-323e: memory that nobody uses is archived and duplicates merged by the kind of memory, and what I promoted is never written into by an agent. *(Changed 2026-11-12: nothing is pinned.)*

---

### US-324 — Have agents use my place's knowledge

As a member, I want an agent to find what my team and my organisation wrote down, so that its answers use our own words. *(Changed 2026-10-26: knowledge is pages at every level, reached through the knowledge tools.)*

**Acceptance criteria:**
- AC-324a: the agent searches the conversation's places, the organisation's knowledge and the platform guide in one search, each answer saying where it came from, reads a page with its line numbers and may quote it to me; knowledge stays on its site, and when a level cannot be searched the agent is told so while the others still answer. *(Changed 2026-10-26: every level, through the knowledge tools.)*
- AC-324b: no run holds knowledge as files: agents reach it only through the knowledge tools, which cannot reach outside a place's pages, cannot be made to hang the machine, and give away no path, error or what was searched for.
- AC-324c: an agent changes a page only when a person asks, through the same checks a person's save meets; it must have read a page before replacing it, never changes the platform guide, changes the organisation's only for an organisation admin, and changes nothing in a run that may not change files.
- AC-324d: a worker in a place has the same knowledge tools as the conversation's agent, limited to its place, the organisation's knowledge and the platform guide.

---

### US-325 — Talk to an agent by voice

As a member, I want to talk to an agent aloud inside the conversation, so that I can work hands-free and still see and answer everything on screen.

**Acceptance criteria:**
- AC-325a: one button starts voice when the box is empty, and says why when it cannot; one person at a time holds voice in a conversation, and starting and ending are noted in the thread.
- AC-325b: what I say becomes a message when I pause and is answered like a typed one, and the reply appears just ahead of the voice, so I read each word a moment before I hear it. *(Changed 2026-11-11: just ahead of the voice, not in step with it.)*
- AC-325c: speaking over the agent stops it, the record keeps only what I heard, voice stays on, and the agent's own voice is not mistaken for mine.
- AC-325d: what must be seen — a table, code, a diagram — is a card I open beside the thread without stopping voice, and the agent says one line about it.
- AC-325e: voice carries on while I move through HQ, with a bar to mute or end it.
- AC-325f: voice ends after two minutes of silence with a warning before, and when speech or voice fails the conversation carries on in text.
- AC-325g: voice works on a laptop's own speakers without hearing the agent as me, dropping my words or falling behind. *(Not yet met.)*
- AC-325h: when I have not finished my thought, the agent says nothing and waits, and what I say next joins the same message; the agent judges that from what I said and how it ended, not from a fixed pause. *(Added 2026-11-09)*
- AC-325i: when a reply will take a while, the agent opens with one short sentence saying it will look into it; if nothing has been heard after about four seconds, one stored standard phrase is said once instead. *(Added 2026-11-09)*
- AC-325j: while I talk and pause mid-thought, the agent now and then makes a small listening sound, at an irregular rhythm and never over me, and invites me to go on after a stop word or a held message. *(Added 2026-11-09)*
- AC-325k: one spoken message is answered by one reply, even when I keep adding words before the first reply is heard. *(Added 2026-11-09)*
- AC-325l: in a call I can always see what the agent is doing — connecting, listening, thinking, speaking, reconnecting — in words with a small moving icon, never by colour; and a few short sounds tell me voice is on or off, that I muted, or that the connection dropped, which I can turn off.

---

### US-326 — Dictate into the message box

As a member, I want to dictate into the message box and correct it before I send, so that I can write by speaking.

**Acceptance criteria:**
- AC-326a: my words appear as I speak, are corrected in place when the service has finished them, and never overwrite what I type or edit.
- AC-326b: Send sends what is shown, stopping dictation keeps what was heard, and dictated words are sent once.
- AC-326c: dictation works with whichever listening provider the organisation has, and with Inworld's one key alone. *(Added 2026-11-09)*

---

### US-327 — Read the conversation at a glance

As a member, I want the thread to read as prose with the work around it kept quiet, so that I can follow without a dashboard.

**Acceptance criteria:**
- AC-327a: every kind of item in the record has a place in the thread — messages, summaries, notices, work and tasks the agent made, completions, failures, cards — each a line or a card that opens, not a block.
- AC-327b: a reply that looked things up has a pill that counts while it works and opens to the steps, in words, with what it started or set.
- AC-327c: the message box is one pill with a plus, the text, a microphone and one right button, and before the first message the agent and the model are two quiet buttons.
- AC-327d: my conversations are listed by place, newest first, marking what is closed, with a menu of what I may do to one. *(Changed 2026-10-18: chats from before the new conversations are no longer listed)*
- AC-327e: I can copy a reply, and a message waiting behind a reply says so and can be sent now or taken back.

---

### US-328 — Keep, archive, delete and find

As a member, I want to keep what I need, let the rest archive, delete what I must, and find a run from its conversation, so that nothing is lost by accident.

**Acceptance criteria:**
- AC-328a: a conversation idle for my organisation's period is archived and kept, found by search and active again when I return; I can keep one out of archiving.
- AC-328b: deleting names the work that will stop and the tasks that stay, offers archiving instead, and is mine alone (a task's conversation: a project admin's).
- AC-328c: I can open the Runs screen on one conversation and search what its runs said.

---

## The desktop shell (added 2026-10-18)

Written from the finished code at the close of the unit *the desktop shell*. A place's sections are in the **left panel**, which drills into the place, and one conversation is **docked** beside whatever page is open — the **dock** — until the person changes it.

### US-329 — Move through a place's sections from the left panel

As a member, I want the left panel to become the place I am in — a project, my own space or an agent's page — and list its sections, so that every part of a place is one click away and the work gets the whole width and height.

**Acceptance criteria:**
- AC-329a: a project, my space and an agent's page list their sections in the left panel, each with its count, in a fixed order under small group labels, opening on Overview; the section I choose fills the page, and the address names it, so a link opens it and Back returns.
- AC-329b: a project's, an agent's and my space's sections are in the panel beside the rail, which floats on hover and can be kept open (US-522); there is no icon-width panel; on a phone the sections are the second layer of the one menu (US-527). *(Changed 2026-12-05: the icon width is retired)*
- AC-329c: a project's Overview shows its description under its name and how its work stands (US-535); an agent's shows its facts and its sections with their counts, each opening that section; the place's avatar and name head the panel (no pin), with a button in the bar to talk about the place.
- AC-329d: my own space has its own entry and address, with the same kind of sections as a project; Chat opens the conversations list.
- AC-329e: the navigation, the bar and the panels are drawn once, so moving between pages never resets them.
- ~~AC-329f: ‹ in the panel shows the main navigation over it, to go anywhere; choosing where I am, ✕, Esc or a click outside closes it and nothing moves.~~ *(Retired 2026-12-05 — ‹ and its Go to overlay are gone: the rail goes anywhere, and a panel is chosen from it)*
- AC-329g: each part of the breadcrumb opens a list — the main places, the projects, my projects (keeping the section) and the place's sections.
- AC-329h: my initials are at the top of the right rail, with Manage (organisation admins) below them, opening Your settings, Your space, Organisation, the other theme, Help and Sign out; the left rail has no foot; pins are in the switchers (US-524). *(Changed 2026-12-05: the Pinned row and Collapse are gone)* *(Changed 2026-12-17: from the left rail's foot to the right rail)*

---

### US-330 — Keep one conversation beside whatever I work on

As a member, I want one conversation to stay open beside any page I go to, so that I can talk about the work while I look at it, and never lose my place in either.

**Acceptance criteria:**
- AC-330a: the conversation stays open in Chat, the right panel, wherever I go until I change or close it, and the address keeps it while Chat shows, so a reload and Back bring it back; the panel opens only when I ask, and my browser remembers whether it was shown and which view.
- AC-330b: a conversation I open from a list, from Home or from a link opens in Chat beside where I am, its header saying where it lives; a link from outside HQ also shows its place.
- AC-330c: a reply keeps being written, and what I typed stays, while I move around; a link in the conversation opens beside it.
- AC-330d: I can switch to another conversation from the Conversations list, which shows them all or one place's (US-553).
- AC-330e: I can maximise it as the page until I go somewhere, hide it to the right rail, and bring it back where I left it from the rail or with ⌘J. *(Changed 2026-11-11: one button minimises and reopens it.)* *(Changed 2026-12-17: the right rail brings it back; ⤢ maximises, US-458)*
- AC-330f: I can drag its width, and my browser remembers it.
- AC-330g: deleting or archiving it closes it, and I stay where I was.

---

### US-331 — Start a conversation from anywhere without losing my place

As a member, I want to start a new conversation from any page, in the place I am on or another I choose, so that I can ask at once and still go back to what I had open.

**Acceptance criteria:**
- AC-331a: a new conversation is a draft in the panel's New view, beside the page, in the place I am on, with the message box ready, so the usual case is to type and send.
- AC-331b: I can choose another place I belong to from a list with search, and the chosen place says what a conversation there can do and which agent leads it.
- AC-331c: the draft waits, with what I typed, while I look at another view, and Esc never discards it; Discard puts back exactly the conversation I had open and drops what I typed.
- AC-331d: sending makes it the conversation in Chat beside the page.

---

### US-332 — Use the conversation at any window width

As a member, I want the conversation to fit the window I have, from a wide screen to a phone, so that I can keep talking whatever I use.

**Acceptance criteria:**
- AC-332a: on a wide window it sits beside the work; on a medium one it slides over the page, above a floating panel; on a phone it fills the screen and folds away, its icon in the top bar bringing it back, and ⋮ switching its views. *(Changed 2026-12-05: the navigation no longer shrinks to icons; the rail is always icons)*
- AC-332b: changing the window's width never loses the conversation, its scroll, what I typed or a reply being written.

---

---

## Connecting HQ to Agenthix Cloud, and its sign-in

### US-338 — Sign in to HQ with my Agenthix account

As a member whose organisation has connected HQ to Agenthix Cloud, I want to link my Agenthix account to my HQ account and sign in with it, so that I use one account, while HQ keeps working for everyone if Cloud is away. *(Changed 2026-11-14: this holds only while the `cloud` flag is on; in a released build it is off and nothing offers Cloud, US-490.)*

**Acceptance criteria:**
- AC-338a: in Settings › Sign-in I link my Agenthix account after entering my HQ password, and I can unlink it; an account linked to someone else is refused.
- AC-338b: signing in with it works only for a linked person still in the organisation, gives me HQ's own session, and asks Cloud for nothing that lists my other organisations.
- AC-338c: a return that did not start in my tab, a repeated return and a late one are refused.
- AC-338d: when the organisation disconnects, those who sign in with Cloud are told first and sign in with their HQ password from then on.

---

### US-339 — Be told by email the day before planned maintenance

As a member who linked an Agenthix account, I want an email the day before maintenance that affects my work, so that I am not surprised, while HQ keeps no email service of its own.

**Acceptance criteria:**
- AC-339a: HQ asks Cloud, through the connection, to email only the linked members a booked change affects, and sends a new time or a withdrawal for the same change.
- AC-339b: HQ asks nothing of Cloud when it is not connected or no affected member has linked an account.

---

### US-340 — Stay signed in on my phone, and sign my phones out

As a member who uses the mobile app, I want my phone to stay signed in while I use it and to be signed out when I do not for 30 days, and to see and sign out my phones, so that a lost phone does not stay signed in.

**Acceptance criteria:**
- AC-340a: a phone's session renews while it is used and ends after 30 days unused.
- AC-340b: Settings › Devices and connections › Phone lists my phones with when each was last used, and Sign out ends one at once.
- AC-340c: I see and sign out only my own phones.

---

### US-341 — Have the mobile app know its connection is alive and what needs me

As a member who uses the mobile app, I want it to know whether its connection to HQ is alive, which version of HQ it talks to and when something needs me, so that it shows the truth without asking again and again.

**Acceptance criteria:**
- AC-341a: the app can send a small event HQ acknowledges, and HQ's health check stays free of the version.
- AC-341b: a signed-in app can read HQ's version over its connection; one with nobody signed in cannot.
- AC-341c: HQ tells a person's own connections when their notifications, their needs-you counts or their runs change, and no one else's.

---

### US-342 — Read a guide whose pictures match the Fleet Console too

As a reader of the user guide, I want the pages about running Agenthix to show the Fleet Console's screens, so that I can follow them.

**Acceptance criteria:**
- AC-342a: each Fleet Console page of the guide has a picture of the real screen, made from a sample organisation, and a change to the Fleet Console's API that the sample no longer matches is caught before it is merged.
- AC-342b: the guide's administrator is a fleet admin, so the pages and pictures about diagnostics are true, and the server's clock and the sample's dates do not change a picture from one run to the next.

---

### US-343 — Cut a pre-release and publish its screenshots

As a maintainer, I want a tag such as an alpha to carry the guide's new and changed screenshots like any release, without reaching the live website, so that a pre-release can be checked before launch.

**Acceptance criteria:**
- AC-343a: a pre-release is captured in its release build, and its release carries its new and changed screenshots.
- AC-343b: every workflow is checked for mistakes whenever one changes.

---

## What the platform shows of Agenthix Cloud

### US-344 — See that Agenthix Cloud exists, and ask for it

As a member, I want sign-in pages and Settings to tell me what an Agenthix account would give me and let me ask for it, so that I can have it without finding out who runs HQ. *(Changed 2026-11-14: this holds only while the `cloud` flag is on; in a released build it is off and nothing offers Cloud, US-490.)*

**Acceptance criteria:**
- AC-344a: the sign-in page carries *Sign in with Agenthix Cloud* once HQ has said it offers it; when HQ is not connected it is greyed out with its reason beneath, and a public page carries no link to Cloud.
- AC-344b: on an invitation and in setup it is greyed out the same way, and when connected it says to accept with a username and password first and starts nothing.
- AC-344c: in Settings › Sign-in, when HQ is not connected, I can ask a fleet admin to turn it on, once, for good; afterwards it says I asked.
- AC-344d: the review at the end of setup mentions Cloud once, in a sentence with no action, and not on an HQ that Cloud runs.

---

### US-345 — Know which organisation I am in, and switch

As a member, I want to see which organisation I am in and what to do to reach others, so that I can move between organisations or start my own.

**Acceptance criteria:**
- AC-345a: the menu names only this organisation; when HQ is not connected it says other organisations need Agenthix Cloud and where to ask; connected but not linked, it points to linking my account; linked, *Switch organisation…* opens my switcher on Cloud.
- AC-345b: *Start your own organisation* is always there when HQ knows where Cloud is.
- AC-345c: a link out carries where to return to, what I was doing and where I came from, and nothing about the organisation or me.

---

### US-346 — Find Agenthix Cloud, and be offered it only where it removes a limit

As a fleet admin, I want one place in the Fleet Console that shows where the organisation stands with Cloud and how many people asked, and a single dismissible offer where Cloud would remove a limit I have hit, so that I am never sold what I do not need.

**Acceptance criteria:**
- AC-346a: HQ's page has a Cloud section in each state — not connected, connected, HQ on Agenthix Cloud — with one Connect wording and how many people asked when any did.
- AC-346b: the Fleet Console's menu head lists only this organisation and offers the switcher, as the member sees it.
- AC-346c: an offer appears only to a fleet admin, as one line, only on *no site available*, *backups kept on the machine* and *domain and HTTPS*; dismissing it is kept for good, for that person and that offer.
- AC-346d: Organisation › Infrastructure and HQ's page say where HQ runs, and link to the guide's page on Agenthix Cloud.

---

### US-347 — Be invited to the Responsible AI Pledge, without being nagged

As a member, I want to be invited to the Responsible AI Pledge and told why, and not asked again once I have signed or dismissed it, so that it never nags.

**Acceptance criteria:**
- AC-347a: from my first sign-in a card on Home invites me to the pledge and says why, and dismissing it is kept for me alone.
- AC-347b: without a linked Agenthix account HQ asks no one for the card; no link carries anything about me or the organisation.
- AC-347c: with a linked account, I am not shown the card once I have signed the current version, I can sign in one step if I have not, and a new version reaches me once.
- AC-347d: Settings shows me my own signature and links to my badge; no one else sees it there.

---

## Models and voice from one place (added 2026-10-23)

### US-355 — Keep the organisation's providers in one place

As an organisation admin, I want to add, replace, rename, check and remove the services the organisation reaches AI through, each with one key that is never shown back, so that the people and agents of the organisation can use models and voice without anyone holding a key.

**Acceptance criteria:**
- AC-355a: I add a provider by choosing its vendor and giving its key, and the key is checked with the vendor first, a refusal told in plain words; the organisation has at most one provider of a vendor. *(Changed 2026-11-10: no question about the type first)*
- AC-355b: I replace a key and the new one is checked before the old one is dropped; I rename a provider.
- AC-355c: a key is stored encrypted and never shown to me or anyone, only its last four characters.
- AC-355d: only an organisation admin, HQ's machine and Agenthix Cloud on a machine it runs may change providers; a member may not.
- AC-355e: before I remove a provider I am told what falls to what, and that a type goes down when I remove its last provider; I can revoke one at once. *(Changed 2026-10-28)*
- AC-355f: every change is recorded with who made it and when, and every organisation admin is told.
- AC-355g: I am told when a provider stops working, in the vendor's words and with what depends on it, and everyone else sees it only where they are choosing a model or using voice.
- AC-355h: each provider is one line on the AI page, which opens in place into its state, what uses it, the end of its key and, for a custom endpoint, its address. *(Changed 2026-11-14: the Providers page is part of the AI page, US-493)*
- AC-355i: I connect Agenthix Cloud from HQ, in setup or on the AI page, by approving a short code; it says when it is not available yet. *(Changed 2026-11-14)*

---

### US-357 — Set up HQ with models and voice

As the person who installed HQ, I want one setup, opened from the link the installer printed, that makes my account, describes the organisation, and gives my agents a model and a voice now or later, so that I can start even before I have the keys.

**Acceptance criteria:**
- AC-357a: setup opens at the first step that is still needed, whether I stopped there or came back.
- AC-357b: before setup is finished HQ's address shows no organisation: it says it is not set up yet and how to get a new link, or that it is almost ready.
- AC-357c: setup takes me through my account, the organisation, one AI step where I add providers (Agenthix Cloud is one of them) or skip it, and a last look. *(Changed 2026-11-10)*
- AC-357d: setup finishes with or without models and voice, says plainly what is not set up yet, and writes the organisation's defaults for what was added; a provider added later fills the defaults still empty, and until then HQ says models or voice are not set up rather than down. *(Changed 2026-10-28)*
- AC-357e: the defaults are chosen for me from what I added, I can change each on the AI step, and a preview plays the voice. *(Changed 2026-11-10; 2026-11-14: they are shown as what agents can do, US-491)*
- AC-357f: I give the organisation a name, a picture, a cover and a time zone, and a default billing profile is made, named after it.

---

### US-358 — Manage the organisation in a place of its own

As an organisation admin, I want a separate area for what only I manage, reached from my account menu, so that the organisation's page stays for everyone and my tools stay out of the way.

**Acceptance criteria:**
- AC-358a: only an organisation admin reaches it; a member who tries is told who to ask.
- AC-358b: its menu — Overview, People, Teams, Agents, Models and billing (AI, Billing profiles, Usage), Settings, and Where work runs — is in the panel beside the left rail, inside the same shell, so the conversation is beside it as anywhere, and the lit Manage takes me back to where I was. *(Changed 2026-11-14: AI replaces Providers and Models)* *(Changed 2026-12-17: inside the shell, not a separate area with a way back to the organisation)*
- AC-358c: the old addresses of what moved lead to where it went.
- AC-358d: its Overview shows what needs me and the day's figures.
- AC-358e: if I am not signed in, an address in it sends me to the sign-in page instead of leaving me waiting.

---

### US-359 — Know which model and provider every call uses

As a member or an organisation admin, I want every call to a model decided by one rule, so that I can tell which model through which provider a conversation, a task or a worker uses and why.

**Acceptance criteria:**
- AC-359a: one rule decides every model, listening and speech call, and answers a model through a provider or one problem.
- AC-359b: a call takes my pick, else the model a conversation already talks on, else the agent's own default, else the organisation's.
- AC-359c: the runtime follows the model and the provider, and I choose neither.
- AC-359d: the organisation, an agent, a project and I can each say which models may and may not run, with patterns such as a maker or a family, and a ban always wins.
- AC-359e: when nothing may run I am told what is missing and who can add it, and a pick a list cuts is refused rather than swapped.
- AC-359f: when a provider stops working new work goes through another and returns by itself, and a conversation fixed to it is offered the same model through another provider, never switched without my say.
- AC-359g: my own Claude subscription serves work in my own place only and never pays for HQ's own calls.
- AC-359h: a model picker shows each model with its provider and the ones a provider that is not working would serve are marked.
- AC-359i: when no default can be used, a call runs on the recommended model of the first provider that has one that may run, never merely on whichever model is listed first. *(Added 2026-11-17)*

---

### US-360 — Choose the organisation's models and voice

As an organisation admin, I want to set the models and the voice the organisation and each agent use, and which models may run, in one place, so that I decide what people get.

**Acceptance criteria:**
- AC-360a: the AI page holds three settings — Thinking, the default model (which a conversation and the work it hands off run on), Speaking, the voice, and Hearing, the listening model — each with Change under What agents can do, and a folded section, Which models may run. *(Changed 2026-11-14)*
- AC-360b: an agent can have its own of each or follow the organisation, and every agent has a voice.
- AC-360c: I edit a list with patterns and bulk selection, and a project admin or a person may narrow it for their own place but never widen it.
- AC-360d: speech is always Inworld TTS 2 and listening is one of three AssemblyAI live models or Inworld's one, and nothing else can be saved. *(Changed 2026-11-09)*
- AC-360e: I choose a voice by ear from the provider's own list, with filters and a search, and tapping a voice plays a sample.

---

### US-361 — Speak and listen through the organisation's providers

As a member, I want voice to work for any agent through the organisation's listening and speech providers, so that I can talk to it hands free.

**Acceptance criteria:**
- AC-361a: voice uses the providers the organisation chose for the agent, costed to the conversation's place, and says plainly, and who has been told, when no provider works.
- AC-361b: a sample of a voice plays through a working speech provider, and when none works I am told.
- AC-361c: one Inworld key covers hearing and speaking, and Inworld is the default way to hear; if it cannot be used, voice hears through AssemblyAI when the organisation has it. *(Added 2026-11-09)*
- AC-361d: the mobile app hears only through AssemblyAI, and says what is needed when the organisation has only Inworld. *(Added 2026-11-09)*

---

### US-362 — Make as many personal projects as I need

As a member, I want to make personal projects of my own besides my space, so that I can keep separate pieces of my own work, private to me.

**Acceptance criteria:**
- AC-362a: I make one by giving a name, whether or not I am an organisation admin, and it has its own files.
- AC-362b: only I see it; an organisation admin sees neither its contents nor its name.
- AC-362c: I can delete it by typing its name, and nobody else can; my space is never deleted.
- AC-362d: it has no members and cannot be shared, my work in it runs as me with my own subscription and lists, and its cost goes to the default billing profile.

---

### US-363 — Know what AI costs and who it belongs to

As an organisation admin, I want every call costed to a billing profile and a report of what each profile, project, agent and person used, so that I can say whose cost it is.

**Acceptance criteria:**
- AC-363a: every call is written once to a ledger that is only added to, with its cost in exact millionths.
- AC-363b: a cost says whether it is estimated from list prices, included in a subscription, unpriced, or awaiting Agenthix Cloud's actual figure, and voice at list price is said to be an estimate.
- AC-363c: HQ's own calls — replies, titles, summaries and samples — are costed.
- AC-363d: an agent's calls on a site are costed once each to their project and billing profile, even if reported twice.
- AC-363e: listening and speech are costed by the time and the characters used.
- AC-363f: I make, rename, archive and choose the default billing profile; the default and one projects use cannot be archived until they move.
- AC-363g: a new project gets the default profile and, when there are two or more, its creator may pick one; only I change it later.
- AC-363h: Usage shows a month by profile, project, agent or person, keeps each currency and basis apart and exports to a file; other people's personal projects are one row, Personal projects, never named. *(Changed 2026-12-04.)*
- AC-363i: a month is cut in the organisation's time zone and a person who is erased stays in the report as a former member.

---

### US-364 — Keep provider keys out of agents' containers

As a machine owner, I want an agent's model calls to pass through my site without its container ever holding a provider key, and each call's usage to be reported to HQ, so that a key cannot leak from a run and every call is costed.

**Acceptance criteria:**
- AC-364a: the site relays a call only for a run's own turn, from its own container, with the turn's key set at the last step.
- AC-364b: the site's log never holds a key, a token or a body.
- AC-364c: the relay works behind a proxy without giving the proxy the key.
- AC-364d: each call's usage is read as the answer passes, unchanged, and reported to HQ.
- AC-364e: a report waits on disk until HQ acknowledges it, so a restart loses none.
- AC-364f: a call through Agenthix Cloud uses a token HQ gives the site and never one the harness sent.

---

## Workflows, secrets and GitHub (added 2026-10-25)

A place's secrets — a project's, or a person's own storage's — are used only by **workflows**: fixed steps a person approved word for word, run by the site in containers of their own. An agent proposes and runs them, and never holds a secret.

### US-375 — Approve the workflows that may use my place's secrets

As a project administrator, or a person for their own storage, I want every workflow that can use my place's secrets listed, and each new version of one to wait for my approval, so that nothing runs with a secret unless a person read it and agreed.

**Acceptance criteria:**
- AC-375a: every workflow of my place is listed with its steps, the secrets it uses, its versions and its runs; a new version waits for the place's administrators, and an agent can never approve, decline or switch one.
- AC-375b: I approve one exact version, identified by its hash; it then runs as often as needed until a newer version is approved, a version waiting meanwhile never stops it, and the same files in another project wait for that project's own approval.
- AC-375c: before I decide, plain checks with no model flag risky patterns and a reviewer that holds nothing advises; the card in the conversation offers Approve only when the plain checks allow it, and otherwise only the full review, with the reason.
- AC-375d: in my own storage I approve only GitHub permissions over contents and pull requests; anything wider also needs an organisation administrator.
- AC-375e: I switch a workflow off, which stops it running for anyone and stops a run in progress, and on again without approving it again.
- AC-375f: when the executor image changes, an approval carries over only where its tools are the same; otherwise the version asks for approval again while the one approved before keeps running.

---

### US-376 — Keep my place's secrets and variables

As a project administrator, or a person for their own storage, I want to keep the secrets and the plain settings my place's workflows use, so that each value is in one place, used only where it is named, and never seen again once typed.

**Acceptance criteria:**
- AC-376a: a secret is typed, or uploaded as a file of up to 48 KB, once; it is stored encrypted, never shown again to anyone, agents included, and can only be replaced.
- AC-376b: each secret says what it is and where to get a new one, and may carry a rotate-by date: the administrators are told a week before, and it shows overdue from the day.
- AC-376c: a variable's value is in plain sight with every change old → new; a name that changes how programs run is refused, and a value that looks like a secret is questioned before it is saved.
- AC-376d: I see which workflows use each secret and variable, and deleting one that a switched-on workflow uses is refused, naming the workflows.
- AC-376e: every set, replace and delete, and every run that used a secret, is recorded with who and when, never the value.
- AC-376f: only the place's administrators change them; the place's people read their names and descriptions.

---

### US-377 — Let agents use workflows without ever holding a secret

As a member, I want an agent to write, propose and run workflows for the work I give it, so that it can deploy, push or open a pull request without a secret ever being in its container, where an instruction hidden in a file could make it leak one.

**Acceptance criteria:**
- AC-377a: an agent lists the place's workflows by name, proposes a new version from a definition in one of the place's workspaces, runs an approved one on a workspace it names, and checks on a run.
- AC-377b: a run an agent starts is on behalf of the person its run is for, so an agent working for someone who only reads the place cannot run one; an agent may run a workflow a limited number of times an hour, and people are not limited.
- AC-377c: no secret value, and no GitHub token, ever reaches the agent's container; a plain `git push` there fails, naming the `push` workflow.
- AC-377d: the agent gets each step's result and the last lines of its masked output, and of a run that left a secret in a file only that its changes were dropped.
- AC-377e: values that change from run to run are parameters, checked against the rule approved with the workflow, and reach the steps as files, never as text pasted into a command.

---

### US-378 — Run workflows on my machine without exposing what they hold

As a machine owner, I want my site to run each workflow exactly as approved, apart from the agents, so that a secret it is given can't be read by an agent or sent anywhere that wasn't approved.

**Acceptance criteria:**
- AC-378a: the site checks the version's hash again and runs only the approved files, from a read-only folder, on a snapshot of the workspace the agent can't change while it runs.
- AC-378b: each step runs in a fresh, hardened container with only the secrets that step names, as files, and the container is removed before the next step starts.
- AC-378c: a step has no network unless hosts were approved, and then reaches only those hosts, through a proxy that answers its name lookups and refuses the machine's own and private addresses.
- AC-378d: what a run changed reaches the workspace only after a scan finds no secret in it, git's own stored objects included, and a file the agent changed meanwhile is kept.
- AC-378e: the site never follows a symbolic or hard link while reading, copying or writing back.

---

### US-379 — Set up GitHub for the organisation

As an organisation admin, I want to register the organisation's own GitHub App once and decide which GitHub accounts it may work on, and for which places, so that agents can work on our repositories and our clients' without a long-lived key.

**Acceptance criteria:**
- AC-379a: I register the App from one page, *Manage organisation › Settings › GitHub*, choosing the GitHub organisation that owns it; the page holds the App and its accounts, and Infrastructure's GitHub App card leads there.
- AC-379b: anyone may install the App, but a new installation is used only once I allow it, choosing every shared project or chosen ones, and the people whose own work may connect (none by default); I can ignore one instead.
- AC-379c: the page shows the App's real permissions on GitHub with what uses each, what each account lets it reach and whether it accepted the latest permissions, and gives me an install link to send a client.
- AC-379d: after GitHub sends me back, the page looks for the new installation itself, with no Refresh to press.

---

### US-380 — Connect a workspace to a repository, with its starter workflows

As a project administrator, I want to connect a workspace to a new or existing repository through one flow that checks before it creates, so that agents can work on the code and share it through approved workflows.

**Acceptance criteria:**
- AC-380a: I set my project's default GitHub account from those it may connect to, and a connection starts there; a person's own space is offered the accounts chosen for them.
- AC-380b: before a repository is created, the flow checks that the account can create one and that the name is free, says how to fix an account that can't, offers the existing repository on a clash, and deletes a repository it created if a later step fails, saying so.
- AC-380c: an existing repository is checked out into an empty workspace, or receives a workspace's files when it is empty or shares their history, and is otherwise refused, never overwritten; a workspace's own branches are never moved.
- AC-380d: once connected, the starter workflows `push`, `pull` and `open-pull-request` wait for approval in the same sitting.
- AC-380e: a connected workspace shows the workflows that reach GitHub, the repository's own GitHub workflows with their last run, and the secrets on GitHub by name, each saying whether it came from Secrets.

---

### US-381 — Follow a workflow's run

As a member, I want to start a workflow and follow its steps, in its own page and in the conversation that started it, so that I can see what it did and where it stopped.

**Acceptance criteria:**
- AC-381a: I run a workflow from the Workflows section, its parameters checked before anything is sent, and its run shows each step's state and time, the running step's live masked output, and Stop for anyone who could start it.
- AC-381b: in the conversation a run under way is in the work bar with the step it is on; once finished it moves into the thread where it ended, with how it ended and a link to the run.
- AC-381c: I see all of a step's masked output, and which file and which secret a scan found.

---

### US-382 — Keep secrets safe around GitHub and in output

As a project administrator, I want GitHub tokens narrowed to each run, protected branches and GitHub's own secrets kept from what agents push, and secret values hidden from output, so that a workflow can't do more than it says or show what it holds.

**Acceptance criteria:**
- AC-382a: each run gets its own GitHub token, for its workspace's own repository by GitHub's ids, with only the permissions its workflow declares, checked against which places may connect at every mint, and ended when the run ends.
- AC-382b: `push` and `open-pull-request` refuse a protected branch, read from GitHub when the run starts, and refuse when it can't be told.
- AC-382c: `set-github-secrets` sets environment secrets only, on an environment that only protected branches may deploy from.
- AC-382d: every secret of the place is hidden in a run's output in its common encodings, and a run that printed one is flagged and the administrators told to replace it.
- AC-382e: *Turn off what uses it* switches off at once every workflow that uses a secret or variable, and stops their runs in progress.
- AC-382f: adding a secret can also set it on GitHub, which proposes `set-github-secrets` for it.

---

## Knowledge at every level (added 2026-10-26)

Written from the finished code at the close of the agent knowledge unit. Knowledge is what a place has written down to share — processes, decisions, conventions, reference — as **pages** in **sections**, at four **levels**: the platform guide (how Agenthix works), the organisation's, a project's, and Your space's. Agents look it up when they need it; people browse, edit and restore it in the Knowledge tool. What agents find and change on their own is in US-324.

### US-383 — Ask an agent about Agenthix itself

As a member, I want an agent to answer a question about Agenthix from the product's own guide, so that it finds the right screen or setting without asking me back, in the words the product uses.

**Acceptance criteria:**
- AC-383a: asked how to do something in Agenthix, the agent searches the guide before answering or asking back, and names the screens and settings as the guide does.
- AC-383b: the guide agents read is the user guide of the running version, with its glossary and a list of the agents' tools; a guide page without a description, a glossary that cannot be read, or a tools list that differs from the tools stops the build.
- AC-383c: whatever the guide describes, the agent is reminded that what it may do is what its own tools allow.

### US-384 — See what an agent did with knowledge, and undo it

As a member, I want to see in the conversation which knowledge an agent searched, read and changed, and to open or undo a change, so that I can trust what it writes down and correct it at once.

**Acceptance criteria:**
- AC-384a: each search, read and change of knowledge is one line among the reply's steps, in plain words, naming the places searched or the page.
- AC-384b: a change says in one line what changed, opens the page's history at that version, and can be undone once.
- AC-384c: every change records who made it — me, or the agent and the person it acted for, with the conversation or run it came from — and that record outlives the agent and the conversation.

### US-385 — Browse, search and read a place's Knowledge

As a member, I want to browse, search and read the pages my team has written down, in a project, in Your space and for the whole organisation, so that I can find what we know without asking an agent.

**Acceptance criteria:**
- AC-385a: I see a place's knowledge as sections and pages, newest first, with what each is about, its tags and properties, and who changed it last; I narrow it by tag and property, and pages that need fixing — a page put there by hand included — are gathered with what is wrong.
- AC-385b: I read a page with its headings, follow its links to other pages, the organisation's included, and see which pages link to it.
- AC-385c: I search for the words I type in this place, the organisation's or both, and each result says where it is from.
- AC-385d: what I am offered shows what I may change: someone who may only read sees no way to change.

### US-386 — Write and keep a place's Knowledge

As a member who may change a place, I want to write, change, move and delete its pages, and to see and undo what was changed, so that the team's knowledge stays right and nothing is lost by mistake.

**Acceptance criteria:**
- AC-386a: a project's Members and Admins change its knowledge and a Viewer only reads it; Your space's is mine alone; the organisation's is changed by its admins; and every change, mine or an agent's, goes through one gate that keeps the page as it was before.
- AC-386b: I write a page as a title, description, tags, properties and text, never front matter, and the same rules the agents meet tell me on each field what to fix; nothing that breaks them is stored.
- AC-386c: when someone changed a page while I was editing it, nothing is lost: I keep my text, see theirs and who made it, and choose; two changes at once never mix.
- AC-386d: I move a page to another section without its ever being under both names or under neither.
- AC-386e: a deleted page is kept 30 days with who deleted it and can be restored; I can remove a page, or one version of it, for good after one confirming step.
- AC-386f: I see every earlier version with who made it and what it changed, and restore one as a new version; earlier versions are kept 30 days, a page's last 20 always, and tidied away by themselves after that.

### US-387 — Keep the organisation's own Knowledge

As an organisation admin, I want one place for how the whole organisation works that every member and agent can look up, so that it is written once and not copied into every project.

**Acceptance criteria:**
- AC-387a: every member and every agent reads it, from the organisation's area and from any project; only organisation admins, and agents acting for one, change it.
- AC-387b: it has the same screens as a project's Knowledge, at its own address in the organisation's area, with a card on the Workplace.
- AC-387c: it is kept on the organisation's default site from its first use and does not move when the default changes.
- AC-387d: no project can take a name that is a level of knowledge (org, platform, personal) or the key ORG.

### US-388 — Reach another place by asking for work there

As a member, I want to bring another place into a conversation by asking for work there, so that what an agent finds in one place reaches another only when I ask, and a place I did not ask for stays out of reach.

**Acceptance criteria:**
- AC-388a: a conversation reaches its own place, the organisation's knowledge and the platform guide, and any other place only when I ask for work there. *(Changed 2026-11-29: it was only after I added the place.)*
- ~~AC-388b: only I, whose conversation it is, add or remove a place, and only one I can open, after being told what adding lets the agent do; the agent can ask me with a card but never adds one.~~ *(Retired 2026-11-29 — a place is asked for with work there and never added; no card and no Add.)*
- AC-388c: a place I lose access to drops out of the conversation, and nothing reaches it from then on.
- AC-388d: the agent knows which places it has and which it has not, and says a place out of reach was not searched rather than that it is empty.
- AC-388e: the agent starts work in any place that I and it share when I ask for it, and says how a project admin assigns it when it is not assigned there.

---

## Seeing the agents' work (added 2026-10-27)

Written from the finished code at the close of the unit *seeing the agents' work*. People direct agents in Agenthix, and must be able to see what the agents made — a report, a chart, a data file, a change to a codebase — without leaving it. A file opens read-only and in place wherever it is named; the page that coordinates the agents never carries the file's bytes (US-397, in [`cross-cutting.md`](cross-cutting.md)); and what the fleet admin sees of the machine that carries them is US-396, in [`console.md`](console.md).

### US-390 — Open what an agent made, where I am

As a member, I want to open any file an agent produced, in place and read-only, drawn the way it should be read, so that I can see the work without downloading it or leaving Agenthix.

**Acceptance criteria:**
- AC-390a: I open a file from a project's or my own Files, a workspace, an artefact, a knowledge page, a task, a link or a chip, and see which file it is, where it lives, its size and what kind it is.
- AC-390b: Markdown reads as a page, plain text and code as text (code highlighted, its language named), JSON as a tree and as text, a CSV file as a table I can sort, an image as an image and a PDF as a PDF; a kind that cannot be drawn says so and offers Download.
- AC-390c: a file too large to show in full shows its start and says so; text that is not text, a file that changed while I was looking (I can open the new version) and a file that is gone are each said in words.
- AC-390d: when a file cannot be reached I am told why — the machine's relay is not answering, or the machine is not — naming them, and can try again; the page does not load forever.
- AC-390e: someone who may not see a place gets what they would for a place that does not exist, and never a file's name.

### US-391 — Download any file, and attach one to a task

As a member, I want to download any file I can reach, whatever its kind or size, and to attach a file to a task, so that nothing an agent made is out of my reach and I can give an agent my own.

**Acceptance criteria:**
- AC-391a: Download is offered for every file I can reach, of any kind and any size, and gives the file as it is.
- AC-391b: I attach a file of up to 10 MB to a task; a larger one is refused at once, telling me the limit before anything is sent.

### US-392 — See pictures and files where they are written

As a member, I want the images in the text I read — a file, a knowledge page, a task's description and comments, an agent's reply — drawn where they are written, and a link to another file to show what it is, so that a report reads as the report it is.

**Acceptance criteria:**
- AC-392a: an image a text names — in its own folder, in the place's other folders, or a task's own attachment — is drawn there; one that is not there, or that I may not see, shows as a broken image with its name and reveals nothing.
- AC-392b: an image on another website is not asked for until I click *Load*, so opening a page never tells another website that I am reading it.
- AC-392c: a link to a file alone on its line shows a card with what the file is and opens it; inside a sentence it is a chip.
- AC-392d: nothing in a file can run: only an image, with its address, text, width and height, is drawn inside a text, and every other tag stays text.

### US-393 — Reach a file from wherever it is named

As a member, I want each file to have one link that opens it in place, and files, folders and tasks that are named in a conversation to be chips I can click, so that I can follow an agent's words to the work and point an agent to a file myself.

**Acceptance criteria:**
- AC-393a: *Copy link* gives the file's one address — the place's own, with the tool and the file — which opens it in place for anyone who may see the place and never names a machine or a ticket; a file that is gone says so and where it was.
- AC-393b: a file, folder, task or attachment an agent names, or a link pasted into a message, is a chip with its kind, status or title; a task I may not see stays plain text; a file that is gone is struck through.
- AC-393c: a chip opens the file in the full-screen view, with its conversation as the Chat in it; a link to another place goes to that place. *(Changed 2026-11-29: it opened in a viewer over the main area.)*
- AC-393d: *Mention* puts a file in my message as a chip where I am typing, one Backspace removes it whole, and a path I type or paste becomes a chip; what is sent is the text with the paths written out.
- AC-393e: typing `@` offers the files of the conversation's places by name, narrowed as I type, which I choose with the keyboard or a click; Escape closes it and leaves my text.
- AC-393f: agents are told how to name files and tasks, and what they attach comes back with the name that makes it a chip.

### US-394 — See a task's files where I asked for the work

As a member, I want a task's attachments and the files its runs worked on to open in the viewer over the task, so that I find the result where I asked for the work.

**Acceptance criteria:**
- AC-394a: a file in a task's folder opens in the full-screen view, with the task's conversation as its Chat, and still downloads. *(Changed 2026-11-29: it was a task attachment in a viewer over the task.)*
- AC-394b: the folder the task's runs work in is listed in the task's Files tab (AC-486a), and I step into its folders and open its files. *(Changed 2026-11-14: it was listed under its attachments.)*
- AC-394c: a task's file has a link that names the project, the task and the file, which opens the task and the file together; someone who cannot see the project is told it is not found.
- AC-394d: a file in a task's own text, whatever place it is in, opens in the full-screen view. *(Changed 2026-11-29: it opened in a viewer over the task.)*

### US-395 — See where a workspace stands in git

As a member, I want to see a workspace's branch, whether it has uncommitted changes and its last commit, so that I know where the agents left it without asking.

**Acceptance criteria:**
- AC-395a: above a workspace's files and my project's `files/` one line shows the branch (or the commit checked out), clean or how many files changed, the last commit and how long ago, and a merge or rebase left stopped halfway; a folder that is not a repository shows no line.
- AC-395b: reading never runs anything a repository is set up to run and never gets in the way of an agent's own commit.

---

## The Library, skills and the asset layer

### US-398 — Find and add skills and other assets in the Library

As a member, I want one place that lists everything installed for the organisation, and a plain way to add more, so that I can see what my agents can be given and bring in what is missing.

**Acceptance criteria:**
- AC-398a: the Library, after Agents in the sidebar, lists every installed skill, agent template, board template and team template in one searched view that I narrow by type and by state; each row says what it is, who signed it or that it was made here, who has it and what state it is in, and its whole row opens the asset's page.
- AC-398b: an administrator adds a skill from Agenthix's shelf, from an upload (a ZIP or a folder, with its signature file if there is one) or from a link, beside *New skill*; the shelf marks what the organisation already has and narrows by what a skill is suited to.
- AC-398c: before anything is installed I am told what comes with it: a template's role skills, the ones I already have and the ones that are newer.
- AC-398d: an asset is installed once for the organisation however many agents have it, and installing the same version again changes nothing.
- AC-398e: a link must be an https address on the public internet; anything else is refused in words that do not say why.

### US-399 — Know who signed what I install

As an administrator, I want to be told who published an asset and whether it was changed on the way, so that I decide what to trust.

**Acceptance criteria:**
- AC-399a: I am told one of four things before installing: signed by someone I trust, signed by someone new (and I may trust them, install once or cancel), not signed (installable only after I say I have read it, if the organisation allows it), or changed after it was signed (refused, with no way round).
- AC-399b: the publisher is who signed, never what the package says about itself; Agenthix's name belongs to Agenthix alone; the same name from a different signer is a different asset, never an update.
- AC-399c: I record the publishers the organisation trusts exactly, a release workflow of a repository, a key or a person, and remove them; Agenthix is always on the list.
- AC-399d: I choose whether unsigned assets are allowed or never, and who may install from outside.

### US-400 — Update, roll back and remove what is installed

As an administrator or Library maintainer, I want to move an installed asset between versions on purpose and take one out knowing what depends on it, so that agents use the version I chose.

**Acceptance criteria:**
- AC-400a: an update is offered only for a newer version signed by the same publisher, and shows what changed.
- AC-400b: I roll back, or install any version on purpose, with a reason that the history keeps; a version its publisher withdrew warns me first, naming why.
- AC-400c: I can skip a version, or dismiss news about an original, and am not asked again until a later one is out.
- AC-400d: removing an asset names the agents that have it, or what was made from a template, and asks first; only administrators remove.

### US-401 — Write and publish a skill

As a member, I want to draft a skill, see exactly what changed and publish it with a note, so that agents get a version someone chose.

**Acceptance criteria:**
- AC-401a: *New skill* asks for a name and a description, checks the name as I type and opens an editor on a draft that no agent sees; the draft is shared by everyone who may edit it and saves itself.
- AC-401b: the editor shows the skill's files with a marker for each change, lets me view, edit and compare each file, and checks the skill against the Agent Skills rules as I edit.
- AC-401c: *Publish* shows every changed file, asks for a note, makes the next version and publishes only the draft I saw.
- AC-401d: editing a skill another publisher signed makes the organisation's own copy and sets the original aside, one click to go back; the two are one entry in the Library.
- AC-401e: a copy credits what it was based on, and a line is shown as verified only when HQ recorded it.
- AC-401f: I can ask an agent to edit, and am told which agent will answer and where before anything is sent.

### US-402 — Look after the Library together

As an administrator, I want to name the people who look after the Library and say what everyone may do, so that skills are kept right without everyone being an administrator.

**Acceptance criteria:**
- AC-402a: I name Library maintainers, who create, edit and publish every Library asset, update, roll back and review proposals; installing from outside, removing, choosing agents, trust and naming maintainers stay with administrators; I am shown what maintainers reach before anyone is named.
- AC-402b: a project's administrators publish its skills, its members edit drafts and add skills, and viewers read; an organisation administrator outside the project acts nothing there.
- AC-402c: *Library and skills* in Settings holds trusted publishers, unsigned assets, who may install, Library maintainers, skills found in files, personal skills outside Your space and the built-in switches.

### US-403 — See and choose what each agent has

As an administrator, I want to see every skill an agent will use and say which agents have which, so that agents have what they need and no more.

**Acceptance criteria:**
- AC-403a: an agent's page lists everything it will see, grouped by why it has it, with what was set aside and why.
- AC-403b: an administrator adds a skill to chosen agents or every agent and removes one from an agent; members read what they can see.
- AC-403c: the page estimates what the listing costs each request and warns when it grows past about 20 skills or 4,000 tokens.
- AC-403d: when one skill comes from two places, the organisation's installed one wins over the project's, and the project's over the person's; what was set aside is shown with the reason.

### US-404 — Decide which skills found in files run

As a project administrator, I want to see the skills agents find in a place's files and switch them on or off, so that nothing reaches an agent without someone choosing it.

**Acceptance criteria:**
- AC-404a: a place's Skills page lists the skills found in the place, for one agent and in each workspace's repository, with their version and state, and *All on* and *All off* for the page and each group.
- AC-404b: the default for skills found in files is *Off by default*, *On by default* or *Never*, a place only ever stricter than the organisation; a switch holds for the files as they were switched on and goes off when they change, and says why.
- AC-404c: publishing a skill found in files asks for a note and gives it a version; a change made outside the editor shows what changed with *Publish* or *Put back*; rolling back asks why and publishes the older files as the next version.
- AC-404d: *Add to this place* copies an installed skill in, offering a newer version later; *Remove* deletes a place's skill; a workspace repository's skill can only be switched.
- AC-404e: members edit and add, administrators publish and switch, viewers read; in Your space the person does everything.

### US-405 — Keep my own skills with me

As a member, I want the skills I write in Your space to follow me into my own conversations, so that I do not copy them into every project.

**Acceptance criteria:**
- AC-405a: a skill I published in Your space reaches my own conversations everywhere, projects included, at the version I published.
- AC-405b: it reaches no one else's run, no task and no scheduled run, and an administrator can turn it off for the organisation.

### US-406 — Pick a skill and see it used

As a member, I want to ask an agent for a skill by name and see afterwards that it used it, so that I know it did the work that way.

**Acceptance criteria:**
- AC-406a: typing `/` at the start of the message box offers the skills this conversation's agent has, grouped by where each comes from and narrowed as I type; my choice stays in the message as highlighted text and is sent as a choice, not parsed from the words.
- AC-406b: text I type that begins with `/` is plain text for the agent; the runtime's own commands are never reached.
- AC-406c: the work shows *Used the skill* with its name and opens it beside the conversation at the version the run used, for whoever may see it.
- AC-406d: a skill's page says when it was last used and by which agent.

### US-407 — Review what agents propose

As a member, I want an agent that learns a good routine to propose it as a skill, and a person to decide, so that no agent changes what other agents are told.

**Acceptance criteria:**
- AC-407a: an agent proposes a skill rather than writing one; from my own conversation, where I may edit, it becomes my draft with *Open draft* and *Publish* on its card, and from anywhere else it is a proposal.
- AC-407b: proposals reach the people who review their level, counted on the Overview, in the Library and on a project's Skills page; they accept, edit then accept, or reject with a note, and the agent is told the outcome.
- AC-407c: an agent's request to publish, roll back, switch on or install is a card for the person it acts for, shows what would change, and runs only if that person approves and still holds the right.

### US-408 — Use ready-made templates

As an administrator, I want agent, board and team templates to be installed, checked and kept up to date like skills, so that I can make agents and teams from them.

**Acceptance criteria:**
- AC-408a: templates ship with HQ and install, update and are removed through the same asset layer, each carrying every skill it needs, built from one source.
- AC-408b: from a template I create an agent, or use a team template through its review.
- AC-408c: an agent can be exported as an agent template package, and installed again in the Library.
- AC-408d: Kernel's own skills ship with HQ and are Kernel's alone.

### US-409 — Rely on the built-in skills

As an administrator, I want a small set of skills every agent has, so that agents work well in Agenthix from the first conversation.

**Acceptance criteria:**
- AC-409a: working with git and creating a skill are built in and on for every agent, git only in a run that works in a repository; I can switch a built-in off and on again, the switch holds across upgrades, and members read the list.

---

## Code work on branches, and live previews (added 2026-11-02)

### US-410 — Let every piece of code work run on its own branch

As a developer, I want every task and conversation in a code workspace to work on a branch of its own, in a working copy of its own, so that many can run at once on one workspace without getting in each other's way.

**Acceptance criteria:**
- AC-410a: a task given a code workspace, or any conversation whose work the agent starts in one, works on its own branch (one per conversation and workspace; never for a project's Viewer), named from the work, in a working copy that its later runs keep; whether work is code work is decided from the workspace's folder, never by an agent.
- AC-410b: every commit reaches the workspace's repository: at once with the agent's commit tool, while the run goes when the agent uses its own `git`, and at the end of a run, which commits anything left as *Work in progress*; the agent can bring `main` into its branch.
- AC-410c: agents read the workspace's own folder but never write it, nothing an agent writes in a copy (a Git hook, setting, filter or link) runs or is followed on the site, and only a merge, a restore, turning Git on or a pull from GitHub moves `main`.
- AC-410d: a run on a branch is told its branch, how far behind `main` it is, the other branches and who works on them, and which tools it has for Git and for the live preview. *(The live-preview part is behind the `livePreview` flag, in development, so not in the release.)*
- AC-410e: the lead is told the place's workspaces and which are code workspaces, and names one when it makes a task.
- AC-410f: a Member or Admin renames a branch, and deletes an unmerged branch whose work is over, told how many commits are lost; removing a workspace lists its branches first.

### US-411 — Turn Git on for a workspace

As a member, I want to make a plain workspace a Git repository with one confirmation, so that its work can go on branches.

**Acceptance criteria:**
- AC-411a: the confirmation says what happens; the files are recorded as the first version, by me, with a standard `.gitignore` when there is none, and files over 50 MB are left out and named.
- AC-411b: a workspace without Git shows its files only, with *Turn Git on* where Live preview and Git would be. *(The live-preview part is behind the `livePreview` flag, in development, so not in the release.)*

### US-412 — Review a branch in the workspace view

As a developer, I want a read-only view of a workspace that shows a branch's files and its changes, beside HQ's chat, so that I can review the work as in a light IDE.

**Acceptance criteria:**
- AC-412a: opening a workspace fills the page beside the app's rail, without the project's menu, with a way back to the project and a switcher of the project's workspaces, most recently opened first.
- AC-412b: the branch select lists `main` first, then each branch with whose it is, what works on it, how far ahead and behind it is, and whether it has a live preview.
- AC-412c: Files shows the branch's tree with each changed file marked and opens a file read-only, read at the commit in view through the relay like any other file (AC-454a); Git lists the changed files and shows each one's changes against `main`; nothing in the view edits a file.
- AC-412d: the conversation beside the view is the branch's: a task's thread for a task's branch, the conversation for a conversation's; on `main`, *New conversation* starts one on a branch of its own.
- AC-412e: a link opens the view at a branch, a section and a file, and the view remembers where I was, per workspace.
- AC-412f: on a laptop, a tablet and a phone the view folds so that the conversation and the middle stay usable.

### US-413 — Merge a branch into main

As a member, I want to take a branch's work into `main` as one version, even while its agent is still working, so that `main` holds finished pieces of work.

**Acceptance criteria:**
- AC-413a: *Merge into main* shows the changed files, a summary from the work and the version it goes in as; the branch goes in as one version and, with no agent working on it, closes.
- AC-413b: while an agent works on the branch, a merge takes what is committed so far, and the next merge brings what came after without clashing with itself.
- AC-413c: a clash merges nothing and names the files and the versions of `main` that changed them; a dialog made against an older `main` changes nothing.
- AC-413d: after a clash, the branch's agent is asked at once, on my behalf, to bring the branch up to date.
- AC-413e: an agent merges only when I press *Merge* on the card it puts in the conversation, and as me.
- AC-413f: with the workspace connected to GitHub, versions pushed there arrive first, and `main` is pushed after.

### US-414 — Keep main's versions, restore one, and deploy main

As a member, I want to see `main`'s versions, restore any of them and deploy `main` with an approved workflow, so that nothing is lost and deploying stays the organisation's choice.

**Acceptance criteria:**
- AC-414a: `main` lists its versions newest first, each with its number, summary, who merged it, how many files and when.
- AC-414b: *Restore* makes a new version with exactly the files of the one restored, deleting nothing from the history.
- AC-414c: *Deploy…* lists the place's approved workflows that are on and runs the one chosen; with none, it says how to add one.

### US-415 — Read a code workspace as a Viewer, and change nothing

As a viewer, I want to see a code workspace's files, branches, changes, versions and live previews, so that I can follow the work without being able to change it.

**Acceptance criteria:**
- AC-415a: where I read the work (a Member or Admin of a closed project) I see everything in the workspace view; a Viewer or a Planner has no workspace view, and every action — merge, restore, delete a branch, start or stop a live preview, reload, start an app, message the agent, *New conversation* — is greyed with the reason or absent, and refused by the server. *(The live-preview part is behind the `livePreview` flag, in development, so not in the release.)*

> **Behind the `livePreview` flag, in development, so not in the release:** US-416 to US-421 (the live preview itself). The product does not keep these promises while the flag is off. The QA model has no mark for a promise outside the release, so this note stands in for one. What stays on with the flag off in US-418: install scripts are off in every agent command, and a blocked package outside a live preview gets a card in the task's thread.

### US-416 — See the app running beside the conversation

As a developer, I want to open a live preview of any branch and see the app running beside the agent's conversation, so that I can try it while the agent works.

**Acceptance criteria:**
- AC-416a: *Live preview* on a branch starts one on the branch's copy, making a copy when the branch has none, on a site HQ picks, saying where and how full it is; a second person sees the same one.
- AC-416b: the app shows in the middle with the live preview's own bar fixed at the top — its state, *Reload*, the address, *New tab*, *Stop*, the site and how full it is — and the conversation is never covered, on a tablet or a phone either.
- AC-416c: the app reloads when the agent asks, by itself with *Auto* when the branch gets commits, or with *Reload*; the person who started it or a project Admin stops it.
- AC-416d: each app has an address of its own that cannot be guessed, a separate origin, opened only with a single-use ticket HQ signs for one person and one app, and a short-lived cookie.

### US-417 — Have the agent run the app, or start it myself

As a developer, I want the branch's agent to start, stop and reload the app, and to start a known app myself, so that a live preview shows the app even where no agent works.

**Acceptance criteria:**
- AC-417a: every run on a branch has the app tools, which act only on its own branch's live preview on its site; `start_app` on a branch with none opens one first, with the rules a person's start has; nobody is asked to allow them.
- AC-417b: the strip offers *Start* for each app known on the workspace, as it was last started.
- AC-417c: the lead can offer a live preview of a task's branch with a card that opens it. *(The live-preview part is behind the `livePreview` flag, in development, so not in the release.)*
- AC-417d: an app that listens only on `localhost` works without change.
- AC-417e: `main`'s live preview runs from a copy of its own that follows `main` as it moves.

### US-418 — Decide which services and install scripts run

As a member, I want services and package install scripts to run only after a person's yes, named and explained, so that an agent's choice of package cannot run code on the site unasked.

**Acceptance criteria:**
- AC-418a: services declared in `.agents/services.yaml` run beside the app on an internal network of their own; a new or changed one waits for a yes in HQ, which holds across a site restart.
- AC-418b: install scripts are off in every agent command; the agent's `install_packages` runs the scripts of packages that pass the rule; a blocked one is asked about by name, on the strip or with a card in the branch's thread, and a yes lets that one version run on that branch.
- AC-418c: an organisation admin names the organisation's own npm scopes, whose packages are trusted.

### US-419 — Give a live preview its secrets through an approved workflow

As a member, I want an app that needs secrets to get them only through a workflow a person approved, so that the agent never holds them.

**Acceptance criteria:**
- AC-419a: *Start live preview* and *Reload live preview* workflows that the place approved and switched on are offered, run aimed at the live preview, and hand the secrets they name to the app's own container, never to the agent's container or into the copy.
- AC-419b: what the agent reads from a live preview that holds secrets is masked.

### US-420 — Know where a live preview runs, and why it stopped

As a developer, I want to see which site runs my live preview and why it stopped, so that I can start it again, stop another, or pick another site.

**Acceptance criteria:**
- AC-420a: HQ picks the workspace's own site when it allows live previews and has room, else the allowed site with the most room, and I may pick another allowed site.
- AC-420b: on a full site I see the open ones, whose and which branch, and can stop one of mine; on another site the branch goes there as a bundle, its runs follow it there, and its commits come back.
- AC-420c: one unused for its site's idle time stops, and stopping never loses work.
- AC-420d: a stopped or paused live preview says why; after the guard pauses one, a person resumes it.
- AC-420e: after a site restart, live previews come back with fresh containers, and HQ shows their apps as stopped.

### US-421 — Trust that an app an agent wrote is held apart

As an organisation admin, I want a live preview's app to reach only its own copy, its services and the public internet, so that code an agent wrote cannot reach the organisation's other data or its network.

**Acceptance criteria:**
- AC-421a: a live preview's container binds only the branch's copy, with no added capability, no Docker socket, a read-only root and no IPv6, on a network of its own, and the machine's firewall closes private addresses and the machine's own address to it.
- AC-421b: a guard checks that the container matches its template and that nothing appears that the live preview did not start, and stops or pauses it, saying why.
- AC-421c: the relay lets through only the app's own requests, from its own page or the person's own navigation, and cuts a person or an app off as soon as HQ says so.

## Features: trying what is not finished (added 2026-11-03)

Written at the close of the unit *live preview*, from the finished code. A feature that is not ready ships behind a flag with a stage: in development (being built, and likely to break) or preview (stable enough to try early; an organisation's admin may switch it on). When the feature goes live its flag is removed. *(Amended 2026-12-16: ADR-0236 replaced ADR-0172's four stages with two, development (shown as *In development*) and preview, and going live removes a flag.)* What it does for everyone, and for the maintainers, is under *Features that are not on* in [`cross-cutting.md`](cross-cutting.md).

### US-424 — Try a feature in preview

As an organisation admin, I want one screen where I switch a feature in preview on for the organisation, and off again, so that we try what is unfinished only if we choose to.

**Acceptance criteria:**
- AC-424a: *Features*, in the organisation's settings, lists the features in preview, each with what it is, a *Preview* label and a switch, and says what *preview* means: stable enough to try early, off until an admin switches it on, and can be switched off again.
- AC-424b: switching one on applies to the whole organisation and no person opts in for themself; switching it off hides the feature and makes it refuse again, and what it stored is kept for when it is switched back on.
- AC-424c: with no feature to list, the screen says there is nothing to try.
- AC-424d: beside each I see who last switched it and when, or that it is on or off by default.
- AC-424e: only an organisation admin switches a feature; a member is told who to ask, and a refusal says what is wrong and that nothing was changed.

### US-425 — See and switch every feature while building

As a developer of Agenthix, I want to see every feature by stage and switch any of them in my own copy of HQ, so that I can build an experiment without it reaching anyone else, and see the product as it ships.

**Acceptance criteria:**
- AC-425a: in a development build, *Features* lists every flag grouped by stage and explains both stages.
- AC-425b: a switch is kept in my own HQ's database, so nobody else's setup and no test run changes; in production only a feature in preview can be switched, on and off again.
- AC-425c: a feature in development is off until I switch it on, a feature in preview is on until I switch it off, and in production a feature in development cannot be switched on.
- AC-425d: I can name the features to switch on in my own settings (`DEV_FEATURES`), so a fresh database does not need them switched again; they win over the screen's switches, which say so, reach my HQ's sites too, and never change a test run or a production build. *(Added 2026-12-16, ADR-0236.)*

## Tasks, runs, boards and routines (added 2026-11-08)

Written at the close of the unit *tasks, runs, boards and routines* (adr-0174 to adr-0177), from the finished code. The stories this unit replaced are retired where they stood (US-028 to US-039, US-046, US-047, US-187 to US-189, US-192, US-205, US-206, US-220, US-221, US-223, US-261, US-262), and the criteria it reworded were changed in place on 2026-11-08.

### US-430 — Plan work as tasks with a type and a column

As a member, I want every task to have a type and a column, so that a project's planning says where each piece of work is and whether it is done.

**Acceptance criteria:**
- AC-430a: every project has the task types Task, Epic and Initiative, each with four columns, one per state — Backlog, To do, In progress, Done — and none can be deleted.
- AC-430b: a task is in one column of its type, and its state is the state of that column; moving it to a column sets the state, and setting the state puts it on that state's default column.
- AC-430c: a new task starts in Backlog, last in the project's order; one added from a board column starts in that column.
- AC-430d: changing a task's type keeps its state.
- AC-430e: making, editing or moving a task never starts work, and a run ending does not move the task.

---

### US-431 — Put work in one order

As a member, I want one order for the project's tasks, so that every board and list agrees on what comes next.

**Acceptance criteria:**
- AC-431a: dragging a task on any board or on the Tasks list changes its place in the project's one order, which is never shown as a number.
- AC-431b: Backlog is the first state, for work wanted and not yet committed to; moving a task to To do is deciding to do it.
- AC-431c: the order is the one an agent's Start follows.

---

### US-432 — Group tasks under an epic

As a member, I want epics that group tasks toward one goal, so that I can see how far each goal has come.

**Acceptance criteria:**
- AC-432a: Epic is a type in every project, a label like any other; any task, an epic included, may run, be scheduled and be in a sprint, and the upgrade started none.
- AC-432b: a task with an agent can change to any type, and an epic may have an agent.
- AC-432c: the Tasks list shows each task that has subtasks with its count of them done of all (US-542).

---

### US-433 — Define my project's task types and columns

As a member, I want my own task types, each with its own columns, so that the project's steps are named in its own words.

**Acceptance criteria:**
- AC-433a: I add a task type with columns, each sitting in one task state; every state keeps at least one column and exactly one default.
- AC-433b: I rename, recolour, reorder and remove columns, and move a column to another state, being told which tasks that changes.
- AC-433c: a type with open tasks cannot be archived, and only a type nothing has used can be deleted; Task, Epic and Initiative never.

---

### US-434 — Add fields of my own

As a member, I want custom fields on my tasks, so that I can look at the same work another way without changing its state.

**Acceptance criteria:**
- AC-434a: I make a single-select field with options; a task has at most one option in each, and setting one never changes its state.
- AC-434b: archiving a field hides it and keeps its values; deleting it removes its values and its boards, never a task.

---

### US-435 — Look at the same work on a board

As a member, I want boards that show my tasks in different ways, so that I see the work the way I am thinking about it.

**Acceptance criteria:**
- AC-435a: a board is a saved view of the project's tasks and owns none; I see a type's columns, the four task states across every type, the execution states, or a custom field's options.
- AC-435b: I filter a board to a sprint, an epic, an agent or a type, and the filter only hides cards.
- AC-435c: dragging a card sets what that board sets — a column, a state or a field's value — and its place in the order; the execution board is not dragged.
- AC-435d: I save a view as a board with a name, rename it, change its filter, copy it and delete it, and deleting a board never deletes a task.
- AC-435e: each column shows how many tasks it holds, and the Boards list shows each board's spread and how many cards need me.

---

### US-436 — Plan in sprints

As a member, I want the project's sprints, so that I plan a time box and see it through.

**Acceptance criteria:**
- AC-436a: the project has one series of sprints, started once with a length, and the next two can be planned ahead.
- AC-436b: planning a Backlog task into a sprint moves it to To do.
- AC-436c: a sprint is finished only by someone finishing it, who chooses where the unfinished tasks go; done tasks stay recorded in it, and a sprint past its last day stays current, shown as overdue.
- AC-436d: a Viewer of the project can finish and rename nothing.

---

### US-437 — Know what an agent is doing with a task

As a member, I want to see what an agent is doing with a task apart from where the task is planned, so that I can tell a task that is waiting from one that has failed.

**Acceptance criteria:**
- AC-437a: a task is Not started, Waiting, Running, Needs you, Failed or Finished, set by the system from its latest run, and never changes its state or column.
- AC-437b: Needs you counts an okay or an answer asked for, a failed run of open work and a routine run that asks or fails, the same everywhere.
- AC-437c: the agent's avatar shows the run as a ring wherever a task has an agent assigned.

---

### US-438 — Start work only when I ask

As a member, I want work to start only because someone started it, so that nothing runs that I did not expect.

**Acceptance criteria:**
- AC-438a: nothing starts because of a column, a board, a switch or the time passing; work starts by a person's Run or Run at…, an agent's Start or Start all agents, or an agent starting a task with its tool.
- AC-438b: Run starts one task with its assigned agent; a task with no agent, or an epic, cannot be run.
- AC-438c: Run at… starts a task once at the time I choose, and until then it is Waiting.
- AC-438d: I run a failed task again or dismiss its failed run.

---

### US-439 — Start and stop an agent's line from the Workroom

As a member, I want each agent's work as a card with Start and Stop, so that I decide what runs and can stop it.

**Acceptance criteria:**
- AC-439a: Start lists the agent's ready tasks in order, I confirm with ticks, and they are put in the agent's line on my behalf.
- AC-439b: Start all agents does the same for every agent at once.
- AC-439c: an agent takes its tasks one at a time in order, and a failed run does not hold the line: it waits under Needs you and the agent takes the next task.
- AC-439d: Stop takes an agent's waiting tasks out of line, back to Not started, and stops the run going.
- AC-439e: Stop every run does so for the whole project; nothing more starts until someone runs it.
- AC-439f: the Workroom shows each agent at work, why each task waits, what needs me as bars and what ran today with its cost; a Viewer reads it with every control greyed.

---

### US-440 — See what agents did

As a member, I want the history of runs, so that I can see what happened, who started it and what it cost.

**Acceptance criteria:**
- AC-440a: Workrooms, in the navigation, shows every project's Workroom on one page, with my own runs.
- AC-440b: a project's Runs, and my own Runs, list runs with tabs by state, search and filters, a page at a time.
- AC-440c: a run has its own page with its tool calls, model, site, time against its limit, tokens and cost.

---

### US-441 — Repeat a run on a schedule

As a member, I want a routine, so that an agent does the same thing every weekday at nine without my asking.

**Acceptance criteria:**
- AC-441a: a routine is a schedule, an agent and instructions, in a project or my own space, and is on or off; each firing is one run and makes no task.
- AC-441b: I build the schedule from presets in words or type any cron rule under Advanced, with a timezone, read back in plain words with the next three run times; it cannot fire more often than every 5 minutes.
- AC-441c: Run now starts one run for me at once without changing when the routine next fires.
- AC-441d: its runs are listed like any other run, each with its cost.

---

### US-442 — Know whose behalf a routine runs on

As a member, I want to know who a routine's runs are for, so that its work is never done for nobody.

**Acceptance criteria:**
- AC-442a: a routine runs on behalf of the last person who changed it, switching it on or off included; Run now is a run for the person who pressed it and changes nothing about whose routine it is.
- AC-442b: saving a change that moves whose behalf it runs on asks me first.
- AC-442c: a firing that comes while the routine's last run is still going is skipped and listed.
- AC-442d: a firing that cannot start is listed as failed with why; a routine whose person lost access to the project is switched off with the reason.
- AC-442e: three failures in a row tell the routine's person.

---

### US-443 — Share my task types and fields

As a member, I want to share my project's task types and fields as a task template, so that another project starts from them.

**Acceptance criteria:**
- AC-443a: adding a task template to a project adds its types and fields and leaves alone any of the same name, and says so before I confirm.
- AC-443b: a Library maintainer publishes a task template; I propose mine, and a maintainer reviews it.

---

### US-444 — Ask an agent to arrange and start work

As a member, I want to ask an agent to arrange my tasks and start work, so that I can do it by talking.

**Acceptance criteria:**
- AC-444a: an agent has tools to list, make and change tasks, to read and open views and finish a sprint, to run a task and to make and change a routine, described in the words of types, columns and states.
- AC-444b: an agent starts a task only in a run I started, in its project, and only as deep as the organisation allows.
- AC-444c: an agent makes a routine or sets a start time only when I asked it and only where the project lets agents do so; it does so on my behalf.

---

### US-445 — See a project's tasks by what they are

As a member, I want the project's tasks counted by state, so that I know what is committed to, under way and late.

**Acceptance criteria:**
- AC-445a: the Tasks list counts by task state, Late and No agent — never by run — sorted by the project's order, with each epic and its tasks by state.

---

## Voice that stays in the conversation (added 2026-11-09)

### US-446 — Choose how much the agent adds to a voice conversation

As a member, I want to turn off the extras an agent adds when I talk to it, so that it says nothing until its reply starts if that is how I like it.

**Acceptance criteria:**
- AC-446a: Adaptive voice is a switch in my Settings, on by default; it is mine alone and changes nothing for anyone else.
- AC-446b: turned off, the agent makes no listening sounds, opens no reply with a sentence and plays no stored standard phrase; turned on, it does all three.
- AC-446c: whatever the setting, the agent still notices when I have finished or not finished, tells my voice from its own and stops at a stop word.
- AC-446d: under Adaptive voice, Hums and Expressive tone are my own switches, on by default and shown disabled while Adaptive voice is off with their values kept; Hums off makes no listening sounds and changes nothing else.
- AC-446e: Expressive tone off makes every part of the agent speak plain and stops my voice being read for how I sound; the rest of Adaptive voice stays as it is.

## One key, and a simpler AI step (added 2026-11-10)

### US-447 — Add AI to a new organisation in one step

As the person setting up HQ, I want one AI step where I add the services my agents use, with a short guide to getting each key, so that I can finish setup without knowing in advance what a model provider or a voice provider is.

**Acceptance criteria:**
- AC-447a: the AI step lists my providers, each as one line with what it covers, that opens in place, has one Add a provider button that opens a pop-up of vendors, and reads *None yet* before I add one. *(Changed 2026-11-14)*
- AC-447b: what agents can do (thinking, hearing and speaking, with web search beside them, US-491) is chosen for me as soon as a provider that can serve it works, I can change each, and one nothing covers says plainly that it is not set.
- AC-447c: I am never blocked: I can skip the step and finish setup with no provider, and the button reads Continue once one works.
- AC-447d: setup shows no price.
- AC-447e: the key form tells me where the key comes from in three steps and a button to the vendor's page, and a key the vendor refuses is explained in plain words, with the vendor's own after them.

---

### US-448 — Reach many vendors' models with the one key that already hears and speaks

As an organisation admin, I want to offer Inworld as a provider of models too, so that one key can serve models, hearing and speaking, without the product promoting it.

**Acceptance criteria:**
- AC-448a: Inworld is listed like any provider and covers models, hearing and speaking (since 11 Nov 2026 with no feature switch).
- AC-448b: the provider is checked with a cheap call, a rate limit is not taken for a bad key, and its list of models is read, kept when a read fails and read again when missing.
- AC-448c: a model reached through Inworld is the same model as at its maker for lists and for falling from one provider to the other, listed once, with its price taken from the list and a model with no price unpriced, not free.
- AC-448d: an organisation with only Inworld gets the newest Claude Sonnet it lists as its default model.
- AC-448e: an agent's run through Inworld goes through the site's relay to Inworld's own address, the key never enters the container, and the model is named to the harness as Inworld lists it.

---

### US-449 — Keep defaults current without editing code

As a maintainer, I want a default model to be the newest of a named family, found by one helper, so that a new model version is picked up when the catalogue has it and no default names a fixed model.

**Acceptance criteria:**
- AC-449a: the newest stable member of a family is chosen by release date or version, a preview only when nothing else exists, and a family with no match falls back and says so.
- AC-449b: a check fails when a specific model id is written into source outside the family table.

## File previews people can check their work with (added 2026-11-10)

### US-450 — Open a file the same way wherever I meet it

As a member, I want every file to open in one viewer with one header and one way back, wherever it is named, so that I never have to learn where this file opens or how to get back.

**Acceptance criteria:**
- AC-450a: a file I click where it is named — a chat chip, a conversation's attachment, a task's working file or text, a README, a message, a run's output — opens in the full-screen view, a layer over the whole window, and the page underneath stays as it was; on a phone the view is the whole screen, with Back at the top left.
- AC-450b: the bar is the same everywhere: Close, the file's name, where it lives and when it changed, Download, Chat and ⋯ with Copy link, Copy path, Show in Files and Mention; the controls are big enough to tap on a phone.
- AC-450c: the address holds the open file: the browser's Back closes the viewer, and an address I copy opens the same file again.
- AC-450d: the view always has a way out — Close and Escape.
- AC-450e: a file's breadcrumb starts with the place it belongs to when the page under the viewer is another place's.
- AC-450f: a task's files are its Files tab, each opening in the full-screen view.

---

### US-451 — Read the file and talk to the agent at once

As a member, I want the chat to stay beside the file I am reading, so that I can check the work and ask the agent about it without choosing one.

**Acceptance criteria:**
- ~~AC-451a: while a file is open, on a window from 768 to 1,279 pixels wide the chat sits beside the file and not over the page, and a chat I had put over the page returns beside the file.~~ *(Retired 2026-11-29 — the file opens in a full-screen view with a Chat of its own, so no chat sits beside a file.)*
- ~~AC-451b: I can minimise the chat so the file takes the full width, bring it back beside the file, and the choice holds from file to file.~~ *(Retired 2026-11-29 — the Chat in the full-screen view opens and closes in its own bar.)*
- ~~AC-451c: when I close the file the chat is as it was before it opened.~~ *(Retired 2026-11-29 — closing the view leaves the page and the chat as they were.)*

---

### US-452 — Know what a preview shows and what it leaves out

As a member, I want a preview to tell me when it shows only part of a file, and to show each kind of file in a form I can read, so that I never mistake part of a file for all of it.

**Acceptance criteria:**
- AC-452a: an empty file says it is empty rather than showing a blank preview.
- AC-452b: a table keeps each column readable and scrolls sideways; one shown in part says how many rows it shows and that it cannot be sorted, and a whole one sorts.
- AC-452c: a JSON file past 5 MB shows the first whole records it holds, each on one line, and says how many.
- AC-452d: invalid JSON shows the line of the problem, or says the file ends before the JSON is complete.
- AC-452e: wrapped code keeps its line numbers apart and hangs each continued line in; an image at 100% is its real size.
- AC-452f: every preview that shows part of a file says so in the same words and points to Download for the rest; the viewer's controls are one size.

---

### US-453 — Know why a file will not open, and what to do

As a member, I want a file that will not open to say why in plain words and offer the next step, so that I know whether to ask the agent, look elsewhere or give up.

**Acceptance criteria:**
- AC-453a: a file that is linked to another file elsewhere on the machine is listed, says why it cannot be opened, offers no download, and *Ask the agent* puts a request to save it again as an ordinary copy in my message box for me to send.
- AC-453b: a path that names nothing says what was looked for and where, never that a file was deleted, and offers the folder or the place's own file of the same path.
- AC-453c: a chip for a file that is gone is quiet and struck through, and one for a linked file is not.

---

### US-454 — Check a code workspace's files like any others

As a member, I want the files of a workspace with Git to open with the same previews as every other file, at the branch or version I am looking at, so that I can check an agent's code work on its own branch.

**Acceptance criteria:**
- AC-454a: a workspace's file opens through the same relay, frame, states and Download as any file, and an image or a PDF is drawn as one.
- AC-454b: on a branch, or at an older version of `main`, the file is as that commit holds it and not as the folder now does.
- ~~AC-454c: a site too old to read a past version says an admin can upgrade it, and never shows the file on disk in its place.~~ **Retired 2026-11-15**: every site speaks the 1.0 protocol, which reads a file at a commit, so no site is too old to read one.

---

### US-455 — Browse and find files in the Files tool

As a member, I want the Files tool to give a file the room it needs and to find a file by name, so that I can read it and still find my way around.

**Acceptance criteria:**
- AC-455a: opening a file folds the folders away, ‹ with the folder's name goes back, and a button shows the folder beside the file.
- AC-455b: the folders are listed before the files, the open file is marked and the folders on the way to it are open.
- AC-455c: *Search files* finds a file by part of its name at any depth, shows where it is, and says when nothing matches.

---

## A softer, more polished design system (added 2026-11-11)

What every screen's states and messages promise, for hq and the Fleet Console alike, is US-456 and US-457 in [`cross-cutting.md`](cross-cutting.md).

### US-458 — Put the chat where I want it

As a member, I want one button to put the chat away and bring it back, and the choice of beside or over the page in the conversation's own menu, so that the chat's controls stay few.

**Acceptance criteria:**
- AC-458a: the lit view on the right rail hides the chat, saying which it will do, and the rail or ⌘J brings it back where I left it. *(Changed 2026-12-17: the right rail in place of one button in the bar)*
- AC-458b: ⤢ in the conversation's bar maximises it as the page and reads *Back beside the page* while it is, and the conversation's ⋯ menu holds no placement. *(Changed 2026-12-17: ⤢ replaced the menu's *Over the page*)*

### US-459 — Control a call from the message box

As a member in a voice call, I want Mute and End where I already look, so that I do not hunt for them around the box.

**Acceptance criteria:**
- AC-459a: in a call Mute is where dictation was, and End, a round cross, where Start voice was; typing gives that place to Send until the box is empty again.
- AC-459b: the bar that follows me to other pages has the same Mute and End, and shows who is talking by the ring round the agent's picture, never in words.

### US-460 — Read a reply as it appears, a moment before I hear it

As a member, I want a reply's words to appear smoothly and, in a call, just before they are spoken, so that I can read along without it jumping or lagging.

**Acceptance criteria:**
- AC-460a: a reply's words appear in one smooth movement, the letters fading in, never jumping in word by word.
- AC-460b: in a call each word appears a moment before it is spoken, and nothing past the sentence being said shows.
- AC-460c: in typed chat a reply appears at a reading pace, and catches up when it falls behind.
- AC-460d: with reduced motion set on my device, a reply appears without moving or fading.
- AC-460e: what I can do with an answer — copy it, hear it, its menu — shows only once it has appeared to its end.

### US-461 — Keep my place while the thread follows the reply

As a member, I want the thread to keep the words being said in view without fighting me, so that I can follow a long answer and still scroll freely.

**Acceptance criteria:**
- AC-461a: when I send, my message goes to the top with room under it for the reply, even if I had scrolled away; a typed reply is written there without the thread following it, so I read at my own pace; in voice my words go to the top as I speak and the reply is followed a line at a time, still while each line is spoken. *(Changed 2026-11-11.)*
- AC-461b: scrolling lets me read anything without being pulled back; a round button shows when there is more below, with typing dots while it is still being written, and takes me to the end and keeps up with the writing. *(Changed 2026-11-11.)*
- AC-461c: the thread never fights my scrolling, a fling included: it waits until I stop.
- AC-461d: interrupting the agent, or switching between typing and voice, leaves the view where it is.
- AC-461e: the scroll bar is always there, as in other chat apps.
- AC-461f: a conversation at rest sits just above the message box, with the usual gap between messages; scrolling to the end while a reply is written shows no more than one line of room under it in typed chat; and when a reply ends nothing moves as its buttons appear.

### US-462 — See my words as I say them, as the message they become

As a member in a voice call, I want what I am saying to show as my own message as I speak, so that I can see I am heard and nothing jumps when it is sent.

**Acceptance criteria:**
- AC-462a: what I am saying in a call shows as my ordinary grey message bubble as I speak, not as a stand-in.
- AC-462b: once sent, the bubble becomes my message where it is, with no gap or jump; the voice playground shows my words the same way.

### US-463 — Open any row from the keyboard

As a member who works from the keyboard, I want every row that opens something to be reached with Tab and opened with Enter or Space, so that nothing needs the mouse.

**Acceptance criteria:**
- AC-463a: a row that opens something is a Tab stop, opens with Enter or Space and shows the focus ring, and the buttons inside it keep their own keys.

## A public live demo of hq (added 2026-11-12)

Written at the close of the unit *a live demo of hq*, from the finished code. The demo is the normal hq and site with one install setting (ADR-0186); the person who installs and resets it is US-477 in [`host.md`](host.md), and what holds when the setting is off is US-478 in [`cross-cutting.md`](cross-cutting.md).

### US-468 — Walk into the demo with one button

As someone who found Agenthix, I want to press one button and be inside a working organisation, so that I can try it without installing anything, signing up or paying.

**Acceptance criteria:**
- AC-468a: the demo's sign-in page shows one button, *Enter the demo*, the notice that the demo is shared and wiped every 6 hours and that nothing personal should be typed, and the time left until the next wipe, in place of the sign-in form.
- AC-468b: pressing it makes me a visitor with a name such as *Visitor 4821*, a member of the organisation and never an admin, signs me in, and gives me no password to know or change; the same browser stays the same visitor until the next reset.
- AC-468c: one address may enter 5 times an hour (an IPv6 network counts as one address) and the demo holds up to 300 visitors active in the last hour; past either the button says which one stops me, in words, and a visitor idle for an hour no longer counts.
- AC-468d: with the demo off the sign-in page is the ordinary sign-in form.

### US-469 — Look through the sample, and work in my own space

As a visitor, I want to read the sample organisation and work in a place of my own, so that I see the same sample as everyone and can still make things.

**Acceptance criteria:**
- AC-469a: I am a viewer of every project of the sample and of none that is personal: I open every board, task, file and Knowledge page, and the product itself refuses to let me move, edit or start anything there.
- AC-469b: I have my own space, with the agents on it, and two tasks of my own waiting there, planned and with no agent, so nothing starts by itself; the sample gets none of mine, and a failure making them never stops me getting in.
- AC-469c: I have the sample's pins the admins have, and none of their notifications, since I can act on none of them; a project I only view never says something needs me.
- AC-469d: a run's page says it asked for permission only when it asked for more than its agent's own tools, and says nothing was given to the run after one that asked for nothing.

### US-470 — Talk to an agent that answers like itself

As a visitor, I want an agent to answer what I say in its own manner and to do what it says it does, so that I can see how working with agents feels without any model being called.

**Acceptance criteria:**
- AC-470a: an agent answers my message with the reply of the topic nearest my words, written out at a reading pace; a message that matches no topic gets a reply that says this is a demo and what to ask, and the same words always get the same answer.
- AC-470b: the questions each agent answers are offered as buttons above the message box in a conversation, in the box that starts one and on Home, and tapping one sends its words; they stay as a compact row once I have said something, are hidden while the demo voice is on, and are not shown outside the demo.
- AC-470c: when a reply makes a task or looks something up, that is done for real, in my own space and as the agent speaking, never in the sample's projects; the turn ends with a short line in the agent's own words saying what came of it, and my conversation is named from my first words.
- AC-470d: no model is called, whatever I type, and no model or voice service is asked for anything at start.

### US-471 — Watch a task run in my space

As a visitor, I want a task I give an agent to run in front of me and come back for review, so that I can see how agents' work looks and what happens to it.

**Acceptance criteria:**
- AC-471a: a task an agent works on in my space plays a prepared run of a few seconds (6 to 10), its steps and tool calls arriving one by one; the run is the script for that task, else for its type, else the agent's default.
- AC-471b: every tool call is written into the run's tool-call record as it plays, and the files it writes can be opened from the run, in my space only.
- AC-471c: a completed task run states its result and moves its task to its type's review column for me to check; a run the script ends in failure ends as failed with its error, and one that reaches a limit is stopped by that limit, never failed.
- AC-471d: no agent container ever starts and no model is called: the site has no machine Docker, every run is the scripted one, and starting a workflow or any container work is refused in the demo's words.
- AC-471e: stopping a run stops it at once, with no more steps and no files.

### US-472 — Hear the agents in a demo voice

As a visitor, I want to talk with an agent by voice without speaking, so that I can see and hear a voice conversation in the demo.

**Acceptance criteria:**
- AC-472a: the voice screen is the real one, labelled as a demo voice: it opens at once, asks for no microphone and tells hq's voice service nothing, shows what the agent said first and plays it, and offers the lines I can say as buttons that wait while the agent speaks or thinks.
- AC-472b: tapping a line sends it as my message; the agent's reply plays from its recorded clip while its words appear spread over the clip's length, the whole text once it ends, and a reply with no clip, or a turn that failed, plays nothing and shows as text.
- AC-472c: the agent's own closing lines (work came back, done, refused, waiting) are spoken in turn, once each, never over a reply and after the first line when it came during it.
- AC-472d: End stops the clip and the call, Stop cuts the clip being played and says so, and Mute silences the clips and brings them back.
- AC-472e: dictation and reading an answer aloud are refused in the demo with a sentence, and no listening token, synthesis, voice list or voice event reaches a service.
- AC-472f: a clip is served as audio only, by a name checked before each play and never one that leaves the demo's folder, and the recorder that makes the clips can make them again from the scripts.

### US-473 — Be stopped from what a public demo must not do

As the maintainers, we want a public demo to refuse what could reach outside it, change who can get in, start a container or fill the machine, so that anyone can use it safely and it stays small.

**Acceptance criteria:**
- AC-473a: what reaches outside the machine (a provider or key, my own Claude subscription, search, GitHub, Cloud, a connection, a secret's value, a package from a link), changes who can get in (invitations, reset links, roles, a password change, pairing a phone), needs a container (a workflow, a live preview) or would be seen by every visitor (a project) is refused with *The demo can't do this. Nothing was changed.*, which says it is final and offers no Try again.
- AC-473b: every other action is left to the product's own rules; on other routes a read is answered but for the few that ask outside, and a write only from the short list the demo needs, so signing up, a password change and a phone's pairing are refused.
- AC-473c: an action's arguments are read as the product will read them before they are judged, so a body written to look different from what runs, one that copies a value onto another path, or a path written another way, is refused all the same.
- AC-473d: each visitor may send the demo up to 20 MB and the demo as a whole up to 2 GB until the next reset; past either it says so and saves nothing, what a refused or failed action sent is given back, and traffic with no account counts against nobody.
- AC-473e: a file is at most 2 MB, refused before it is read, and every file the demo serves is a download, never a page.

### US-474 — Keep visitors out of each other's sight

As a visitor, I want nobody else's visitor to be listed to me, so that I am not shown strangers and none of us can be looked up.

**Acceptance criteria:**
- AC-474a: another visitor is not among the people of the organisation, a project's members, a team's people or the people I can add, and their person card is not found; I see myself as You.
- AC-474b: I am greeted by *Visitor NNNN* and my handle is *@visitor-NNNN*, the number in my name, never the made-up username.
- AC-474c: with the demo off every member is listed as before.

### US-475 — Know I am in a shared demo and when it is wiped

As a visitor, I want a line on every screen saying where I am and when it resets, so that I do not mistake the demo for my own organisation or lose work unwarned.

**Acceptance criteria:**
- AC-475a: a line at the top of every screen says *Demo — shared with other visitors* and the time left until the reset, in hours and minutes, never saying 0 before the reset.
- AC-475b: in the last 10 minutes it says that what I have done is about to be wiped, and links to the page that explains the demo.
- AC-475c: it gives way to HQ's own state lines (not answering, read-only), says nothing with the demo off, and does not reload the screen under it when it comes or goes.
- AC-475d: the pages load nothing from another site: the typeface is the demo's own.

### US-476 — Find the sample organisation there at every start

As the maintainers, we want the sample organisation to be made fresh, dated around today, every time the demo starts, so that every visitor finds it whole and it never reaches outside.

**Acceptance criteria:**
- AC-476a: hq and the site each seed their part of the sample on an empty database in demo mode, from one data set, with the same identifiers every time and times counted from the moment of starting; neither serves a demo it could not seed, and a data set with any problem stops the start.
- AC-476b: the sample holds people (none a fleet admin, with a password nobody knows), teams, agents, projects, tasks, comments, plans, an invitation still waiting, skills, providers marked working, usage, workspaces, Knowledge pages, files and past runs, some ending in a failure or a limit.
- AC-476c: starting a demo reaches nothing outside: no provider check, no model list read, no archive of the sample's finished tasks, and the first-admin link is replaced by the seed.

## Generated avatars and covers (added 2026-11-12)

Written at the close of the unit *generated avatars and covers*, from the finished code. **US-055** is rewritten for the picker.

### US-479 — Find every agent, person, team and the organisation with a picture from the start

As a member, I want every agent, team and the organisation to have a picture and a cover the moment it exists, and every person a cover, so that nothing in a list or on a card is an empty circle or an empty band.

**Acceptance criteria:**
- AC-479a: a new agent has a random robot on a random background and a random cover, however it was made (by a person, from a template or by another agent), a character drawn by hq itself where the robots are not installed, and the create-agent dialog shows them with a way to change them.
- AC-479b: Kernel has its own robot, a halo and a bow tie, that no other agent is given, and a random cover.
- AC-479c: a person keeps their initials until they choose a picture and has a random cover from the day they join, on their page and their profile card.
- AC-479d: a team has its initials in a random colour and a random cover, and the organisation a generated symbol and a random cover.
- AC-479e: the demo's sample organisation looks the same after every reset.
- AC-479f: initials follow the name: a renamed agent, person, team or organisation never shows its old letters, and any other picture is kept through a rename.
- AC-479g: the robots come as a bundle checked when hq is built, and hq without them still works, with the character in their place.

### US-480 — Choose how an agent, a person, a team or the organisation looks

As an organisation admin, or a person for themselves, I want to pick a look from a gallery and fine-tune it, so that the picture says who it is.

**Acceptance criteria:**
- AC-480a: one dialog has an Avatar and a Cover tab, shows a preview that is not saved yet, and Save applies both while Cancel changes nothing.
- AC-480b: the looks offered fit the subject: robots and faces for an agent, faces and initials for a person, symbols and initials for the organisation, initials for a team; a cover has patterns, looks, two colours, a blend and a direction.
- AC-480c: a save that fails says why and lets me try again with my choices still there.
- AC-480d: what I save is a picture file in hq's own storage that every screen, the mobile app and notifications show without change.

### US-481 — Use my own picture, cropped the way it is shown

As a member, I want to crop my own picture to the circle or band it will be shown in, so that the part I care about is the part people see.

**Acceptance criteria:**
- AC-481a: I move and zoom the picture under a frame of its shape, with the mouse, a pinch or the keyboard, and fit it again with one press.
- AC-481b: only the cropped part leaves my device, as a small file.
- AC-481c: hq checks that the file is a picture and keeps none of what a photo carries, such as where it was taken.
- AC-481d: setup's organisation step and onboarding's *You* step crop in the same way.

### US-482 — Have lists load quickly

As a member, I want lists, cards and notifications to load small copies of pictures, so that a page of twenty agents does not download twenty large files.

**Acceptance criteria:**
- AC-482a: lists, cards, the thread and notifications show a small copy; clicking an avatar on an agent's or a person's page opens it full size.
- AC-482b: an app that asks for no size still gets the full picture, and a picture with no small copy is shown in full.
- AC-482c: the preset pictures are gone and nothing in hq serves them.

### US-483 — Remove a picture and know it is gone

As a member, I want to remove an uploaded picture and know hq no longer holds it, so that my photo is not left behind.

**Acceptance criteria:**
- AC-483a: removing a person's avatar shows their initials; removing any other upload shows a generated picture, never an empty circle or band.
- AC-483b: Remove says what it does and is disabled, with the reason, when there is nothing to remove.
- AC-483c: a replaced or removed picture, with its small copy, is deleted from hq once the new one is recorded, and a picture is never lost when its replacement is refused.
- AC-483d: a daily sweep deletes any file no picture names and the folder of anyone or anything deleted, so nothing stays by mistake.

### US-484 — Be protected from a flood of pictures

As the organisation, we want making a picture not to be usable to overload hq, so that one person trying looks cannot slow it for everyone.

**Acceptance criteria:**
- AC-484a: one person may save 30 pictures a minute, the picker's preview, which is drawn in the browser, being free.
- AC-484b: in the demo the size of what is written counts towards the visitor's storage allowance.

### US-485 — Let an agent make an agent's picture

As an organisation admin, I want an agent I work with to make or change another agent's avatar or cover when I ask, so that I need not open the picker.

**Acceptance criteria:**
- AC-485a: an agent with the admin's role can ask for a fresh random picture or give a look, and the picture is made as the picker would make it; it cannot reach a person's, a team's or the organisation's.

## A task's files, the demo's entry and its last reset (added 2026-11-14)

Written at the close of the unit *0.1.0-alpha.4*, from the finished code. A task's files are in a tab of its page and a result's paths open them (US-486, US-487), and the demo's entry says what entering agrees to and when it was last reset (US-488, US-489). A demo reset that fails is tried again soon (AC-477c in [`host.md`](host.md)), and Agenthix Cloud is behind a preview flag, off in a release (US-490 in [`cross-cutting.md`](cross-cutting.md)).

### US-486 — Find what a task's runs wrote, in the task's own tab

As a member, I want the files a task's runs wrote in its folder in a tab of the task's page, with how many there are, so that I find them where I look at the task's work, not at the bottom of its side panel.

**Acceptance criteria:**
- AC-486a: the task's page has a *Files* tab after Activity, Comments and Runs, with a count of the files and folders at the top of the task's folder, hidden ones not counted; a task of Your space has none.
- AC-486b: it lists the folder, folder by folder, and I step into a folder and back and open a file beside the task; an empty folder says what shows there, and a listing that cannot be read says so, with Try again where it can help.
- AC-486c: the open tab is kept in the address, and the task's side panel no longer holds the working files.

### US-487 — Open a file a run's result names

As a member, I want a path in a run's result to open the file it names, so that I read what the agent says it made without looking for it.

**Acceptance criteria:**
- AC-487a: a path in a result or a run's steps that names a file of the task's own folder is a link that opens the file beside the task; a folder, a path that is not there and part of a longer path are never links, and what is in a link or a code block is left as written.
- AC-487b: while the folder is being read, or when it cannot be, the text reads as written, without links.

### US-488 — Know what entering the demo agrees to

As a visitor to the public demo, I want its entry to say what entering agrees to, so that I know the terms and not to type anything personal before I enter a demo that is shared.

**Acceptance criteria:**
- AC-488a: under *Enter the demo* one line links the Terms and the Privacy Policy, each opening in a new tab, and says not to type anything personal, as the demo is shared and wiped every 6 hours.

### US-489 — See that the demo is still being reset

As a visitor to the public demo, or the person who runs it, I want the entry page to say when the demo was last reset, so that a demo that has stopped resetting can be seen from outside.

**Acceptance criteria:**
- AC-489a: beside the time to the next reset the entry page says how long ago the last one was (*Last reset 2 h 4 min ago*, *Last reset just now*), and says nothing of it when that is not known.
- AC-489b: the demo's public information carries when it was last reset, the start of hq's data, and says null when that cannot be read.

## What agents can do, and one AI page (added 2026-11-14)

Written at the close of the unit *what agents can do*, from the finished code. Setup's AI step and the AI page say the same four things — Thinking, Hearing, Speaking and Web search — by runtime (US-491); web search for OpenCode has its own key pop-up (US-492); one AI page replaces Providers, Models and Web search (US-493); a failed press says in words what happened (US-494, in [`cross-cutting.md`](cross-cutting.md)); and an agent that cannot search the web says why (US-495).

### US-491 — See what agents can do

As an organisation admin, or the person setting up HQ, I want one list that says whether agents can think, hear, speak and search the web, and what they use for each, so that I know what is working and what to add without knowing which program or provider does which.

**Acceptance criteria:**
- AC-491a: the list has Thinking, Hearing, Speaking and Web search, always, each with a mark: ✓ agents can do it, ○ a provider would add it, ! only some agents can do it or its provider needs attention; each mark is read out in words.
- AC-491b: Thinking, Hearing and Speaking show what agents use and Change where a provider serves them, and say which kind of provider to add where none does; that is a note, never a fault, and setup carries on.
- AC-491c: a default whose provider stopped working is marked !, says its provider is not working and offers Open its provider, which opens that provider's line, with Change beside it.
- AC-491d: Web search says it by runtime, not provider: Claude Code searches on its own; OpenCode searches through Exa with the organisation's key, so it says it needs a search key until one is added; with both in use each has a line, and the mark is ! while one cannot search.
- AC-491e: each provider says which runtime agents run its models on, and its kinds in the same words as the list.
- AC-491f: setup's AI step and last look show the same list, the last look in short form with Edit back to the AI step; nothing in it blocks setup.
- AC-491g: the same words are used everywhere: Thinking, Hearing and Speaking, never Voice, Listening, LLM, STT or TTS.
- AC-491h: when a read behind the list does not come back, the line it feeds says so in place and the rest of the list stays.

### US-492 — Give OpenCode agents a web search key

As an organisation admin, I want to add, replace or remove the Exa key that agents working in OpenCode search with, from the list itself, so that web search works for them without a settings page of its own.

**Acceptance criteria:**
- AC-492a: *Add a key* opens *Web search for OpenCode*: what the key is for, that it stays in HQ and never reaches an agent, that Claude Code does not need it, a link to Exa's key page, and Not now and Save key; it can be left alone and nothing is blocked.
- AC-492b: the key is checked with Exa when saved: a key Exa refuses is said under the field and not saved; when Exa does not answer I am told the key could not be checked and can Save without checking.
- AC-492c: a saved key is never shown back; I replace it by entering a new one, and Remove key asks first and says what stops.

### US-493 — Manage the organisation's AI in one page

As an organisation admin, I want the providers, what agents can do and which models may run on one page, so that I find the answer first and everything behind it beside it.

**Acceptance criteria:**
- AC-493a: Manage organisation › AI holds, in order, What agents can do, Your providers and Which models may run; Add a provider and Agenthix Cloud are in its header.
- AC-493b: each provider is one line (name, kinds, runtime, state) that opens in place, one at a time; one that is not working stands out with its reason, and Agenthix Cloud, while it is not available to the organisation, stays quiet.
- AC-493c: a link to a provider's line (an alert, a notification, Needs attention, Open its provider) opens that line on the AI page.
- AC-493d: Which models may run is folded to its one line, and opens into the list editor.
- AC-493e: the old addresses of Providers, Models and Web search open the AI page at their section, and a provider's link opens its line.
- AC-493f: the menu's Models and billing reads AI, Billing profiles and Usage.

### US-495 — Know why an agent cannot search the web

As an organisation admin, or anyone who asks an agent to search, I want an agent that cannot search to say so and say why, and a conversation to hand a search to background work or say why it cannot, so that I am never told a search failed for a reason that is not the real one.

**Acceptance criteria:**
- AC-495a: an OpenCode run of an organisation with no search key is not offered the search tool, is told web search is not set up, and says it works in OpenCode, that the organisation has not added the key, where an admin adds it, and that it can answer from what it knows; a key added or removed takes effect at the next turn.
- AC-495b: a run whose agent's tools withhold the search, on either runtime, says its tools do not allow it or that it needs a person's approval nobody can give there, and where an admin allows it, and never blames a key.
- AC-495c: Fetch a page and Search the web start at Ask for every agent, so a person approves each use in a conversation; an agent whose tools were saved keeps what was saved.
- AC-495d: a conversation's reply, which cannot search, carries a request on to background work when that can search and says when the person will be asked to approve it, or says why it cannot (the agent's tools, or no key), and never says it cannot reach the web.

## Tools an agent finds (added 2026-11-16)

Written at the close of the unit *model checks on the baseline, and a leaner context*, from the finished code.

### US-497 — Have an agent use any tool it may, without carrying them all

As an organisation admin or a member, I want an agent to keep its most-used tools in front of it and find the others when a request needs them, so that a low-cost model stays accurate, a first request stays small, and every permission I set still holds.

**Acceptance criteria:**
- AC-497a: a conversation's agent is shown its most-used tools and the names of the others, grouped by what they are for.
- AC-497b: the agent finds a tool by what it wants to do, or by its name, and is told what the tool does and what it needs.
- AC-497c: the agent can use a tool it found, and it runs as if it had been shown: the same checks, the same approval, the same record under the tool's own name; a call that cannot run says why and what to do.
- AC-497d: an agent never finds a tool its permissions set to Never, and when nothing matches it says it cannot, rather than searching on.
- AC-497e: the tools people connect their own clients to are all listed in full, and an agent's task editing has a short form for changing a task and one for planning it.
- AC-497f: the checks that send an agent a real request pass on the low-cost baseline model, grading what it did and not how it reached the tool.
- AC-497g: a background run does the same: its most-used tools in full, the rest found and used, with approvals and records under the tool's own name.
- AC-497h: a background run's first message is only what was asked — the person's words, the brief or the routine's instructions — with nothing of the platform's beside it to contradict them.

## Adaptive voice listening (added 2026-11-18)

### US-500 — Be listened to while I speak, and answered only when it needs the agent

As a member who talks to an agent aloud, I want it to react while I speak the way a good listener does, and to bring in the agent's full thinking only when what I said needs it, so that a conversation by voice feels attended to and a simple "thanks" does not wait for a slow answer.

This is behind the flag `voiceListener`, in development; the Adaptive voice switch (US-446) is the person's own switch for it.

**Acceptance criteria:**
- AC-500a: while I speak, a small reaction ("Mm-hm.", "Right.") now and then fits what I just said, is the agent's own wording each time, and never answers a question, gives a fact or an opinion, or promises anything.
- AC-500b: nothing the agent says while I speak is cut off: each reaction plays to its end even if I carry on, and my own words over it are still heard and written down.
- AC-500c: when I have finished and need only a social reply ("Thanks.", "Stop talking."), the agent answers in a few words and the heavy model is not called; anything that needs something known, decided or done goes to the agent.
- AC-500d: when what I said needs thinking, the agent says at once, in a few words, what it is looking into ("Good question, let me check the weather in Melbourne"), instead of silence, and a long wait gets a further short line now and then.
- AC-500e: when I pause to think, or say "give me a minute", the agent keeps my turn open and checks again, for at most a minute of silence, and never ends my turn on meaning before the sound says I have finished.
- AC-500f: when the light model gives no usable answer in time, the agent still answers my message, after one stored hold phrase in the agent's voice.
- AC-500g: with Adaptive voice off, or when no light model can be reached, voice is plain: the turn ends on the sound, nothing is said until the reply, and the agent answers every message.
- AC-500h: what I heard while I spoke is kept with the agent's reply, so the next turn knows it, and a short summary of where the conversation is, written after each reply, keeps the listener up to date.
- AC-500i: a developer can try the light model, change every number it runs on, read every call in a Log and run a scripted set of moments scored against the design, in the voice playground.
- AC-500j: *(Not yet covered by a test.)* the hold names what I asked, in its own words, every time: this is judged by the measurements made while building it and by listening, and no automated test fails if a model's hold is vague.
- AC-500k: each part of the agent speaks in a tone that fits what I said and how I sound, the small sounds, its short lines and its reply each choosing their own, a little for the reply, and ordinary talk is spoken plain; with Expressive tone off everything is spoken plain and my voice is not read for how I sound.
- AC-500l: a reply I talk over waits for my words instead of coming back over them, and when I finished while talking over it, my turn is sent shortly after the reply stops.
- AC-500m: when I ask the agent to listen differently ("stop humming", "fewer of those", "let me finish", "back to normal"), it says it will, and that holds for the rest of the conversation.
- AC-500n: my short words are written in English, not in another language.

---

## The visual companion and collaboration

### US-501 — See what an agent made, and keep what I want

As a member, I want an agent to show me a page, a diagram or any file it made, open it in one place and see it refresh as the agent changes it, so that I can review the work and keep a lasting copy of what I choose.

**Acceptance criteria:**
- AC-501a: an agent I am talking to publishes an artefact and a card for it appears in the conversation; opening it shows the latest, and when the agent publishes again what I have open is refreshed without a reload.
- AC-501b: each artefact is drawn for what it is — a page, a diagram, a document, code, data, a picture or a PDF — and the agent does not choose how.
- AC-501c: a page's scripts run, but nothing it does sends anything out without my click; a link in it opens in a new tab, straight for my organisation's own address and a short allowed list, and for any other address only after I see the full address and confirm.
- AC-501d: only people who can read the conversation (and, for work in a place's channel, that place) see, open or are given the artefact; to anyone else it does not exist.
- AC-501e: deleting an artefact keeps it in Recently deleted for 30 days with Restore; Copy to… keeps a lasting copy in the place it came from (its Files, a workspace or a task folder), in a new folder named after it, and no other place.

### US-502 — Comment on any part of a file

As a member, I want to point at a part of any file or artefact — a paragraph, some lines, a cell, an area, a box in a diagram, an element of a page — and say something about it, so that everyone who sees the file sees what was said.

**Acceptance criteria:**
- AC-502a: in Comments mode I select a part the way that kind of file allows, write my words and add the comment, and it appears as a pin and in the list for everyone who sees the file.
- AC-502b: only people who may see the file or artefact read its comments, replies, quoted text or picture, on every screen.
- AC-502c: when the file changes, a pin follows its part when the part is found again; when it is not, the comment says it is unpinned and what it pointed at; when the file is gone it is removed 30 days after that is first confirmed.
- AC-502d: only a person resolves a comment, resolved is final, and a resolved comment is removed after 30 days while a message that carried it still reads.
- AC-502e: Comments sits beside Chat in a file's full-screen view and opens in place of Chat.

### US-503 — Send comments to the agent and have it act on them

As a member, I want to send comments to a conversation and have its agent change the work and answer in the comment's thread, so that I review in one place and the agent's change is found where my comment was.

**Acceptance criteria:**
- AC-503a: Send to chat says where the comments go and sends only into a part of a conversation whose readers can all see them; a message that cannot go there is refused whole.
- AC-503b: the agent is given each comment's file, the part as quoted text, my words as mine and the thread so far, and a picture of the area for an image file in a place; what a page's text says is never taken as my instruction.
- AC-503c: the agent lists the comments sent to its conversation and replies in the thread, and when its change moved or reworded the part the pin moves with it; it cannot add, edit, send, resolve or delete a comment.
- AC-503d: the agent's words in a reply are read only by people who can read where it was written and every place it read; others see that it replied.

### US-504 — Add photos and files to a message

As a member, I want to add photos and files to a message so that the agent can see what I mean, and have them kept as I sent them for as long as the conversation lasts.

**Acceptance criteria:**
- AC-504a: I add up to six photos (PNG, JPEG, GIF, WebP), PDFs and text files, up to 10 MB each; what a file is comes from its bytes, never its name, and one that is not allowed is refused.
- AC-504b: only people who can read the part of the conversation I added them in open them, and until I send the message only I see them.
- AC-504c: no single attachment can be deleted or changed by an agent; deleting the conversation removes them, archiving keeps them.
- AC-504d: an agent copies an attachment into a folder of its own place, and I copy one into a place's Files; either goes only to the place it came from, and anything else is refused with the reason.
- AC-504e: a task's files are its folder; I upload into it, or any folder I may work in, from the file manager.

### US-505 — Know a conversation's files and an agent's folders are safe

As an organisation admin, I want a conversation's files kept by hq under its own control and an agent's container kept to its own folder, so that nothing an agent can write changes what people were shown, and nothing protected is reachable from a container.

**Acceptance criteria:**
- AC-505a: a conversation's files are kept by hq, sealed so that a backup holds nothing readable, and opened only on a ticket hq signed; an agent's container has one storage folder and never the protected knowledge or code folders.
- AC-505b: deleting a conversation or a place leaves nothing reachable that came from it, but what was shared from it.
- AC-505c: copying a folder into a place or publishing refuses links, oversized or too many files and paths that step out, and writes nothing when any part is refused.
- AC-505d: a run that only reads, and an agent answering in an agent conversation, cannot write.

### US-506 — Share a conversation with teammates and their agents

As a member, I want to add teammates to a conversation, with a home and admins of its own, so that we talk with the agent and pick up each other's work together.

**Acceptance criteria:**
- AC-506a: any member adds anyone in the organisation, whatever the conversation's home, and they read it from the time they are in.
- AC-506b: only admins remove people, promote, rename or delete; the conversation always has an admin, an agent is never one, and a project admin who is not in it has no say.
- AC-506c: a conversation's home — a project, or its starter's own space — decides where work with no place named runs and who pays for talk, and never who may join.
- AC-506d: when I leave or am removed, the conversation stays for the others with an admin, and my running work there stops; if I was the only person, it closes or, if I leave it myself, is deleted.
- AC-506e: the header lists the people and the agents; a mention adds an agent, and I can ask that agents answer only when mentioned.

### US-507 — Work in places not everyone can access, without anything crossing

As a member, I want work in a place some teammates cannot access to stay with the people who can, so that a shared conversation never shows anyone something they could not otherwise see.

**Acceptance criteria:**
- AC-507a: results of work in a place not everyone can access land in that place's own block of the one timeline, marked *<Place> only*, and everything else stays in the main conversation.
- AC-507b: a teammate without the place sees my request, one line in place of the answer and nothing of the work.
- AC-507c: no screen, count, notification, preview, live answer or number shows a teammate anything they cannot access, and losing a place hides its records at once.
- AC-507d: someone added who cannot access a place the conversation has used is warned about first and told that earlier messages from it are not shown, without names they may not know.
- AC-507e: I share a result into the main conversation myself, after a preview of who cannot see where it came from, and it is posted under my name with the label of where it came from; an agent never shares.
- AC-507f: an agent's answer is built from only what everyone who reads that part may read, and carries where it came from.
- AC-507g: work starts only in a place the person who asked can access, with that place's authority, and is checked again before it continues.

### US-508 — Keep what is personal to me

As a member, I want my memory, my voice and my own model plan to stay mine in a conversation others read, so that nothing personal reaches an answer a teammate reads.

**Acceptance criteria:**
- AC-508a: my memory enters an agent's answer only in a conversation where I am the only person and no comment others see was sent to it.
- AC-508b: where others read, a memory that fits is offered once, in a block only I see, marked *Only you*, with *Use it here* and *Not now*.
- AC-508c: live voice is refused while a second person is in the conversation and ends when one is added; Read aloud speaks only what I may read, to me.
- AC-508d: a live answer, count or preview that I am not entitled to is never sent to me, and someone who joins mid-answer gets none of it.

### US-509 — Act on a teammate's task run

As a member who may start runs in a project, I want to stop, steer, approve or deny a teammate's task run, so that work does not wait on one person.

**Acceptance criteria:**
- AC-509a: I steer a run going on someone else's task by a message that joins it, and I stop it, approve or deny what it asks; each passes the checks as if I had started it, and a Viewer is offered none.
- AC-509b: each act is recorded in the task's conversation under my name.
- AC-509c: a conversation's own worker is not steered by anyone else, and a member who can read its channel stops it from the work bar.

### US-510 — Choose which model answers me

As a member, I want to pick the model that answers my messages, with each agent otherwise on its own, so that I decide how I am answered without changing it for anyone else.

**Acceptance criteria:**
- AC-510a: the picker's first entry is Automatic, on which each agent answers on its own model; a model I pick answers my messages from every agent that can use it, and is mine alone.
- AC-510b: every answer shows the model and provider that wrote it.
- AC-510c: my own plan is used only in a conversation where I am the only person, and once anyone else is in it everyone is told once that it now runs on the organisation's models.

### US-511 — Let agents ask each other within a project

As a member, I want my agents to ask the project's other agents while they work, so that a task gets the input it needs, without anything crossing out of the project.

**Acceptance criteria:**
- AC-511a: an agent asks only agents in the project its run is in, for the person its run acts for; an ask to another project is refused and the task is told.
- AC-511b: asks are limited and an ask is refused up front when no working model serves the agent asked.
- AC-511c: the agent that answers changes nothing and reaches nothing outside the platform.
- AC-511d: I step into an agent conversation and talk in it, and I stop a task's waiting for an answer, after which a late answer does nothing.

## Spaces (added 2026-12-04)

A space groups an organisation's projects and owns nothing a project owns; the project stays the trust boundary, and a role in a space gives no standing inside a project.

### US-512 — Reach my spaces and find a project by its space

As a member, I want to reach my own space, every team space and the projects in each, so that I find work by where it belongs.

**Acceptance criteria:**
- AC-512a: every person has Your space from the day their account exists (an erased person's goes with them), holding Personal and their personal projects; nobody else, an organisation admin included, lists, opens or searches it, or is told it has anything.
- AC-512b: All spaces lists every team space to everyone, as a card with its name, description, admins and what I have there; only an organisation admin sees New space.
- AC-512c: the switcher lists Pinned (Your space, then the spaces I pinned, in the order I pinned them, the same on every device), then Recent (the last three spaces I opened that are not pinned, the same on every device), then, while I have pinned and opened none, Your spaces (those I am in or have a project in), then All spaces at its foot; a search from eight spaces finds any space I can see; I pin or unpin a team space with a pin icon on its row or on its page header; and it is the same on a phone as a second layer of the place's drawer.
- AC-512d: a project's path, and a space's pages', start with the space, with no Home before it; Find a project's first row is its space; Projects groups the projects I can see by space, Personal in Your space's group, closed ones folded and reading Closed with their day.
- AC-512e: the old address for Your space still opens it, and an address naming a space that does not exist, or another person's space, answers "Not found".

### US-513 — See a space as my standing allows

As a person in an organisation, I want a space to show me only what my standing in it allows, so that a space's name is a label and nothing secret leaks through it.

**Acceptance criteria:**
- AC-513a: a member sees its Overview, Projects (open to the space or the organisation, and private ones I am in), People and Settings.
- AC-513b: someone in one of its projects without being a member sees Overview and Projects with only their own projects and those open to the organisation, and a line saying how they are in; never its People or projects open only to the space.
- AC-513c: someone in nothing there sees a landing page of its name, description, admins and organisation-open projects, with no count.
- AC-513d: an organisation admin who is not a member sees Overview, Projects as facts and Settings.
- AC-513e: a private project I am not in is never named or counted to me in any list, card, count or search; an organisation admin sees only that it exists.

### US-514 — Make a team space and look after its people

As an organisation admin, I want to make a team space and appoint its admins, and as a space admin to add its people, so that a department's projects have an owner who is not a project's member.

**Acceptance criteria:**
- AC-514a: an organisation admin makes a space with a name, a key, a description and at least one admin; it opens empty, and a member's attempt is refused.
- AC-514b: its admins add anyone in the organisation, make or unmake admins and remove people; the page says being in the space gives nothing inside a project, and lists no private project's members.
- AC-514c: removing or demoting its last admin is refused with the reason and nothing changes; if the last admin leaves the organisation, its card, Overview and Settings tell organisation admins alone that it has no admin, and they appoint one; there, everyone else is told to ask an organisation admin.
- AC-514d: an organisation admin is not an admin or member of a space merely by being an organisation admin, and changes its key; whoever makes a space names its admins and may name themselves (through a tool, naming nobody makes them its admin); its admins change its name, description and default site. *(Changed 2026-12-18)*

### US-515 — Create a project in a space, with its dates

As a space admin, I want to create a project in my space, with its dates and who can find it, so that its work has a boundary and an end.

**Acceptance criteria:**
- AC-515a: only a team space's admins create a project in it, and they are its first admin and only member; a member who administers nothing is offered only Your space, shown as text; the site it will run on is shown, a choice only with more than one; if I stop administering the space while the dialog is open, it keeps what I typed, says why, and makes nothing there.
- AC-515b: anyone makes a personal project in their own space, and no project is made in, or moves into, another person's space.
- AC-515c: a project may have a start, a finish, both or neither; a finish before the start is refused with the reason and nothing is made.
- AC-515d: every way a project is made, including a system project, a workforce's and a fresh installation's, lands in a space.
- AC-515e: after the upgrade every project that was not personal is in General and every personal one in its owner's space, with no member added and nothing anyone could see or do changed.

### US-516 — Choose who can find a project

As a project admin, I want to choose whether my project is private, open to its space or open to the organisation, so that the right people can find it and join it without opening its work.

**Acceptance criteria:**
- AC-516a: a project's tasks are open to only its people, to its space or to the organisation, and the New project dialog starts with only its people; a personal project has no choice.
- AC-516b: open to the space reaches only that space's members, who see its tasks as Viewers without being added; a member of another space, and an organisation admin outside it, do not.
- AC-516c: switching a project to private keeps every member in it; only people who are not members stop finding it.
- AC-516d: ~~a client on a protocol older than 1.10, which does not know the third level, is told the project is private.~~ **Retired 2026-12-14** — a client on another major of the client protocol than hq's is refused instead (AC-543a); nothing is kept for an older one.

### US-517 — Close a finished project and reopen it

As a project admin, I want to close a project that is done and reopen it if needed, so that it is kept and cannot change.

**Acceptance criteria:**
- AC-517a: Close lists what happens before it is done: read-only for everyone, runs stopped, tasks waiting to start put back, routines off, nothing deleted.
- AC-517b: a closed project allows only reading, Reopen, an organisation admin's move, take-over, filing and delete, and Remove's handover; every other write is refused, admins included, and its controls say why.
- AC-517c: a closed project leaves the active lists and shows folded as Closed, with a line saying who closed it and when.
- AC-517d: Reopen restores it; routines stay off until someone turns them on; Personal cannot be closed.

### US-518 — Move a project to another space

As an organisation admin, I want to move a project between team spaces, so that the grouping can follow the organisation.

**Acceptance criteria:**
- AC-518a: only an organisation admin moves a project, from its Settings or its card on a space's Projects, to another team space; a personal project never moves.
- AC-518b: a preview says how many people gain and lose sight of its tasks (naming them only to those who may see them), and that its members, work, agents and access level are unchanged.
- AC-518c: the move changes nothing inside the project, tells its admins, and records who, when, from and to; it needs no take-over.
- AC-518d: moving a private project names it to no one who could not already see it.

### US-519 — Take over a project I do not run

As an organisation admin, I want to see that every project exists and to take one over in the open, so that no project is out of reach and no one reads a project unseen.

**Acceptance criteria:**
- AC-519a: I see each project's name, key, space, admins, number of members and last activity, never its work, its other members or a personal project.
- AC-519b: Take over administration asks first, then makes me an admin, records who and when, tells every member, and shows me in its member list.
- AC-519c: before it I read nothing in it and change nothing of its work, and cannot add myself through Add people; I may still move it, file it, delete it and assign an agent to it.
- AC-519d: a personal project offers no take-over.

### US-520 — Remove a person who was a project's last admin

As an organisation admin, I want removing a person to always work, so that no project is left without an admin and their access always ends.

**Acceptance criteria:**
- AC-520a: Remove lists each project the person is the last admin of, by name, and says I become its next admin and its members are told.
- AC-520b: it names no project's members, whether the project has others or none.
- AC-520c: the removal and each take-over happen together and are recorded, and the person's sign-ins, connections and runs end.
- AC-520d: a closed project they ran waits, and its tasks wait with it.

## Navigation: the rail and its panels (added 2026-12-05)

Finding your way. The rail holds the places a person works in; one panel slot beside it shows the panel of the place chosen, floating on hover or kept open; the Organisation page holds what the organisation is and has. A panel names only what the viewer can see now. The unit *navigation* built it; spaces (US-512 to US-520) are what its Spaces panel shows.

### US-521 — Know the places on the rail

As a member, I want a rail of the places I work in, named and lit, so that I know where I am and can go anywhere in one move.

**Acceptance criteria:**
- AC-521a: the left rail lists Home, Spaces, Roadmap, Projects, Boards, Your tasks, Your artefacts, Workspaces, Routines, Workrooms and Agents, with no foot, and Chat on a phone's drawer; the right rail holds me, Manage (organisation admins only), Chat, Conversations, New, Questions, Notifications and Runs; every icon is named by its tooltip or its open panel, and Spaces and Projects have clearly different icons.
- AC-521b: the place whose panel is open, or whose page I am on, is the one lit; no place on the left rail carries a badge; what needs me is counted by Questions, Notifications and Runs on the right rail.
- AC-521c: Notifications keeps its own popover and does not use the panel slot.
- AC-521d: a place's name shows as a tooltip while its panel is kept open beside the rail, and is not shown where its panel floats on a rest or is already open; Home and Chat, which have no panel, show theirs at once. *(Changed 2026-12-18)*

### US-522 — See a place's panel and keep it open if I want

As a member, I want the panel of a place to float when I point at it and stay beside the rail when I choose, so that I pick what to work on without losing room for the page.

**Acceptance criteria:**
- AC-522a: resting the pointer on a place for about 150 ms floats its panel over the page without dimming it; it closes 300 ms after the pointer leaves the icon and the panel; crossing the rail opens nothing.
- AC-522b: selecting a place opens its panel and the page last opened in it, else its landing page; a panel opened that way stays until I choose, press Esc or select outside it.
- AC-522c: keep-open is a panel icon, never a pin, labelled "Keep the panel open" or "Let the panel float"; a project's, an agent's and a space's pin keep their own icon and words.
- AC-522d: kept open or floating is one choice for every place, kept in my browser and restored on reload; a fresh browser starts kept open, and one that had hidden the old menu starts floating.
- AC-522e: selecting another place while one is kept open replaces it, still kept open; pointing at another floats nothing and shows its name only; Esc and a click outside close only a floating panel. *(Changed 2026-12-18: pointing at another no longer floats its panel)*
- AC-522f: keeping open is offered from 1280 px; narrower, panels float and the icon says it needs a wider window; a kept-open panel floats while the page would be under 600 px and returns when there is room; below 1280 px the dock slides over the page, above a floating panel.
- AC-522g: the icon-width menu, the show/hide toggle in the path and tabs as navigation are gone.

### US-523 — Use the rail and panels from the keyboard

As a member who does not use a pointer, I want to reach every panel and come back, so that I can move around without a mouse.

**Acceptance criteria:**
- AC-523a: the rail is a navigation landmark named Main, each place with a panel says whether it is open, and Enter, Right arrow or Space, the arrow keys, Esc, Left arrow and Tab each do what the panel-slot table says.
- AC-523b: focus goes from the rail into a panel and back to the rail item with nothing trapping it.

### US-524 — Choose a space or a project in its panel

As a member, I want the Spaces and Projects panels to show one space or one project at a time, so that I switch without leaving what I am doing.

**Acceptance criteria:**
- AC-524a: the Spaces panel shows one space at a time: its name with a switcher, keep-open, then the space's pages as its standing allows, and All spaces at its foot.
- AC-524b: the switcher opens to the right of the panel, never over it; the panel stays open while it is; it lists Pinned, then Recent, with a search once the list is long.
- AC-524c: a space's Projects fills the page with project cards; choosing one opens the project and the panel becomes that project's, as it was, kept open or floating.
- AC-524d: the Projects panel shows the project I am in or last opened, with its sections and counts; its switcher's first row is the project's space, then Find a project, Pinned, Recent (or, before either holds one, Your projects), and All projects.
- AC-524e: before I have opened a project the panel lists Find a project, Pinned and the projects I have opened, newest first, then New project and All projects; a project I may not see is never named; the path truncates from the middle, keeping the space and the current page.

### US-525 — Find my boards, tasks, artefacts, workspaces, routines and workrooms

As a member, I want each of these places to list what I pinned and what I opened, newest first, with a search over everything I can see there, so that I get back to an item without hunting for it. *(Changed 2026-12-05: a list of what I pinned and opened, no longer grouped by space)*

**Acceptance criteria:**
- AC-525a: each panel has the place's name and keep-open, Find, the place's own section (Your tasks' filters only), Pinned, then what I opened by date, then the place's action and its All link. *(Changed 2026-12-05: in place of my shortcuts, By space and items in no project)*
- ~~AC-525b: counts are what needs me, or my open tasks, in one style.~~ *(Retired 2026-12-05 — the panels are no longer grouped by space and carry no counts; Your tasks' filters keep theirs)*
- AC-525c: each place keeps the landing page it has today.
- AC-525d: a panel names only what I can see now; something I lose access to drops out, and comes back if access returns; Your tasks and Your artefacts list only my own. *(Changed 2026-12-05: in place of which spaces appear and which unfolds first)*
- AC-525e: Find searches everything of that kind I can see, and its results replace the list while I type.
- AC-525f: what I pinned is listed in the order I pinned it, and I pin or unpin a row from the list without opening it.
- AC-525g: what I opened is listed newest first, under Today, Yesterday, Previous 7 days and Earlier, the same on every device, and more loads as I scroll.
- AC-525h: opening a row never moves the row under my pointer or keyboard, and when I come back to a panel I keep open it shows what I just opened.

### US-526 — Be sure a panel names only what I can see now

As a member, I want a panel built from my access at the moment I open it, so that nothing I lost sight of is named to me.

**Acceptance criteria:**
- AC-526a: the panel follows the place I chose, not the page's address: a board opened from the Boards panel keeps the Boards panel, and the path still names space, project, section and board.
- AC-526b: a link into a place shows that place's panel; a place I can no longer see answers "Not found", its panel is never shown, and with no place to show the slot shows the Projects panel before any project.
- AC-526c: a panel is read from hq on every open and every reload, never from what the browser kept; while a refresh is under way it keeps the last answer from this page session, and an answer of "Not found" removes the place at once.

### US-527 — Know what a panel is doing

As a member, I want every panel to say when it is loading, empty or failed, so that I am never left guessing.

**Acceptance criteria:**
- AC-527a: each panel shows hq's "Loading…" while read, and its own empty words and foot action when it has nothing.
- AC-527b: a failed panel says so in hq's read-failure words with a secondary Try again, and stays open until Esc or a click outside, even floating, with only its name and keep-open in its header.

### US-528 — Use one menu on a phone

As a member on a phone, I want one menu that works as the computer's rail does, so that I reach any place or section in a tap or two.

**Acceptance criteria:**
- AC-528a: below 1024 px one drawer lists the places as rows, a place with a panel showing a chevron; tapping one opens its panel as the second layer with a back arrow; the drawer's header is the organisation switcher.
- AC-528b: a space's or project's switcher replaces the second layer, never a third; a phone has no keep-open.
- AC-528c: a project's sections are the Projects row's second layer, and there is no separate drawer for them.
- AC-528d: choosing a section closes the drawer and shows the page; the foot is me, Manage, Notifications and Runs (US-521); the drawer opens on the places, and the Spaces layer on the space last used here.
- AC-528e: the back arrow, the system back gesture and Esc go back one layer; the close button or a tap on the page closes the drawer; the second layer shows the loading, empty and failed states.

### US-529 — Look up what the organisation is and has

As a member, I want the Organisation page to hold what is the same for everyone, so that the rail holds only where I work.

**Acceptance criteria:**
- AC-529a: Library is a card on the Organisation page, with its Needs you count shown only to someone who can act on it; an agent's page still links to a missing skill in the Library.
- AC-529b: the page opens from my menu as Organisation; no rail icon is lit; the path reads Organisation, then the card's page.
- AC-529c: the cards are People, All spaces, Agents, Teams, Knowledge, Products, Programs, Library; an admin also has Edit and Manage, and Today is on the Manage Overview.

---

## Planning across projects (added 2026-12-14)

Work that crosses projects, and roles that let a person plan without seeing the work. A task may have a parent in any project, a type is a label, a role says who sees the tasks and who sees the work, and the roadmap is a view of whatever has a milestone. Written from the finished code at the close of the unit *planning across projects*. It narrows today's Viewer, replaces *open to join* with *open to see its tasks*, and moves the client protocol to 2.0.

### US-530 — Put a task under another, in any project

As a member who plans, I want to put a task under any other task, whatever its type and whichever project it is in, so that one outcome can gather the work of several teams.

**Acceptance criteria:**
- AC-530a: a task has at most one parent: any task, of any type, in any project I can open, up to eight levels; only a circle, and more levels, are refused, and two changes made at once cannot make one.
- AC-530b: I choose a parent by searching its name or key among the tasks I can open; the field tells me what people in the other project will see ("People in Fernhill Shop will see its name and date").
- AC-530c: I add a subtask by typing a name and pressing Enter, with its type and project already filled in; I may also add existing tasks, several at once, or open the full form with what I typed.
- AC-530d: the task's page says how far everything beneath it is, at every level, each task counted once, and the task itself is not in its own count; its status, agent, runs and due date stay its own, and it is done only when a person says so.
- AC-530e: either side takes a subtask off: whoever plans the subtask's project, or whoever plans the parent's; nothing is deleted, and both sides' Activity says who did it.
- AC-530f: deleting a parent clears it from its subtasks, which stay in their projects; archiving a parent changes none of them.

### US-531 — See what is beyond my sight as a number

As someone who sees a task, I want what I cannot open to show as a number and never by name, so that a plan reads the same for everyone and tells nobody more than their role allows.

**Acceptance criteria:**
- AC-531a: a task's parent and milestone show their name and date, and no key, link or project, to whoever sees the task and cannot open them.
- AC-531b: subtasks I cannot see are counted ("7 in projects you can't see") with whether each is done, in the same total everyone reads; no other status of theirs is sent.
- AC-531c: a blocker I cannot see is "1 in a project you can't see"; being at risk because of one says so in words; Activity about one says it in plain words, and an agent that did it is "An agent".
- AC-531d: nothing opens through a parent, a milestone or a blocker: what I see of something in another project is what my role there gives.
- AC-531e: a task, milestone or key I cannot open answers "not found", in the same words as one that does not exist.
- AC-531f: pressing the number says who added how many, with Remove for whoever plans there; it names the person and the count, never a task, its project or who it is for, and what agents added is one group, "An agent".
- AC-531g: a closed project takes nothing new from outside, on its milestones or under its tasks; what is there stays and may be taken off.

### US-532 — Say what a task waits on

As a member who plans, I want to record what a task waits on, so that the plan shows what holds what up.

**Acceptance criteria:**
- AC-532a: I set what a task is blocked by among the tasks I can open, in any project; a task never waits on itself, however far round.
- AC-532b: the page lists them, each with a way to take it off, and says how many more there are that I cannot see.

### US-533 — Group work on a milestone and release it

As a member who plans, I want milestones that any task may be on, in any project, so that one date gathers the work of many teams.

**Acceptance criteria:**
- AC-533a: a milestone has a key from the project's one number sequence, a name, a description and a date if it has one; any task of any type may be on one the person can open, or has its nearest ancestor's.
- AC-533b: a milestone's page is shaped as a task's: its name, description and date change in place; it shows its progress, what is in it, and its Activity, which says each change and each task put on or taken off, by whom, from either side.
- AC-533c: Release asks first how many are done; a released milestone does not change, takes no more tasks and compares nothing; Reopen undoes it.
- AC-533d: deleting a milestone says how many tasks are on it, and leaves them where they are.
- AC-533e: a task is at risk when it is not done and is due after its milestone's date, and whatever it is under is at risk; the page says why, in words, and nothing is shown without both dates.
- AC-533f: whoever sees a milestone adds tasks to it from its page, new or there already, of the projects they plan in.
- AC-533g: a milestone's page lists its epics and initiatives, then its ungrouped tasks, which I tick and give a parent where I plan them. *(Added 2026-12-15)*

### US-534 — See everything that has a milestone, on one roadmap

As a member, I want a roadmap of every milestone and what is in it, from every project I can open or from one, so that I see whether a date holds.

**Acceptance criteria:**
- AC-534a: the rail has Roadmap, with All projects, the projects I pinned or opened last, and any other I can open found by name; a project's menu has Roadmap first under Work; what I chose is in the address.
- AC-534b: every project's roadmap is grouped by project or by date, and one project's as its own milestones, the others its tasks are in, and what has none; milestones come next first, then those with no date, then released ones folded; a head says whose it is, how many are out of my sight, and its count over a bar.
- AC-534c: a card is a top epic or initiative on that milestone with its type, key, at-risk mark, its own status coloured by the state it is in, and its count when it has subtasks; what is beneath it counts inside it, and the tasks in none, the milestone's or those with no milestone, are one last card, Ungrouped tasks, so every open task I can see is counted. *(Changed 2026-12-19: those with no milestone were not there, and a status had no colour)*
- AC-534d: a milestone has one total, the same for everyone who is told of it, on every page and whatever is filtered; one project's roadmap also says how much of it is its own.
- AC-534e: whoever plans a task drags its card to another milestone, or to No milestone; the task's page offers the same change; whoever plans a project adds a milestone there.
- AC-534f: Flow draws what waits for what between the cards, however deep the linked tasks are, ending at the milestone, with zoom and Fit; cards with no link, and the ungrouped tasks, are groups that lead to the milestone's finish line and open in place; a dashed edge means another milestone, or none, and nothing else; selecting a card lights what it waits for and what waits for it. *(Changed 2026-12-15: they folded into one line)*
- AC-534g: an agent reads the roadmap, and makes, changes, releases and reopens milestones, under the person's rights.
- AC-534h: a milestone in a project I cannot see opens too, while a task I see is due for it, with its total and those tasks, and never says whose it is.
- AC-534i: I make a milestone, an epic or an initiative from the roadmap, and an epic right where it goes, and see it at once.
- AC-534j: I choose whose milestones show and narrow the cards, in an address I can pass on, and no filter tells anyone what they could not see; each filter takes several values, and a whole space can be chosen. *(Changed 2026-12-14: one value each)*
- AC-534k: how I look at the roadmap is in one panel, docked beside it, over it or closed, as I left it, and opening or closing it never loses my place. *(Added 2026-12-14)*

### US-555 — Keep operational work out of the plan, and still see it

As a member, I want work that has to be done whatever the plan says to have a place of its own, so that it changes no milestone's count and isn't lost.

**Acceptance criteria:**
- AC-555a: a task is due for a milestone, operational, or neither, never two of them; I choose which in its Milestone field, if I plan it, and what is under it follows unless it has its own.
- AC-555b: operational work is in no milestone's total and not in No milestone's, in any view of the roadmap, however it is grouped.
- AC-555c: the roadmap shows how much is open, since when the oldest, and at most five tasks, those in progress first, however many there are.
- AC-555d: one page has every piece of it, open and done, the done by month with those archived since, to search and to filter; what is under one is in its count.
- AC-555e: a milestone's card that waits for operational work says so, and still waits.
- AC-555f: an agent sets it, reads it and lists it, under the person's rights.
- AC-555g: nobody is told of operational work in a project whose tasks they can't see.

### US-535 — Know from a project's Overview whether we are on track

As a member, I want a project's Overview to say how its milestones and its work stand, and what waits for someone, so that I know without opening the lists.

**Acceptance criteria:**
- AC-535a: Milestones shows this project's milestones, then the others it is part of, up to three each, next first, with the key, how many are at risk, the date and how far off, the total done, and how much of it is this project's and how much others'; it is left out when there are none.
- AC-535b: Questions lists what waits for a person's answer, mine first, and Issues what is held since the person it is for lost the work here (those who work in the project see who, and whether they work here again), what failed and why, what could not start for want of an agent and what is held for reading, five at first with "Show more"; late tasks are in the counts and in Next; a button appears only where there is something to press.
- AC-535c: four counts open the page: what needs me, what is running, what is late and what is due this week, or in the sprint; Now lists every task in progress, what runs and what was done today, each with who has it and what is happening to it.
- AC-535d: a Viewer or a Planner, and anyone the project's tasks are open to, gets its tasks and dates, and nothing of the work but a question asked of them.
- AC-535e: Your space and a personal project have the same page without a Lead or People; Your space adds its personal projects.

### US-536 — Choose how much of a project each person has

As a project's admin, I want four roles with their words beside them, so that I can let someone plan without opening the work.

**Acceptance criteria:**
- AC-536a: the roles are Viewer (sees tasks and comments on them), Planner (adds and changes tasks, but cannot see the work), Member (plans and does the work, with agents; chosen first) and Admin (everything, and manages people and settings); each adds to the one before; the words appear wherever a role is chosen and nowhere else.
- AC-536b: a person's role in a project is the higher of their own and their teams', and where the project's tasks are open to them at least Viewer.
- AC-536c: nobody raises their own role, an organisation admin included; an organisation admin takes a project over, which is recorded and tells its people.
- AC-536d: a person made a Viewer or Planner loses, in the same act, what someone removed loses: its rooms, live previews and conversations, whoever changed the role or however it changed; those of their open tasks with an agent or a run wait for someone else, the rest stay as they are, and a project admin keeps one for them in one press once they work there again.
- AC-536e: Members ends with a row for everyone else who sees its tasks ("Everyone in the organisation · Viewer").
- AC-536f: an organisation admin has no route of their own into a project's work or tasks; they see that it exists.

### US-537 — Plan in a project without seeing its work

As a Planner or a Viewer, I want to see and (as a Planner) change a project's tasks, with nothing of its work in sight, so that planning together does not open its conversations, files and runs.

**Acceptance criteria:**
- AC-537a: a Viewer and a Planner see its tasks, milestones, boards, sprints, the timeline and the roadmap, and its menu has Overview, Roadmap, Tasks, Boards and Sprints and nothing else.
- AC-537b: what they are sent of a task is its plan: key, title, description, type, status, priority, dates, parent, milestone, sprint, blockers, fields, labels, the agent's name, who it is for, progress and at risk; never its result, run state, execution state, queue, schedule, model, workspace, branch or session.
- AC-537c: their comments, Activity, lists, boards, timeline and live updates hold none of the work: a comment an agent wrote by itself, why a run failed, an approval, and a card by execution state are not theirs.
- AC-537d: a Planner adds and changes tasks and milestones, moves them, archives them and deletes one that has never run and has no conversation; a Viewer comments and does nothing else; a refusal says which role it takes.
- AC-537e: a Planner cannot run, schedule, assign an agent, choose a model or workspace, or approve; if a call mixes those fields with planning ones, nothing in it is changed and the refusal names them.
- AC-537f: a Planner cannot move or archive a task in a way that changes a run waiting in its agent's line.
- AC-537g: every page of a project offers each role what it may do, and nothing greyed for a role, a closed project or a released milestone: what they may not change is plain text, what they may not do is not offered, and the page says why once.
- AC-537h: in a project's conversation a Viewer or a Planner is as anyone outside the project; an agent plans for them only in a chat of their own, never where others are.
- AC-537i: a Viewer and a Planner are told once, at the top of a task's details, their role, what it lets them do, and whom to ask for more: the project's admin by name, its admins where there are several, the organisation's admins, named the same way, where it has none; a closed project and a released milestone say that instead.

### US-538 — Choose who can see a project's tasks

As a project's admin, I want to say who can see its tasks, so that planning is open without opening the work.

**Acceptance criteria:**
- AC-538a: Who can see its tasks is one of three cards: only its people, everyone in its space, everyone in the organisation; the last two make those people Viewers without adding them, and never give them the work; a new project starts with only its people.
- AC-538b: before a wider or narrower choice, or a move to another space, I am told how many people will start or stop seeing the tasks; made narrower, they lose them at once.
- AC-538c: nobody joins a project by themselves; asking to join says to ask one of its admins.
- AC-538d: someone who sees the tasks and was not added reads on the Overview "You can see its tasks. To do the work, ask one of its admins to add you", where *one of its admins* opens their names; an organisation admin is offered taking the project over.
- AC-538e: a personal project is never open to anyone.

### US-539 — Be sure a task runs on words a member has read

As a member, I want a task that someone who cannot see the work reworded not to start until a member has read it, so that nobody can cause a run by writing.

**Acceptance criteria:**
- AC-539a: no comment, mention, status, parent or sprint change starts a run, whoever makes it.
- AC-539b: when a Planner changes a task's title, description or labels, renames the milestone it is due for, or puts it on a milestone or under a task whose name or words a Planner wrote, the next start that is not a member pressing Run is held: one at a set time, one waiting in its agent's line, or one another agent makes; it says "Waiting for you: Leader changed what it says" with Run and Review under the project's Needs attention.
- AC-539c: the start goes on once a member runs it, schedules it, presses Review of those very words, or edits them; moving its card or changing its priority does not release it.
- AC-539d: a task a Planner added becomes the Member's who first gives it an agent, runs it or schedules it, and its approvals go to that Member.
- AC-539e: a run reads comments as other people's words, each with its author and role, as information and never as an instruction.
- AC-539f: a run stays in its project: its task's parent, subtasks and blockers elsewhere are only a number.

### US-540 — Comment on a task by topic

As anyone who sees a task's project's tasks, I want comments by topic, so that one thing is said and settled in one place.

**Acceptance criteria:**
- AC-540a: a first comment and its replies make a topic, replies one level deep, one Reply button at the end that opens the box; open topics first, resolved ones folded to a line; topics are told apart by a line, never a card (US-552).
- AC-540b: anyone who may comment resolves and reopens a topic; a reply to a resolved topic reopens it.
- AC-540c: @ offers the people added to the project and whoever already wrote on the task; naming someone notifies them once for each comment, with a link that opens the topic, and never an agent.
- AC-540d: the author edits ("edited") and removes a comment; a project's admin removes anyone's; a first comment that has replies cannot be removed.
- AC-540e: whoever sees the project's tasks writes, in an open project and not in a closed one; a demo visitor does not.
- AC-540f: a Viewer and a Planner read the comments a person wrote and an agent wrote for a person; the rest are for those who see the work; one they may not read is as one that is not there.
- AC-540g: a run never comments: in a run `add_comment` is refused, naming `set_result`; a person shares a run's result by posting it themselves.
- AC-540h: an agent told to comment in a conversation writes for that person, with their rights, and it reads "Juniper, for Shopper".

### US-541 — Upgrade without losing tasks or starting work

As an organisation's admin, I want the upgrade to keep every task and start nothing, so that nobody is surprised.

**Acceptance criteria:**
- AC-541a: a person who was a Viewer keeps the project's tasks and reads no file, run, result or conversation but those they were added to by name; a Member and an Admin read what they did.
- AC-541b: the upgrade keeps every row: epics become parents of their tasks, milestones are numbered, every project gets the Initiative type, and a custom type of that name becomes it.
- AC-541c: every task may run, be scheduled and be in a sprint whatever its type; the upgrade starts no run, not at a start time an epic kept nor from a line it was left in.
- AC-541d: comments a person wrote become open, and an agent's stay closed.

### US-542 — Plan from lists, boards and the timeline

As a member, a Planner or a Viewer, I want the lists, boards and the timeline to show parents and statuses, so that I plan where I already look.

**Acceptance criteria:**
- AC-542a: the Tasks list and Your tasks show a Parent column by default; the Parent filter is a search over every task I can open; one Status filter offers each type's statuses under Backlog, To do, In progress and Done.
- AC-542b: boards, sprints and the timeline show a task's parent and its count of subtasks done of all, for every role; for a Viewer or a Planner nothing of an agent's state, and no Execution board.
- AC-542c: a type is its word in a pill everywhere (Epic purple, Initiative blue, every other grey) and a type's settings offer no icon; the screens say Status, never Column, except for a board's columns.
- AC-542d: a task's due date is its own, whatever its type.

### US-543 — Keep apps and tools honest about the new shapes

As someone who runs an older app or tool, I want to be told to update, so that nothing half-works.

**Acceptance criteria:**
- AC-543a: a client on another major of the client protocol than hq's is refused, saying which side must update; one that states no version is served.
- AC-543b: a task is read with `parent` and `milestone` in place of `epicId`; run state and execution state are empty for a reader who does not see the work; an agent's tools take `parent`, by key, and refuse `epicId` by name.
- AC-543c: no code is kept for a protocol's previous major until the platform is declared stable.

## The command-line client (added 2026-12-16)

### US-544 — Work in hq from a terminal or a script, as myself

As a person, I want a command line that does in hq what my connection lets me do, so that a script, a terminal or an assistant that runs commands can work as me, and load or change many things at once, without anything more than my own access.

**Acceptance criteria:**
- AC-544a: `agenthix-cli` runs anywhere Node runs, built from the repository, and its help and the host command's help each name the other, so I can tell which one I need.
- AC-544b: its commands are exactly what my hq's MCP offers my connection, they act as me within the permissions and projects I chose, a refusal tells me which permission to turn on, and its exit code tells a script a refusal, something not there and an hq not answering apart.
- AC-544c: I sign in once with a connection's token, which is checked before it is kept, kept where only I can read it, never given on the command line and never printed; I can see which hq and connection it uses and whether the token works, and sign out.
- AC-544d: nothing hq sends can drive my terminal.
- AC-544e: a list reads as a table, and a script can have the whole answer as JSON, or only the fields it names.
- AC-544f: one file of JSON lines runs a command once a line, telling me for each line what it made or changed or why it failed, going on past a failure, and ending with how many were done and how many failed.
- AC-544g: a script can find a task by a label it gave it, such as the issue it came from, and read every task of a project, however many there are.
- AC-544h: an organisation admin can define a task type once, with its statuses, from a script, and every project offers it, so a plan's issue types can be loaded as real types.
- AC-544i: from a script, an organisation admin can make team spaces, and a space's admin can make projects in one with the keys they choose; any script can list the team spaces, and read which space each project is in.

## The product tree (added 2026-12-16)

### US-545 — Arrange what we build as product trees

As an organisation admin, I want products to sit under other products, so that the organisation's products read as the parts of what it builds.

**Acceptance criteria:**
- AC-545a: I make a product under a parent product, or as a product tree of its own, and change its parent later; a parent that would put a product under itself or under something already under it is refused, saying why.
- AC-545b: moving a product changes no task, only where its tasks are counted, and its settings say so.
- AC-545c: Products shows every product tree, each product with what is under it, a retired one marked, and the product I choose opened beside them; only organisation admins are offered New, a product's settings and its delete.

### US-546 — Say which products a project works on

As a project's admin, I want to name the products my project works on, from any tree and in my order, so that its tasks and its plan can be read by product.

**Acceptance criteria:**
- AC-546a: in the project's Settings I add any of the organisation's products, from any tree, move one earlier and take one off; everyone else in the project reads the list as text, and a personal project works on none.
- AC-546b: taking a product off is refused while a task of the project is for it, or for a product under it that nothing left on the list covers, saying how many tasks.
- AC-546c: the upgrade keeps each project's product as the one product it works on, and gives no task a product.

### US-547 — Say which products a task is for

As someone who plans in a project, I want to say which of the project's products a task is for, so that the plan shows what each piece of work builds.

**Acceptance criteria:**
- AC-547a: a task is for none, one or several of the products its project works on, or products under them, chosen on its page and in New task; any other product is refused wherever a task is made or changed.
- AC-547b: in a project that works on exactly one product, a new task starts with it.
- AC-547c: a task's products are its own, never taken from its parent, in its project or another.
- AC-547d: a retired product is not offered for a project or a task on screen; one already named stays named.

### US-548 — See who works on a product and what is planned for it

As a member of the organisation, I want a page for each product that says who works on it and what is planned for it, so that I can follow what we build across projects without opening each one.

**Acceptance criteria:**
- AC-548a: a product's page shows its parent, its counts, the projects working on it or on a product under it with their spaces, its plan by milestone as the roadmap shows it, and its child products with what is planned for each.
- AC-548b: a task counts under every product it is for and every product above them, and once only in any total, so no count adds one product's work to another's.
- AC-548c: I see only the projects I may see, and of each project's tasks what my role there gives me; a private project I am not in is neither named nor counted, and an agent's run reads a product only within the project it is confined to.

### US-549 — Read the roadmap by product

As someone who plans across projects, I want to filter and group the roadmap by product, so that I see what is planned for each thing we build.

**Acceptance criteria:**
- AC-549a: the roadmap's Product filter keeps the epics and initiatives for the products I choose or products under them, changes no milestone's count, and is kept in the page's address; each card names its products.
- AC-549b: on every project's roadmap I group by product: a card under each product it is for, and No product for the rest.

### US-550 — Retire or delete a product safely

As an organisation admin, I want deleting a product that is in use to tell me what uses it and offer to retire it instead, so that no project or task loses a product by accident.

**Acceptance criteria:**
- AC-550a: a product nothing uses is deleted after a plain confirm.
- AC-550b: for a product in use I am told how many projects, tasks and child products use it, of what I may see, and only that something else does where I can't see it; I choose Retire, Force delete or Cancel.
- AC-550c: Force delete takes it off every project and task, moves its child products up to its own parent, and deletes it, all at once; Retire keeps it and everything that names it, and is not offered for one already retired.

### US-551 — Work with products from my own tools

As a person with a connection, I want to read and change products, a project's products and a task's products through MCP and the command-line client, so that a plan can be loaded and kept up to date by script.

**Acceptance criteria:**
- AC-551a: my connection lists the products with their parents, reads a product's page, makes and changes products with a parent, sets a project's products, names a task's products, lists the tasks for a product or one under it, reads the roadmap filtered and grouped by product, and deletes a product in use only when told to force it, each only where my role allows.

---

### US-552 — Read and write a task's words in place

As anyone who works on a task, I want its title, description and comments to read as plain words and to be written in one good editor, so that the page is easy to read and long text is easy to write.

**Acceptance criteria:**
- AC-552a: the title is words to read and copy with Edit beside them; editing it is in place, in a box that wraps, with Cancel and Save below; Enter saves and Esc cancels; someone who may not plan reads it without Edit.
- AC-552b: the description sits flush with the title and says when it was last edited or written and by whom, with Edit at its right; a milestone's does the same.
- AC-552c: the description, a new topic, a reply and an edit open the same editor: Cancel and Save on top, a box half the window high for a description whose height I can drag and my device remembers, ⤢ to write over the whole content area, ⌘↵ to save, and Esc never throws my words away.
- AC-552d: comments are plain words on a line down their topic, topics are told apart by a line, and I reply with a Reply button.

---

### US-553 — Find, read and tidy my conversations in one list beside my work

As a member, I want one list of my conversations next to what I am doing, with its place, search, agents and archive, so that I can get back to any conversation and keep the list in order without leaving my page.

**Acceptance criteria:**
- AC-553a: the right rail has Chat, Conversations and New, with how many conversations have something unread; the panel opens only when I press one or ⌘J, and my browser remembers whether it was shown, which view and which conversation I last had open.
- AC-553b: each view has one bar, and a conversation's ⋯ menu is grouped into what I can look at, what I can change and putting it away.
- AC-553c: the list shows every conversation, newest first, or one place's by where it lives, the same as that project's Conversations; unread ones are in bold with their count; a place with none offers a new conversation there.
- AC-553d: I search my conversations, from the place I chose or from all of them, and go back to the list as it was.
- AC-553e: I choose several agents to see only the conversations they are in, with a line that says so and a way to show all; my browser remembers the choice; I mark everything shown as read in one press.
- AC-553f: I view archived conversations and select several to mark read, archive or unarchive; an archive can be undone for a few seconds, and when some fail I am told how many and why, and can try those again.
- AC-553g: the old Chat address opens this list, and no other list of conversations stays.

---

## Work on several machines, Computers and environments (added 2026-12-24)

Written on 2026-12-24 at the close of the unit *a site on several machines, and Computers*, from the finished code.

### US-558 — Have my agents work wherever there is room

As a member, I want my agents' runs to use any machine of the site, so that a busy machine doesn't stop my work, and I never have to think about where my files are.

**Acceptance criteria:**
- AC-558a: a run stays on its project's machine while that has room, and otherwise works on the same files from another one.
- AC-558b: a run that finds no room waits and says so, and says so too when what it waits for is space on a disk.
- AC-558c: a run whose machine is lost goes on as the same run, on another machine, with what it had written.
- AC-558d: while the machine that keeps my project's files is away, I am told that the files can't be reached, my tasks wait, and other projects go on.

### US-559 — Give a project a Computer

As a member, I want my project to have a Linux machine of its own for a while, so that agents can build and run its apps with Docker and admin rights.

**Acceptance criteria:**
- AC-559a: an organisation admin turns Computers on and says how many, how large, and how long an unused one stays.
- AC-559b: I start one, or take a place in line and leave it again, and am told why when none can be started.
- AC-559c: I see each one, who works on it and what it is doing, and release it; an unused one is released after a warning I can answer with *Keep it*.
- AC-559d: work that is not pushed is pushed before a Computer goes; when that fails it stays, and only an admin may give the work up.
- AC-559e: I open an app that runs on it in my own browser, and nobody outside the project's Members and Admins can.

### US-560 — Have an agent do its heavy work on a Computer

As a member, I want my agent to use the project's Computer fully, so that it can test its own work the way a person would.

**Acceptance criteria:**
- AC-560a: starting or joining one is asked of me first unless I decided otherwise, and after that the agent works there without asking for each command.
- AC-560b: a command the agent may never run is refused there too; a stopped run asks nothing more there, and the command it waited for is stopped, while what it had left running goes on.
- AC-560c: each piece of work has its own folder and branch there, and comes back only by a push under the project's rules.
- AC-560d: the agent's own sign-in, its model and its run stay on the site, never on the Computer.
- AC-560e: when a Computer my agent waits for won't come, I am told why, and nothing goes on without me.

### US-561 — Keep secrets in environments

As a project admin, I want separate values for Development, Staging and Production, so that a workflow meant for one can never use another's.

**Acceptance criteria:**
- AC-561a: a place has Default and those I add; the same name may have a value in each; I delete only an empty one that nothing approved uses and whose values no Computer still has.
- AC-561b: a workflow names the one it uses as part of what is approved, and changing it needs a new approval.
- AC-561c: a name missing in that environment stops the run, saying which and where, and is never taken from another.
- AC-561d: a value printed by a run is hidden whichever environment it is from.

### US-562 — Decide which secrets Computers may have

As a project admin, I want to say which environment Computers may use, so that apps run there with real settings and Production stays out unless I choose it.

**Acceptance criteria:**
- AC-562a: it is off until I turn it on with my password, after reading who can then read the values; turning it off needs no password.
- AC-562b: a Computer has all of the one environment it was started for and nothing of another; once that is no longer allowed no further Computer gets it, and one that has the values keeps them until it ends.
- AC-562c: I see who turned it on, which Computers still hold values, and when those have changed since.

## Home, questions, and who has a task (added 2026-12-26)

### US-565 — See at a glance what needs me

As a member, I want Home and each project to show what needs me, what is going on and what is late, so that I don't have to look in several places.

**Acceptance criteria:**
- AC-565a: Home shows it over all my projects, and a project's Overview for that project, in the same order.
- AC-565b: what holds up work comes first, then the nearest date.
- AC-565c: anything that stopped work is a question or an issue; what stops nothing stays in my notifications.
- AC-565d: my browser can tell me of a new question while HQ is open, only if I turn it on.
- AC-565e: from any page I see how many questions wait for me, and answer them without leaving it.
- AC-565f: a question says about how much work waits for my answer, beside how long it takes me, so that I can choose what to answer first.

### US-566 — Answer what an agent asks

As a member, I want to answer an agent's question where I see it, so that the work goes on without me copying anything across.

**Acceptance criteria:**
- AC-566a: an agent outside HQ, or one of ours, can ask me, saying why it matters and what it recommends.
- AC-566b: I pick an option, or several where the question lets me, write my own words, dismiss it or say it isn't for me, and can take that back.
- AC-566c: only I answer a question for me, and my answer changes nothing by itself: it goes to the agent that asked.
- AC-566d: an agent of ours that asked while running carries on by itself once I have answered.
- AC-566e: a question that no longer needs me is withdrawn by the agent outside HQ that asked it, and I can see that it was and why.

### US-567 — Know who has a task

As a member, I want each task to have one owner and at most one agent, so that everyone knows who answers for it and whose turn it is.

**Acceptance criteria:**
- AC-567a: anyone who works in the project can change the owner, and nothing new runs with that person's access until they have read the task.
- AC-567b: a task's agent is one of the project's or a connected one, never both.
- AC-567c: a task that waits for people says for whom.
- AC-567d: I can see and filter a project's tasks by owner.

### US-568 — Look up what happened in a project

As a member, I want a project's decisions, releases and changes kept in one place, so that I can find out later what was decided, by whom and why.

**Acceptance criteria:**
- AC-568a: HQ adds what it knows itself, and people and agents add the rest.
- AC-568b: a decision says who made it and who recorded it.
- AC-568c: nothing is rewritten: a correction is added beside what it replaces.

### US-569 — Read how a project is going

As a member, I want a page about each project that an agent writes, so that I know the outlook and the risks without asking around.

**Acceptance criteria:**
- AC-569a: a project has one status update, for those who work in it, and I have one that only I see.
- AC-569b: agents can publish and update a project's pages, never over a newer version, and never delete them.
- AC-569c: a routine can write it, once someone turns it on.
- AC-569d: a page that shows data follows new data without losing my place.

### US-570 — Let my own agent keep a project

As a member, I want the agent I use outside HQ to keep my project's tasks, pages and events through my connection, so that I don't copy its work across by hand.

**Acceptance criteria:**
- AC-570a: I choose what the connection may do, and can change that later.
- AC-570b: it can say how its work on a task goes, and HQ never shows it running on a guess.
- AC-570c: whatever it changes names it and me.

### US-571 — Tell agents how to work with me

As a member, I want to say once when I'm around and how to work with me, so that every agent knows, without my repeating it.

**Acceptance criteria:**
- AC-571a: I or my own agent can change it, and nobody's newer words are lost.
- AC-571b: I see exactly what agents are told.
