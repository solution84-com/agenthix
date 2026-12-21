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
versioned as the host protocol, `HOST_PROTOCOL_VERSION` (`1.0`, `core/src/host/relay.ts`), stated in the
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

**Naming.** A site is always called by its machine's name — in the Fleet Console, in hq and on the machine
(`console/src/join/names.ts`; [ADR-0120](../adr/adr-0120-a-site-is-named-after-its-machine.md)). No name is asked when a site is added; hq names the site from its own record of the
machine (`siteCredentials.ts`), and a move or restore renames it after the new machine (`hq/src/fleet/siteMove.ts`,
`siteRestore.ts`). hq's own site is named after hq's machine, which the host service passes as `HQ_MACHINE_NAME`
(`hq/src/sites/defaultSite.ts`) and which hq shows tagged, *hq-box · HQ's site* (`hq/src/shared/siteName.ts`). A name
is a label only: machines are found and trusted by their fingerprints. Two machines of one name are refused, so people
can tell them apart.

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
