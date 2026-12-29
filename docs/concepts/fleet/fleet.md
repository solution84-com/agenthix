# The fleet

The **fleet** is the machines an organisation's Agenthix runs on, and what runs on each: its HQ, its Execution Sites,
and the host service on every machine. People who use Agenthix meet only HQ and, through it, where their work runs;
the people who look after the machines meet the fleet through the **Fleet Console**. How it is built is
[host-management.md](../../architecture/host-management.md); installing it is
[deployment.md](../../architecture/deployment.md).

```mermaid
flowchart TB
    subgraph M1 ["A machine: hq-box"]
        HS1["host service"]
        HQ["HQ"]
        S1["hq-box · HQ's site"]
        RL1["hq-box · HQ's relay"]
        HM["Fleet Console"]
    end
    subgraph M2 ["A machine: office-server"]
        HS2["host service"]
        S2["office-server"]
    end
    subgraph M3 ["A machine: build-box"]
        HS3["host service"]
        S3["build-box"]
    end
    HS1 --- HQ
    HS1 --- S1
    HS1 --- RL1
    HS2 --- S2
    HS3 --- S3
    S1 -->|"work"| HQ
    S2 -->|"work"| HQ
    S3 -->|"work"| HQ
    S1 -->|"file bytes"| RL1
    S2 -->|"file bytes"| RL1
    S3 -->|"file bytes"| RL1
    HM -->|"asks host services to act, through HQ"| HQ
```

## What is in it

| Thing | What it is |
|---|---|
| **HQ** | The organisation's own instance: its people, projects, agents and data ([ADR-0042](../../adr/adr-0042-hq-is-the-orgs-own.md)). One per organisation, on one machine |
| **Site** | An Execution Site: where agents run and the projects' files are kept. HQ's machine always carries one, *HQ's site*; every other site is on one or more Linux machines of its own ([ADR-0240](../../adr/adr-0240-a-site-is-one-or-more-linux-machines-run-as-one-k3s-cluster.md)) |
| **Relay** | A fleet member that carries file bytes between people's browsers and the sites assigned to it, and decides nothing: HQ checks who may open a file and signs a ticket, and the relay passes the bytes the site serves. Sites dial out to their relay and listen on nothing. **HQ's relay** is always there, on HQ's machine, and every site is on it today ([opening a file](../file-sharing/opening-files.md), [ADR-0153](../../adr/adr-0153-relays-carry-every-file-byte-and-hq-only-signs-tickets.md)). Not the model relay, which forwards a site's model requests |
| **Machine** | A computer or virtual machine running a host service. It carries at most one HQ and at most one site ([ADR-0108](../../adr/adr-0108-a-machine-carries-at-most-one-hq-and-one-site.md)). Outside HQ's machine it carries a site or a relay, never both ([ADR-0154](../../adr/adr-0154-a-machine-carries-a-site-or-a-relay-never-both-outside-hqs.md)). A second organisation is a second machine |
| **Computer** | A virtual machine on one of a site's Linux machines, which a project's agents share to build, run and test an app in ([computers.md](../../architecture/computers.md)) |
| **Host service** | The one service on each machine that installs, upgrades, backs up, restores, moves and erases what runs there, holds the machine's capacity, and keeps agents off the machine itself. Nothing else has authority over the machine ([ADR-0107](../../adr/adr-0107-the-host-service-alone-holds-a-machines-authority.md)) |
| **Fleet Console** | The fleet admins' screens for the whole fleet. It runs beside HQ by default, opens only on its own machine (bar remote access on a machine Agenthix Cloud runs), has no accounts and no authority of its own: it asks host services to act, and HQ passes each request on without being able to read it ([ADR-0109](../../adr/adr-0109-the-host-manager-is-a-site-that-signs-its-commands.md)) |

**A site has a name of its own**, which a fleet admin gives when they add it and can change later. It is the same in the
Fleet Console, in HQ and on its machines, and it stays when the site moves or is restored onto another machine. No two
sites have the same name. HQ's own site starts with its machine's name and is shown with a tag,
*hq-box · HQ's site*. A name is a label only: machines are told apart and trusted by their fingerprints.

**Teams run HQ on Linux.** A Mac is a solo setup: HQ and its one site in Docker, on that machine alone, without Computers
([ADR-0244](../../adr/adr-0244-a-mac-runs-agenthix-in-docker-as-a-solo-setup.md)). It never joins a site with other
machines, and moves to Linux by backup and restore.

**HQ's relay is named after HQ's machine** and tagged the same way: *hq-box · HQ's relay*. Where a file cannot be opened the
message names the site and the relay — "Files on hq-box · HQ's site can't be opened right now: hq-box · HQ's relay isn't
answering" — so a stopped relay is not read as the machine being down.

## Relays

A relay exists so that no file byte passes through HQ and no site needs a door. HQ's machine carries HQ, HQ's site and
HQ's relay behind the one front door HQ already has, and the relay answers on the **files address**, a name of its own
beside HQ's ([address and front door](../../guide/running-agenthix/domain-and-https.md)). Every site keeps a line open to
its relay. When HQ's relay is not answering, files cannot be opened and downloaded anywhere, and the Fleet Console's
Dashboard says so under *Needs you*; the rest of HQ keeps working, since there is no second way for bytes to travel.

