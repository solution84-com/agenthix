# Host Management

How the machines that run Agenthix are looked after: the **host service** on every machine, the **Fleet Console**
that fleet admins use, the signed commands hq passes between them, and what they do together — adding a site,
maintenance, backups and restoring, moves, and noticing a machine that stops answering. Read
[the architecture overview](README.md) first; [deployment.md](deployment.md) says what an install puts on a machine,
and [machines-and-the-fleet.md](machines-and-the-fleet.md) every credential involved.

```mermaid
flowchart TB
    FA["Fleet admin, in a browser on the Fleet Console's machine or through an SSH tunnel"] -->|"127.0.0.1, its published port, hq sign-in with the fleet admin role"| HM
    MA["Machine admin, on a machine"] -->|"docker exec: the CLI, agenthix …"| HS1
    subgraph M1 ["hq's machine"]
        HM["Fleet Console: the console site"]
        HQ["hq"]
        DS["hq's site"]
        HS1["host service"]
    end
    subgraph M2 ["another machine"]
        HS2["host service"]
        S2["site"]
    end
    HM -->|"console link: signed, sealed commands"| HQ
    HS1 -->|"host link"| HQ
    HS2 -->|"host link"| HQ
    S2 -->|"control channel"| HQ
    DS -->|"control channel"| HQ
    HS1 -->|"Docker: runs hq, its site, the Fleet Console"| DS
    HS2 -->|"Docker: runs the site"| S2
```

Every arrow points from the side that opens the connection. **Only hq's port listens on the network**: the host
services, the sites and the Fleet Console all dial out to it, and the Fleet Console's screens answer on `127.0.0.1` of
its own machine alone. Two exceptions belong to a machine **Agenthix Cloud runs**, which has Cloud's controller in
place of a Fleet Console ([cloud-controller.md](cloud-controller.md)): its host service also dials out to Cloud, and while
Cloud has remote access on, the Fleet Console there answers on one more published port, to the addresses Cloud allows.

---

## Who holds what

| Part | What it is | Authority |
|---|---|---|
| **Host service** (`host/`) | One container, `agenthix-host`, on every machine that runs Agenthix. Installs, starts, stops, upgrades, backs up, restores and erases hq and the site there, holds the machine's capacity and applies the agent protections | **The only authority over its machine** ([ADR-0107](../adr/adr-0107-the-host-service-alone-holds-a-machines-authority.md)). Acts only through a closed set of operations |
| **CLI** | The host service's own command, `agenthix …`, run as `docker exec -it agenthix-host agenthix …` | Whoever can use Docker on the machine — the **machine admin**. Not an account in Agenthix |
| **Fleet Console** (`console/`, screens in `console-web/`) | The fleet admins' portal: a site of its own kind, the *console site*, that dials out to hq and runs no agents | None of its own: everything it does, a host service does, asked by a command it signs ([ADR-0109](../adr/adr-0109-the-host-manager-is-a-site-that-signs-its-commands.md)) |
| **hq** | The organisation's control plane | The organisation's, **and none over machines**: it relays the Fleet Console's commands but cannot read or make one, and shows each site's state read-only |
| **Fleet admin** | A role on an hq account (`User.fleetAdmin`) | Signing in to the Fleet Console, and so asking host services to act ([ADR-0110](../adr/adr-0110-fleet-admin-is-a-role-on-hq-accounts.md)) |
| **Agenthix Cloud's controller** | The hosted service's own identity, pinned by a host service when the machine enrolls with Cloud. Only on a machine Cloud runs | The machine admin's, **for that machine alone**, over a link of its own that never passes through hq ([ADR-0130](../adr/adr-0130-cloud-features-are-gated-by-their-own-conditions.md), [cloud-controller.md](cloud-controller.md)). A machine has one controller: a Fleet Console's or Cloud's |

