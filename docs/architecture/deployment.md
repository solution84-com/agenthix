# Deploying Agenthix

What an install puts on a machine, how it is reached, and what a machine admin does around it. It is written for
someone who knows Docker and has not worked on this codebase. Every machine that runs Agenthix runs one **host
service**, and everything else on the machine is run by it
([ADR-0107](../adr/adr-0107-the-host-service-alone-holds-a-machines-authority.md));
[host-management.md](host-management.md) is how the host service, the Fleet Console and hq work together. The user
guide's *Running Agenthix* pages (`docs/guide/running-agenthix/`) are the step-by-step version for a person
installing it.

## What runs where

```mermaid
flowchart TB
    subgraph A ["hq's machine"]
        HOST1["host: the host service, its state folder"]
        HQW["hq-web: one plain-HTTP port"]
        HQS["hq-server"]
        HQD[("hq-db")]
        RL["relay: hq's relay"]
        S1["site, site-db, agent containers"]
        HM["Fleet Console: 127.0.0.1, its published port"]
        FD["front door, optional: 80 and 443"]
    end
    subgraph B ["another machine"]
        HOST2["host"]
        S2["site, site-db, agent containers"]
    end
    P["People's browsers"] --> FD --> HQW
    HQW --> HQS --> HQD
    HQW -->|"the files address, the sites' lines"| RL
    RL -->|"hq's private network"| HQS
    S1 -->|"hq's private link network"| HQW
    HM -->|"hq's private link network"| HQW
    HOST1 -->|"hq's local port"| HQW
    S2 -->|"hq's address"| HQW
    HOST2 -->|"hq's address"| HQW
```

| Machine | Runs | Reachable from outside |
|---|---|---|
| hq's | the host service; hq (`hq-web`, `hq-server`, `relay`, `hq-db`); hq's site (`site-server`, `site-db`, agent containers); the Fleet Console; optionally a front door | `hq-web`'s one published port (7800 unless chosen otherwise), or the front door's 80 and 443 in front of it |
| Any other | the host service; its site | Nothing |

