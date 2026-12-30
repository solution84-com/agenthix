---
title: Backups and restoring
description: How each machine backs itself up every night, and a site of several machines every hour, where the copies go, how to export one, how to go back to an earlier night, and how to bring a lost site back.
sidebar:
  order: 3
---

This page is for fleet admins, who follow backups in the Fleet Console, and for machine admins, who choose where the
copies go and bring a lost machine back. It says how backups work, and how to restore from one.

Every machine in the fleet backs itself up, with no setting to turn on. The **fleet** is **HQ**, your organisation's
home in Agenthix, and its **sites**, the machines where agents run; [HQ, sites and fleet admins](hq-sites-and-fleet-admins.md)
explains them. A backup of a site holds its database, its project files and the credential it proves itself to HQ with. On a
site of several machines, the nightly backups and the exports hold only the files of the projects that its first machine
keeps. The [hourly backups](#every-hour-on-a-site-of-several-machines) hold the others'. On HQ's machine the backup holds HQ as well: its database, its stored files and its secrets, and the
Fleet Console's own state when it runs there. Each backup is *sealed*: encrypted, so that a copy that leaves the
machine is unreadable without its key.

**By default, the backups stay on the machine that took them, so if the machine is lost, its backups are lost with
it.** Choose a backup location for every machine, as [Where the copies go](#where-the-copies-go) describes.

## Every night

Each machine takes a backup every night at 02:00, by its own clock. The **Backups** page in the Fleet Console lists HQ
and every site, when each last backed up, what it holds, and whether the last one failed; a site's page says
**On this machine only** when its backups have no copy elsewhere. Nightly backups wait while a machine is
suspended, and start again when it is resumed.

![Backups, listing HQ and each site with when it last backed up, and Back up now and Export beside each](https://github.com/solution84-com/agenthix/releases/download/v0.2.0-rc.1/console-backups.png)

Only one backup, restore, upgrade, move or erase runs on a machine at a time, and each of the last three takes its own
backup first. When two fall due together, neither is lost:

- **An upgrade, move or erase scheduled for 02:00 waits for the nightly backup** to finish, for up to 30 minutes, and the
  **Maintenance** page says it is waiting. If the backup is still running after that, the change does not happen,
  nothing is changed, and the page says why. To avoid the wait, schedule them for another time, such as 04:00.
- **A nightly backup that finds a change running takes its backup as soon as the change ends**, the same night. Only
  if the machine is still busy when the night is over is that night skipped: the **Backups** page shows the last
  backup as failed, and `agenthix status` on the machine says why.

To take one now, select **Back up now** beside it on the **Backups** page, or run this on the machine:

```sh
agenthix backup
```

## Every hour, on a site of several machines

A site that runs on several machines is also backed up every hour, with nothing to turn on. Each machine's backup is kept
on another machine of the site, so losing one machine doesn't lose its projects. The last 24 hours are kept, then one
backup a day for 14 days. The nightly backups go on as well. The site's page says when the last ones were taken, and why
one was not.

A project's backup is whole or it failed. If a project's backups keep failing, the site's page names the project and the file that
can't be read. Fix the file's permissions or delete it. The site tries again every ten minutes, and keeps the project's
earlier backups. Until it works, that project can't move to another machine.

**Make a recovery key as soon as a second machine joins.** The backup of the site's first machine holds the site's
database, and HQ too when it runs there. Another machine keeps that backup but can't read it. If the first machine is
lost, only the recovery key opens it. On the first machine, its machine admin runs:

```sh
agenthix backup recovery-key
```

It shows the key once. Write it down and keep it away from the machines. Running the command again makes a new key, and
the earlier one stops working. The site's page warns while there is no key.

**If the first machine is lost**, restore its backup onto a new one as [below](#restore-a-lost-machines-projects). If some
of its projects could not be backed up there, the restore names them before you confirm: one comes back as of an earlier
backup, with its date, or without its files where there is none. The site is then one machine again, as it was at that backup. The files on the other machines are still there, and nothing deletes them. HQ says
that the projects kept there can't be reached until each machine is back. For each of them, in the Fleet Console:

1. On its page, select **Remove from the site…**. It keeps its projects' files.
2. Disconnect it from the fleet, then [add it to the site](add-a-site.md#add-a-machine-to-a-site) again. It takes back
   the projects whose files it has.
3. Open its page. If a project was made or moved there after the backup, the page says that the machine keeps an *older
   copy* of it. The restored site has that project as it was at the backup, so the copy may be the newer of the two.
   [Copy the files you need](#copy-files-from-an-older-copy) out of it.

## Where the copies go

By default a backup stays on the machine that took it. **If the machine is lost, so is the backup.** A machine admin
chooses a *backup location* on each machine to keep copies somewhere else: any folder the machine can write to, such
as a shared folder on a network drive, a folder a sync service copies elsewhere, or cloud storage mounted as a folder,
as that machine sees it.

```sh
agenthix backup location <path>
```

The command tests that it can write to the folder, then shows the key the copies are sealed to, once. Each machine
has its own. **Write that key down and keep it away from the machine**: without it the copies cannot be opened, here
or on any other machine, and nobody can get it back. Choosing a new location makes a new key; copies already written
stay sealed to the old one. From then on, each nightly backup is
copied there too. The location is set only on the machine itself, never from the Fleet Console, because it decides where
sealed data leaves the machine. `agenthix backup location` with no path shows the current one.

## Export a backup

An export is a backup you carry yourself, for a machine with no backup location, or to keep a copy off the network.
Select **Export…** beside it on the **Backups** page, or **Export a backup…** on its own backups page, or run:

```sh
agenthix backup export
```

It takes a backup, then seals it to a key made for that file alone, and shows the key once. The file is useless without
it. On a site of several machines, it says which projects' files are not in the export, because another machine keeps them. A
restore from it names them again before you confirm: they come back without their files. It is written to the exports folder in the host service's state folder, or to the folder you name with
`--to <folder>` on that machine.

## Go back to an earlier night

When something went wrong on a machine that still runs, such as a mistake or a bad night, restore one of its own
backups on that machine. HQ's machine goes back with HQ and its own site together; any other machine, its site alone.
**Anything done since that night is lost**, so the machine takes a backup of what is there now first, and that backup
is listed with the others, so the restore can be undone the same way.

![One machine's backups, listing the nights it can go back to, newest first, each with Restore](https://github.com/solution84-com/agenthix/releases/download/v0.2.0-rc.1/console-site-backups.png)

1. In the Fleet Console, open **Backups** and select HQ or the site. Its page lists the nights it can go back to,
   newest first: those kept on the machine, and those in its backup location.
2. Select **Restore…** beside the night. **Plan maintenance** opens on **Restore a backup** with that night chosen.
   You can also start there: **Plan maintenance…**, then HQ or the site, then **Restore a backup**, then the night.
3. Read what happens, and type the machine's name to confirm.
4. Choose **Now** or **At a time…**. At a time, the members whose work it affects see a notice from when it is planned,
   as for any maintenance; now, they are not told before. Either way, once the site is back, HQ tells its
   organisation admins what was lost.
5. Select **Do it now** or **Schedule for…**. The machine stops HQ or the site, restores it to that night, and starts
   it again. A site keeps its name and its connection to HQ.

A night that is only in the backup location needs that location's key, the one shown when the location was set. It is
restored now only: the key is sent sealed to the machine for that restore and kept nowhere, so it cannot wait for a
later time. A night kept on the machine needs no key.

The Fleet Console beside HQ is left as it is: going back to an earlier night does not change which machines it knows.
While HQ is being restored, nobody can sign in, and the Fleet Console cannot hear from HQ's machine; HQ's page shows
it again once it is back.

[Computers](../projects/computers.md) that run while HQ goes back to an earlier night keep running, and their projects
have them again. If HQ then has no record of a Computer's project, because the project was made after that night, HQ leaves
the Computer running and tells its organisation admins. The next upgrade of HQ ends it, with the work in it.

There is no command for this on the machine. `agenthix restore --from` is for a new machine only, and on a machine
that runs HQ or a site it says where in the Fleet Console to go instead.

On a site that has several machines, or had them that night, a night can be restored only if every project is still on the
machine that kept it then, because each machine's files stay as they are now. Otherwise the restore is refused, nothing is
changed, and it names the projects. Choose a later night, or restore that night onto a new machine. If a project moves while
the restore is getting ready, the restore is refused too, and what was stopped is started again.

## Restore a lost machine's projects

When one machine of a site stops answering, the projects whose files are on it can't be used, and the site's other
projects carry on. If the machine may be back soon with its disk whole, wait for it: nothing is lost then. If it is gone:

1. In the Fleet Console, open the site's page. It says since when the machine hasn't answered, and lists its projects,
   each with its last backup.
2. Select **Restore** beside one project, or **Restore … projects** for all of them, and confirm. They are restored on
   the machine with the most free disk.
3. Each project can be used again as soon as it is restored. To take the lost machine off the list, open its page and
   select **Remove from the site…**.

**Work done after the last backup is lost**, usually up to an hour of it.

**A project that moved to the machine just before it was lost** has the backup that was taken while it was locked for the move.
The list says on which machine it was taken, and **Restore** brings the project back as it was then. A new backup is started
as soon as the project has moved. Work done before that one is ready is lost.

**If the newest backup of a project is on a machine that isn't answering**, the page says so and names it. Restoring now uses the
older one it shows. If that machine may be back, wait for it instead.

**If some of a project's files couldn't be read** when it was backed up, that backup counts as failed: the list shows
the last whole one, with its time. The site's page names the file while this goes on.

**A project that was never backed up**, such as one made minutes before the machine was lost, can't be restored. Wait for the
machine if you can. If it is gone for good, select **Give up its files…** beside the project and type *yes*. The project
keeps its tasks and conversations, and its files start empty.

If the lost machine comes back later, it keeps its own copy of each of these projects as an older copy, and nothing deletes
it. It may have work from after the backup.

### Copy files from an older copy

The page of a machine in the Fleet Console names each older copy it keeps: the project, when a file in it last changed, and
its folder. The site's first machine has no such list: look in the folder `site/data/older-copies` of its state folder. On the
machine that has the copy, its machine admin copies out what is needed:

1. Open the folder as an administrator. The project's files are in `projects`, inside it: each Git repository is in `code`,
   and other files are in `container`.
2. Copy the files you need to your own computer, then add them to the project in HQ, as you would any file. For a
   repository, clone it from the folder and push what is missing to the project's own.
3. When nothing in the copy is needed any more, you can delete its folder.

**Deleting a project, or erasing a person's data, doesn't delete older copies.** Agenthix says so before you confirm and again
afterwards, and names the machines that keep one. It also names machines that aren't answering, since they may have one too. If the site itself isn't connected, it says that this
can't be told for certain.
Delete the folders by hand on each of them.

This is for the site's other machines. If the first machine is lost, the whole site stops. One of the
other machines keeps its backup: in that machine's state folder, look under `site/data-homes` for the folder `kept-backups`,
and copy it to a new machine. Then follow
[Restore HQ](#restore-hq), or [Restore a lost site](#restore-a-lost-site) for a site without HQ, with the folder inside it
as `--from` and the recovery key as the key.

## Restore a lost site

When a site's machine is lost, restore its site onto a new machine from a backup. You need a copy that left the
machine: one in its backup location, or an export. Restoring replaces the lost machine, and **anything the site did
after the backup was taken is lost**. Be sure the machine is really gone, not just switched off for a while: once the
site is restored elsewhere, HQ refuses the old machine if it comes back. Every fleet admin and organisation admin is
told.

1. In the Fleet Console, open **Backups** and select **Restore a lost site…**, or select **Add a site** and then **Restore from a backup…**. Choose the lost site, tick that you understand what is lost, and select **Make a code for the new machine**. It shows a one-time code, to give to the machine admin of the new machine.
2. On the new machine, which runs nothing yet but the host service, the machine admin runs:

   ```sh
   agenthix restore --from <folder or file> <hq address> <code>
   ```

   `--from` is the backup location folder, or an export file. The command lists the backups it finds, and asks which night
   and for the key. It checks the key. The key is typed here and never leaves this machine.
3. The command shows the machine's name and fingerprint, a short code worked out from the machine's own key. The fleet admin compares them and confirms in the Fleet Console with **Confirm**, followed by the machine's name.
4. The site is restored on the new machine, and takes the place of the lost one. It keeps its name,
   and its projects stay on it.

## Restore HQ

HQ's machine is restored the same way, without a code, since there is no Fleet Console to give one while HQ is down.
On a new machine that runs nothing yet but the host service, the machine admin runs
`agenthix restore --from <folder or file>`. HQ and its site come back as they were that night, with HQ's address
unchanged.

- **The Fleet Console**, if it ran on HQ's machine, comes back with them: fleet admins carry on at
  `http://127.0.0.1:7801` on the new machine.
- **If HQ's address is a domain name**, point it at the new machine in DNS. HQ answers there once it does, and the
  other sites and machines reconnect to it by themselves.
- **If HQ's address is a network address** of the old machine, such as `http://192.168.1.20:7800`, give HQ the new
  machine's address with `agenthix hq address <address>`. Every other machine was cut off from HQ meanwhile, so on
  each one, its machine admin then runs `agenthix console hq-address <address>`, then
  `agenthix site hq-address <address>`.

For HQ erased by mistake on the same machine, see `agenthix hq restore` in [Commands on a machine](commands.md).

## If a restore stops partway

A full disk, or a machine that restarts, can stop a restore before its end. The backup it reads is never changed. If it stops
before it has changed anything, HQ and the site are started again as they were. What happens otherwise depends on where it was:

- **On a new machine**, `agenthix status` says *Restore not finished*, and nothing starts on what is half there. Run the same `agenthix restore --from` again once the cause is gone. It clears away what the first
  try left, then starts from the beginning. For a [lost site](#restore-a-lost-site), first run `agenthix console disconnect`,
  and get a new code from the Fleet Console. If it can't be restored any more, `agenthix uninstall` clears away what is there.
- **Going back to an earlier night on HQ's machine or a site's**, HQ stays closed to everyone, and
  what was there before is put back by itself, from the backup taken just before. Then you can restore the night again. If that
  doesn't work either, HQ stays locked, so that nothing is lost, and `agenthix status` says why and when it is tried again. Once
  the cause is gone, `agenthix hq unlock` tries at once. `agenthix hq restore` lets you choose another backup. On a machine with
  only a site, the commands are `agenthix site unlock` and `agenthix site restore`.

## From a Mac to Linux

A Mac is for one person. When a team joins, or you want [Computers](../projects/computers.md) or a site of several
machines, bring HQ and its site to a Linux machine with an export. Everything in HQ and in the projects comes along.

1. Stop working in HQ: what is done after the export stays behind. On the Mac, run `agenthix backup export`, and keep
   the key it shows.
2. On the Linux machine, [start the host service](../getting-started/install.md#install), but don't run `install`. Copy
   the exported file there and run:

   ```sh
   agenthix restore --from <file>
   ```

   It asks for the key, and says what it brings back before it starts.
3. HQ keeps the address it had. If that was `http://localhost:7800`, only the Linux machine itself can open it, and an
   address such as `http://192.168.1.20:7800` is still the Mac's. Either way, give HQ
   [an address your team can reach](domain-and-https.md) with `agenthix hq address <address>`.
4. Open HQ on the new machine and check your projects. Then run `agenthix hq erase` on the Mac, so nobody goes on
   working in the old one.

The site runs in K3s from then on, and its agents work on the same projects as before. If the Linux machine's processor is
of another type than the Mac's, as an Intel or AMD server's is, packages that an agent installed in a project may have to
be installed again.

## From 0.2 on Linux

From 0.3 a site on Linux runs in K3s, which gives it several machines and [Computers](../projects/computers.md). An upgrade
from 0.2 keeps everything, but leaves the site in Docker as it was. Bringing it back from a backup puts it in K3s. On a Mac there
is nothing to do: its site stays in Docker.

First upgrade HQ, its sites and every machine's host service to 0.3, as [Maintenance and upgrades](back-up-and-upgrade.md)
says, and check that HQ works. Wait until `agenthix status` says that the site is connected before you give agents work. The machine
needs Linux 6.12 or newer and no Kubernetes of its own.

**If something is wrong after the upgrade, go back to 0.2 before you go on to K3s.** Each upgrade takes a backup first. In the
Fleet Console, open **Backups**, select HQ, and [restore](#go-back-to-an-earlier-night) the one that says *Taken before an
upgrade*. HQ and its site then run the version they had before. Do the same for each other site you upgraded. The host
service stays on 0.3. **Everything done since the upgrade is lost**, so decide soon after it.

**A site in K3s can't reach a model server on its own machines.** If you use a model that you run yourself on the site's
machine, move that server to a machine outside the site first, then, on [the AI page](../your-tools/providers.md),
remove the provider and add it again with the new address.

Once a site runs in K3s, it can't go back to 0.2 there. So use 0.3 for a while before you take the step to K3s.

**With another Linux machine**, [move HQ](back-up-and-upgrade.md#move-hq) there, and its site goes with it. Move every
other site to a new machine the same way. If a move fails, the old machine carries on.

**On the same machine**, HQ is away from the third step to the last:

1. Ask everyone to stop working: what is done after the export stays behind. Run `agenthix backup export`, and keep the
   key it shows.
2. Copy the exported file to another machine, and check that the copy has the same size. From the next step until the
   restore ends, that copy is all there is.
3. Run `agenthix hq erase`, then `agenthix uninstall`, and let it remove the erase's final backup too.
4. [Start the host service](../getting-started/install.md#install) of 0.3, but don't run `install`. Copy the exported file
   back, and run `agenthix restore --from <file>`. It asks for the key.
5. Open HQ and check your projects. `agenthix status` says how the site is.

## What a backup does not hold

A backup holds everything HQ and the site need, their secrets included, so the only thing to keep apart from it is
its key. On a site of several machines, the files of the projects that the other machines keep are in the hourly backups
alone. Two things come from the machine it is restored on instead:

- **The machine's name**, which the Fleet Console shows beside the site's own.
- **The host service's front door.** After a restore on a new machine it is off: turn it on again with
  `agenthix front-door on`, as [Address and front door](domain-and-https.md#the-machine-has-no-web-server-yet)
  describes.
