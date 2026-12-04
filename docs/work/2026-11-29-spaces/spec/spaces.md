---
name: Spaces — the record, who may do what, and access
description: What a space is, its two kinds, its people and their rights, the new "open to the space" access level, project dates and Close, moving a project, and the upgrade that puts every project in a space.
created: 2026-12-03
---

# Spaces — the record, who may do what, and access

A **space** groups projects: a department's, a product line's, or a person's. It owns nothing that a project owns.
The **project stays the trust boundary** (adr-0060, adr-0079): storage, credentials, the agents in reach, how
conversations route, and who may act are decided by the project alone, exactly as today.

## 1. Two kinds of space

| Kind | Made by | People | Holds |
|---|---|---|---|
| **Team space** | An org admin | Space admins and space members | The projects its admins create, and projects an org admin moves into it |
| **Person space** ("Your space") | hq, with the account | Exactly one: its person | **Personal** (today's personal space project, renamed) and the person's other personal projects |

- **S1.** Every project is in exactly one space. A personal project is always in its owner's person space and never
  moves (S24).
- **S2.** A person space has exactly one person. Org admins are never its admins, it is never listed to anyone else,
  and nothing in it is ever named to anyone else. It is an audience only as its person (unit 3), and its projects
  neither offer nor request services in unit 3.
- **S3.** A run never acts as a space. In a team space's project it acts as that project; in a person space, as the
  person (today's personal-project rule). A space has no storage, credentials or agents of its own.

## 2. The records

```mermaid
erDiagram
    Space ||--o{ SpaceMember : "people (team spaces)"
    Space ||--o{ Project : "groups (spaceId, required)"
    User ||--|| Space : "person space (personOwnerId)"
    Project ||--o{ ProjectMember : "members, as today"
```

hq is one organisation per instance, so a space carries no organisation id.

**Space** (new): `id`, `name`, `key` (unique, used in addresses: `/spaces/finance`; a person space's key is made
from its person's id and never shown, since Your space's address stays `/space`), `description` (optional),
`kind` (`TEAM` or `PERSON`), `personOwnerId` (set only on a person space; unique), `defaultSiteId` (the site a new
project in it starts on; optional), `createdAt`, `updatedAt`.

**SpaceMember** (new): `spaceId`, `userId`, `role` (`ADMIN` or `MEMBER`), `createdAt`. Team spaces only. A person is
at most one row per space.

**Project** gains:

| Field | Meaning |
|---|---|
| `spaceId` | Required. The space the project is in |
| `startsOn`, `finishesOn` | Optional dates. None means ongoing; a finish needs no start |
| `closedAt`, `closedById` | Set by Close, cleared by Reopen |
| `accessLevel` | Gains a third value, `SPACE`: open to the space (S14) |

**ProjectChange** (new): `projectId`, `kind` (`MOVED`, `TAKEN_OVER`, `CLOSED`, `REOPENED`), `byId`, `at`, and for a
move `fromSpaceId` and `toSpaceId`. The project's history and the records S9c, S18 and S22 ask for.

- **S4.** `personalOwnerId` and `personalSpace` stay the trust columns for personal projects. `spaceId` is added
  beside them and never replaces them, so no rule that reads them changes, the site protocol does not change, and the
  upgrade's backfill is plain SQL.
- **S5.** A person space is found by `Space.personOwnerId`; a personal project's space is always its owner's person
  space. The schema can't express this across two tables, so the code that makes and moves projects keeps it, and a
  test proves it. A person space exists for every person with an account, deactivated people included; it is erased
  only with its person.

## 3. Who may do what

| Act | Who |
|---|---|
| Create a team space, name it, give it a key and description, appoint its first admins | An org admin |
| Move a project between team spaces (S20) | An org admin |
| Change a team space's name, description and default site; add and remove its members and admins | Its space admins |
| Create a project in a team space | Its space admins only; the creator becomes the project's first admin |
| Create a personal project | Its person, in their own space, as today |
| Anything inside an existing project: its dates, Close and Reopen, its access level, who is in it | That project's admins, as today |

- **S6. A space role never counts inside a project.** Being a space admin or member gives no standing in any project:
  no read, no act, no admin right. Leaders who want to see a project add themselves to it through its admins, or are
  added. A private project is never named to a space admin who isn't in it.
- **S7.** Members lose the right to create projects. Today any organisation member may create a project; from this
  unit only a team space's admins create its projects. In the upgrade's General space (S26) its admins are the org
  admins, so only they create there until an org admin splits General into team spaces.
- **S8.** A team space always keeps at least one admin. Removing or demoting the last one is refused with the reason;
  if the last admin leaves the organisation, the space shows "No admin" to org admins, and an org admin appoints one.
  Nobody else is told it has no admin: they see none named, and where a page names whom to ask it says "Ask an
  organisation admin." (spaces-screens.md N12a).
- **S9.** Org admins create and arrange spaces but are not, by being org admins, admins or members of any space. An
  org admin who should manage a space is appointed its admin like anyone else.
- **S9a. An org admin's view of a team space** they aren't a member of: Overview, Settings (S8, appointing admins,
  the key), and Projects listing every project in it (S9b). They act on a space through it without becoming its member.

### Org admins are the fail-safe

- **S9b. Org admins see that every project exists**: its name, key, space, admins, member count, whether it is closed, and when it was last
  active. Never its work, its members' names beyond its admins, or anything inside it, until they take it over.
  Personal projects stay invisible to them.
- **S9c. Take over administration.** An org admin may make themselves an admin of any project that is not personal,
  from the project's card or facts, in one confirmed act ("You become an admin of 2027 audit. Its members are told,
  and you can then read and change everything in it."). It is recorded with who and when, every member of the project
  is notified, and the org admin shows in the member list like any admin. Only then do they read or act inside it.
- **S9d. Removing a person is never refused.** When the person is the last admin of a project, Remove lists each such
  project, by name, and the org admin becomes its next admin: a take-over (S9c), recorded, with its members told, in
  the same act as the removal, so no project is left without an admin and the person's access always ends. Remove
  never names a project's other members; once inside, the org admin may make one of them admin as any admin can.
- **S10.** A project's members need not be space members. A person added to one Finance project (a guest from Shop,
  or an admin delegated to run it) works fully inside that project and sees Finance only as S16 says.

## 4. What being in a space gives, and what anyone sees

- **S11. A space member** sees: the space, its description and people, and its projects that are open to the space
  or open to the organisation, which they may join in one step (adr-0099). Being in a space never opens a project's
  work by itself.
- **S12. A space's People list shows space members only**, never a private project's members.
- **S13. Every space list goes through one visible-projects filter**: a project open to the organisation to everyone
  in the organisation, open to the space to that space's members, private only to its members. A private project a
  viewer isn't in is never named or counted, anywhere, to anyone but org admins, who see only that it exists (S9b). Accepted
  at the owner's walk (4 Dec): a conversation's members see its home project's name, and org admins also see how many
  projects run on a site and an agent's usage totals, personal spend included. Any space check sits after the
  `personalOwnerId` check, and a test proves an org admin reads none of a person's projects.
  Unit 3 adds the one exception: a project that works a service is named (its name and key, nothing of its work) on
  that service and its requests to the people the service is offered to.

### Access levels

- **S14.** A project is **private** (members only), **open to the space** (its space's members may see what it is
  and join it in one step), or **open to the organisation** (everyone in the organisation may, as "open" means today).
  Open to the space works exactly like open to the organisation, limited to the space's members. Membership still
  decides who may act and read work (adr-0099 holds). A personal project has no access choice: it is private and never
  joinable. A project that works a service stays private (unit 3 refuses the other two levels for it). A project made
  without anyone choosing a level starts **private**: the agent tool `create_project` (which takes an optional access, `PRIVATE`, `SPACE` or
  `OPEN`), the Workforce Assembly project and a workforce template's projects; the New project dialog preselects Private.
- **S15.** "Open" is tested through one shared check, `isOpenTo(project, viewer)`, with a database-filter form for
  `where` clauses, replacing every literal `accessLevel === 'OPEN'` (about twenty places today: lists, the project
  preview and its join check, joining, setting the level, org-admin people management, agent assignment). A check that needs privacy tests "is private", never "is not
  open". An org admin outside the space sees a project open to the space as they see any project they aren't in: its
  facts only (S9b), with no preview and no way to join; the take-over is their way in.

### Who sees a space

- **S16.** Every team space is **listed for everyone** in the organisation. A space's name is a label, like a
  department's; anything secret goes in a private project, whose name stays hidden. There is no hidden-space option.
  Each viewer gets one of three views, built by one server function for every list that names spaces:

| Viewer | Sees |
|---|---|
| **Member** of the space | Overview, Projects (projects open to the space or organisation, and private ones they're in), People, Settings (admins act there; members read) |
| **In one of its projects, not a member** (a guest, or a delegated admin) | Overview, Projects (only their own projects there, and projects open to the organisation). Never People, projects open only to the space, or anything published to the space |
| **Neither** | Its landing page: name, description, its admins (whom to ask to join), and its projects open to the organisation. Never its People, its other projects, or a count of them |

  Unit 3 adds a space's Services and Requests to each view, by the same function.

## 5. Project dates and Close

- **S17.** A project may have a start date, a finish date, both, or neither (ongoing). Dates are shown on cards and
  in the project's facts; they don't stop or start anything. A finish before the start is refused with the reason.
- **S18. Close**, by the project's admins (or a personal project's owner), caps every standing in the project at
  read-only: one cap in `projectStanding` (personal projects included) and in the admin checks (`requireProjectAdmin`
  and the people-management check), so every existing check honours it. A closed project allows only reading, Reopen
  by its admins, an org admin's move, an org admin's take-over (S9c) and Remove's handover (S9d), so the fail-safe
  works on a closed project too. A run in progress at Close is stopped, as Stop does today. Open tasks stay as they are,
  routines turn off, nothing starts, and the project leaves active lists (shown folded as "Closed"). Everything is
  kept. **Reopen** undoes it; routines stay off until someone turns them on. A person's **Personal** project can't
  be closed.
- **S19.** Close is confirmed in a dialog that lists what happens: read-only for everyone, routines off, nothing
  starts, nothing is deleted. Unit 3 adds a refusal while the project works a service or has an open request. It
  lists runs in progress, which stop.

## 6. Moving a project between spaces

- **S20.** Moving a project to another team space is an org admin's act, from the project's Settings (shown only to
  org admins) or the space's Projects list. Moving needs no take-over: it changes nothing inside the project. The
  preview, notice and record name the project only to org admins and to people who can see it.
- **S21.** A preview lists what changes: who can now see and join the project if it is open to the space (the new
  space's members gain, the old space's lose), and that its members, work, agents and access level are unchanged.
- **S22.** The project's admins are told (a notification), and each move is recorded with who, when, from and to.
- **S23.** Moving never changes a project's members, key, address, or anything published. Unit 3 adds a refusal while
  the project works a service or is a side of an open request, and lists audiences gained and lost.
- **S24.** Personal projects never move, and no project moves into a person space.

## 7. The word "Space"

- **S25.** "Space" names the grouping. **Your space** is the person's own space; its default project, today's
  personal space project ("My tasks"), is renamed **Personal**. **Your tasks** stays the list of tasks assigned to you
  across projects. A team space's ongoing project is named for what it does, never the space's own name: "Shop
  product" or "Finance operations", not "Shop" inside Shop. The New project dialog suggests this.

## 8. The upgrade

- **S26.** The one hq migration keeps every row (add, backfill, then tighten):
  1. Add `Space`, `SpaceMember`, the new `Project` columns (nullable) and the `SPACE` access value.
  2. Create one person space per person, and move each personal project (`personalOwnerId` set) into its owner's.
     Rename each person's default project (`personalSpace`) from "My tasks" to **Personal**, and the constant with it.
  3. Create one team space per organisation, **General** (key `general`), and move every other project into it. Seed
     the org admins as General's space admins and every other member of the organisation as its space members, so
     "open to the space" in General reaches what "open to the organisation" reaches today; this adds **no** project
     member rows and gives nobody anything inside any project (S6). While General exists, a person who joins the
     organisation later becomes a General member too; a later org admin isn't made its admin (S9).
  4. Make `Project.spaceId` required.
- **S26a. Every way a project is made** lands in a space:

| Path | Space |
|---|---|
| The New project dialog | The chosen team space (its admins only) |
| A personal project, and the Personal project made with an account or by the boot repair that makes missing ones | The person's space, made in the same step if missing |
| A system project (made by an agent's action, such as assembling a workforce) | General |
| A workforce template's projects | The team space the person chose when applying it (its admins only); General when none is named |
| A fresh install's setup | hq creates General with the first admin as its admin, before any project |
| Demo and test seeds | General, or the seeded person's space |

- **S27.** After the upgrade nothing anyone can see or do in a project has changed. The visible differences: Spaces
  replaces Your space on the rail, members can no longer create projects outside a space they administer, and every
  project's breadcrumb starts with General or Your space, and "My tasks" reads Personal.
- **S28.** The new access value is a change to what clients receive: the client protocol's minor version moves, and
  a client that doesn't know `SPACE` treats it as private (versioning.md).

## Security rules and their tests

| # | Rule | Tested by |
|---|---|---|
| SR1 | A space role grants nothing in a project (S6) | Space admin and member of Finance, not in 2027 audit: every project read and act on the audit refused; audit absent from every list and count |
| SR2 | Private projects are never named or counted to non-members other than org admins (S13, S20) | Every space list, card, count and search (landing page, All spaces cards, Find a project, a move's preview and notice), as a space admin, a member, a guest and a neither: absent. As an org admin: name, key, space, admins, member count and last activity only; every read of its work refused |
| SR3 | Open to the space reaches only the space's members (S14, S15) | A project open to Finance: visible and joinable to a Finance member; invisible to a Shop member outside Finance, whose preview link and join attempt answer "Not found"; an org admin outside Finance sees its facts only, and their preview and join are refused; the access update accepts `SPACE`; a repository check finds no `'OPEN'` access literal left, in a comparison or a query |
| SR4 | A person space is its person's alone (S2) | An org admin lists, opens and searches: no person space, project or count of another person appears |
| SR5 | The guest view never shows People, space-only projects or space audiences (S16) | Dana, in one Finance project: Finance shows only her project and those open to the organisation |
| SR6 | Close caps standing (S18) | A closed project: a task write, a run start, a member change and a rename refused, admins included; routines off; a running run stopped; Reopen succeeds and restores; SR13 and SR14 pass on a closed project |
| SR7 | Only org admins move projects; only space admins create them (S7, S20) | A member's and a space admin's move refused; a member's create refused; an org admin moves a private project they aren't in, and still reads none of its work |
| SR13 | Take-over is visible and is the only way in (S9b, S9c) | Before take-over every read and act refused for the org admin; after it they are an admin, the act is recorded, each member is notified, the member list shows them. A personal project offers no take-over |
| SR14 | Removing a person always ends their access (S9d) | Remove the last admin of a private project with other members, and of one with none: Remove names neither project's members, the org admin becomes each one's admin by a recorded take-over, and the person's sessions, connections and runs end |
| SR8 | The upgrade keeps every row (S26) | Before and after: counts of projects, members and tasks equal; every non-personal project in General, every personal one in its owner's space; access levels unchanged; no project member row added |
| SR9 | Every creation path lands in a space (S26a) | Each path in S26a, including a fresh install, makes a project with its space |
| SR10 | A space keeps an admin; People shows space members (S8, S12) | Removing the last admin refused; a private project's member outside the space is absent from People |
| SR11 | Older clients treat `SPACE` as private (S28) | A client on the previous protocol minor shows the project as private |
| SR12 | The neither view (S16) | Ari, in nothing in Finance: the landing page shows name, description, admins and organisation-open projects only, and no count |

## Decisions this rests on

| # | Status | Decision |
|---|---|---|
| D1.1 | Decided | A space groups projects; the project stays the trust boundary. Spaces land first, as their own unit and migration |
| D1.2 | Recommended | A run never acts as a space |
| D1.3 | Recommended | Two kinds: team spaces (org admins make them) and person spaces (one per person) |
| D1.4 | Recommended | Optional start and finish dates; Close (read-only after, kept) |
| D1.6 | Recommended | Existing organisation projects move into "General"; personal projects into their owner's space |
| D1.7 | Recommended | Products and programmes stay as they are, across spaces |
| D1.8 | Decided | A space role never counts inside a project; space admins manage the space's projects and people; at least one admin |
| D1.9 | Recommended | Close caps every standing at read-only; Personal can't be closed |
| D1.10 | Recommended | Moving a project is an org admin's act, previewed, notified and recorded |
| D1.11 | Decided | Space lists name only projects the viewer can see; person spaces have one person |
| D1.12 | Recommended | `personalOwnerId` and `personalSpace` stay the trust columns; `spaceId` is added beside them |
| D1.14 | Recommended | A space's ongoing project is named for what it does |
| D1.15 | Decided | Only a space's admins create its projects; members lose that |
| D1.16 | Decided | What being in a space gives; project members need not be space members |
| D1.17 | Decided | A third access level, open to the space, tested through one shared check |
| D1.18 | Decided | "Your space" is the person's space; its default project is Personal |
| D1.20 | Decided | Org admins see that every project exists, take one over visibly, and Remove always hands a last-admin project to a next admin |
| D2.12 | Decided | Every space is listed for everyone; a space you aren't in opens to a landing page |
| D2.18 | Decided | Spaces you reach through a project show only what that project gives you |
