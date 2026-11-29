# Storage and Workspaces

Where files live in Agenthix, who can see them, and what an agent sees when it works.

```mermaid
flowchart TD
    subgraph P ["A project's storage"]
        subgraph PC ["container/: what agents can write"]
            PF["files/"]
            PW["workspaces/"]
            PT["tasks/"]
            PM["members/"]
        end
        PK["knowledge/ (protected)"]
        PG["code/ (protected)"]
    end
    subgraph U ["A person's own storage"]
        subgraph UC ["container/"]
            UF["files/"]
            UW["workspaces/"]
            UT["tasks/"]
        end
        UK["knowledge/ (protected)"]
    end
    Members["Project members"] -->|"can read and use"| P
    Person["The person"] -->|"alone can use"| U
    Run["An agent's run"] -->|"mounts one storage's container/, never two"| PC
    Run -.->|"or this one"| UC
```

**Storage belongs to a project or to a person, and to nothing else.** Agents, products, programmes and
teams own no storage ([ADR-0061](../../adr/adr-0061-a-product-and-a-programme-group-work-and-own-nothing.md)).
An agent has no folder of its own: it works in whichever project's or person's storage the run is in.
The word used throughout the architecture documents for one owner's storage is a **storage boundary**.
The files themselves sit on an Execution Site, not in hq; see
[Storage and Placement](../../architecture/storage-and-placement.md) for where and how hq reaches them.

---

## What is in a storage

A storage is one folder with two halves
([adr-0199](../../adr/adr-0199-a-run-mounts-its-owners-container-folder-never-the-owners-folder.md)). Its
`container/` holds everything below, and is what an agent's run is given; beside it, `knowledge/` and `code/` (each
repository workspace's `main`) are protected: no run is given them, and only the platform writes them.

| Folder in `container/` | What it is for | In |
|---|---|---|
| `files/` | The owner's own documents. A run that names no workspace works here. `AGENTS.md` at its top is the place's instructions for every agent, put into every run's prompt; a new project starts with it and a `ROADMAP.md`. | project, person |
| `files/.agents/` | The place's own adjustments for its agents: `skills/<slug>/` for every agent working here, and `agents/<agent id>/` for one agent's own `instructions.md` and `skills/`. Agents may change them when asked. | project, person |
| `workspaces/` | One named folder per workspace, below. | project, person |
| `tasks/` | One working folder per task. A task run works here; a person's own storage holds the tasks of their personal project. | project, person |
| `members/` | One area per member, holding their `agenda.md` and drafts. Everyone with access to the project can read it. | project only |
| `clones/` | A branch's working copy of a repository workspace, where the branch's runs work. | project, person |

**Knowledge is beside `container/`, never in it.** A place's [knowledge](../knowledge/knowledge.md), its pages in
sections, is kept in its storage's `knowledge/`, so no run is given it and the only way to change a page is the gate.
The organisation's knowledge, which has no storage of its own, is kept on its default site apart from every storage.

A person's own storage has no `members/`: an agenda in personal storage sits in `files/`. The layout on disk and the code that derives it are in
`site/src/server/storage/paths.ts`; paths are always built from immutable ids, so renaming a project or
workspace never moves a file.

## Workspaces

A **workspace** is a named folder inside a storage, with a row for it in the site's database
(`Workspace` in `site/schema.prisma`). It is not necessarily a git repository: it is a place to keep one
body of work apart from another. A git repository can be attached to it
([Git access](../git/git-access.md)).

- **Create**: any person who may work in the storage can create one (a project Viewer reads and changes nothing) (`createWorkspaceAction`,
  `hq/src/storage/actions.ts`). A person's own workspace is always owned by them.
- **Delete**: removes its row and its placement; the folder and files stay on disk
  (`hq/src/storage/workspaceService.ts`).
- **Tool limit**: a workspace may carry an `allowedTools` list, a guardrail on which tools a run working
  in it may use. `null` means no limit and an empty list means no tools. The list can only narrow what the
  agent already has: a tool not on it is set to never for that run (`hq/src/server/identity/capabilityService.ts`).
  Setting it needs someone who works where the workspace is — a Member or Admin of its project, or the
  person whose own it is (`setWorkspaceAllowedToolsAction`) — and every name is
  checked against the known tools so a typo cannot silently lock everything out
  (`hq/src/storage/allowedToolsService.ts`).

The pages for this are the project's Files and Workspaces pages (`/projects/:key/files`,
`/projects/:key/workspaces`) and the person's own (`/files/:ownerType/:ownerId`, `/workspaces`).

