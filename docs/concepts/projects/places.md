# Places

A **place** is where a conversation belongs, and where a person works with agents: a **project**, or the
person's **own space**, **Your space**, whose conversations are listed in **Chat**. A person works in a place's
sections, listed in the panel beside the rail, and talks to an agent in the conversations panel on the right.

```mermaid
flowchart LR
    P["A person"] -->|"talks in"| PRJ["A project"]
    P -->|"talks in"| CHAT["Your space: their own"]
    PRJ --> PC["Conversations with the project's agents, in its storage"]
    PRJ --> PT["Its sections: overview, conversations, roadmap, tasks, boards, sprints, workroom, runs, routines, automation, files, knowledge, workspaces, members, settings"]
    CHAT --> CC["Conversations with any agent, in the person's own storage"]
    CHAT --> CT["Its sections: overview, conversations, roadmap, tasks, boards, runs, routines, automation, files, knowledge, workspaces, agents"]
```

## A conversation belongs to one place

Every conversation belongs to one place, fixed when it starts
([ADR-0096](../../adr/adr-0096-a-conversation-belongs-to-a-place.md)):

| | A project | Your space, the person's own |
|---|---|---|
| Started from | The dock's new conversation, with the project chosen | The dock's new conversation with your space chosen, Home, or an agent's page |
| Works in | The project's storage, with the project's authority | The person's own storage |
| Agents | The project's agents, those assigned to it | Any agent in the organisation |
| Who sees it | Its members: the person who started it and whoever they add ([ADR-0209](../../adr/adr-0209-a-conversation-has-its-own-members-and-admins-never-without-an-admin.md)) | Its members, the person alone to begin with |