On HQ's page in the Fleet Console, a card for HQ's relay shows its address, how many sites it serves, what it has carried
since it started, and how many streams are open. With no files address it says "Answering on hq's own address: PDF
preview is off". More relays on machines of their own, to carry more files near the sites they serve, are designed
([ADR-0154](../../adr/adr-0154-a-machine-carries-a-site-or-a-relay-never-both-outside-hqs.md)); no screen for adding one exists yet,
and every site is placed on HQ's relay.

## Who looks after what

Three kinds of administrator, each granted and checked on its own; one person may be all three.

| Role | Who | Looks after | Never |
|---|---|---|---|
| **Organisation admin** | An HQ account with the organisation `ADMIN` role ([who may do what](../README.md#who-may-do-what)) | People, projects, agents, settings. Sees each site's state in HQ, read-only, with its cause and who acts | Adds, removes or changes a machine or a site |
| **Fleet admin** | An HQ account holding the fleet admin role ([ADR-0110](../../adr/adr-0110-fleet-admin-is-a-role-on-hq-accounts.md)) | The machines and sites, in the Fleet Console: adding a site, maintenance, backups, moves. In HQ, also sees a site's figures, versions and logs | The organisation's people, projects or work, by this role alone |
| **Machine admin** | Whoever can use Docker on a machine. Not an account in Agenthix | That one machine, through its command line, `agenthix …` | Anything on another machine |

- **The first account**, made when Agenthix is installed, holds both the organisation admin and fleet admin roles.
- **The fleet admin role is given only by a fleet admin** (in the Fleet Console, under *Fleet admins*) **or by a machine
  admin of HQ's machine** (`agenthix hq fleet-admin <user>`), which is also how it comes back when nobody holds it. An
  organisation admin cannot give it. Every grant and removal is announced to every fleet admin and organisation admin.
- **When a site goes down**, organisation admins see in HQ that it is down and why, and fleet admins are told what to
  do. Members see only what affects their work: a notice of planned maintenance on their projects, or a run that says
  it is waiting.

## What a fleet admin does

In the Fleet Console (`console-web/`): **Dashboard**, the whole fleet at a glance; **HQ** and a page for each site;
**Maintenance**, to plan an upgrade, a change of capacity, a move or a suspend, now or at a set time; **Backups**;
**Activity**, the record of what fleet admins did; **Fleet admins**; and **Help**, the guide's running pages built
in.

- **Adding a site.** *Add a site* gives a one-time code; on the new machine, its machine admin runs
  `agenthix console connect <hq address> <code>`; the two compare the machine's fingerprint, and the fleet admin
  confirms. The site starts and takes part at once.
- **Adding a machine to a site.** The site's page adds one the same way, with a code and a confirmation, and takes one
  out again unless a project's files are on it. The machines must be on one network, where each reaches the others.
- **Maintenance.** Each change is done now, or scheduled. From the moment it is scheduled, HQ tells the members whose
  work it affects; a few minutes before, it starts no new runs there and pauses those going; afterwards they carry on.
  An upgrade takes a backup first and is put back if what it upgraded does not come up healthy.
- **Backups.** Every machine backs itself up each night, sealed. A copy can also go to a folder of the organisation's
  choosing — chosen only on the machine itself, unless Agenthix Cloud runs the machine and sets it — and any backup can
  be exported, sealed to a key shown once.
- **Restoring a lost site.** *Add a site › Restore from a backup…* brings a site whose machine is lost back on a new
  machine, as itself; the old machine is refused if it ever comes back.
- **Moving.** A site moves to a new machine, and HQ to a new machine or a new address, keeping everything; the sites
  and machines follow HQ by themselves.
- **A machine that stops answering.** When HQ has not heard from a machine for 10 minutes, fleet admins are asked to
  look, unless the machine was stopped on purpose or its fleet admins chose not to be told about it.

## Agenthix Cloud

**Agenthix Cloud** is the hosted service from the makers of Agenthix. The fleet works the same without it, and two
separate things connect to it. A **machine Cloud runs** has Cloud as its controller instead of a Fleet Console: Cloud
sets its backup location, front door certificate and maintenance window, can pause HQ and its site so the machine can be
resized, makes the sign-in links a new HQ there needs, and, while it has remote access on, lets a fleet admin open the
Fleet Console from chosen addresses with an authenticator code ([cloud-controller.md](../../architecture/cloud-controller.md)).
Such a machine's sites show as Cloud's in HQ, and their figures are shown to no one. Separately, an organisation's **HQ**
can connect to Cloud, from the Fleet Console's own machine, so that people can sign in to HQ with an Agenthix account
they have linked, and Cloud can email them before planned downtime ([cloud-connection.md](../../architecture/cloud-connection.md)).
Nothing Cloud does replaces a password or makes an account.

## Where to read more

| You want | Read |
|---|---|
| How each part works and is checked | [host-management.md](../../architecture/host-management.md) |
| Every credential the fleet uses | [machines-and-the-fleet.md](../../architecture/machines-and-the-fleet.md) |
| How sites connect to HQ | [site-participation.md](../../architecture/site-participation.md) |
| Installing, the network, a front door | [deployment.md](../../architecture/deployment.md) |
| Doing it, step by step | the user guide's *Running Agenthix* pages, `docs/guide/running-agenthix/` |