**The supported setup is one hq and one site on a machine** (several installations are allowed for testing, [installing](installing.md#several-installations-on-one-machine)); hq's machine carries hq and its site
([ADR-0108](../adr/adr-0108-a-machine-carries-at-most-one-hq-and-one-site.md)). A second organisation is a second
machine.

---

## The host service

It runs as the container `agenthix-host`, with the machine's Docker socket, a state folder mounted at `/state`, a figures
volume, the machine's network and `NET_ADMIN` — the command is in [installing.md](installing.md). Its
program is `host/src/main.ts`; the CLI is `host/src/cli/main.ts`, with every command a row of `host/src/cli/commands.ts`.

- **Two sockets, and nothing else listens** (`host/src/sockets/`). The **owner socket**, `/run/host/owner.sock`
  inside the container, takes every operation and is reached only through `docker exec`. The **figures socket**, in
  the figures volume, which the site mounts read-only, answers `figures.read` and nothing else.
- **A closed set of operations.** Every request passes `parseOwnerRequest` (`host/src/owner/requests.ts`): core's
  `parseHostRequest` (`core/src/host/operationParse.ts`) plus the few operations that stay on the machine, such as
  setting the backup location. Nothing is passed through to Docker, a shell or a file; Docker is driven only by
  `host/src/docker/`, with argument lists the host service builds.
- **Everything it runs is a compose project** it writes from its state folder (`host/src/compose/projects.ts`,
  `console.ts`), from images whose signatures it checked first (below).
- **It records one installation** in `installation.json` in its state folder (`host/src/state/installation.ts`): the
  namespace, the two ports the installation publishes (HQ's and the Fleet Console's) and its agents' address range. The
  ports are chosen at the commands that install the parts, kept from then on, and carried over the host protocol where a
  move or a restore gives a machine its ports (`install` and a move received carry `hqPort` and `consolePort`). One check (`host/src/install/portCheck.ts`) stands before everything that publishes a port;
  [installing.md](installing.md#the-ports-an-installation-publishes) describes it.
- **Every name it stores comes from the install's recorded namespace** (`host/src/state/namespace.ts`): recorded
  once, `agenthix` today, and from then on the source of every container, compose project, network, volume, label and
  database name, so a later rename of the product breaks no install. What a person reads comes from core's
  branding module (`core/src/naming/branding.ts`).
- **Its state folder is readable by its owner only** (`host/src/state/folder.ts`): settings and secrets of what it
  runs, the machine's capacity, nightly backups and their key, scheduled changes, its own keys and its credentials to
  hq and the Fleet Console.

**Capacity.** The host service holds the machine's ceilings for agent containers — memory, processors and processes
per container, and containers at once (`HostCeilings`, `core/src/host/figures.ts`; `capacity.set`,
`host/src/figures/capacity.ts`) — and refuses ceilings that cannot fit the machine. The site reads them from the
figures socket every 30 seconds (`site/src/server/host/hostFigures.ts`) and applies them to every container it starts;
hq and project policy may only narrow them.

**Agent protections** (`host/src/protections/`). Firewall rules in an nftables table of the host service's own block
traffic from the agents' address range to the machine's own ports, to ports other containers publish, and to the
cloud providers' metadata addresses (`METADATA_ADDRESSES`, `rules.ts`). They are applied at start and checked every
minute, have no setting, and allow no exception. On Docker Desktop they are applied inside its virtual machine, where
the containers run. **A site the host service runs starts no agent until they hold** (`AgentContainerManager.ts`);
ordinary internet access stays.

**Signed images.** Every image is published by one workflow (`.github/workflows/publish-images.yml`), for a version
tag, and signed with Sigstore's keyless signing. The host service checks each signature with `cosign` before it
fetches anything, then fetches by the digest the signature covers (`host/src/images/signatures.ts`,
`published.ts`; [ADR-0117](../adr/adr-0117-a-host-service-runs-only-signed-published-images.md)). A pre-release
(`-alpha.N`, `-beta.N`, `-rc.N`) is checked against its own tag's run. While the image packages are private, a staging machine
pulls them with a registry credential of its own, kept apart from the machine's Docker configuration
([ADR-0131](../adr/adr-0131-a-machine-may-pull-private-images-with-registry-credentials.md);
[releases.md](releases.md)). A development
build, with no published version, runs images built on the machine and says the check was not made.

**Its own version, and the version it gives.** The host service learns its version once, at start, from the image
reference its container was started from, never from a label or a number built into the image
(`host/src/images/ownVersion.ts`). A host image of the trusted publisher by a published version's tag (with or
without `@sha256:…`) is that version once that version's signature checks and the image running is the one signed; a
failed check stops it with what to do. A local build's name, a bare digest, and a start given no Docker socket are
`dev`. The image that passed is recorded by its id in `launcher/image.json`, so a start without network trusts the
same content again, and the launcher, run from the same image, reads its version there. It then writes the version
into the environment of each compose project it starts, beside the image it picked: `APP_VERSION` for hq's server and
the site, `CONSOLE_VERSION` for the Fleet Console, and nothing for `dev`
([versioning.md](versioning.md#the-product-version)).

**Replacing itself.** A container cannot replace itself, so the host service's image carries a **launcher**
(`host/src/launcher/`): the host service checks and fetches its new image, then starts the launcher, which swaps
the container and puts the old one back if the new one does not answer within 3 minutes
([ADR-0118](../adr/adr-0118-a-host-service-replaces-itself-through-a-launcher.md)).

---

## The Fleet Console, and how hq relays it

The Fleet Console is a plain Node server (`console/src/`) serving its JSON API and the built screens of `console-web/`.

**It is reached on its machine's `127.0.0.1` only, at the port the installation publishes it on (7801 unless chosen otherwise; [ports.md](ports.md)),** bar the one exception on a machine Agenthix Cloud runs
([cloud-controller.md](cloud-controller.md#remote-access-on-a-machine-cloud-runs)). It runs on a Docker network of its own that nothing else
joins; Docker publishes its port to the machine's loopback only, and it accepts a connection only from that
network's gateway, read inside its container at start (`console/src/net/containerNetwork.ts`). Every request also
passes `console/src/http/guards.ts`: the Host header names the loopback, no other origin, and a session needs both its
HTTP-only cookie and its CSRF token header. On hq's machine it also joins hq's link network, to dial hq-web, and
answers nothing there. A fleet admin elsewhere reaches it through an SSH tunnel.

**Sign-in is hq's.** The Fleet Console has no accounts. It asks hq over its link whether a username and password sign
in (`signIn.check`, `hq/src/fleet/signInCheck.ts`, held to hq's sign-in limit) and lets in only an account holding the
fleet admin role. A session ends after an hour unused, after twelve hours in any case, and as soon as hq says the
person no longer holds the role, which is asked again every minute (`console/src/auth/`). While hq does not answer,
nobody can sign in.

**Two links to hq, and a relay between them.**

| Link | Path on hq | Opened by | With |
|---|---|---|---|
| Console link | `/console-link` | The Fleet Console | On hq's machine, `HQ_CONSOLE_PAIRING_SECRET`; elsewhere a lasting credential it got for a one-time code (`hq/src/fleet/consoleCredential.ts`) |
| Host link | `/host-link` | Each host service | Its machine credential, or once while it joins, the lookup derived from its one-time code (`hq/src/fleet/relay/hostLinkServer.ts`) |

Over them pass **envelopes** (`core/src/host/envelope.ts`): each signed with the sender's Ed25519 key, sealed to the
recipient's pinned X25519 key with AES-256-GCM, and fresh — an id, a send time and an expiry, with replays refused.
hq looks only at an envelope's header, to route it (`hq/src/fleet/relay/frames.ts`), and passes it only between a host
service and the Fleet Console it pinned (`relayHub.ts`); anything else is answered `relay.undeliverable`. **hq can drop
a command, but cannot read it, alter it or make one.** A host service opens an envelope only against the one Fleet
Console it pins, and takes its request through `parseHostRequest` alone, never the owner socket's machine-only
operations (`host/src/link/envelopes.ts`).

The Fleet Console also asks hq a closed set of things of its own over its link (`ConsoleLinkMethods`,
`hq/src/fleet/consoleMethods.ts`): signing in, the fleet admins, recording what fleet admins did (`activity.record`,
kept in hq's `FleetActivity`), adding and removing a site's credential, the facts about silent machines below, and hq's relay as HQ's page shows it
(`relay.facts`: its files address, whether it is answering, the sites holding a line, open streams and traffic;
[files-and-relays.md](files-and-relays.md#hqs-relay)).

**Where it runs.** On hq's machine by default, started by `agenthix install`. It may move to another machine — even a
fleet admin's own computer — with `agenthix hq console-code` on hq's machine and `agenthix console install` on the
other. The running Fleet Console makes that code, and every machine moves to the new Fleet Console's key only on a
certificate the Fleet Console it already pins signed, so hq, which never sees the code, cannot make a machine pin a key
of its own (`console/src/handover/`, `hq/src/fleet/handover.ts`, `host/src/link/handover.ts`). If the Fleet Console is
lost, `hq console-code --no-machines` starts a new one with none, and each machine connects to it again.

**Agenthix Cloud.** Two separate things connect to Agenthix Cloud, the hosted service from the makers of Agenthix:
a machine Cloud runs enrols with Cloud's controller ([cloud-controller.md](cloud-controller.md)), and an organisation's hq
connects to Cloud ([cloud-connection.md](cloud-connection.md)), which an organisation admin starts from hq.
No blanket flag gates either: each feature is governed by its own condition (this machine enrolled with Cloud, this
HQ connected, the person's account linked), and until that is true it says so where it runs and does nothing else
([ADR-0130](../adr/adr-0130-cloud-features-are-gated-by-their-own-conditions.md)). A feature held back at a release
ships behind a flag of its own, with a stage, listed in `core/src/shared/featureFlags.ts`
([feature-flags.md](feature-flags.md), [ADR-0172](../adr/adr-0172-a-flag-has-a-stage.md)). Still scaffolds, answering that the
organisation is not connected: remote access through Cloud's relay for a self-hosted Fleet Console, the authenticator
code's setup on the Fleet Console, a fleet admin's own Cloud sign-in to it, and the listing of Cloud's sites and fleet
admins there (`console/src/http/routes/cloud.ts`).

**The host protocol.** Every link between a host service or the Fleet Console and hq (and Cloud's host link) is
versioned as the host protocol, `HOST_PROTOCOL_VERSION` (`1.1`, `core/src/host/relay.ts`), stated in the
`X-Host-Protocol-Version` header when the link is dialled. It follows the same rule as the site protocol
([control-channel.md](control-channel.md#protocol-versions)): two sides work together on one major, and a peer on
another is answered `426` with the receiver's own version, so each side can say which of the two must upgrade.

---

## Agenthix Cloud's controller

Agenthix Cloud's controller, and remote access on a machine Cloud runs, are in [cloud-controller.md](cloud-controller.md).

---

## Adding a site, and leaving

```mermaid
sequenceDiagram
    actor FA as Fleet admin
    participant HM as Fleet Console
    participant HQ as hq
    participant HS as New machine's host service
    actor MA as Machine admin
    FA->>HM: Add a site
    HM->>HQ: open a join with the code's lookup
    HM-->>FA: one-time code, 12 characters, 1 hour
    FA-->>MA: the code, by any means
    MA->>HS: agenthix console connect <hq address> <code>
    HS->>HQ: /host-link with the lookup; its identity, its name, a binding only the code can make
    HQ->>HM: the machine's half, passed on
    HM-->>FA: the machine's name and fingerprint
    FA->>HM: confirms, having compared the fingerprint with the machine admin
    HM-)HS: pinned; the host service pins the Fleet Console and gets its machine credential
    HS->>HS: starts the site with a credential it made
    HM->>HQ: registers the credential's hash; the site takes part
```

The code (Crockford base32, 60 bits; `core/src/host/join.ts`) yields two values: a lookup, which hq is given to admit
the machine, and a binding key, which hq never sees. Each side proves its key under the binding, so hq, which relays
the join, can neither join a machine of its own nor swap one in (`core/src/host/crypto/join.ts`). **hq accepts and
removes a non-default site's credential only from the Fleet Console** (`hq/src/fleet/siteCredentials.ts`), or for a
site Agenthix Cloud runs, from Cloud's controller through the host service on hq's machine (`hq/src/fleet/cloudSites.ts`,
[cloud-controller.md](cloud-controller.md); [ADR-0115](../adr/adr-0115-a-site-takes-part-when-a-fleet-admin-or-cloud-adds-it.md));
the host service made the credential and hq keeps only its hash. hq's own site still joins by its pairing secret
([ADR-0070](../adr/adr-0070-hq-and-its-own-site-are-connected-by-configuration.md)).

**Disconnecting** works from either side. `agenthix console disconnect` on the machine forgets the Fleet Console's pin
and the machine credential first, so it takes effect even when nothing else answers, then tells hq the machine left
(`host/src/link/manage.ts`; `POST /api/v1/hosts/leave`, `hq/src/sites/machineLeaveApi.ts`); its site leaves with its
own credential. hq lists the machine as *left by itself* and asks fleet admins to remove it. **Disconnect** in the
Fleet Console does the same from the other side. hq's machine cannot be disconnected; hq moves first.

**A machine added to a site** joins by the same code and the same confirmation, then becomes part of that site's cluster
instead of starting a site of its own ([ADR-0240](../adr/adr-0240-a-site-is-one-or-more-linux-machines-run-as-one-k3s-cluster.md)).
The Fleet Console runs the steps (`console/src/join/addMachine.ts`), each a signed request to one of the two host
services (`host/src/cluster/joining.ts`):

```mermaid
sequenceDiagram
    participant FC as Fleet Console
    participant H1 as First machine's host service
    participant H2 as New machine's host service
    FC->>H2: what are you?
    H2-->>FC: processor, address, version, or why it can't
    FC->>H1: let it in
    H1->>H1: opens its firewall to that one address, makes a token for 30 minutes
    H1-->>FC: the token, sealed for the new machine alone
    FC->>H2: join with this
    H2->>H2: closes itself to all but the site's machines, installs K3s, joins
    FC->>H1: is it there?
    H1->>H1: waits until it is ready at that address, then lets work onto it
```

- **The cluster's lasting token never leaves the first machine.** The one it hands out works for 30 minutes, and
  neither the Fleet Console nor hq can read it.
- **Nothing is placed on the new machine until the first has seen it**, ready and at the address it was let in from.
- **All traffic between the machines' pods is encrypted** (WireGuard), and each machine's firewall opens the cluster's
  ports to the site's other machines only.
- **The machines must reach each other at fixed addresses**: one local network, or a private network that joins them.
  A machine whose address changed says so in its figures (`host/src/cluster/machineWatch.ts`). A site of one machine
  follows its new address by itself; one of several can't, and says what to do.
- **Refused in words, with nothing changed:** a Mac, a machine that already runs hq or a site, an older kernel, another
  type of processor, another version, or an address the machines can't reach each other at.

**Taking a machine out** first moves the projects whose files are on it to the others
([storage-and-placement.md](storage-and-placement.md#a-site-of-several-machines)), which can take hours. The first
machine closes it to new work and marks it in the cluster, which the site acts on; the Fleet Console asks every 15
seconds how far that is (`host/src/cluster/leaving.ts`, `console/src/join/leaving.ts`), and a fleet admin can keep
the machine after all. Before they confirm, they see each project with its size and where it would go, or that the
others lack the space, which keeps them from confirming (`whereTheyWouldGo` in `site/src/server/homes/homeUpkeep.ts`). It
stays, with the reason, when the others lack the space by then, and when a project could not be moved in two tries,
which the reason names. Runs still on it get ten minutes to
end, and are then started again elsewhere. Once its projects have moved, the Fleet Console has hq release the Computers
on it, and those that can save their work are waited for without a limit. When one can't, or the machine isn't
answering, the machine stays, until a fleet admin selects *Remove it anyway…*
([computers.md](computers.md#its-machine-leaves-the-site)). Then the first machine forgets it and every other machine
closes to its address; the machine itself, when it answers, removes the cluster.

**A machine leaves only once it is empty.** While it answers, the first machine waits until the old copy of every project
that moved is gone, and then looks into the machine's own folder, over its mount. It refuses when files of a project are
there that no list names, or when it can't look. It goes only after a backup of the site's first machine as it is now
(`host/src/backups/beforeOneMachine.ts`): the one before still names the machine as its projects' home, and a site restored
from it could never open them. While others stay, that is the first machine's hourly backup, on one of them. For the last
further machine it is a backup of the site itself, which has no hourly ones from then on. When the backup fails, the machine
stays, with the reason. No machine is taken out
while the site is being restored.

A machine that is lost is taken out the same
way, without waiting for it, once no project's home is on it and the loss of any Computer there was accepted: its
projects are first restored on the others
([maintenance-backups-and-moves.md](maintenance-backups-and-moves.md#hourly-backups-of-a-site-of-several-machines)). A
site on several machines is moved, or its first machine erased, only once the others are out. `agenthix uninstall` on a
further machine is refused while the machine is in its site, unless its own name is typed, for a site that is gone for good.

**What was asked is kept until the site says how it ended.** An answer can be lost on the way, so the Fleet Console
never takes silence, or an error half-way, for a yes or a no (`console/src/join/leaving.ts`):

- **Each membership has an id of its own.** The Fleet Console makes it before it asks the site to let a machine in, and
  makes a new one each time, also for a machine that comes back. Every later request about the machine carries that id,
  never its name in the cluster, which another may be given once it is free. A joining that failed half-way is taken back
  by it too, and never makes the machine one of the site's, also when the site says no to taking it back.
- **An id that the site doesn't know doesn't mean yet that the machine is out.** A Fleet Console restored from a backup
  may hold the id of an earlier time. So it asks the first machine which machines the site has
  (`console/src/join/whoIsIn.ts`). When the machine is among them, the Fleet Console takes over the id it has now, and
  removes nothing until a fleet admin asks again.
- **The last press counts.** *Remove* and *Keep it in the site* are written down before the site is asked, each with a
  number higher than the one before. The first machine does nothing for a number lower than one it has seen, and looks
  once more before it takes the machine out. A machine that is out by then stays out, and the person is told.
- **Only the site ends it**: it says that the machine is out, or that it stays. A first *Remove* that never reached the
  site, or met it busy with another machine, changed nothing, which the person is told at once. Otherwise the Fleet
  Console asks again every 15 seconds, also after a restart of its own, and once the first machine is back when that was
  away. A handover to another Fleet Console carries it over.
- **Nobody waits without being told.** When the site has not answered for two minutes, the machine's page says since
  when, and that it isn't known how far the machine is. After ten minutes the machine needs attention on the Dashboard
  and the site's page too. It ends when the site answers, or when its first machine is out of the fleet.
- **The machine itself is the last to check.** It clears what the site put on it only for the joining it is in, whose id
  came sealed in its invitation, and never while a Computer runs on it whose work a fleet admin didn't choose to lose
  (`host/src/cluster/computersHere.ts`). It reads that from its own processes, so it needs neither the site nor the
  cluster, and refuses when it can't look. A machine that is out but refuses, or is away, is *not cleared*: its page says
  why, and it is asked every 15 seconds (`console/src/join/leftBehind.ts`). `agenthix uninstall` on the machine clears it
  regardless, after it has named the Computers that run there and the project files that may be nowhere else.
- **A machine that holds anything of an earlier site joins none and starts none** (`host/src/cluster/held.ts`). This is
  asked of the machine itself, at every way in: before it is let in and again before it joins, before a site is
  installed or comes back from a backup, and before one is moved to it. What counts is its own record, K3s of this
  installation, and a Computer that runs, so it holds too for a machine whose host service was installed anew without
  its record, and for a joining that was cut off half-way. The refusal says whether a Computer runs there and how to
  clear the machine. The first machine of a site goes on with its own cluster when that site is installed or restored
  there again.
- **Nothing else is done with a machine while it is let in**: it can't be disconnected, and no code is given out for a
  new Fleet Console, which could not tell a joining under way from one that failed. Neither can the site's first machine
  be disconnected then. A machine that the Fleet Console
  knows no site of is looked for in the sites that answer before it is disconnected.
- **What an answer means is decided in one place**, `howItEnded` in `console/src/join/siteMachines.ts`: never sent, busy,
  refused, an id the site doesn't know, or not known.
- **A machine that missed a change to the site's addresses** is told again until it has them
  (`console/src/join/siteMachines.ts`). The first machine is asked for them each time, since what the Fleet Console keeps
  may be older than the site.

**Naming.** A site has a name of its own, apart from its machines' names
([ADR-0240](../adr/adr-0240-a-site-is-one-or-more-linux-machines-run-as-one-k3s-cluster.md)). The fleet admin gives it
when they confirm the machine that starts the site, the machine's own name being offered, and changes it with *Rename…*
on the site's page. It stays through a move, a restore and a machine leaving. The host service names HQ's own site after
its machine at install, and *Rename…* changes it too; hq shows it tagged, *hq-box · HQ's site* (`hq/src/shared/siteName.ts`).

- A name is one line of 1 to 64 characters (`core/src/host/siteName.ts`), and no two sites have the same one, whatever
  its letters' case. hq decides (`hq/src/fleet/siteCredentials.ts`).
- A rename (`console/src/join/renameSite.ts`) goes to hq first, then to the site's machine (`site.name`,
  `host/src/install/siteName.ts`), which keeps the name for its own screens, backups and moves. When the machine
  doesn't take it, hq is given the old name back.
- The Fleet Console corrects its own record from the name the machine sends with its figures.
- Two machines of one name are refused, so people can tell them apart (`console/src/join/names.ts`).
- A name is a label only: machines are found and trusted by their fingerprints.

---

## Maintenance: changes now or at a set time

Maintenance is in [maintenance-backups-and-moves.md](maintenance-backups-and-moves.md).

## Backups, exports and restoring

Backups, exports and restoring are in [maintenance-backups-and-moves.md](maintenance-backups-and-moves.md#backups-exports-and-restoring).

## Moves

Moves are in [maintenance-backups-and-moves.md](maintenance-backups-and-moves.md#moves).

---

## A machine that stops answering

hq raises one **Needs you** for fleet admins about a machine whose host service it has **not heard from for 10
minutes** (`HOST_SILENT_AFTER_MS`, `core/src/host/stopping.ts`; `hq/src/sites/machineStanding.ts`,
`machineNotices.ts`), judged from the machine's host link, not its site's channel, and only once hq itself has been
up that long. It clears itself when the machine connects again. A machine that left by itself raises its own item
until it is removed. Organisation admins keep their own notice for a site that work waits on.

Two facts only the Fleet Console knows narrow that notice, and it tells hq them per machine with `host.silenceFacts`
(`console/src/hosts/silence.ts`), a notification preference that gives hq no authority:

- **Notify the fleet admins if this machine stops answering** — a setting per machine (`notifyIfSilent`, on unless
  turned off), asked with the code when a machine joins or receives a move, and changed on its page. hq's machine is
  always notified.
- **It stopped on purpose.** A host service that is stopped sends its pinned Fleet Console a sealed `stopping` word
  first, within two seconds (`host/src/link/stopping.ts`). The machine then reads *Stopped on its machine*, raises no
  notice, until it answers again on a new connection.

Nothing is ever done to a machine either way.

---

## hq's view of sites

hq shows sites read-only ([ADR-0115](../adr/adr-0115-a-site-takes-part-when-a-fleet-admin-or-cloud-adds-it.md)).
Organisation admins see **Where work runs** (`/admin/where-work-runs`, `hq/src/sites/pages/`): each site's
state in a word and a sentence with its cause, its runs against its capacity, what each run gets, and the next
scheduled change (`whereWorkRunsWords.ts`). A site's
figures, versions and logs are for fleet admins only, checked on the server (`assertFleetAdmin`,
`hq/src/sites/assertAdmin.ts`; `siteFigures.ts`), and never shown for a Cloud site. Members are warned on their
projects when their site's machine is nearly out of disk or memory (`hq/src/sites/resources/nearlyOutNotices.ts`), and a
run that stops for lack of memory, disk or processes says so, with the limit it hit
(`runResourceNotice.ts`). When hq's own site is not connected for a reason hq cannot see, the host service on hq's
machine passes the cause through hq's control socket (`hq/src/sites/defaultSiteCause.ts`).

---

## Where it is in the code

| You want | Look in |
|---|---|
| The contracts every party shares: operations, envelopes, joins, figures, scheduled changes, moves | `core/src/host/`; the cryptography in `core/src/host/crypto/` (`@agenthix/core/host-crypto`) |
| The host service: sockets, operations, compose projects, install | `host/src/` — `owner/`, `sockets/`, `compose/`, `install/`; `host/AGENTS.md` |
| Backups, restores, exports | `host/src/backups/` |
| Scheduled changes, upgrades, suspend and erase | `host/src/scheduled/`, `upgrades/`, `lifecycle/` |
| Moves | `host/src/move/`; `console/src/move/`; `hq/src/fleet/siteMove.ts`, `hqMove.ts`, `addressMove.ts` |
| The host link and the Fleet Console's pin | `host/src/link/` |
| Agenthix Cloud's controller on a machine: enrolment, its link, its operations | `host/src/cloud/`, `link/cloudController.ts`; `core/src/host/cloud.ts`, `cloudOperations.ts`; remote access in `host/src/remoteAccess/` and `console/src/net/` |
| hq's connection to Cloud, and Cloud's sites and links in hq | [cloud-connection.md](cloud-connection.md); `hq/src/cloud/`, `hq/src/fleet/cloudSites.ts`, `hq/src/auth/machine/cloudAccountLinks.ts` |
| The Fleet Console's server, sign-in and guards | `console/src/`; `console/AGENTS.md` |
| Its screens | `console-web/src/`; `console-web/AGENTS.md` |
| hq's relay, the fleet admin role, the record of what fleet admins did | `hq/src/fleet/` |
| hq's machine commands (`invite-admin`, `fleet-admin`, `console-code`, `read-only` …) | `hq/src/auth/machine/hqMachineCommands.ts` |
| What hq shows of sites, and its notices | `hq/src/sites/` |

## What must not break

- **Nothing dials a site, a host service or an agent.** Each dials out: to hq's port, and on a machine Agenthix Cloud
  runs the host service also to Cloud.
- **hq holds no machine authority.** It relays envelopes it cannot read; no hq operation acts on a machine.
- **A host service takes requests only from its owner socket or the one controller it pins** — a Fleet Console, or on
  a machine Agenthix Cloud runs Cloud's — and only from the closed set (Cloud's own operations besides); a controller
  never reaches the owner socket's machine-only operations.
- **The Fleet Console answers on its machine's loopback only**, except for the one published port, to the addresses
  Cloud allows, while Cloud has remote access on.
- **A one-time code never reaches hq**, only its lookup.
- **A backup location is set only on the machine** — or, on a machine Agenthix Cloud runs, by Cloud's controller.
- **Every name stored on a machine derives from the recorded namespace**, never from the product's current name.

## Decisions behind this

[ADR-0107](../adr/adr-0107-the-host-service-alone-holds-a-machines-authority.md) ·
[ADR-0108](../adr/adr-0108-a-machine-carries-at-most-one-hq-and-one-site.md) ·
[ADR-0109](../adr/adr-0109-the-host-manager-is-a-site-that-signs-its-commands.md) ·
[ADR-0110](../adr/adr-0110-fleet-admin-is-a-role-on-hq-accounts.md) ·
[ADR-0112](../adr/adr-0112-every-backup-is-sealed-its-key-held-by-a-machine.md) ·
[ADR-0113](../adr/adr-0113-a-moved-hqs-sites-follow-it-by-challenge-response.md) ·
[ADR-0115](../adr/adr-0115-a-site-takes-part-when-a-fleet-admin-or-cloud-adds-it.md) ·
[ADR-0172](../adr/adr-0172-a-flag-has-a-stage.md) ·
[ADR-0117](../adr/adr-0117-a-host-service-runs-only-signed-published-images.md) ·
[ADR-0118](../adr/adr-0118-a-host-service-replaces-itself-through-a-launcher.md) ·
[ADR-0119](../adr/adr-0119-a-sites-backup-carries-its-authority.md) ·
[ADR-0120](../adr/adr-0120-a-site-is-named-after-its-machine.md) ·
[ADR-0130](../adr/adr-0130-cloud-features-are-gated-by-their-own-conditions.md) ·
[ADR-0131](../adr/adr-0131-a-machine-may-pull-private-images-with-registry-credentials.md) ·
[ADR-0132](../adr/adr-0132-cloud-may-turn-remote-access-on-for-a-machine-it-runs.md) ·
[ADR-0133](../adr/adr-0133-cloud-may-ask-for-admin-links-on-a-machine-it-runs.md)