## What hq reads

hq lists and reads a storage's `files/` and workspaces (each entry with its size and when it last changed), always by
asking the site that holds it, under the same access rule below (`hq/src/storage/queries.ts`). A place's knowledge is read and changed
through its own tools and screens ([knowledge](../knowledge/knowledge.md)), not as a folder of files.

## Who can see what

| Storage | Who may use it |
|---|---|
| A person's own | That person, and nobody else. Not an administrator either. |
| A project's, open or private | Only the people on its member list. Anyone in the organisation may join an open project, and then uses its storage ([ADR-0099](../../adr/adr-0099-an-open-project-is-open-to-join.md)). A member with the Viewer role reads its files and changes nothing ([ADR-0102](../../adr/adr-0102-viewer-is-a-project-role.md)). |

A personal project has no storage of its own: its work happens in its person's own storage.

One rule decides every file listing, file read and run placement: `assertLocationAccess`, which takes whether the person reads or works
(`hq/src/storage/locationAccess.ts`). Inside a project there are no finer walls.
**Access to a storage is access to all of it**
([ADR-0079](../../adr/adr-0079-access-to-a-boundary-is-access-to-all-of-it.md)): a workspace cannot be
hidden from an agent that works in the same project, and a member's `members/` area is readable by the
project. To keep something from other members or from agents, put it in your own storage, or in a project
they are not part of.

## What an agent sees

A run's container mounts one storage's `container/`, at `/projects/<project id>` or `/users/<person id>`, with
every folder above inside it; never `knowledge/` or `code/`, except each repository workspace's `main`, read-only over
its workspace. A workspace created while it runs appears at once. The working folder is
`tasks/<id>` for a task, `workspaces/<id>` for a run in a workspace, and `files/` otherwise. The mount is
writable only if the run's permissions include a tool that writes
(`site/src/agents/runtime/locationResolver.ts`, `containerPrep.ts`).

The agent's prompt names the folders it can see, and carries the place's `AGENTS.md`. It reaches knowledge only through the knowledge tools, which hold only the levels
the run may see (`site/src/agents/promptSectionText.ts`). A run never reaches a second person's or project's storage, and
never reaches the harness's own session files, which sit beside storage in a harness home, not inside it
([Memory](../memory/memory.md)).

## Not in storage

An agent's definition, what agents remember about a person, and files people upload to a task live in hq,
not on a site ([Memory](../memory/memory.md)). How agents' files are served back to people is
[File sharing](../file-sharing/file-sharing.md).

## Where in the code

| What | Where |
|---|---|
| Disk layout, derived from ids | `site/src/server/storage/paths.ts` |
| The location a run works in, and its mount | `site/src/agents/runtime/locationResolver.ts` |
| Workspace and attachment rows | `site/schema.prisma` (`Workspace`, `RepoAttachment`) |
| Create, delete, set tool limit | `hq/src/storage/actions.ts`, `workspaceService.ts`, `allowedToolsService.ts` |
| The access rule | `hq/src/storage/locationAccess.ts` |
| A new project's starter documents | `hq/src/storage/filesService.ts` |
| Files listing and reading | `hq/src/storage/queries.ts`, `locationFileStore.ts` |
| Knowledge, beside `container/` | `site/src/server/storage/paths.ts` (`getKnowledgeDir`), `site/src/server/knowledge/`; [knowledge](../knowledge/knowledge.md) |
| What the site copies out of `container/` into a protected place | `site/src/server/storage/copyIn.ts` |
| The place's instructions in the prompt | `site/src/agents/placeInstructions.ts` |
| Which site holds a storage | [Storage and Placement](../../architecture/storage-and-placement.md) |

## Decisions behind this

[ADR-0039](../../adr/adr-0039-files-and-workspaces.md) (ids, derived paths) ·
[ADR-0061](../../adr/adr-0061-a-product-and-a-programme-group-work-and-own-nothing.md) (only projects and
people own storage) · [ADR-0074](../../adr/adr-0074-a-container-is-keyed-on-its-boundary-and-its-runner.md)
(a container mounts one storage) ·
[adr-0199](../../adr/adr-0199-a-run-mounts-its-owners-container-folder-never-the-owners-folder.md) (its `container/`,
with knowledge and code beside it) ·
[ADR-0079](../../adr/adr-0079-access-to-a-boundary-is-access-to-all-of-it.md) (all of it, with a workspace
tool limit as a guardrail)