A place is the conversation's **home**: it decides where agents work when a request names no place, and who pays for talk,
never who may join ([ADR-0208](../../adr/adr-0208-every-conversation-has-a-home-which-never-decides-who-may-join.md)). A
conversation's admin can change its home; nothing already written moves. A conversation does not keep a list of other places:
it reaches one when a person asks for work there ([below](#the-places-a-conversation-reaches)), and the conversation stays
where it was started ([conversations](../conversations/conversations.md#where-a-conversation-lives)).
A task has a third home, its own page, where its thread is shared with the project; a task's session is the agent's
working record and is shared too ([sessions](../agents/sessions.md#a-tasks-session-is-shared)).

## The places a conversation reaches

A place is a project, Your space included. A conversation has no list of places to add to: the act that brings a place in is
a person **asking for work there**. That work starts in the place for that person, if they are a Member or an Admin of it, the agent is
assigned there and the tool is allowed there, and it is shown only to people who can access the place. A request that names
no place runs in the conversation's home when the person can access it, and otherwise in their own space.

| For a person's request in a place they can access | In a place they cannot |
|---|---|
| Work starts there for them, with that place's authority alone; its results are read by whoever can access the place | Refused, in words ("you're not a member of Finance") |

What the lead itself searches and reads is limited to the places every reader of the part it answers in can access; the
organisation's knowledge and the platform guide are always in reach. The lead is told, every turn, the place work runs in
when none is named and the places the conversation has already used that the person can open, by the names the person sees:
**Your space**, a project's name, or a personal project's own name. A worker, or a task's run, reaches the one place it works
in. How this is built is in [the conversation layer](../../architecture/conversation-layer.md#a-conversations-places).

## The person's own place

A person's own place is **Your space** and every [personal project](personal-projects.md) they make. Only they see
them, agents work in them as the person, and the person's own Claude subscription serves Claude models there and
nowhere else. Your space is the person's default personal project; any other personal project is a place of its own,
like any project, and a conversation reaches it when it is the conversation's home or the person asks for work there.

**Your space** is the person's default personal project, which every person has, together with their own storage,
shown through the same screens as a project. It is the first space in the Spaces panel (the rail's Spaces opens it first), and the same
sections as a project; Chat is the list of its conversations alone. Its conversations are those in no project, in the
person's own storage or in their space. Its facts say that only the person sees it, that any agent can be talked to,
which personal projects they have, which site holds their storage (once it is placed on one), and where their files
are. It has no Members or Settings; its **Agents** section (any agent in the organisation) is open from its
row and from the link in its facts. A link to the space, or to a conversation in the person's own storage, leads to
Your space or Chat.

**A personal project** the person made is a place of its own at `/projects/KEY`, marked *Only you* in the Projects page
under *Your personal projects*, in the project switcher and in the dock's list of places. It has the sections of Your
space and a Settings, and its own storage, so its Files, Knowledge and Workspaces are its own and not the
person's. Its knowledge is at its own level, named after the project, and only Your space is `personal:`. Its conversations are listed in it, and only with the person's own choices (the person's list, not the
project's).

## A place's sections are its panel in the slot

The shell owns one panel slot beside the rail and shows in it the panel of the place the person chose, not the page's
address. A place's panel has its header (the place's picture and name with a switcher, its pin, and keep-open, a panel icon
that is not a pin), then one entry per section with its count, the one shown marked, under small group labels, and the
chosen section fills the canvas at full width. The panel floats over the page when the pointer rests on its rail place
and stays beside the rail once kept open (from 1280 px, while the page keeps 600 px); kept open or floating is one choice
for the browser, with no schema. There is no row of tabs and no header in the canvas. The rail is always icons; there is
no icon-width menu and no show/hide toggle. The breadcrumb's parts open lists too, and it truncates from the middle. The same model serves a project, your space and an agent's page:

| Place | Sections, in this order |
|---|---|
| A project | Overview, Conversations, Roadmap, Tasks, Boards, Sprints, Workroom, Runs, Routines, Automation, Workflows, Skills, Files, Knowledge, Workspaces, Members, GitHub, Vault, Settings |
| Your space, and a personal project | Overview, Conversations, Roadmap, Tasks, Boards, Runs, Routines, Automation, Workflows, Skills, Files, Knowledge, Workspaces, Agents, Vault, Settings |
| An agent's page | Overview, Conversations, Now, Projects, Runs, Usage, Your instructions, Memory, Your settings |

The section is the address's `?tool=` (none opens Overview), so a link, a reload and Back return to it. Below 1024 px the rail gives way to one drawer, where a place's panel is its second layer. There is no reordering. A project's former page addresses (`/projects/KEY/tasks`,
`/files`, `/routines`) open the project on the matching section.

A Viewer, a Planner and anyone a project is only open to have its **tasks' side** alone: Overview, Roadmap, Tasks, Boards
and Sprints ([the four roles](project.md#the-four-roles)). Any other section's address opens Overview for them.

**Overview** says how a project is going: four counts, then Questions, Issues, Now, Next and its milestones
([planning](../tasks/planning.md#a-projects-overview)), with its Lead, People and Agents, and what each agent is doing, at the right. Your space and a personal
project have no Lead or People; Your space lists the person's personal projects. Where a project runs and who can see its tasks
are in its Settings. **Conversations** is the list of the place's conversations; choosing one opens
it in the dock.

## The docked conversation

The right panel has three views, each a button on the right rail: **Chat**, the one conversation that is open (it stays
open until the person changes it, and navigating never does); **Conversations**, a list of every conversation the person
is in, newest first, or one place's, by where it lives; and **New**, the draft of a new conversation. The panel opens
only when the person asks, from the rail or with ⌘J, and the browser remembers whether it was shown, which view and which
conversation was last open. The shell around the pages is drawn once, in the app's root, so the open conversation and its
streaming reply stay mounted while the page changes, and each view keeps its place while another shows. While Chat
shows, the address carries the open conversation as `?c=<id>` on the page; a conversation's own addresses
(`/chat/t/<id>`, `/projects/KEY/t/<id>`) still work and are replaced at once by that form. ⤢ makes the shown view the
content area (`?full=chat` or `?full=list`), and Back or ⤡ puts it beside the page again; on a phone the panel is the
whole screen and folds away. `/chat` is no page of its own: it opens the list. The list's place selector changes only
the list; ⋯ holds the agents to show, the archive, Select (mark read, archive, unarchive) and *Mark all as read*. A place's
own Conversations section shows the same list for that place. A new conversation is a draft in the New view: *With*, the
agent and any people, *Where*, the place it lives, the place the person is on already chosen, and Discard to put back what
was open. A place chosen there is where the conversation lives; the place the person is on stands for everything inside
it. Why a conversation still belongs to one place is above; where it is shown does not change that. The [file
viewer](../file-sharing/opening-files.md#the-file-viewer) is a layer over the whole window, and the panel waits beneath it.

## What the sections hold

Some facts about what a place holds, in a project:

- **Lead.** A project may name a lead, set by a project admin from its members. The lead is shown in the facts
  and has no rights of their own.
- **Default agent.** The first agent added to a project with no default becomes its default; the message box
  starts with it. Removing the default agent asks which agent here becomes the default, or none.
- **Agents.** Each agent the place uses, with what it is doing there (needs you, running or idle, with the
  task), its tasks there by state, its model and whether the project narrows it; opened, its Now and Coming up,
  **In this project** (shown to every Member, changed by the project's admins) and its instructions there —
  the organisation's, then the place's `AGENTS.md` and its own file under `.agents/agents/`, read from the
  place's Files. A project's instructions are the project's; a person's are read only from their own Files,
  never into a project.
- **Members.** A section, with a count and up to four pictures of its people and
  agents (`getProjectPanelRows`); People and Agents are one view. It shows the project's **teams** as
  cards (their role there, ⋯ Remove team), then its **people**, then its **agents**, with All · People · Agents,
  a search, and ＋ Add for a person, an agent or a team. Each person has a name, picture and role there; what
  waits on them — a task waits on the person its run is for — or what they are doing, or when they were last
  there, from their conversations and comments there; and their tasks there by state (`getProjectPeople`,
  `hq/src/projects/projectPeopleQueries.ts`). Each agent shows as the Agents section above describes it.
  The last row stands for everyone who sees the project's tasks without having been added, where there are any. Someone there through a team carries the team's name and is changed through the team
  ([teams](teams.md)); a person or an agent opens inside the view. `?tool=people` and `?tool=agents` still open
  the Members section. The view is `hq/src/projects/place/members/`.
- **Stop all** withdraws the place's queued tasks and stops its running task runs and the caller's own
  conversations there. Another person's conversation is theirs to stop. In a project only a project admin may
  use it; in Chat, the person.

## Where in the code

| Concern | Path |
|---|---|
| The place screens, built once for both kinds | `hq/src/places/` |
| A project as a place | `hq/src/projects/place/`, `hq/src/projects/pages/ProjectConversationsPage.tsx` |
| Chat as a place | `hq/src/chat/` |
| Personal projects: making, deleting, where a run works | `hq/src/projects/personalProject.ts`, `personalProjectActions.ts`, `projectService.ts` ([personal projects](personal-projects.md)) |
| A conversation's place and a place's conversations | `hq/src/conversations/` ([conversations](../conversations/conversations.md)) |
| Where a conversation's work is admitted, and the places it has used | `hq/src/conversations/work/boundaries.ts`, `places.ts`, `placesUsed.ts` |
| Lead, first agent as default, Stop all | `hq/src/projects/projectLead.ts`, `agentAssignment.ts`, `placeRunStop.ts` |
| A project's Members view | `hq/src/projects/place/members/`, `hq/src/projects/place/teamRows.tsx` |
| An agent's instructions in a place | `hq/src/agents/projectAgentQueries.ts`, `hq/src/storage/placeInstructions.ts` |
| The shell drawn once, and the pages' `AppShell` that publishes to it | `hq/src/shared/layouts/` (`RootShell`, `ShellFrame`, `AppShell`) |
| The right panel and rail (Chat, Conversations, New), `?c=` and `?full=`, the draft and its list of places (personal projects marked *Only you*) | `hq/src/dock/` (`Dock.tsx`, `RightRail.tsx`, `DockConversationList.tsx`, `useOpenConversation.ts`, `placeList.ts`) |
| A place's sections, and the place handed to the shell | `hq/src/places/` (`placeSections.ts`, `placeNav.ts`, `components/PlaceScreen.tsx`) |
| The rail, the panel slot and each place's panel, the breadcrumb's lists | `hq/src/shared/components/slot/`, `hq/src/shared/components/sidebar/`, `hq/src/shared/layouts/` (`CrumbLists.tsx`) |

## Decisions behind this

[ADR-0096](../../adr/adr-0096-a-conversation-belongs-to-a-place.md) (a conversation belongs to a place),
[ADR-0207](../../adr/adr-0207-a-conversation-reaches-the-places-its-askers-can-access-contained-by-a-conversations-channel.md) (a
conversation reaches the places its askers can access, contained by a channel),
[ADR-0039](../../adr/adr-0039-files-and-workspaces.md) (a run's primary location),
[ADR-0041](../../adr/adr-0041-chat-session-privacy.md) and
[ADR-0077](../../adr/adr-0077-within-a-boundary-a-running-chat-is-visible-its-content-is-not.md) (a
conversation's content is its person's).
