# Spaces

A **space** groups projects: a department's, a product line's, or one person's. Fernhill has the spaces Shop, Finance
and Leadership; Finance holds *Finance operations*, *2027 audit* and *Launch costing*. A space **owns nothing** a
project owns: no storage, credentials, agents or work of its own. The project stays the trust boundary, exactly as
before, and **a run never acts as a space**: in a team space's project it acts as that project, in a person's space
as the person ([ADR-0229](../../adr/adr-0229-a-space-groups-projects-and-owns-nothing.md)).

```mermaid
flowchart TB
    O["1 · The organisation<br>org admins make team spaces<br>and move projects"]
    subgraph T["2 · Team space: Finance"]
        P1["3 · Finance operations<br>private"]
        P2["3 · 2027 audit<br>private, Feb to May"]
        P3["3 · Launch costing<br>open to the space"]
    end
    subgraph Y["4 · Person space: Dana's, shown to her as Your space"]
        P4["3 · Personal"]
        P5["3 · Conference talk"]
    end
    O --> T
    O -. "one per person, made with the account" .-> Y
```

**Key.** 1: the organisation. 2: a team space; its admins (Sam and Priya) manage its people and create its projects.
3: projects, each the trust boundary; who reads its work or acts in it is decided by the people added to it. 4: a person
space, which only its person ever sees.

## Two kinds

| | Team space | Person space |
|---|---|---|
| Made by | An org admin, with **New space** on All spaces, naming its first admins | hq, with the account, and by the boot repair for any person without one |
| People | Space admins and space members | Exactly one: its person. Org admins are never its admins, and it is listed to nobody else |
| Holds | The projects its admins create, and projects an org admin moves into it | **Personal**, the person's default project (it was called *My tasks*), and their other [personal projects](personal-projects.md) |
| Address | `/spaces/<key>`, with `/projects`, `/people` and `/settings` | Your space, at `/space`; its key is never shown |

Every project is in exactly one space (`Project.spaceId`). A personal project is always in its owner's person space
and never moves; `personalOwnerId` and `personalSpace` still decide everything about a personal project's trust, and
`spaceId` sits beside them and decides no access.

**General** is the team space every organisation has. The upgrade to spaces put every project that is not personal in
General, made the org admins its admins and everyone else its members, and added no project member, so "open to the
space" in General reached what "open" reached before. On a fresh install hq makes General when the first admin's
account is made, with them as its admin. While General exists, each person invited later joins it as a member; an
admin invited later is not made its admin. A project made with nobody choosing a space, such as the project a
workforce assembly makes, goes in General. Its key, `general`, never changes.

**Your space** today opens on the Personal project's place at `/space`, with the space's projects at
`/space/projects`; `/projects/<Personal's key>` opens `/space`.

## Who may do what

| Act | Who |
|---|---|
| Make a team space, give it a key, appoint its first admins | An org admin |
| Change a team space's key | An org admin; General's never changes |
| Change its name, description and the site new projects in it start on | Its space admins |
| Add and remove its people, make one an admin or a member | Its space admins. A team space always keeps an active admin: removing or demoting the last one is refused, with the reason |
| Appoint an admin to a space that has none left | An org admin |
| Create a project in it | Its space admins only; the creator becomes the project's first admin |
| Create a personal project | Its person, in their own space |
| Anything inside an existing project: its dates, Close and Reopen, who can see its tasks, its people | That project's admins |
| Move a project to another team space | An org admin |

**A space role gives no project's work.** Being a space admin or member gives no read, act or admin right in any
project, beyond seeing the tasks of those open to the space. Sam, Finance's admin, reads *2027 audit* only if its admins add him. A project's members need not be the
space's members either: Dana from Shop, added to *Launch costing*, works fully inside it.

**Org admins arrange spaces but are not in them by their role.** An org admin who should manage Finance is appointed
its admin like anyone else; until then they cannot create its projects or change its name.

## Who can see a project's tasks

