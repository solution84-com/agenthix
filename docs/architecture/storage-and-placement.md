# Storage and Placement

Whose storage exists, where it lives on disk, which Execution Site holds it, and how a run is sent to the
site that holds the storage it works in.

```mermaid
flowchart LR
    subgraph HQ ["hq — knows where storage is"]
        PRJ["Project.executionSiteId"]
        USP["UserStoragePlacement"]
        WP["WorkspacePlacement"]
    end
    subgraph SB ["Execution Site B"]
        P2["projects/ for the projects placed here"]
    end
    subgraph SA ["Execution Site A — holds the bytes"]
        DB[("site database: Workspace, RepoAttachment")]
        subgraph DISK ["SITE_ROOT"]
            P1["projects/ one folder per project:<br/>container/, knowledge/, code/"]
            U1["users/ one folder per person"]
            H1["homes/ (harness homes)"]
            R1["run-staging/"]
        end
    end
    PRJ -->|"this project is on site A"| P1
    PRJ -->|"that project is on site B"| P2
    USP -->|"this person's storage is on site A"| U1
    WP -->|"this workspace is on site A"| DB
    HQ -->|"location.* requests over the control channel"| SA
```

**Storage belongs to a project or to a person, and to nothing else.** hq never touches it: the files, and
the rows that describe workspaces in them, live on the Execution Site that holds them. hq keeps only an
index of *which* site holds each owner's storage, and asks that site for everything else.

---

## The words used here

- A **storage boundary** (often just *boundary*) is one owner's storage: a project's, or one person's own.
  Products, programs, teams and agents own no storage
  ([ADR-0061](../adr/adr-0061-a-product-and-a-programme-group-work-and-own-nothing.md),
  [ADR-0072](../adr/adr-0072-an-agent-is-defined-once-in-hq-and-overridden-per-boundary.md)). Its two kinds
  are `WorkspaceOwnerType` `project` and `user` (`core/src/protocol/siteData.ts`).
- A **location** is one place inside a boundary that a run works in: the owner's `files/` folder, one of
  its workspaces, or a task's folder. It is a `LocationRef`, `{ ownerType, ownerId, workspaceId?, taskId? }`
  (`core/src/storage/locationRef.ts`). The path is always derived from those ids and never stored
  ([ADR-0039](../adr/adr-0039-files-and-workspaces.md)).
- A **workspace** is a named folder inside a boundary, with a `Workspace` row in the site's database. It is
  not necessarily a git repository; one can be attached (below).

---

## On the site's disk

Everything is keyed by immutable ids, so renaming anything never moves a file. The only code that knows
this layout is `site/src/server/storage/paths.ts`; hq names a location by its ids and lets the site turn it
into a path.

```
<SITE_ROOT>/
├── projects/<project id>/          the place's folder: never mounted, created and written only by the site
│   ├── container/                  the one storage mount of every container of the place, at /projects/<project id>
│   │   ├── files/                  the project's own documents; a run with no workspace works here
│   │   │   ├── AGENTS.md           the place's instructions, put into every run's prompt
│   │   │   └── .agents/            skills for every agent, and one agent's own instructions and skills
│   │   ├── workspaces/<id>/        one folder per workspace; a repository workspace's main is mounted here, not kept here
│   │   ├── tasks/<task id>/        a task's working folder
│   │   ├── members/<person id>/    one member's area in the project, holding their agenda.md
│   │   └── clones/<copy id>/       a branch's copy of a repository workspace, where its runs work
│   ├── knowledge/                  protected: pages/ and versions/, changed only through the knowledge gate
│   └── code/                       protected: each repository workspace's main, in <workspace id>/, and .work/, where
│                                   the site builds one, or backs up files/, before putting it in place
├── users/<person id>/              the same shape, without members/; mounted at /users/<person id>
├── knowledge/org/                  the organisation's knowledge, which has no place, on its default site only
├── homes/                          harness homes, outside every place
│   ├── users/<person id>/personal/
│   ├── users/<person id>/<project id>/
│   └── projects/<project id>/
├── git-file-reads/                 copies of workspace files read at a commit, kept a few minutes for files.serve
├── run-staging/                    what the site stages for a runner's runs, laid out like homes/
│   └── …/skills/, …/pinned-memory/
├── run-scratch/                    an agent run's working copies, laid out like homes/
│   └── …/<conversation id>/<run id>/
└── executor/runs/<run id>/         a workflow run's own folders while it runs: workflow/, out/, snapshot/
```

