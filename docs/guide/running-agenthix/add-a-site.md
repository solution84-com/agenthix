---
title: Add, move or remove a site
description: Bring another machine into the fleet as a site, move a site to a new machine, or take one out.
sidebar:
  order: 5
---

This page is for fleet admins, working with the machine admin of each new machine: how to add a site on another
machine, move a site to a new machine, or take one out.

A **site**, short for Execution Site, is where agents run, on a machine of its own. **HQ** is your organisation's home
in Agenthix. A **fleet admin** looks after the machines in the **Fleet Console**; a **machine admin** is anyone who can
use Docker on a machine. [HQ, sites and fleet admins](hq-sites-and-fleet-admins.md) explains each. Your install
already has one site, beside HQ. Add more to run agents on a bigger machine, or closer to your code.

A site starts agent containers through its machine's Docker, and those agents can reach the internet and the other
computers on that machine's network, as [What agents can reach](#what-agents-can-reach) explains. Add a site only to a
machine whose owner agrees, on a network where that is safe.

## Add a site

1. In the Fleet Console, select **Add a site**, at the top of the **Dashboard**, then **Continue** under **A new site**.
   It shows a one-time code, valid for one hour, to give to the machine admin of the new machine.
2. On the new machine, the machine admin starts the host service, the small program that runs Agenthix on every
   machine, as steps 1 to 3 of [Install Agenthix](../getting-started/install.md#install) describe. They stop there,
   and don't run `agenthix install`: that would make a second HQ. The machine needs Docker with Compose v2, a way to
   reach HQ's address, and nothing else of Agenthix running.
3. On that machine, the machine admin runs the command with HQ's address and the code:

   ```sh
   agenthix console connect <hq address> <code>
   ```

   The machine connects to HQ at that address, on its port: 443 for an `https://` address without one. It must be
   one the new machine can open: `localhost` will not do. If HQ still has one, change it first, as
   [Address and front door](domain-and-https.md#what-a-servers-address-needs) describes.
4. The command shows this machine's **name** and **fingerprint**, a short code worked out from the machine's own key.
   At the same moment, the Fleet Console's **Add a site** page moves to **Step 2 of 2** and shows the same two. The
   machine admin reads them to the fleet admin, who compares them. The fingerprint proves that the machine the fleet
   admin approves is the one the code was typed on; if they differ, select **Refuse**.
5. In the Fleet Console, the fleet admin gives the site its name under **The site's name**, which suggests the
   machine's, then selects **Confirm** followed by the machine's name, such as **Confirm office-server**. The site then
   starts on the machine and joins HQ. You can change its name later with **Rename…** on its page.

`Ctrl-C` while the command waits stops it and keeps nothing.

![Add a site, step 1 of 2: a one-time code and the command to run on the new machine](https://github.com/solution84-com/agenthix/releases/download/v0.2.0-rc.1/console-add-site.png)

![Add a site, step 2 of 2: the new machine's name and fingerprint, to compare before selecting Confirm](https://github.com/solution84-com/agenthix/releases/download/v0.3.0-rc.1/console-add-site-confirm.png)

If a new machine is to take the place of a lost one, use [Restore a lost site](backups-and-restoring.md#restore-a-lost-site) instead.

## Add a machine to a site

A site on Linux can run on several machines. Each new one gives it more room, and it stays one site: one name, one
version, one place in HQ. A site that runs in Docker, as one on a Mac does, stays on its one machine.

The new machine needs:

- Linux with kernel 6.12 or later, and the same type of processor as the site's other machines (x86-64 or ARM64);
- a network on which it and the site's machines reach each other, such as one office's. A machine at home and one at a
  cloud provider need a private network between them first. A firewall on the way, such as a provider's or the one on the
  server itself (`ufw`), must let the ports [below](#ports-between-a-sites-machines) through;
- an address that stays the same. Set it as fixed in your router's settings, where the router gives addresses out;
- the same version of Agenthix as the site, and nothing of Agenthix running on it but the host service.

1. In the Fleet Console, open the site's page. Under **Machines**, select **Add a machine to this site…**, then
   **Continue**. It shows a one-time code.
2. On the new machine, the machine admin starts the host service and runs the command with the code, as in steps 2 and
   3 of [Add a site](#add-a-site).
3. Compare the name and the fingerprint, then select **Confirm**. The machine is checked before anything changes on it.
   If it can't join, the page says why, and the site is as it was.

A machine that still has something of an earlier site on it can't join, because its files and Computers could be lost.
The page says so, and whether a Computer still runs there. Save what you need from it, run
[`agenthix uninstall`](uninstall.md) on it, install Agenthix again, and add it.

The site's machines talk to each other over an encrypted link. **Machines** shows each one's health, what it has left,
and whether it can run [Computers](../projects/computers.md), which need hardware virtualisation. Where it can, a switch
keeps them off that machine: those running there go on until they are released, and no new one starts. On a machine that
is itself a virtual machine, such as most cloud servers, a Computer is slow, so there they are off until you switch them
on. A site on a Mac has no Computers.

### Ports between a site's machines

A rented server often comes with a firewall that lets only SSH in, and then a second machine can't join. Let these in, from
the site's other machines alone:

| On | Port | For |
|---|---|---|
| The site's first machine | 6443, TCP | joining, and staying in touch with it |
| Every machine | 10250, TCP | the first machine's instructions to it |
| Every machine | 51820, UDP | the encrypted link that everything else goes through |

With `ufw`, run these on each machine, the first line once for every other machine. It lets in everything from that machine.
The other two are the cluster's own networks, inside the machines, which `ufw` would block otherwise:

```sh
sudo ufw allow from <address of the other machine>
sudo ufw allow from 10.42.0.0/16
sudo ufw allow from 10.43.0.0/16
```

Never open these ports to the internet.

### Remove a machine from a site

1. In the Fleet Console, open the site's page and select the machine under **Machines**.
2. Select **Remove from the site…**. It lists the projects whose files are on the machine, with their sizes and the
   machine each one moves to, and the Computers that run on it, which end. If the other machines don't have the space, you
   can't go on: free some, or add a machine.
3. Select **Remove** and the machine's name.

Work goes on in every project but the one that is moving. Projects move one after the other, and each is backed up and copied first, so
this can take hours. Then it's locked for the last part, usually a few minutes: its files can't be opened and new runs wait.
Agents at work in it get ten minutes to finish before that, and are then stopped. What they had written stays, and their
tasks start again by themselves; ask again in a conversation that was stopped. The machine's page says which project is
moving and which are left. Every file is checked against the original before the project is unlocked on its new machine. If a move
fails, the project is unlocked where it was, with nothing changed. To stop, select **Keep it in the site**; projects that have moved stay where they
are now. If the site can't be reached meanwhile, the page says so and asks again by itself.

Computers on the machine end once the projects have moved. The work in each one's Git workspaces is pushed to its
project first, as when you release it, and anything else on it is lost. If one can't save its work, or the machine isn't
answering, the machine stays in the site. Its page names the Computer and says why. Put the cause right and select
**Try again…**. If the machine was only cut off, the work can still be saved once it answers; if it was turned off or
restarted, the work is lost already. If you don't need that work, select **Remove it anyway…** and confirm. Saving is
tried once more. What still can't be saved is lost, and nobody can bring it back. Keeping the machine after all doesn't
bring back a Computer that has ended.

The machine also stays in the site, and its page says why, when the other machines don't have the space, when it isn't
answering and some projects' files are only on it, or when a project could not be moved in two tries. It also stays when a
project that has moved off it can't be backed up from its new machine, for example because no other machine has the space
for the backup. Its page names that project. Projects that have moved stay where they are now. Put the cause right and
select **Try again…**.

Before the machine goes, the site's first machine is backed up again, so that its backup knows where the projects are now. If
that backup fails, the machine stays. It also stays while it keeps the last backup of a project whose files are now on a
machine that can't be backed up, or when a project that moved off it to the first machine can't be backed up anywhere but
beside its own files. One machine leaves at a time. Once it is out, it is in the fleet with no site, and you can disconnect it.

What the site put on the machine is removed, except in the two cases below. Until that has happened, the machine's page says
*Not cleared*, and why.

**Copies that stay on the machine.** When the site is left with one machine, the one you took out keeps a copy of the files of
each project that moved off it. So does one that wasn't answering when you took it out, however many machines the site has.
Any machine also keeps the [older copies](backups-and-restoring.md#copy-files-from-an-older-copy) it had. Beside such copies
stay the encrypted backups the machine kept for the site, which can't be read without their key. Deleting a project, or
erasing a person's data, doesn't reach any of this. Before you hand the machine on, take Agenthix off it with
[`agenthix uninstall`](uninstall.md), which says how many projects' files are on it, and deletes everything the site left.

The site's first machine, where the site was made, can't be taken out, and a site with several machines can't be moved
until the others are out.

## Move a site to a new machine

A move keeps the site's credential, the secret it proves itself to HQ with, and its workspaces, the project files on
it. The site keeps its name, and its projects stay on it.

1. On the site's page in the Fleet Console, select **Plan maintenance…**, choose **Move**, and choose when. Moving takes the site
   offline for a while, so choose a time that suits the people whose projects run there. HQ tells them from the moment
   it is scheduled.
2. The Fleet Console gives a one-time code. On the new machine, where only the host service runs, the machine admin
   runs `agenthix console connect <hq address> <code>`, and you compare the name and fingerprint as for a new site.
   The new machine then waits for the site.
3. At the chosen time, the old machine stops the site and takes a final backup. It sends the backup to the new machine
   through HQ, sealed so that only the new machine can open it. The site starts on the new machine from it. The old
   machine removes its copy and leaves the fleet once the site answers from the new machine.

If the site does not answer from the new machine, it starts again on the old one, as it was.

While a Computer runs on the site, the move is refused, because a Computer doesn't move and what it hasn't saved would be
lost. The page names the projects. To save the work, release each one in HQ: open its project, choose **Computers**, then
**Release**. If you don't need it, tick **Move all the same, and lose that work**. A move set for later is
checked again at its time.

To move HQ itself, with its own site and the Fleet Console, see [Maintenance and upgrades](back-up-and-upgrade.md#move-hq).

## Remove a site

- **Disconnect it in the Fleet Console.** On the site's page, select **Disconnect…** and type the machine's name. HQ
  forgets the site and the machine: the site stops taking part in HQ, and nothing on the machine is removed.

The rest are commands the machine admin types on the site's machine.

- **Disconnect it on the machine.** On the site's machine, `agenthix console disconnect` makes the machine forget the Fleet Console at
  once, even when the Fleet Console cannot be reached. The site stops taking part in HQ, and its data stays on the
  machine. It asks first. The Dashboard then lists the machine under **Left the fleet**, where
  **Remove from the list** takes it off for good.
- **Erase it.** `agenthix site erase` takes a final backup, then removes the site, its workspaces and its agent
  containers from the machine. The backup is kept for 30 days, and `agenthix site restore` brings the same site back within
  them, with its projects and its connection to HQ. If a fleet admin has removed the site from HQ since, or it was restored on another
  machine, it can't come back: add a site anew. After the 30 days the backup is purged. HQ's own site cannot be erased on its own: it goes only when HQ is erased, with
  `agenthix hq erase`. If a Computer runs on the site, the command names its project and asks before anything is lost.
- **Suspend it** to stop it and keep everything: `agenthix site suspend`, and `agenthix site resume` to start it again.
  Runs on it pause meanwhile.

Projects on a site that goes stop until you move them to another site.

## A site that was off when HQ's address changed

A site that was offline when HQ moved to a new address is pointed at it on its own machine, with
`agenthix console hq-address <address>` and then `agenthix site hq-address <address>`. [Address and front door](domain-and-https.md#change-hqs-address) says when.

## How many runs at once

A site runs 5 agent runs at once by default; more wait for a slot. To change it, select **Plan maintenance…** on the site's page and choose **Change capacity**, or
`agenthix capacity set --containers <n>` on its machine. Memory usually runs out first: take the machine's memory,
subtract what its system, HQ and the databases need, and divide the rest by the most one run uses.

## What agents can reach

An agent runs in a container on its site's machine. The host service keeps agents off the machine itself, with
firewall rules that stop an agent reaching:

- the machine's own ports, such as its SSH server or a database running on it;
- ports that other containers publish on the machine;
- the address a cloud provider's machine asks for its credentials.

The rules have no setting and cannot be turned off. On a site's page in the Fleet Console, **Protections** says whether
they are **In place**; while they are not, no new agent starts on that site.

Agents keep ordinary internet access, and can reach the other computers on the machine's network. So an agent that
follows an instruction planted in something it reads could send the project it works on to an internet address, or
try a computer next to it. Put a site on a network where nothing an agent shouldn't touch can be reached.
The [deployment notes](https://github.com/solution84-com/agenthix/blob/main/docs/architecture/deployment.md#agents-keep-internet-access)
say more.