A project's level (`Project.accessLevel`: `PRIVATE`, `SPACE`, `OPEN`) decides who sees its **tasks** without being added to it.
Two of the three make those people its Viewers: they see its tasks, milestones, boards and roadmap, and may comment. Its
**work**, meaning its conversations, files, agents and runs, is only for the Members and Admins someone added; no level gives it
and nobody joins by themselves
([ADR-0232](../../adr/adr-0232-an-open-project-shows-its-tasks-and-nobody-joins-by-themselves.md),
[the four roles](./project.md#the-four-roles)).

| Level | On the screens | Who sees its tasks without being added |
|---|---|---|
| Private | **Only its people** | Nobody |
| Open to the space | **Everyone in** *the space* | The members of the project's own space. Someone only in another of the space's projects is not reached |
| Open to the organisation | **Everyone in the organisation** | Everyone in the organisation |

A personal project is never open, whatever level is stored. **One check decides "open"**: `isOpenTo` for one project
and `openToFilter` for a list (`hq/src/projects/openTo.ts`), which every list, every read of a project's tasks, invitations,
leaving and the org admin's people management use. A repository test fails if anything else compares an access level
with `OPEN`, and a check that needs privacy asks "is private", never "is not open".

## What each viewer sees of a space

**Every team space is listed to everyone** on All spaces (`/spaces`). A space's name is a label; anything secret goes
in a private project, whose name stays hidden. What each viewer sees inside is built by one function for every list
that names spaces (`spaceViews`, `hq/src/spaces/spaceView.ts`), and its projects are always the ones the viewer may
see listed.

| Viewer | Sections | Projects shown |
|---|---|---|
| A member of the space | Overview, Projects, People, Settings (admins change it; members read it) | Those open to the space or the organisation, and the private ones they are in |
| In one of its projects, not a member | Overview, Projects | Their own projects there, and those open to the organisation |
| Neither: its landing page | Overview only: its name, description and admins (whom to ask to join) | Those open to the organisation. No count of the others |
| An org admin who is not a member | Overview, Projects, Settings (read, with the key; Appoint when it has no admin) | As their standing gives, and the **facts** of every other project in it |
| Its person, for their own space | Overview, Projects, Settings | All their personal projects |

**People** lists the space's members only, never a project's members, and only to the space's members. A private
project the viewer is not in is never named or counted to them, except that a conversation's members see its home
project's name; an org admin sees its facts (below), and what else
they are shown, place by place, is in [ADR-0062](../../adr/adr-0062-people-are-members-agents-are-assigned.md).

**A space with no admin** is shown, on its card, Overview and Settings, only to org admins: they read *No admin.*
and appoint one there. On those pages and an empty Projects, anyone else sees no admin named, and where the page
would say whom to ask, it says *Ask an organisation admin.* (`useNoAdmin`, `hq/src/spaces/components/useNoAdmin.ts`;
the words in `spaceWords.ts`). A refused create in that space says the same (`projectCreateGate.ts`).

## Org admins are the fail-safe

A space role gives no project's work, so somebody must be able to reach a project whose admins are gone.

- **Facts.** Org admins see that every project exists, except a person's own: its name, key, space, admins, member
  count, when it was last active and whether it is closed. Never its work, description, agents or other members
  (`orgAdminProjectFacts`, `hq/src/projects/orgAdminFacts.ts`). They show on Projects as *Other projects in the
  organisation*, on a space's Projects as *Projects you are not in*, and on the project's own address.
- **Take over administration.** From a project's facts, in one confirmed act, an org admin becomes its admin
  (`takeOverProject`, `hq/src/projects/takeOver.ts`). It is recorded as a project change, every member is told, and
  they show in the member list like any admin. It is the only way an org admin reaches inside a project they are
  not in: Adding themselves to any project, or raising their own role in one, is refused. It works on a closed project. Only a person takes
  a project over; no agent tool or run can.
- **Remove is never refused because of the projects a person runs.** When Robin removes someone who is the last
  admin of a project, Robin takes it over in the same act, recorded and its members told. Remove lists those
  projects by name and never their members; once inside, Robin may make one of them admin
  (`hq/src/settings/removalHandover.ts`; [invitations and leaving](../auth/invite-auth.md)).

## Moving a project between spaces

An org admin moves a project to another team space from its **Settings › Space**, or with **Move…** on its card on a
space's Projects (`MoveProjectDialog`; `hq/src/spaces/components/SpaceProjectMove.tsx`). Moving
needs no take-over and gives none: the org admin still reads nothing inside a project they are not in. A preview
says what changes first (`getProjectMovePreview`, `hq/src/projects/moveProjectPreview.ts`): for a project open to the
space, how many people start and stop seeing its tasks, named only to an org admin who is a member of that space, and for any other project that nobody starts or stops
seeing it; and that its members, work, agents, key, address, level and anything published stay as they are. The move is recorded
with who, when, from and to, and the project's admins are told (`moveProject`, `hq/src/projects/moveProject.ts`). A
closed project moves and stays closed. A personal project never moves, and nothing moves into a person space.

## Finding a space

A space's name ▾ is the switcher: **Pinned**, Your space then the team spaces the person pinned, and **Recent**, the
last three they opened in that browser that are not pinned; a search reaches every space they can see, and **All
spaces** every team space. A pin to a space is the person's own, kept in hq with their other pins (kind `SPACE`); it
grants nothing, and any team space they can see may be pinned, whatever their standing in it.

## Where in the code

| What | Where |
|---|---|
| The records | `hq/schema.prisma`: `Space`, `SpaceMember`, `ProjectChange`; `Project.spaceId`, `startsOn`, `finishesOn`, `closedAt`, `closedById` |
| General and person spaces | `hq/src/spaces/defaultSpaces.ts` |
| A space's people and its acts | `hq/src/spaces/spaceMembership.ts`, `spacePeople.ts`, `spaceActions.ts` |
| Who creates a project in a space | `hq/src/spaces/projectCreateGate.ts` |
| Every view of a space, and its queries | `hq/src/spaces/spaceView.ts`, `spaceViewQueries.ts` |
| "Open" | `hq/src/projects/openTo.ts` |
| Facts, take-over, Remove's hand-over | `hq/src/projects/orgAdminFacts.ts`, `takeOver.ts`; `hq/src/settings/removalHandover.ts` |
| Moving | `hq/src/projects/moveProject.ts`, `moveProjectPreview.ts` |
| The space pages | `hq/src/spaces/pages/`, `hq/src/spaces/components/` |
| The rail's Spaces, the Spaces panel in the slot, a space's menu and switcher | `hq/src/shared/components/sidebar/spaceNav.ts`, `spaceChoices.ts`, `SpaceSwitcher.tsx` |
| Pinning a space | `hq/src/pins/pinnedItems.ts` |
| Core's shapes | `core/src/client/spaces.ts` |

## Decisions behind this

[ADR-0229](../../adr/adr-0229-a-space-groups-projects-and-owns-nothing.md) (a space groups projects and owns nothing),
[ADR-0062](../../adr/adr-0062-people-are-members-agents-are-assigned.md) (people are members; the take-over),
[ADR-0232](../../adr/adr-0232-an-open-project-shows-its-tasks-and-nobody-joins-by-themselves.md) (an open project shows its tasks; nobody joins),
[ADR-0100](../../adr/adr-0100-leaving-deactivates-erasing-is-separate.md) (leaving; Remove is never refused).