**A place is one folder with two halves**
([adr-0199](../adr/adr-0199-a-run-mounts-its-owners-container-folder-never-the-owners-folder.md)). Under `container/`
is what every container of the owner gets, read-write (read-only for a run that only reads); everything beside it is
protected by never being mounted, and only the site writes it. A folder added later beside `container/` is protected
by default; inside it, writable by every container of the owner, so where a new folder goes is a security decision.
The path inside a container is the place's path with the site root and `container/` removed, so agents and harness
sessions see `/projects/<id>/files` as they always have. In `paths.ts`, `placeDir` is the whole place (used only to
remove a place or list the places a site holds), `placeContainerDir` is the source of every bind and the root of every
walk in agent-writable storage, and `placeMountPath` is where a container sees it.

`SITE_ROOT` defaults to `./site` under the site's working directory (`site/src/agents/agentDiskPaths.ts`).

**Knowledge is beside `container/`, never in it.** A place's pages sit in its `knowledge/`, which no container is given,
so no run reaches a page and the only way to change one is the gate. `pages/` holds the place's sections and pages;
`versions/` holds each page's earlier versions and its deleted pages (`site/src/server/storage/paths.ts`,
`getKnowledgeDir`; the code that knows the layout is `site/src/server/knowledge/`). The organisation's knowledge has no
place and stays in `knowledge/org/`. The [concept](../concepts/knowledge/knowledge.md) says what a page is and how
versions are kept.

**Nothing outside a container acts on a path a container can change**
([ADR-0173](../adr/adr-0173-nothing-outside-a-container-acts-on-a-path-a-container-can-change.md), as adr-0199
amends it). A run writes its place's whole `container/`, so it can replace any folder in it with a symbolic link
(symlink), and Docker, git and the site's own file work would follow that symlink on the machine. So what is mounted
on its own, or worked on with git from outside a container, lives where no container writes: a repository's main in
the place's `code/`, what is staged for a run in run staging. The place's folder is in no container, so every path to
its `knowledge/` and `code/` runs only through folders no container can change; `container/` itself is the mount
point, which cannot be moved or replaced from inside. Where the site must read or write in `container/`, it goes down
from it one folder at a time, opening each without following a symlink, and refuses one on the way
(`site/src/agents/runtime/safeTree.ts`, `site/src/server/storage/boundaryTreeCopy.ts`). A symlink planted inside
`container/` toward `knowledge/` or `code/` leads nowhere inside a container, which has neither.

**Copying in** (storage spec section 10). Wherever the site takes files out of `container/` into a protected place, the
source is untrusted: it is read only by the walk in
`site/src/server/storage/copyIn.ts` (`readCopyIn`), which refuses the whole copy at a symlink, a file with a second
hard link, a special file, a file over the size cap, too many files or a name that is not a plain one, and written by
`writeCopyIn`, which makes each file new and never writes over anything. The path and cap checks are core's
(`copyInPathProblem`, `copyInListRefusal`, `COPY_IN_MAX_*`, `core/src/storage/copyIn.ts`). Turning a workspace into a
repository still copies it out by `copyOutOfBoundary`, which carries a symlink as a symlink and never follows it, as
ADR-0173 says.

**Harness homes are not storage.** A harness home holds one runner's private runtime state in one boundary:
the harness's session files and login. A project's `container/` is mounted by every container in the project,
so a home inside it would be readable by all of them; homes therefore sit in `homes/`, grouped by person, so
removing a person removes one folder (`site/src/agents/runtime/harnessHomes.ts`). Runners and containers
are in [container-runtime.md](container-runtime.md).

**Run staging is not in the home.** What the site checks and hands to a runner's runs — the turn's skills and each
run's memory file — sits in `run-staging/`, laid out like `homes/` and mounted read-only at `/run/staging`
in the runner's containers (`site/src/agents/runtime/runStaging.ts`). Inside the writable home, a run could move the
folder above it aside and have the harness load a skill the site never checked.

**An agent run's scratch folder is private to the run.** Its artefacts' working copies sit in `run-scratch/`, laid
out like `homes/`, with one folder per conversation and in it one per run, `…/<conversation id>/<run id>/`. The
runner's folder is bound read-write at `/run/scratch` in each of the runner's read-write containers: the one stated
exception to a container's single storage bind. A container whose role only reads has no such bind, and its runs no
scratch folder. Every conversation's runs in one container share that bind, so what keeps them apart is enforced
below the agent, never by convention (`site/src/server/artefacts/runScratch.ts`):

- **Commands.** The command launcher's Landlock rules leave all of `/run/scratch` out of an agent's command except its
  own conversation's folder, named by the conversation's process tag every command carries. One conversation's runs
  never overlap, and the site makes the conversation's folder afresh as each run starts, so a command reaches only the
  running turn's working copies. A command left going by an earlier turn holds its rule on a folder that is gone.