**Only hq listens on the network.** hq publishes one plain-HTTP port, served by `hq-web`, which serves the browser
app and forwards every server path to `hq-server`
([ADR-0067](../adr/adr-0067-hq-ends-at-one-plain-http-port.md)), and the files address and the lines sites dial to hq's
relay ([hq-address-and-front-door.md](hq-address-and-front-door.md#hqs-relay)). Sites, host services and the Fleet Console dial out to
it; agents dial their site over a private network ([ADR-0066](../adr/adr-0066-a-site-reaches-its-agents-over-a-private-network-per-boundary.md));
nothing dials a site, a host service or the Fleet Console. HTTPS is the job of a **front door**: the one web server on a
machine that holds ports 80 and 443 and the certificates — the machine's own, or one the host service runs.

**The supported setup is one hq and one site on a machine** ([ADR-0108](../adr/adr-0108-a-machine-carries-at-most-one-hq-and-one-site.md)); the install does not refuse a further installation, which runs for testing ([installing.md](installing.md#several-installations-on-one-machine)).
hq's machine always carries hq and its site, connected by a shared secret
([ADR-0070](../adr/adr-0070-hq-and-its-own-site-are-connected-by-configuration.md)); every further site is on a machine
of its own, added by a fleet admin in the Fleet Console
([ADR-0115](../adr/adr-0115-a-site-takes-part-when-a-fleet-admin-or-cloud-adds-it.md)). Outside hq's machine, a
machine carries a site or a relay, never both
([ADR-0154](../adr/adr-0154-a-machine-carries-a-site-or-a-relay-never-both-outside-hqs.md)); hq's relay is the only
relay today.

## What a machine needs

**Docker**, and nothing else: no clone of this repository and no build. A host service runs only published images it
has checked are signed by this repository's publishing workflow, for amd64 and arm64
([ADR-0117](../adr/adr-0117-a-host-service-runs-only-signed-published-images.md); `host/src/images/`). A development
build of the host service — version `dev`, built from a clone with `docker build -f host/docker/Dockerfile -t
agenthix-host .` — runs images built on the machine instead, and says their signatures were not checked. Building hq's
image on an Apple-silicon Mac needs Docker Desktop's Rosetta setting on, since its Wasp stage is fixed to Intel
(`hq/docker/Dockerfile`).

**On Linux, kernel 6.12 or newer, for agents.** Every command an agent runs goes through the agent image's launcher,
which contains it with the kernel's Landlock; keeping a command from signalling or tracing the harness needs Landlock 6,
which Linux 6.12 has (core's `landlock` module). Below it a site runs no agent at all, so `agenthix install`,
`agenthix console connect`, the site a Fleet Console starts, and every upgrade of hq or a site ask the kernel through
the agent image of the version they would run — after its signature is checked and it is fetched, before anything is
started, stopped or written — and refuse below 6, with the kernel found and the fix for the system Docker reports
(`host/src/install/landlock.ts`): Ubuntu 24.04's newer kernel (`linux-generic-hwe-24.04`), Debian 12's from
bookworm-backports, otherwise a kernel of Linux 6.12 or newer such as Debian 13's. On Docker Desktop the kernel is its
virtual machine's, and the fix is to update Docker Desktop. The site's own check before each agent run
(`site/src/agents/runtime/landlockCheck.ts`) stays as the last line of defence.

## Releases and the images they publish

How a release is built, proved and published is in [releases.md](releases.md).

## Installing

Starting the host service and `agenthix install`, the ports an installation publishes, several installations on one machine, a demo installation and the agent slice are in [installing.md](installing.md).

## Setup happens in hq

A new install is **not set up**: hq has no accounts, its sign-in page says so and where the link is. The first admin opens the link `agenthix install` printed (valid 24 hours; `agenthix hq invite-admin` makes
a new one, which withdraws the last, and hq also prints one in its log at every start without accounts). That makes their
account and opens **setup in hq**: their name and password, how the organisation reaches AI (Agenthix Cloud, or its own
model and voice providers with their keys), the organisation's name and time zone, and a last look. It cannot finish
without a working model provider, speech-to-text provider and text-to-speech provider. hq's state (**not set up**,
**setting up**, **set up**) is worked out from its data and never stored, and a mobile app reads it before sign-in
(`claimState`, `core/src/client/protocol.ts`).

The Fleet Console has no first run of its own and is not where setup happens: it is installed with hq, is reached once the
account exists, and signs in with that account's fleet admin role. Setup asks nothing of the machine's admin beyond the
link. For a machine with no browser, `agenthix provider add|list|remove` puts the organisation's providers in place from the
terminal (the key is asked for there, never typed on a command line); setup then finds them, and opens at the first step
whose need is unmet. Providers are the organisation admin's after that, in the admin area, and not the fleet admin's:
hq reads no provider key from its own environment at start. What setup asks and writes is
[setup](../concepts/setup/setup-flow.md).

## hq's address

hq's address, its files address and hq's relay are in [hq-address-and-front-door.md](hq-address-and-front-door.md).

## In front of hq

Front doors and live previews are in [hq-address-and-front-door.md](hq-address-and-front-door.md#in-front-of-hq).

## The Fleet Console

The fleet admins' screens, started by `agenthix install` on hq's machine
([host-management.md](host-management.md#the-fleet-console-and-how-hq-relays-it)). It runs on a Docker network of its
own, `agenthix-console`, which nothing else joins, and **Docker publishes its port to `127.0.0.1` of the
machine only**, 7801 unless the machine admin chose another (`agenthix console port <port>` changes it) (`host/src/compose/console.ts`) — except on a machine Agenthix Cloud runs, where, while Cloud has remote
access on, the host service publishes one more port (1024 to 65535) for the length of that access, and the Fleet Console
ends TLS there and answers only the addresses Cloud allows ([cloud-controller.md](cloud-controller.md#remote-access-on-a-machine-cloud-runs)).
Inside, it accepts a connection from the loopback side only from that network's gateway. On
Docker Desktop the published port reaches the computer, so a browser there opens it. From anywhere else, use an SSH
tunnel:

```sh
ssh -L 7801:127.0.0.1:7801 <hq's machine>
```

then open `http://127.0.0.1:7801` (or the port chosen) and sign in with an hq account that holds the fleet admin role. It may run on another
machine instead, even a fleet admin's own computer: `agenthix hq console-code` on hq's machine, then
`agenthix console install <hq address> <code>` there.

## A further site

On a new machine, start the host service as [installing.md](installing.md) says — but do not run `install`, which is for hq's machine. A fleet admin
chooses **Add a site** in the Fleet Console and gets a one-time code; the machine admin runs
`agenthix console connect <hq address> <code>`, compares the fingerprint it prints with the fleet admin, who confirms;
the host service then starts the site, under the name the fleet admin gave it, and it takes part at once
([host-management.md](host-management.md#adding-a-site-and-leaving)). `agenthix console disconnect` takes it out
again, at once.

**hq's address must be reachable from the site's machine.** Each site and host service dials the address hq gave, and
refuses a plain `http://` address that is neither on the machine nor on a private network
(`site/src/server/control/hqUrlPolicy.ts`): use hq's `https://` address across the internet.

## Capacity

A site starts at most a set number of agent containers at once, each with a memory, processor and process ceiling:
**5 containers of 8 GB, 2 processors and 4096 processes** until set otherwise (`DEFAULT_CEILINGS`,
`host/src/figures/figures.ts`). A run beyond that waits for a slot, and hq says it is waiting. `agenthix capacity set`
on the machine, or *Change capacity* in the Fleet Console, changes them, and refuses ceilings whose containers could not
all fit the machine's memory at once. Size them from a measurement of your own heaviest work:

```
containers at once  =  (machine memory − OS − hq and the databases − the site)  ÷  peak memory per run
```

**In a cluster, memory limits it too.** Each agent container sets aside 512 MB of its machine's memory, and one that finds
none waits, however many the ceiling allows. Kubernetes counts only what runs in it, so each machine keeps memory back for
the rest: 2 GB on the first, for hq, the databases, K3s and the system, 768 MB on each further one, and never more than
half (`MEMORY_KEPT`, `host/src/cluster/k3s.ts`). Each further machine sets aside another 160 MB on the first, where the site
works on its files. Measured on a first machine: everything but the agents took 1.5 GB when idle, and
2.2 GB with six agents of about 450 MB each at work and 100 tasks waiting, what Kubernetes counts of it included.

An agent may take more than it set aside, up to its ceiling, so a small machine can still run out. Linux then ends a
program to free memory, and a run whose program it was fails. The site, its database, the server of a machine's files and
the check of images' signatures are ended only after every agent. Each has the priority class `system-node-critical`
(`NEEDED_HERE`, `host/src/cluster/k3s.ts`), without which Kubernetes would let the site go first. When one of them starts
on a machine with no room left, it may also end a run to get it.

Watch an agent container while a representative task runs (`docker stats --no-stream`) and take the highest memory
use. The defaults have not been measured on a deployment machine.

## Status, logs and getting back in

| On the machine | Does |
|---|---|
| `agenthix status` | Every hq and site on the machine, each in a sentence that ends in what to do next |
| `agenthix hq logs [<part>]`, `agenthix site logs [<part>]` | Recent log lines of hq-server, the relay, hq-web, hq-db, or the site and site-db |
| `agenthix hq invite-admin` | On a fresh install, a link for the first account; once hq has people, an organisation admin invitation for when none can sign in |
| `agenthix provider add <vendor>`, `list`, `remove <vendor>` | The organisation's model and voice providers, from hq's machine: the key is asked for at the terminal and sent over hq's control socket, checked with the vendor before it is stored, and recorded as the machine admin's |
| `agenthix hq reset-password <user>` | A one-time link, valid an hour, to set that person's password |
| `agenthix hq fleet-admin [--remove] <user>` | Gives that account the fleet admin role, or takes it away; how the role comes back when no fleet admin is left |
| `agenthix help [<command>]` | Every command, or one in detail (`host/src/cli/commands.ts`) |

hq keeps no email address and sends no email, so every way back in is an admin in the app or a command on hq's machine.
The `hq …` commands reach hq through a Unix socket inside the `hq-server` container that only `docker exec` reaches
(`host/src/hq/control.ts`, `hq/src/auth/machine/`); each is recorded as made on hq's machine and announced.

Each service keeps its own log, as files that roll each day and at 10 MB, kept for 7 days or 100 MB: hq's in `logs/`
inside its storage volume, a site's in `logs/` inside its data folder
([ADR-0106](../adr/adr-0106-each-service-keeps-its-own-logs.md); [logs-and-diagnostics.md](logs-and-diagnostics.md)).
Fleet admins also read them in hq, under **Manage organisation › Infrastructure › Logs and diagnostics**.

## Upgrading and backing up

Both are the host service's ([maintenance-backups-and-moves.md](maintenance-backups-and-moves.md#maintenance-changes-now-or-at-a-set-time)):

- **Upgrades:** `agenthix hq upgrade` or `agenthix site upgrade`, now or `--at` a time, or from the Fleet Console's
  *Maintenance*. Members are told, runs pause, a sealed backup is taken first, and a version that does not come up
  healthy within 10 minutes is rolled back. Fixes apply by themselves in the maintenance window
  (`agenthix upgrades`). `agenthix upgrades host` moves the host service itself, through its launcher. The Fleet
  Console beside HQ moves with HQ once HQ passes its health check, and one on a machine of its own follows its host
  service's version when that host service starts on a newer one. An
  installation of `0.1.0-alpha.5` or earlier can't be upgraded: each app's migrations were squashed into one before
  `v0.1.0`, so it is installed again, fresh. Every installation from then on upgrades with its data.
- **Backups:** every machine backs itself up, sealed, each night at 02:00 machine time. `agenthix backup location
  <path>` adds a copy in a folder of your choosing — set only on the machine — and `agenthix backup export` writes one
  sealed to a key shown once. (A machine Agenthix Cloud runs has its location set by Cloud, to an S3-compatible store,
  and no folder can then be set.) **Keep the key**: a backup cannot be read without it, and hq's backup holds the
  `SECRETS_MASTER_KEY` without which the keys and logins hq saves, and the words of every conversation, cannot be read.
- **Restoring on a new machine:** `agenthix restore --from <folder or file>`, on a machine where nothing runs yet.

## What an install leaves on a machine, and what removes it

Everything the host service makes is named from the install's recorded namespace (`agenthix` by default;
`host/src/state/namespace.ts`), and `agenthix uninstall` removes all of it by those names
(`host/src/lifecycle/uninstall.ts`, `uninstallSteps.ts`). It is refused while hq or a site is on the machine, running
or suspended — `agenthix hq erase` or `site erase` first, which keeps a final backup for 30 days — and an erased one
still in the bin is purged only when its address or name is typed. A step that fails is reported and the rest run;
running it again removes what is left.

| What the install leaves | Name | Removed by |
|---|---|---|
| hq, its site and the front door: containers, networks and volumes | compose projects `<ns>-hq`, `<ns>-site`, `<ns>-front-door` | `hq erase`, `site erase` (`compose down --volumes`); the uninstall sweeps any left by label |
| The agents a site started, and their networks | group `<ns>-agents`, by the `com.docker.compose.project` label | `site erase`, `hq erase`, the uninstall |
| The Fleet Console and its keys | compose project `<ns>-console`, volume `<ns>-console-state` | the uninstall (on hq's machine; one installed elsewhere is refused until it is moved or removed with `console remove`) |
| The agent protections | nftables table `inet <ns>_agents` | the uninstall, which first stops the host service putting it back |
| The install's networks | `<ns>-console`, `<ns>-hq-internal`, `<ns>-site-internal`, `<ns>-edge`, `<ns>-hq-link` | erase, with their projects; the uninstall, by name |
| The images it fetched | the published images, and the database's and front door's by their digests | the uninstall, never forced, so one another container uses stays; a development build fetched none and removes none |
| The host service: its container, launcher and the one kept during a switch | `<ns>-host`, `<ns>-host-launcher`, `<ns>-host-previous` | the uninstall; its own container last, by a helper `<ns>-host-uninstall` started from its image (`host/src/launcher/uninstall.ts`), which then removes itself |
| The figures volume | `<ns>-host-figures` | the uninstall's helper, once the host service's container is gone |
| The state folder: settings, secrets, keys, backups, exports and the bin | `~/.agenthix`, or wherever `/state` is mounted from | the uninstall's helper, given the folder alone, empties it (the person removes the empty folder), only when it records this namespace and holds nothing but the entries the host service writes (`STATE_FILES`, `STATE_FOLDERS` in `host/src/launcher/uninstall.ts`, checked against the code by `stateEntries.test.ts`); a folder holding anything else is left whole, and what else it holds is reported |

Not removed: the backup location, which is the person's own, and the host service's image, which the helper runs from;
the uninstall prints the `docker image rm` that removes it.

## What a site can reach, and who can act as it

Accepted limits of the current design. Each says what happens, why it is accepted and what would change it.

### Agents keep internet access

The host service's agent protections block agents from the machine's own ports, ports other containers publish, and the
cloud providers' metadata addresses, and a site starts no agent until they hold
([host-management.md](host-management.md#the-host-service)). They leave ordinary internet access, so an agent that
follows an instruction planted in what it reads can send what its project holds to an internet address. An egress
proxy with a per-project allow-list is queued as later work.

A site run without the host service — from `site/compose.yml`, or in development — has no protections and keeps its
own ceilings (`site/src/server/host/hostFigures.ts`).

### A site's machine credential has no lifetime

A site's machine credential has no expiry, by design: anyone who holds it is that site as far as hq can tell. The site
keeps it encrypted in its own database, the host service keeps it in its state folder, and a site's backup carries it
([ADR-0119](../adr/adr-0119-a-sites-backup-carries-its-authority.md)), so the machine and the backup's key are the
protection. Recovery is disconnecting the machine in the Fleet Console, which removes the credential at hq.

### A site can report a person's refreshed subscription credential

A person's subscription credential is refreshed while a run uses it, and the site running it reports the refreshed
credential to hq. hq checks that the placement names that site and that the expiry only increases
(`hq/src/sites/credentialRefresh.ts`); it does not check that a run acted as that person. A compromised site could
therefore replace such a person's stored subscription with another account's, and the replacement persists after the
site is removed. The exposure is limited to the people whose storage that site holds, and such a site already sees their
token whenever it runs for them.

### hq keeps only a hash of an invite

An invite's link is shown once, when it is created, and hq stores only a hash of its token. A lost link cannot be shown
again: revoke the invite and issue a new one.

## Without the host service

`hq/compose.yml`, `site/compose.yml` and `front-door/` build the images from a clone and run them with `docker compose`.
They serve development of the images; nothing above — signed images, protections, backups, the Fleet Console — applies
to them, and a further site cannot join an hq that way, since only the Fleet Console adds one.
