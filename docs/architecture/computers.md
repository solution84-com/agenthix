# Computers

A **Computer** is a virtual machine on a project's site, shared by the project's agents to build, run and test an app
in. It holds a clone of the project's repositories and none of the site's files; work leaves it only as pushed branches.
Why it is a virtual machine, and shared, is
[ADR-0243](../adr/adr-0243-a-computer-is-a-shared-vm-on-kubevirt-in-the-sites-pool.md).

All that is described here is built. What it doesn't do is under [*Known limits*](#known-limits). An organisation's admin
turns Computers on; until then no agent is offered one. A project may then have one at a time, released after 60 minutes
unused, and the admin can change both (`hq/src/computers/settings.ts`).

Words used here that other pages explain: a **harness** is the program that runs an agent's model and tools
([container-runtime.md](container-runtime.md)); the **gate** is where the site decides each tool call; a **relay**
passes a browser's traffic to an app. **K3s** is a small Kubernetes, which runs one or more machines as one cluster, and
**KubeVirt** is the part added to it that runs virtual machines. A **ticket** is a random word that is worth something
once.

Only a site that runs on a K3s cluster has them, on machines with hardware virtualisation. On a machine that is itself a
virtual machine they are slow, and off until a fleet admin switches them on. An installed site in Docker, a Mac's
included, answers hq that no machine can run one. The one exception is
[an internal alpha for a Mac](#on-a-mac-an-internal-alpha), which no installation has.

---

## Where a Computer runs

One hq has any number of sites, and **every Computer sits behind a site**: it is a virtual machine of a machine in its
project's own site, that site starts it, and it works only with that site. hq never connects to a Computer, and a site
never uses another site's. Of the site, the cluster and the machines' networks, a Computer reaches one port of its site
and, on Linux, the cluster's name server. An hq that has a public web address is to it what any public website is.

```mermaid
flowchart TB
    HQ["hq"]
    subgraph LS ["A site on Linux"]
        S1["The site, on a K3s cluster<br/>of one machine or more"]
        R1["Agents' runs,<br/>in pods"]
        C1["Computers: virtual<br/>machines of KubeVirt"]
    end
    subgraph MS ["A Mac, internal alpha"]
        S2["The site"]
        R2["Agents' runs,<br/>in Docker"]
        H["The helper,<br/>a program on the Mac"]
        C2["Computers: virtual<br/>machines of macOS"]
    end
    HQ ---|"control channel,<br/>opened by the site"| S1
    HQ ---|"control channel,<br/>opened by the site"| S2
    S1 -->|"starts"| R1
    S1 -->|"starts; each then<br/>calls the site"| C1
    S2 -->|"starts"| R2
    S2 -->|"asks, on a connection<br/>the helper opened"| H
    H -->|"starts, and carries<br/>every connection"| C2
```

| | On Linux | On a Mac, internal alpha |
|---|---|---|
| Who starts one | The site, through the cluster (`site/src/computers/computers.ts`) | The site asks the helper (`site/src/computers/helper/`), which starts it (`mac/`) |
| Where it may run | Any of the site's machines with hardware virtualisation and room | That Mac |
| What keeps it in | Its virtual machine, and network rules of the cluster | Its virtual machine, which has no network card. The helper decides each connection |
| Agents' runs | In pods of the cluster | In Docker, beside it |

`ComputerPlace` (`site/src/computers/place.ts`) is what the two have in common: is there room, start, list, end. All
else, from the queue to Git, saving, environments and opening an app, is the same code for both. These parts below are
about Linux only: *Its machine leaves the site*, *Room for one*, the network rules in *What it can reach*, and how *The
image* is fetched and admitted. The Mac's own section says what differs there. A Mac is its site's only machine, so none
leaves.

**Where it is placed.** A run goes to its project's home machine first
([storage-and-placement.md](storage-and-placement.md#a-site-of-several-machines)). A Computer needs none of the project's
files beside it, so it goes to the machine with the most memory to spare (`site/src/computers/room.ts`). It is never moved
afterwards.

**How the cluster itself works** is told where each part belongs: [how runs become
pods](container-runtime.md#on-a-cluster), [where files live](storage-and-placement.md#a-site-of-several-machines),
[adding a machine and taking one out](host-management.md#adding-a-site-and-leaving), and [hourly
backups](maintenance-backups-and-moves.md#hourly-backups-of-a-site-of-several-machines).

---

## Who decides what

| Part | What it decides or does | Where |
|---|---|---|
| hq | The record of each Computer, the organisation's settings, the queue for a site's room, whose turn it is, when one is released, what each may fetch and push, whom to tell | `hq/src/computers/` |
| The site | Whether a machine has room, starting and ending the virtual machine, the one port Computers can reach | `site/src/computers/` |
| The host service | Whether a machine can and may run them: it loads KubeVirt, and labels the machine | `host/src/cluster/` |
| The image | The system inside, and the programs that enter the site, do what an agent asks, and save work | `computer/` |

Whoever is in a Computer may be working for someone else, so nothing it says is trusted: the site reads its answers as
a few bounded words, and hq decides each request from its own rows.

---

## A Computer's life

```mermaid
sequenceDiagram
    participant P as A person or an agent
    participant HQ as hq
    participant S as The site
    participant C as The Computer
    P->>HQ: asks for one (WAITING)
    HQ->>S: computer.start, with a ticket
    S->>C: starts the virtual machine, told the ticket
    C->>S: enters: the ticket, and the hash of a secret it made
    S->>HQ: may it enter? (RUNNING; the ticket is spent)
    C->>S: clones the project's repositories
    loop while it runs
        C->>S: asks what is wanted (a held request)
    end
    P->>HQ: releases it (ENDING)
    HQ->>S: computer.save
    S-->>C: save
    C->>S: pushes what is not there yet
    HQ->>S: computer.end
```

- **The queue** is first in, first out over every project of a site, passing over a project that has as many as it may
  (`line.ts`). A waiting request counts toward the project's limit.
- **One pass every 10 seconds** (`turns.ts`) compares what each site has with what hq holds, releases those nobody used,
  ends those released, and then starts the next in line until the site is full. Something happening starts a pass at once.
- **Released** by a person or an agent, unused for the organisation's time, or 60 seconds after its project closed.
- **Saving comes before ending.** One that can't save stays `ENDING`, is asked again every 2 minutes, and ends without
  saving only when a project admin says so, or a fleet admin removes its machine anyway. Its asker and the project's
  admins are told (`notices.ts`). One that never entered has nothing to save.
- **A machine that is away keeps its own.** The cluster gives up what ran on a machine it has not heard from for 5
  minutes, but not a Computer, so one that was only cut off can still save once its machine is back.
- **Never started again.** Each start is a new virtual machine whose disk goes with it; if its machine is lost, so is
  what was not pushed.

### hq comes back from a backup

A backup is older than the Computers started since, so a restored hq has no row for them, or one from before they entered.
The site therefore keeps with each Computer whose it is and the hash of its secret, as annotations on its namespace, and
says them in `computer.list` (`hq/src/computers/takeBack.ts`):

- **Its project is on that site:** hq takes it back. It is used, saved and released as any other, by those who work in
  the project now. Where the person it was asked for no longer does, it is nobody's.
- **hq can place it in no project**, because the project is as new as it is or the Computer says nothing of whose it is:
  a restored hq leaves it running and tells the organisation's admins once. The next upgrade of hq starts it without the
  mark of a restore, and it is ended then. Any other hq ends it at once.
- **Its project was deleted:** it is ended, by a restored hq too (`deleted.ts`).

A Mac's helper keeps the same in memory, for as long as it runs, and says it back in its list.

### Its machine leaves the site

A fleet admin takes a machine out in the Fleet Console, whose question first names the Computers on it. The site's first
machine, the one it was installed on, closes the leaving one to new Computers, and says which are still there each time
it is asked (`host/src/cluster/leaving.ts`). It takes the machine out once none is left that it must wait for: each has
ended, or a fleet admin chose to lose it.

1. Once the machine's projects have moved, the Fleet Console has hq release them (`computers.release`,
   `hq/src/computers/leaving.ts`), so each one's work is saved as at any release. hq answers with those whose work can't
   be. A save that failed before the machine was asked to leave is tried again rather than counted.
2. When one can't save, or the machine isn't answering, the machine stays in the site. Its page says whose Computer it is
   and why (`console/src/join/leaving.ts`).
3. The page then offers *Remove it anyway…*, for the Computers it names. A save is tried once more, since the choice may
   be made days later. Only those that still fail for the reason shown, a failed save or a machine that isn't answering,
   are given up. They end with the machine, and hq records them as lost. A new reason stops the removal again. Any other
   Computer saves its work first.

The machine itself refuses to be cleared while any other Computer runs on it
([host-management.md](host-management.md#adding-a-site-and-leaving)).

While hq isn't reached nothing is released, and the machine waits. It stays in the site when hq isn't reached and the
machine isn't answering either, or when hq refuses for good, because it is too old or the person is no longer a fleet
admin. A refusal by hq offers no *Remove it anyway…*.

### Room for one

An organisation chooses the size of each new one, 4 or 12 GB of memory; `COMPUTER_SIZES` in
`core/src/cluster/computers.ts` holds every number. A machine must have free all of the Computer's memory, what KubeVirt
takes around it, and the share of its processors that it asks for. A quarter of the machine's memory must stay free
afterwards, for runs, and a quarter of its disk must be free before. None starts while a run waits for a machine.
KubeVirt's own parts, about 1.4 GB of the first machine's memory once a machine may run Computers, also wait for room
and never end an agent at work.
When a machine that is big enough has too little memory free, the site answers `memory`, and the project's page says that it waits for a machine to be less busy: people who only use a site are told nothing of its hardware.

---

## How an agent works on one

**The agent is not in the Computer.** Its harness, its model's sign-in and its run's token stay in the run's own
container on the site, and it works on the Computer through tools. So the same tools serve every harness, and a run
that ends or moves loses nothing that runs there.

1. `start_computer` joins one: what the conversation has already, else one the project has, else a new one. hq keeps who
   uses which (`ComputerUse`, `hq/src/computers/uses.ts`): a conversation, or a task's, has the one it joined last,
   until that ends. A conversation's work may go to several sessions of the same agent, one for each workspace, and for
   the same person they share it (`computerOf`).
2. `computer_run`, `computer_command`, `computer_read`, `computer_write`, `computer_edit`, `computer_search` and
   `computer_files` (`core/src/computers/workTools.ts`) work on it. The site serves them itself
   (`site/src/computers/tools.ts`): it asks hq which Computer the calling run has (`computer_in_use`, never offered to
   an agent), and gives the Computer the job with its next answer to `POST /work`.
3. The Computer does it (`computer/system/usr/local/lib/agenthix/tools.mjs`). A command is a process of its own that
   writes to a file: it goes on whatever becomes of the call, the connection or the run, and is asked about by its id.
   A call waits for a command for 4 minutes at the most, and the agent asks about it again later. A Computer that is still
   starting is waited for up to 3 minutes before that.

**A folder and a branch for each piece of work.** `~/work/<name>/<repository>` is a Git worktree of the shared clone, on
the branch `computer/<name>`, where the name is the task's key or `chat-` and the conversation's. It goes on from what an
earlier Computer pushed there, else from the branch the work has on the site, else from the main branch. Its commits
name the agent. The folders keep agents out of each other's way; they are not a boundary, since all work as one user.

A run on another of the site's machines asks through its connection to the site's own process
(`site/src/computers/ask.ts`).

### What a person approves

**Joining a Computer is the permission**, asked first unless changed. After that an agent runs what it likes there, `sudo`
and Docker included, except a command its patterns say is never to be run. The tools are withheld from a run that may not
start one, that may change no files, or that is in no project.

- **Asked once in a conversation.** While the conversation has a Computer, the site's gate asks nobody about
  `start_computer`: it refuses the call and tells the agent to go on with the one it has (`site/src/computers/inHand.ts`).
  It never lets the call through instead, since the Computer may end first and the call would then start or join another.
  A person is still asked when the call names another Computer, asks for a new one or for an environment, or when the one
  there is being released.
- **hq checks too.** It keeps each answer with the session that asked (`hq/src/computers/approval.ts`), and refuses a call
  without an approval itself.
- **An approval carries over** only to work of the same agent for the same person, in the same conversation and the same
  private channel or none, and never past a later Deny of theirs. A task's doesn't carry over to another person's run.
  Whatever is unclear is asked.

**What is on a Computer can reach the model's provider**, since whatever an agent reads goes into its conversation. Its
own Git secret is taken out of the tools' answers, as it is and in base64, and out of nothing else: not in another
encoding, not in what a command sends out itself. That secret opens only this project's repositories, only through the
push rules below, and nothing once the Computer has ended.

---

## What it can reach

The virtual machine is in a namespace of its own, with network rules that let it reach the internet, the cluster's name
server and one port of the site (`CLUSTER_PORTS.computers`), and nothing else of the site, the cluster or the machines'
network: every private address is closed to it, and so are the addresses of the site's machines and the public address
hq sees the site's machine from, which behind a router is the router's own. hq sees none when it is on the same private
network as the site. Nothing reaches in: the site can't open a connection to a Computer, so the Computer asks and the
site answers.

That port (`door.ts`) answers four things:

| Request | What it is |
|---|---|
| `POST /enter` | The ticket once, for the SHA-256 of a secret the Computer made. Answers with its project, repositories and environment. The ticket is worth nothing afterwards |
| `/git/<workspace>/…` | Git's own protocol over HTTP: clone, fetch, push |
| `POST /work` | A request held for up to 25 seconds, answered with what the site wants done |
| `GET /carry/<id>` | One connection to an app in the Computer, upgraded; only one the site asked for, and only from the Computer it asked |

Every request but the first carries the secret. hq is asked about each of Git's. A released Computer may still fetch
and push while it saves its work; once it has ended, its secret opens nothing. hq's word on `POST /work` is kept for 10
seconds.

---

## The environment it is given

A project keeps its secrets and variables in environments (`hq/src/secrets/environments.ts`). What an app needs to run is
given to a Computer in plain, where agents and all they run can read it, so a Computer has one only where a project admin
turned on *Computers may use this environment* for it.

- **Turning it on takes the admin's password again** (`hq/src/auth/freshProof.ts`), good for five minutes in that browser.
  Turning it off takes none, and holds from the next Computer.
- **Chosen when the Computer is asked for**: the one there is, or, with several, the one that whoever asks names. Agents
  are told only of those Computers may have.
- **Decided when it enters.** hq reads the switch again as it reads the values (`environmentForComputer`), so one turned
  off in between is given to no one. The values are in the answer to `POST /enter`, which the site passes on without
  keeping or logging it, and each secret given is noted in that secret's own record of use.
- **In the Computer** (`furnish.mjs`) they are in files that only the user all its agents work as can read, on a disk
  that goes with it, and in the environment of every command an agent runs. A secret that is a file is one there, and
  its variable holds the path. A name the system itself needs, such as `PATH`, stays the system's.
- **A Computer that runs keeps what it was given.** hq says so once a value has changed since, or the switch is off; to
  have the new ones, release it and start another.

---

## Fetching and pushing

A push is served by the machine that keeps the project's files, in turn with what the site itself does to that
repository (`site/src/server/branches/gitServer.ts`). A push is refused whole, in words Git shows, when it would:

- change `main` or a tag, or delete a branch;
- move the branch of a task or a conversation, or one that no push from a Computer made;
- drop commits a branch had.

A site with hourly backups backs the project up right after a push.

**People see the branches it pushed** as they see any other. The site marks them as it lists a repository's branches, and
hq gives each a row the first time it is seen (`hq/src/branches/computerBranches.ts`), marked `fromComputer`. It is beside
the branch that the same work has on the site, and is never taken for that one, nor kept from the Computer's next push.
While the Computer is there, a merge leaves the branch open, and it can't be renamed or deleted.

**Saving** (`computer/system/usr/local/lib/agenthix/save-work.mjs`) pushes each branch with commits the project lacks,
and what is not committed as a last commit on its branch, made without touching the working folder. A branch the site
refuses is pushed beside it, under a name that starts with `saved-`. Ignored files and stashes are not saved.

---

## Opening an app that runs on one

A person opens it in a browser tab of their own, at an address of its own (`ComputerApp` in hq keeps one for each port).

1. The agent starts a server and calls `preview_computer_app` with its port. *Open preview* then appears in the
   conversation and on the project's Computers page.
2. A Member or Admin selects it. hq (`hq/src/computers/apps.ts`) asks the site to let them in (`computer.openApp`). The
   site tries the port first, so an app that doesn't answer is said in hq, and answers with a ticket good for one
   entrance within a minute.
3. hq signs an app ticket around it, and the browser posts that to the app's address. From there the bytes travel as
   every live app's do ([ADR-0169](../adr/adr-0169-live-apps-travel-through-relays.md)). The ticket names the Computer
   where another names a live preview (`appHolder`), so a relay knows nothing of Computers.
4. The site can't open a connection to the Computer. For each one it needs (`site/src/computers/carries.ts`) it gives the
   Computer a job. The Computer connects to its own port, dials `/carry/<id>`, and joins the two (`carry.mjs`). At
   most 64 are open for one Computer, and more wait.

The page is open for 15 minutes from each opening, then from *Open preview* again. A released Computer opens nothing.
It needs a preview address for the installation and no feature flag; the live previews of a code workspace keep theirs.

---

## The image

The Computer's image is a disk and a kernel in a container image, built, signed and pinned with the others and fetched
by a machine when it first starts a Computer. The cluster admits a virtual machine only from one of our signed images.
`scripts/images/start-test.sh` starts it on an emulated processor, so it needs no virtualisation to be tested. What a
real one can and can't reach is tested on a two-machine cluster, in `tests/cluster/`.

---

## On a Mac: an internal alpha

> **Used by the maintainers only.** It isn't intended for public use, and it isn't supported. No installation contains or
> starts it. It runs only from a checkout, with `scripts/dev/computers.sh`, beside a development hq and site of its own.

A Mac's Docker can't run a Computer, so a small program on the Mac does: **the helper**, `agenthix-computers`, in Swift
(`mac/`). It asks macOS for each virtual machine, from the same Computer image. This doesn't change
[ADR-0244](../adr/adr-0244-a-mac-runs-agenthix-in-docker-as-a-solo-setup.md) for any installed Mac: it runs Agenthix in
Docker and has no Computers.

**Today it is used only for development and debugging, on a single Mac.** It may become part of an app for the Mac later;
nothing about that is decided. Why it is a program of its own is
[ADR-0249](../adr/adr-0249-a-macs-computers-are-started-by-a-helper-on-the-mac.md).

- **It calls the site**, as nothing in the site can reach the Mac. The site listens on `CLUSTER_PORTS.computers`, on
  `127.0.0.1` unless `COMPUTERS_HELPER_LISTEN` names another address, which nothing here sets, and only when
  `COMPUTERS_HELPER_FOLDER` names the certificate and secret the two share, which only that script does. The helper
  accepts that one certificate, and proves it has the secret on every connection before the site reads anything else
  (`site/src/computers/helper/link.ts`).
- **What the site may ask** is whether there is room, start, list and end, and that a Computer has entered. The helper has limits of its own whatever it
  is asked (`Room.swift`): four Computers at the most; of the Mac's memory, what is left beside all that Docker may take
  and a quarter for the Mac; and of its disk, the 40 GB each may grow to, with a quarter free before one starts.
- **It may end one for the disk.** With under 10 GB free, it ends the Computer that wrote the most, without saving.
- **A connection that drops ends nothing.** The site then answers hq with an error, never with an empty list, so hq marks
  nothing lost. After an hour without the site the helper ends its Computers.
- **Each Computer is a process of its own**, in Apple's sandbox: it can open its own folder and no other file of the
  user's. It never has the secret.
- **What a Computer can reach** is decided by the helper for each connection (`Wall.swift`): TCP to public IPv4
  addresses, and its site's port. Private addresses, the networks the Mac is on, a VPN's included, and the home's own
  public address are refused.
- **When it stops, its Computers end** without saving. Release them in hq first.

It has no installer, update or removal, doesn't start at login and shows no icon. The program isn't signed by Apple, and
the script runs whichever Computer image it finds in the local Docker without checking a signature. How it behaves when
a Mac sleeps or changes network, and on Macs with an M1, M2 or Intel processor, hasn't been tried.

---

## Known limits

- **There is no screen to watch.** An agent works on a Computer by commands and files, and people see the app it runs. No
  one can watch its desktop, browser or terminal.
- **A Computer has its machine's type of processor.** What is built on one doesn't run on the other type unless it is
  built for it.
- **It isn't in any backup.** Only what it pushed is, with its project: every night on a site of one machine, and every
  hour on one of several.
- **It doesn't outlive its machine.** A machine that restarts or is lost takes its Computers along.
- **It goes first when a machine's disk is full.** With less than 1% of the disk free, Kubernetes ends what has the lowest
  priority first, and that is a Computer (`host/src/cluster/k3s.ts`, `host/src/cluster/siteRules.ts`). What wasn't pushed
  is then lost. A quarter of the disk must be free before one starts, which makes that unlikely.
- **Only Git carries work back.** A project with no Git workspace gets nothing back from a Computer, and what is outside
  its repositories, such as a database, is lost when it ends.
- **An app can be opened only where the installation has a preview address.**

---

## The decisions behind this

- [ADR-0240](../adr/adr-0240-a-site-is-one-or-more-linux-machines-run-as-one-k3s-cluster.md): a site is a K3s cluster
- [ADR-0241](../adr/adr-0241-isolation-on-kubernetes-uses-its-standard-pieces.md): isolation uses Kubernetes' own pieces
- [ADR-0243](../adr/adr-0243-a-computer-is-a-shared-vm-on-kubevirt-in-the-sites-pool.md): a Computer is a shared virtual
  machine
- [ADR-0246](../adr/adr-0246-a-computer-is-given-an-environment-only-where-a-project-admin-said-so.md): it is given an
  environment only where a project admin said so