- **The harness's own file tools.** The gate refuses every path under the scratch root except the run's own folder,
  as written and as resolved.
- **The site** reaches the folders through open folders, following no link, and removes the run's folder when the run
  ends.

**A workflow run's folders are not storage either.** The approved files, the run's scratch folder and its
snapshot of the workspace sit outside every owner's folder, so no agent's container can see them, and on the same
disk, so the snapshot can be a copy-on-write clone; they are removed when the run ends
(`site/src/executor/runFolders.ts`; [workflows.md](workflows.md)).

**What lives in hq instead.** An agent's definition and its packages, what an agent remembers (memory items, each one person's: [ADR-0058](../adr/adr-0058-memory-of-a-person-is-held-by-hq-in-two-layers.md)), the words of a
conversation ([conversation-layer.md](conversation-layer.md#the-record)), task attachments
uploaded by people and agent images are hq's own (`HQ_STORAGE_ROOT`, `hq/src/server/hqStoragePaths.ts`),
served to browsers by hq's relay, which is given only the folders it serves, each read-only. So are a conversation's
files ([below](#hqs-conversation-store)). None of them is on a site.

---

## hq's conversation store

A conversation's files (its artefacts and attachments) are kept by hq with its messages, not on a site
([ADR-0200](../adr/adr-0200-a-conversations-files-are-kept-by-hq-with-its-messages.md)):

```text
HQ_STORAGE_ROOT/conversations/<conversation id>/
├── artefacts/<artefact id>/      an artefact's files
└── attachments/<attachment id>/  an attachment's file
```

- **One folder per conversation**, items by immutable id; every part of a path is an id or a name derived from a key,
  never a name a person or an agent gave (`hq/src/storage/conversationStore/`).
- **Written only by hq**, as new files with an exclusive create, never by renaming or hard-linking a file an agent made.
  No agent's container reaches it.
- **Sealed at rest.** Each item has its own random key, kept in its folder wrapped by hq's data key
  (`SECRETS_MASTER_KEY`); each file is sealed under a key derived from it and its path, in 64 KiB AES-256-GCM chunks,
  and kept under a keyed hash of its name, so a backup of hq holds neither contents nor file names. The format
  carries its own number (`SEALED_FORMAT`, `core/src/files/sealed/`; [versioning.md](versioning.md#stored-data)).
- **Reached by browsers through hq's relay**, which is given this folder alone of it, read-only, at a path of its own
  (`HQ_CONVERSATIONS_ROOT`), apart from the upload folders it is also given. A ticket carries the key for what it
  names, so the relay opens that and nothing else ([files-and-relays.md](files-and-relays.md#the-relay)).
- **Removed with its conversation**: rows first, then the folder, retried until it is gone; a daily sweep removes any
  folder in the store with no conversation.

## Which site holds what

hq's database holds four placement records, each written once. **Nothing moves storage between sites**:
there is no code that changes a placement and carries the files with it, so a different site for an
existing owner would be new work.

| Owner | Record in hq | Set when |
|---|---|---|
| A project | `Project.executionSiteId` | The project is created; whoever creates it picks the site (the `createProject` action, `hq/src/projects/actions.ts`) |
| A person | `UserStoragePlacement` | The first time that person's storage is needed. Today always the default site |
| A workspace | `WorkspacePlacement` | The workspace is created, on its owner's site (`hq/src/storage/workspaceService.ts`) |
| The organisation's knowledge | `OrgKnowledgePlacement` | The first time it is used, on the default site, and never moved (`ensureOrgKnowledgePlacement`, `hq/src/storage/storageSite.ts`) |

The site's own database holds the `Workspace` and `RepoAttachment` rows (`site/schema.prisma`), served to
hq through `site/src/server/storage/workspaceRows.ts`. `WorkspacePlacement` is hq's index into those rows,
written only by hq, so there is one writer and nothing to keep in step.

The **default site** is the one that comes with hq ([site-participation.md](site-participation.md)).
It is where a person's own storage goes and where the organisation's knowledge is placed (`hq/src/sites/localSite.ts`). With no default site connected, anything that needs one fails with
"No Execution Site is connected" (`hq/src/sites/noExecutionSite.ts`).

---

## A site of several machines

A site may be several Linux machines ([ADR-0240](../adr/adr-0240-a-site-is-one-or-more-linux-machines-run-as-one-k3s-cluster.md)).
hq still knows only the site. Inside it, **each project has a home machine**, whose disk keeps its files
([ADR-0242](../adr/adr-0242-each-project-has-a-home-machine-and-overflow-runs-mount-its-files.md)).

- **Which machine.** `ProjectHome` in the site's database holds the machine's name for each project kept away from the
  first machine. A person's files, the organisation's knowledge and a project with no row are the first machine's. A
  new project goes to the machine with the most free disk, among those that take work and have a fifth of it free;
  when two are within 10%, the one with fewer projects (`site/src/server/homes/placing.ts`).
- **One path everywhere.** The first machine's folder is `SITE_ROOT`. Another's is `<SITE_ROOT>-homes/<machine>`, on its
  own disk there and mounted at that path on the others over NFS 4.2, inside the cluster's encrypted network. The
  host service runs a files server on each machine and makes the mounts (`host/src/cluster/files.ts`). A machine is
  served only the folders its runs mount; the first is given each other machine's whole folder, since the site runs there.
- **No file is lent out.** By default Linux lends a file to the machine that writes it over NFS, and until it is given
  back, a program on the file's own machine that doesn't wait for it can't open it: `grep -r` and `tar` leave it out. The
  files server turns that off for its machine (`fs.leases-enable`). Reading many small files again over the network is
  slower for it, about half a millisecond a file; Git and writing take as long as before.
- **A process for each further machine.** All runs on the first machine: the site's own process, and one more for each
  other machine, with that machine's folder as its `SITE_ROOT`. A call to files on a machine that lost its power
  hangs, and enough of them would stop a process's file work, so they hang in that machine's process and no other.
  Each calls the site's own process, which alone talks to hq, sends it the requests that are its projects'
  (`site/src/server/homes/routing.ts`), and answers for it when it, or its machine's files, stop answering.
- **When a machine doesn't answer**, a request for a project kept there is refused, in words that say the other projects
  aren't affected. One that was under way is ended after about ten seconds, and the person is told that the change may or
  may not have been made. It is never sent again by the site.
- **What hq knows of it.** Once a machine that keeps projects hasn't answered for thirty seconds, the site's health
  report names it, with its projects (`machinesAway`), and the site reports at once when that changes. The site stays
  connected, so everything else goes on. hq tells the project's members that its files can't be reached, and fleet
  admins which machine it is. Tasks refused for it are held, as for a site that is away, and start by themselves with
  the first report that no longer lists their project (`hq/src/sites/filesAway.ts`).
- **A run on a machine that is lost**, whose files are elsewhere, starts again on another machine and carries on its
  conversation, three times at most (`site/src/agents/runtime/runRestart.ts`). Kubernetes takes about fifty seconds to
  call a silent machine lost.
- **A run whose connection to its agent is lost**, while the machine still answers, starts again in a new container on any
  machine, as the same run (`cluster/lostLines.ts`, `runRestart.ts`), and gets its tools and model back with its next turn.
  The site ends the old container once, by Kubernetes' own id for it. Every run that needs a container of that name waits,
  for as long as it takes, until its machine says that nothing of it runs: two agents would change the same files. The
  task says so when that takes long, and a stop or the run's limits end the wait. The run keeps its branch's copy and its
  credentials meanwhile. One that doesn't go on, because it was stopped or lost too many, has its old container ended the
  same way, and its branch is committed and given back only then.
- **No container starts beside one that may still run.** A removal waits for the machine to say that the container has ended,
  and one that isn't known to have landed is an error. The exception is a machine that Kubernetes calls lost, which can't say
  so: its containers are forgotten at once and cut off from the folders instead (`cluster/containers.ts`).
- **Where runs go.** A run starts on its project's home machine. When that has had no room for a while, it goes to
  another that has some to spare, and works on the same files, mounted; every number of that rule is in
  `core/src/cluster/overflow.ts`. The containers of one runner are never on two machines at once, and a copy of a
  repository is used on one machine at a time.
- **A home moves by itself, and rarely** (`site/src/server/homes/homeUpkeep.ts`): off a machine that is to leave the
  site, off one with under a tenth of its disk free, and off one where half of a day's runs had no room. One project at
  a time, only to a machine that keeps a fifth of its disk free. The numbers are in `core/src/cluster/overflow.ts`. On a
  site of two machines a nearly full one keeps its projects: the backup that a move needs could go only on that same disk,
  so the move is refused, and a person frees space or adds a machine.
- **How it moves** (`moveHome.ts`). Its files are backed up and copied while work goes on. Once nothing has run on it for
  about a minute, the project is **locked** (`moveLock.ts`): nothing is asked of its files, and its runs wait in hq. It is backed up
  again, what changed since is copied, everything is compared, its row changes, and it is unlocked. The last copy took about a
  minute for a very large project (50 GB, 500,000 files). When anything fails before the row changes, the project is where it was,
  unlocked. **On a machine that is to leave**, agents at work on it get ten minutes to finish and are then stopped; their
  tasks start again afterwards. A move that nobody asked for never stops or holds a run: it is given up when the project isn't
  quiet within an hour, or as soon as a machine is to leave, and tried again later. Deleting the project ends its move at once.
- **Its last backup is never only where it goes.** The backup under the lock is added, on a third machine where there is one, and
  takes no other's place. What the project left on its old machine is removed only once its new home has a backup on another
  machine; when one of a site's last two machines leaves, it stays on that one, also afterwards, until an uninstall there. For a project that moved to the site's first machine,
  that backup counts only once the first machine's own, taken after it, names it. That one is whole only with the last backup of
  every project with files there beside it on the same machine. The databases are read first, then each project that lacks its
  last backup there is backed up, and the list that makes it whole is written last (`hourly/siteItself.ts`). A project that
  can't be backed up is named in it, and a restore says that it comes back older or without its files. A record of what is left behind is forgotten
  when that machine leaves, and once after a restore: nothing is removed by a record that may be out of date, and what is there
  becomes an older copy.
- **Nothing else is ever removed** (`olderCopies.ts`). A machine can have files of a project whose home is elsewhere
  that no finished move left: it came back after its projects were restored on another, or joined again after the site's
  first machine was lost. They may be newer than the project's own, so the site looks for them about every
  minute, later while a project moves, and moves them into `older-copies/<project>-<time>/` of that machine's folder. It reads the project's row again for each, and
  changes no home meanwhile. A project that arrives where such files are, or is given its first home there, has them set
  aside first. The machine's page
  names each copy, and a person copies files out by hand. A machine that leaves the site keeps them, and an uninstall
  says how many, and where, before it asks. Deleting a project also removes what its last move left behind, where that machine answers.
  It doesn't delete an older copy, and neither does erasing a person: the site's
  health report says which machines have one and which don't answer, and HQ says so before and after
  (`hq/src/sites/filesThatStay.ts`).
- **A copy is proved before it counts** (`treeCopy.ts`). The machine that receives a file writes it to its disk, reads it
  back and compares it with the sum of what was sent. On the last copy it also checks that every name in every folder
  arrived. Otherwise the move fails, and the project stays where it was.
- **Of a machine that is to leave, each project is tried twice.** The others go on moving when one fails. After the
  second time the site says which project can't be moved and why: the other disk became full, its copy was not the same,
  it could not be backed up (or no other machine had the space for its backup), or the move failed. Asked again, each is tried anew. A project that waits for its work to end is never counted as failed.
- **What the site knows of this is in one file**, `homes.json` in its folder, which the first machine's host service
  reads (`core/src/cluster/files.ts`): where each project is, what moves now and what it waits for, what can't move, and
  which old copies are still there, and which older copies each machine keeps. When it can't be written, it is written with
  the next look.

**Limits.** A program that watches files isn't told of a change made on another machine. A machine that doesn't answer
and is home to a project can't be taken out of the site, since nothing can be copied from it. Deleting a project, and
removing a person or an agent, wait until every machine answers.

---

## Placing a run

**A run executes on the site that holds its primary location**
([ADR-0056](../adr/adr-0056-a-run-is-placed-on-the-site-holding-its-storage.md)). An agent has no site of
its own: its package travels to wherever the run is placed, and the storage never travels.

```mermaid
flowchart TD
    R["A run to dispatch"] --> L["resolvePrimaryLocation(session)"]
    L -->|"task"| T["the project, its task folder"]
    L -->|"session names a workspace"| W["that workspace"]
    L -->|"otherwise"| F["the person's own files/"]
    T --> S["resolveExecutionSiteId"]
    W --> S
    F --> S
    S -->|"workspace"| WP2["WorkspacePlacement"]
    S -->|"project"| P2["Project.executionSiteId"]
    S -->|"person"| U2["UserStoragePlacement"]
```

- **Personal**, a person's default personal project, has no storage of its own: its tasks resolve to
  `tasks/<task id>` inside the person's own storage, so their runs go to the site holding that storage and
  run as the person ([run-capability.md](run-capability.md#the-runner-claim)).
- **The primary location** comes from `resolvePrimaryLocation` (`hq/src/storage/primaryLocationService.ts`;
  the site has an identical copy, `site/src/server/storage/primaryLocationService.ts`, held equal by a test).
- **The site** comes from `resolveExecutionSiteId` (`hq/src/server/identity/capabilityService.ts`), which
  calls `resolveStorageSite` (`hq/src/storage/storageSite.ts`). Dispatch and the signed run capability use
  the same call, so the site a run is sent to and the site its capability names cannot disagree.
- **When that site is down**, a task waits for it and starts when it reconnects
  ([dispatch.md](dispatch.md)); a chat, or a brief to a worker there, fails with an
  explicit error naming the site, and the conversation itself stays readable and can be written in. Work is never moved to another site.

---

## Where knowledge lives

A place's [knowledge](../concepts/knowledge/knowledge.md) is held on the site that holds the place, in the place's
`knowledge/` beside the `container/` a run mounts (see *On the site's disk*): a project's on the project's site, a person's with their storage, and the
organisation's on the default site. hq reaches it by owner (a project, a person or the organisation), not by location,
through the knowledge methods of the control channel and content transport; the platform guide is the exception, held in
hq's image and never on a site.

- **Nothing is mounted.** No container mount contains knowledge, so an agent cannot read or change a page except through
  the knowledge tools, whose reach is decided in hq ([MCP tools](mcp/tools.md#what-the-knowledge-tools-do)).
- **The site holds the gate.** Every change, an agent's or a person's, goes to the site that holds the page and is applied
  there in one step: the change applied to the current page, the result checked against the page rules in
  `@agenthix/core`, the current page moved into `versions/`, and the new one renamed into place. One change at a time
  per page (`site/src/server/knowledge/gate.ts`, `pageLock.ts`). hq then records who made it (`KnowledgeChange` in
  `hq/schema.prisma`: the place, the page, the kind of change, and the person, or the agent with the person and the
  conversation or run).
- **The site lists and searches.** The listing (`itemiser.ts`) walks `pages/` and returns sections and pages with their
  index entries and problems; the search runs ripgrep over `pages/` with the guards of `@agenthix/core/file-tools`.
  Every name is resolved inside the owner's pages only, and every link is refused, including one that stays inside.
- **Versions are pruned daily** by the site (`pruning.ts`): a page's versions for 30 days and its last 20 always, a deleted
  page for 30 days, and each owner's versions together capped at 200 MB, oldest first. Permanent deletion removes a page
  or a version at once.
- **The site does not know who is asking.** hq checks the person (`assertLocationAccess` for a place; an organisation
  admin for changes to the organisation's) before it asks, and the site only keeps the record it is handed.
- **Deleting a project or a person's storage removes its knowledge** with it (`location.remove`).

## hq reading and writing files

hq has no path to a site's disk. Everything it reads or writes itself goes through `location.*` methods
(`core/src/protocol/locationFiles.ts`). **A file a person opens or downloads is not read by hq**: hq asks the site
about it (`file.about`), signs a ticket, and the site serves the bytes to its relay, confined to the place's storage
as these reads are ([files-and-relays.md](files-and-relays.md)).

| Method | Transport | Used for |
|---|---|---|
| `location.listFiles`, `location.statFile` | control channel | The storage pages, file browsers |
| `location.findFiles` | control channel | The message box's `@` picker: a place's files by name, bounded, never following a link |
| `file.about` | control channel | A file's facts before hq opens it or a chip shows it; no content |
| `git.status` | control channel | The git line above a workspace or `files/` ([files-in-the-browser.md](files-in-the-browser.md#git-status-at-a-glance)) |
| `location.readFile` | content transport | A place's instruction file, which the lead reads |
| `location.listArtefacts` | control channel | Deprecated in site protocol 1.1: the 0.2 layout has no `artefacts/` folder, so it answers empty; hq no longer calls it |
| `location.listKnowledge`, `location.searchKnowledge`, `location.write`/`edit`/`delete`/`restoreKnowledge`, `location.knowledgeVersions` | control channel | The Knowledge tool, and the knowledge tools of agents ([below](#where-knowledge-lives)) |
| `location.readKnowledge` | content transport | Opening a page, or one of its versions |
| `location.seedFiles`, `location.ensureDir` | control channel | hq creating a project's starting files and folders |
| `location.remove` | control channel | Deleting a project's storage after the project is deleted |

- **hq checks the person; the site checks the path.** Before any of these, hq checks that the person may
  reach that boundary (`assertLocationAccess`, `hq/src/storage/locationAccess.ts`): a person's own storage
  is theirs alone, and a project's is open to its Members and Admins. The site checks only that the path stays inside
  the location, with links resolved on both sides (`site/src/server/storage/locationContainment.ts`). In
  knowledge, which hq addresses by the owner rather than by a location, it refuses every link (below). It has no
  notion of who is asking: it has no users.
- hq's callers are `hq/src/storage/locationFileStore.ts` and the queries in `hq/src/storage/queries.ts`.
- **People do not write into a site's storage through hq.** A person's upload to a task is stored by hq
  (`uploadTaskAttachment`). Agents write their own files in their container. How files are shared and
  served is [the file-sharing concept](../concepts/file-sharing/file-sharing.md).

---

## How a run sees storage

A run's container mounts **one boundary's `container/`**, at the place's path on the site's disk without the site
root or `container/`: `/projects/<project id>` or `/users/<person id>`
([ADR-0079](../adr/adr-0079-access-to-a-boundary-is-access-to-all-of-it.md) ·
[ADR-0173](../adr/adr-0173-nothing-outside-a-container-acts-on-a-path-a-container-can-change.md) ·
[adr-0199](../adr/adr-0199-a-run-mounts-its-owners-container-folder-never-the-owners-folder.md);
`resolveBoundaryMount`, `site/src/agents/runtime/locationResolver.ts`). Everything inside it comes with that
one mount: files, every workspace, branch copies, and a project's tasks and members folders. A workspace, task or
member folder created while the container runs appears in it at once, and changes no mount. The place's folder, its
`knowledge/` and its `code/` are never mounted, except each repository's `main`, read-only, below.

**What keeps a run out of other storage** is that nothing else is mounted. The site builds the container's
one storage mount from the run's primary location alone, and the container is keyed on that boundary, so a
run in project A gets a container that has project A's `container/` and nothing else from `SITE_ROOT`. A person
chatting in a project gets the project's `container/`, not their own `/users/` one; their own storage is
reached only by a chat that works in it. The runner decides only which harness home comes with it
([container-runtime.md](container-runtime.md#containers)).

- **The working folder** is a path inside that mount: `tasks/<id>` for a task, `workspaces/<id>` for a
  workspace, otherwise `files/` (`resolvePrimaryContainerDir`). A run on a branch of a repository workspace works
  in the branch's copy, `clones/<copy id>`.
- **A repository workspace's main** is mounted read-only from the place's `code/<workspace id>/` over
  `workspaces/<id>`, into every container of the boundary (`codeWorkspaceMounts.ts`). A workspace becoming a repository changes the mounts, so
  each container in the boundary finishes its current runs and is made again before its next one.
- **Read-only or writable**: the mount is writable when the run's permissions allow `write_file`,
  `edit_file` or `bash` (`runHasWriteTools`, `site/src/agents/runtime/toolPermissions.ts`), and read-only
  otherwise (`containerPrep.ts`).
- **The working folder is a starting point, not a limit.** Nothing confines a run's writes to it: within
  its mount a run can write anywhere its tools allow. The gate's path rule protects only the harness home,
  `/proc` and every scratch folder but the run's own ([tools/tool-control.md](tools/tool-control.md#the-harness-path-rule)).
- **Access to a boundary is access to all of it.** There is no way to keep agents out of one workspace of a
  project. A workspace's `allowedTools` is a guardrail on which tools a run there may use, not an access
  rule. To keep something from agents, put it in a project they are not added to, or in personal storage.

---

## Git repositories

A repository is **attached** to a location: to a workspace, or to an owner's `files/` folder. The
attachment is a `RepoAttachment` row on the site holding the repository's GitHub address.

- **A repository workspace's main lives in the place's code space**, `<place>/code/<workspace id>/`, beside
  `container/` and never in it: a workspace is one when its folder there holds a `.git` (`site/src/server/storage/codeSpace.ts`).
  Turning Git on, or connecting a workspace to GitHub, builds the repository in the place's `code/.work/` — the workspace's files
  copied out of `container/` without following a symlink, or nothing for a pull — and renames it into the code space
  only when it is finished. New runs in the workspace wait meanwhile; then the workspace's old folder in `container/`
  is removed, and `main` is mounted in its place. Every git command the site runs on the repository runs there, and
  the commit helper is given `main` and, for a branch's copy, the place's `container/` whole, never a path below it
  and never the place's folder.
  A file a person opens at one commit (a branch's tip, or one of `main`'s versions) is written by the commit helper
  into `git-file-reads/`, a folder of the site's own that no container mounts, and served from there on its ticket; it
  is kept a little longer than a ticket lives, and the folder is emptied before its first use each time the site starts
  (`site/src/server/files/gitFiles.ts`).
- **`files/` backed up to GitHub is the one exception**: a backup, not a codebase, so it stays in `container/`, shared
  and writable, with no branches. The first push is made from a copy in `code/.work/`; the finished `.git` is then
  written into `files/` through open folders. Afterwards the site never commits or pushes there; the git line above it
  (`git.status`) only reads, over a git directory of the site's own with optional locks off, so it writes nothing.

- **All git runs on the site**, never in hq: connecting a repository (push an existing folder up, or pull a
  repository into an empty one) is `repo.connect`, and its state is `repo.state` (`core/src/protocol/repoWork.ts`;
  `site/src/server/storage/repoWorkMethods.ts`, `site/src/storage/repoOps.ts`). The credential arrives with
  the call and is passed to git through `GIT_ASKPASS`, never written to `.git/config`.
- **hq holds the GitHub App** and mints a short-lived token for one repository for each use, through the mint
  gate (`hq/src/github/mintGate.ts`; [workflows.md](workflows.md#the-mint-gate)). The attachment records GitHub's
  installation, account and repository ids, which the gate matches. Only a project admin may attach or detach a
  project's repository.
- **An agent pushes and pulls by running workflows**, `push` and `pull`, which the executor runs on a snapshot of
  the workspace and writes back once scanned ([workflows.md](workflows.md)). Its container holds no git credential.
  A token is minted only for a location's own attachment in the run's place
  ([ADR-0060](../adr/adr-0060-authority-comes-from-the-boundary.md)).

---

## When owners go away

- **A project is deleted**: hq sends `location.remove` for the whole place's folder (its `container/`, knowledge and code space, together), after the deletion
  commits (`hq/src/projects/projectStorageRemoval.ts`). If the site is down the folder stays and the failure
  is logged.
- **A person leaves a project or the organisation**: hq sends a membership-ending instruction, held until
  acknowledged (`core/src/protocol/membership.ts`). Leaving a project goes to the site holding the project's
  storage and every site that ran one of the person's conversations in it; leaving the organisation goes to
  every site that is not revoked, since that is the only set that cannot miss one
  (`hq/src/sites/membershipEnding.ts`). The site closes that person's
  conversations, removes their containers and deletes their harness homes and run staging, through open folders
  (`site/src/server/runtime/membershipEnding.ts`). Their member folder and stored transcripts stay.
- **A person is erased** ([ADR-0100](../adr/adr-0100-leaving-deactivates-erasing-is-separate.md)): hq asks
  each site to delete their own conversations by id (`session.deleteMany` with `ids`), never by person, so a
  project's task sessions filed under them stay; and sends `location.remove` for their own storage
  (`hq/src/settings/erasePerson.ts`). If the site holding their files is down the folder stays and the
  failure is logged.
- **A workspace is deleted**: its row and placement go; its folder stays on disk.

---

## What must not break

- **hq never reads or writes a site's disk**, and never assumes it shares a filesystem with one.
- **Paths are derived from ids, on the site.** Never store a path, and never key a folder by a name.
- **A project's files have one writing machine's process on the site**, its home's. Code that reads or writes a project's
  files runs there: a new channel method or content stream is given its row in `homes/routing.ts`.
- **Nothing is renamed between two projects, or between a project and the site's own folders.** They may be on two disks.
- **A container mounts exactly one boundary's `container/`, never a place's folder.** Mounting two would let a run in
  one owner's storage reach another's; mounting the place's folder would hand it `knowledge/` and `code/`.
- **Protected folders stay beside `container/`.** A page or a `main` inside `container/` could be changed without the
  gate or the commit helper. A new folder beside `container/` is protected by default; one inside it is every
  container's to write.
- **Harness homes stay outside storage.** Moving one inside a project would expose one person's sessions
  to every container in the project.
- **Nothing outside a container acts on a path a container can change.** A mount's source is a place's `container/`
  or a folder only the site writes; the site's file work in `container/` goes through open folders, and what it copies
  out of it into a protected place goes through the copy-in walk.
- **Placement is decided once, by the same function for dispatch and capability.**
- **hq's conversation store is hq's alone to write, and sealed.** No container mounts it; hq's relay mounts it
  read-only and nothing else of hq's storage beyond the upload folders it serves.

## Decisions behind this

[ADR-0039](../adr/adr-0039-files-and-workspaces.md) (ids, derived paths) ·
[ADR-0056](../adr/adr-0056-a-run-is-placed-on-the-site-holding-its-storage.md) (placement; supersedes
ADR-0047) · [ADR-0058](../adr/adr-0058-memory-of-a-person-is-held-by-hq-in-two-layers.md) ·
[ADR-0060](../adr/adr-0060-authority-comes-from-the-boundary.md) ·
[ADR-0061](../adr/adr-0061-a-product-and-a-programme-group-work-and-own-nothing.md) ·
[ADR-0074](../adr/adr-0074-a-container-is-keyed-on-its-boundary-and-its-runner.md) ·
[ADR-0079](../adr/adr-0079-access-to-a-boundary-is-access-to-all-of-it.md) ·
[ADR-0173](../adr/adr-0173-nothing-outside-a-container-acts-on-a-path-a-container-can-change.md) ·
[adr-0199](../adr/adr-0199-a-run-mounts-its-owners-container-folder-never-the-owners-folder.md) (the place's two halves) ·
[adr-0200](../adr/adr-0200-a-conversations-files-are-kept-by-hq-with-its-messages.md) (hq's conversation store)
