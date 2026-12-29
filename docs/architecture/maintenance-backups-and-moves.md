# Maintenance, backups and moves

Part of [Host Management](host-management.md).

## Maintenance: changes now or at a set time

Upgrading, changing capacity (*resize*), moving, suspending, resuming and erasing can each be done now or
**scheduled**, on the machine (`agenthix hq schedule …`, `agenthix site schedule …`, `agenthix scheduled`) or by a
fleet admin in the Fleet Console: upgrading, capacity, a move and suspending hq from its *Plan maintenance* panel, which
the *Maintenance* page, HQ's page and each site's page open (`console-web/src/pages/maintenance/`), and erasing hq from
HQ's page. A scheduled change is **held by
the host service of the machine it affects** (`host/src/scheduled/`), in its state folder, and run there at its time;
one whose time passed while the host service was down runs late within 30 minutes and is otherwise reported missed.

```mermaid
sequenceDiagram
    participant HS as Host service
    participant HQ as hq
    actor P as Members affected
    HS->>HQ: notice: scheduled (control socket on hq's machine, else through the site's channel)
    HQ-)P: notice on their projects, or on Home for hq itself
    Note over HS,HQ: 5 minutes before
    HS->>HQ: notice: pausing
    HQ->>HQ: start no new runs on what it affects; task runs pause after their current step
    HS->>HS: runs the change, after a backup; rolls back if it fails
    HS->>HQ: notice: done, or failed and put back
    HQ->>HQ: paused runs carry on
```

- **How hq hears** (`host/src/scheduled/notices.ts`): on hq's machine through hq's control socket; on a site's machine
  the site reads the notices with the machine's figures and passes them up its channel. The Fleet Console gets each
  notice sealed over the host link.
- **What hq does** (`hq/src/sites/scheduled/`): it tells the members whose projects run where the change is, and for a
  change to hq everyone (`memberNotices.ts`); from `SCHEDULED_CHANGE_PAUSE_LEAD_MS` (5 minutes) before, it starts no
  new runs there and pauses task runs at the end of their current step, to carry on afterwards (`runHold.ts`).
- **Upgrades** (`host/src/upgrades/`) check every new image's signature before anything stops, take a sealed backup,
  and go back to the version before, from that backup, if hq does not answer as the new version, or the site does not
  connect, within 10 minutes. **Fixes** — new patch versions — apply by themselves in a maintenance window (Sunday
  02:00–04:00 unless moved; `agenthix upgrades`); a new minor or major version only on request. A window is in the
  machine's time, or in a time zone when Agenthix Cloud set it (`MaintenanceWindow.timeZone`,
  `host/src/upgrades/settings.ts`).
- **A Site in a cluster is upgraded whole** (ADR-0240). Its first machine moves its own host service first, for a fix as
  well, and with the Site stopped and backed up it moves K3s to the version that host service was released with
  (`host/src/cluster/raiseK3s.ts`). K3s can't go back over what a newer one wrote, so a copy of its data is kept until
  the new one runs, and is put back if it doesn't. Then the first machine says on each of the others, in the cluster,
  which version they are to run, and waits up to 15 minutes for those that are on. **Each machine moves itself**
  (`host/src/cluster/oneVersion.ts`): it takes only a newer published version, and checks the signature of each image
  as any host service does, so the first machine needs no way in to the others. One that was off or takes longer
  follows afterwards, once no run is on it, and its row in the Fleet Console says why it is behind.
- **Suspend** stops hq or a site and keeps everything; **resume** starts it again. A suspended hq is resumed on its own
  machine, since the Fleet Console reaches machines only through hq.
- **Erase** takes a final sealed backup, removes what ran, and keeps that backup in a bin for 30 days, when everything
  is purged, the backup location's copies included (`host/src/lifecycle/bin.ts`). An hq is erased at once or on a
  date with a countdown shown to its people.
- **A site's folder is deleted in one way**, whatever ends the site on a machine (`host/src/lifecycle/siteFolder.ts`): the
  projects that a further machine keeps, which are in no backup of the site, and whatever is mounted there from another
  machine stay. An uninstall unmounts those first, and removes nothing when it can't.
- **A site is neither erased nor moved while a Computer runs on it**, since no backup holds a Computer's disk
  (`host/src/lifecycle/runningComputers.ts`). The host service looks when it is asked, before anyone is told, and again
  once the site has stopped and can start none; if it finds one then, everything starts again and nothing was removed.
  The refusal names the projects and says how to release them. To go on, a person names the Computers they give up
  (`loseComputers`), or says they know it can't be told whether one runs. One set for a later time gives none up ahead:
  it looks at its time and says why it didn't happen. A move gives up its Computers only as the old copy is removed.

---

## Lock, back up, change, check

**So that everything can be recovered when something goes wrong during an upgrade or a change of configuration**, each such
change goes the same way: lock what it changes, take a backup and check it, make the change, check that, unlock. That
backup is the recovery point. When the change fails, what it changed goes back to it before anyone is let in again.

| The change | What is locked | Who is kept out |
|---|---|---|
| hq is upgraded or restored | hq and its site, which are stopped, their agents too | Everyone. hq's address shows a page that says why and since when |
| A site is upgraded or restored | The site, stopped with its agents | Its projects' runs wait. hq stays open |
| A project's files move to another machine | That project | Its files can't be opened, and its runs wait ([storage-and-placement.md](storage-and-placement.md#a-site-of-several-machines)) |

For the first two (`host/src/lifecycle/`):

- **The lock is one record**, `lock.json` in the host service's state folder (`lock.ts`), written before anything stops. While it is
  there, whatever would start, back up or change something on the machine is refused, with the reason. It says how far the
  change is, so after a crash or a power cut the host service carries on from it by itself (`underLock.ts`).
- **The recovery point** is a full sealed backup, taken once everything has stopped, and opened and read to its end. When
  that fails nothing was changed, and everything starts again.
- **What was changed is checked with nothing going out** (`UPGRADE_TRIAL`), a new version and a restored one alike: it runs no
  schedule, sends no notice, and writes to no repository, since going back could not undo that. A site that
  was not connected to hq before its restore passes when it gives the same reason afterwards. Once it has passed, it is started again as usual, with
  the door still closed, and people are let in when it runs well.
- **When it stays locked.** What can't be put back, or doesn't run well in that last start, stays locked with the reason. The host
  service tries again by itself, every hour or every ten minutes, and `agenthix hq unlock` or `agenthix site unlock` tries
  at once. When the change had not begun, a person's unlock lets everyone in even if not everything starts. After the last start nothing is put back by itself, because work may already have gone out. A person can then
  choose a backup: `agenthix hq restore`, or `agenthix site restore`, lists those on the machine, first the recovery point. If what is there
  then can't be backed up, the recovery point of the stuck change stays the one to go back to.
- **A scheduled change ends with its lock**, both in one step before anyone is let in, so it is never begun a second time over
  what people did since.
- **What a person suspended isn't upgraded or restored**, by hand or by itself: either would start it. It is resumed first.
- **On a site of several machines** a machine that is off holds nothing up: its processes are taken out of the cluster's list,
  and it stops them itself when it is back. K3s that was cut off while it moved to a new version is put back from its copy first.
- **The page at hq's address** is a container of its own, `<namespace>-waiting` (`host/src/waiting/`), in hq's place at its port and on
  the front door's network. It names no version, machine or file.
- **A site that is upgraded on another machine than hq's tells hq first**, by the notice a planned change has, so that hq can say
  why the site is away. hq can't be told that a site stays locked, since the site is what tells it; the Fleet Console says so.
- **Runs that it ended carry on.** The site is told when and why it was stopped (`STOPPED_FOR`), ends those runs as paused, and hq
  starts their tasks again.

A machine or a disk that dies is another matter: what changed since its last hourly backup is lost.

---

## Backups, exports and restoring

**Every site is backed up nightly by its own machine, and every backup is sealed**
([ADR-0112](../adr/adr-0112-every-backup-is-sealed-its-key-held-by-a-machine.md)). A backup holds the site's database
and data folder, with its workspaces; hq's machine's backup also holds hq's database, its storage folder and its
secrets, `SECRETS_MASTER_KEY` among them (`host/src/backups/parts.ts`). On a site of several machines this backup holds
only the projects on the first machine; the others' are in the [hourly backups](#hourly-backups-of-a-site-of-several-machines).

| Backup | Where | Sealed to |
|---|---|---|
| Nightly, at 02:00 machine time unless set otherwise, caught up once after a missed night (`nightly.ts`) | The host service's state folder | The machine's own key, 32 random bytes in the state folder (`keys.ts`) |
| A copy in the **backup location** | A folder the machine can write to — a NAS, a synced drive, a mounted bucket. **Set and changed only on the machine** (`agenthix backup location <path>`; `location.ts`), never by a Fleet Console. On a machine Agenthix Cloud runs, Cloud's controller sets an S3-compatible store instead, and no folder can then be set | A key shown once to whoever set it, or for Cloud's store the key Cloud gives; the machine keeps only its public half |
| An **export** (`agenthix backup export`, or from the Fleet Console's *Backups*) | Wherever the person takes it | A key made for that export alone, shown once (`export.ts`) |
| A **move**'s final backup | Passed to the receiving machine | Re-wrapped to the receiving host service's key |

**How a backup is sealed** (`host/src/backups/seal.ts`): a random file key per backup encrypts chunks of at most
1 MiB with AES-256-GCM in a construction that detects a chunk dropped, reordered or cut off; the file key is sealed
to the holder's X25519 public key. A copy for another holder is the same chunks under a new wrap, so the machine can
seal a copy to a person's key while holding only its public half.

**Restoring on the same machine** brings back hq and its site, or the site, as they were that night. **On a new
machine**, `agenthix restore --from <folder or file>` lists the backups there, takes the key typed on that machine and
restores hq's machine whole; its sites reconnect by themselves.

**A lost site comes back as itself** ([ADR-0119](../adr/adr-0119-a-sites-backup-carries-its-authority.md)). A site's
backup carries, sealed with the rest, the credential the site proves itself to hq with.

1. A fleet admin chooses **Add a site › Restore from a backup…** for a site whose machine is offline — never hq's —
   is warned that the machine may only be down for a while and that a restore replaces it, and gets a one-time code.
2. On a new machine, `agenthix restore --from <folder or file> <hq address> <code>`: the machine admin chooses the
   backup there and types its key there; neither leaves that machine. The machine joins with the code, naming under
   its binding the backup it restores (`host/src/backups/joinedRestore.ts`).
3. The fleet admin confirms the fingerprint, and the Fleet Console asks for the restore, signed.
4. **Before the site starts, its credential is renewed at hq** (`host/src/backups/renewal.ts`;
   `POST /api/v1/sites/restore-renew`, `hq/src/fleet/siteRestore.ts`). hq needs the backup's credential and the machine
   credential of a machine a fleet admin confirmed for restoring that site within 24 hours, and accepts only while
   neither the site nor the machine it ran on is connected. From then on the backup's credential is refused, so the
   old machine is refused if it comes back, and a stolen backup cannot push out a running site.
5. The site starts and connects as itself, under the name hq has for it.

**After a restore, hq and the site reconcile** (`hq/src/sites/restoreReconcile.ts`): each time a site connects hq asks
what it holds; for a restored site it tells the organisation admins what was lost, and a restored hq takes back the
workspaces it recognises on the site that holds them and reports the rest. Computers started since the backup are taken
back too ([computers.md](computers.md#hq-comes-back-from-a-backup)).

### Hourly backups of a site of several machines

Such a site is also backed up every hour, each machine's backup kept on another machine
([ADR-0245](../adr/adr-0245-hourly-backups-are-kept-on-another-machine.md)). [restic](https://restic.net) stores them: it
encrypts all it writes and adds only what changed. The host service on the site's first machine takes them all
(`host/src/backups/hourly/`), in short-lived containers of its own image that have no network. The numbers are in
`HOURLY` (`repository.ts`).

| Backup | What it holds | Where it is kept |
|---|---|---|
| Of each project | Its files and its harness homes, on whichever machine they are | On another machine than its own: for a further machine's, on the first |
| Of the first machine itself | The site's database and folder without projects, and hq and the Fleet Console where they run there | On another machine, in `kept-backups/` of its site folder: the one with the most free disk, changed once it has taken none for a day |

- **A project's backup is whole or it failed.** One file that can't be read fails that project's backup alone; its earlier
  one stays and the others go on. A file deleted while it is read doesn't count. After the second failure in a row the
  Fleet Console names the project and the file (`cluster.backups`). What hq is sent only counts them.
- **It is read back before it counts** (`readBack.ts`): everything that was added since it began is read and compared with its sum.
- **Each has a random key of its own**, in the first machine's state folder and nowhere else. The machine that keeps
  the first one's backup can't read it. `agenthix backup recovery-key` makes a second key to that backup, for a person to
  keep. Without it, that backup is lost with the first machine.
- **One round in each hour of the clock**, once the machine is free, and one backup after another. A machine that isn't
  answering is passed over, and what is known of its last backup stays. One under way is stopped when the other
  machine stops answering or leaves (`reached.ts`). One that failed is tried again after ten minutes,
  and a machine that has just joined has its first at once. Nothing is written to a folder that isn't
  mounted, or to a disk with under a tenth free.
- **A project can be backed up at once**, alone, by an empty file named for it in `run/back-up-soon/` of its home
  machine's folder. The host service looks every 15 seconds. **A move asks for its backup** and waits for the answer
  (`moveAsks.ts`; `core/src/cluster/moveBackups.ts`); a locked project's goes before the hour's other projects.
  For one that arrived on the first machine, all of that machine's backups are taken, its own last, since only that one brings
  the project back.
- **A restic container that a stopped host service left behind is ended** before the next one begins (`endRestic`).
- **The first machine's backup is whole once its manifest is written**, the last of its parts. The manifest names the backup
  of each project on the first machine that belongs with it, and those stay as long as it does.
  `agenthix restore --from <a copy of that folder>` takes the newest whole one, with the recovery key.

**When a further machine is lost**, the Fleet Console lists the projects it was home to, each with its last backup
(`cluster.lost`), and a fleet admin has them restored on the other machine with the most free disk (`cluster.restore`;
`lost.ts`). Each project is put together under `run/arriving/` there, which nothing reads. The host service then tells the
site (`homeRestored` on its control socket, `site/src/server/homes/restoredHome.ts`), which makes the files the project's
own and writes down its new home. It refuses when the lost machine answers again.

**One place says which backups of a project there are** (`known.ts`), and the page, the restore and giving up a project's files
all ask it. The backup that is used is the newest on a machine that answers, wherever the project was when it was taken; a
newer one on a machine that doesn't answer is named beside it. A backup of a folder that wasn't known to be the project's home
then may hold what a move left there, so it is used only when there is no other. What isn't known is never taken for "none".
The same place says which backups may be cleared: a project's best one stays however old it is, and so does the best on each
machine for 14 days. When it isn't known which projects there are, the best one of every project there ever was stays;
so it is while a machine doesn't answer. A machine that keeps a project's best backup leaves the site only once the project's own
machine has been backed up.
A project that was never
backed up can only be given up (`cluster.giveUp`), once a fleet admin has typed yes: it goes on without its files, and is
given a home again when the first one is written. If the machine comes back later, its files of these projects become
*older copies* ([storage-and-placement.md](storage-and-placement.md#a-site-of-several-machines)).

**When it is the first machine that is lost**, the Site comes back on a new one as a Site of one machine. Its records
still say which projects the others keep, and those can't be opened meanwhile. A machine taken out of the old Site keeps
the folder of the projects on it, and says which when it asks to join (`host/src/cluster/kept.ts`). The new first machine
gives it back the name those projects are looked for under, and never gives that name to a machine without them. What the
machine has of projects that the restored records place elsewhere becomes older copies, which its page names: a project
that was made or moved there after the backup is newer there than what was restored.

**An earlier night goes back over a site of several machines only when every project is where it was.** The first
machine's backup holds the records and its own files, and nothing of the other machines' files. So each backup says which
machine kept which project (`host/src/backups/sameHomes.ts`), and before anything changes, the restore is refused when that
differs now, naming the projects. It is refused as well when either list isn't known, and it applies to a site that has one
machine again, since the others' projects came to it. A project on its way is recorded where it still is. The lists are
compared again once the site has stopped, after which nothing moves. A restore in place of a change that could not be
undone compares with the list in that change's own backup. Older copies on the first machine stay there through a restore.

---

## Moves

**A site moves to a new machine** with *Move site…*: a one-time code, `agenthix console connect` on the new machine,
which must run nothing yet, and the fingerprint confirmed. At its time the site's runs pause, it is read-only from the
moment the final backup starts, and the old machine passes the sealed backup to the new one in chunks it signs, which
hq relays and cannot read (`host/src/move/`). The site keeps its id, its name, its credential and its
workspaces. The old machine removes its copy only after the site answers hq from the new machine; if the new
machine does not take over — or says, signed, that it gave up — the site starts on the old machine again, and
deadlines (`host/src/move/timings.ts`) keep it from ever running on both.

**hq moves** to a new machine the same way, with its site and, if it ran beside hq, the Fleet Console; hq is read-only
from the moment the backup starts (its control socket's `read-only`, `hq/src/fleet/hqMove.ts`). **A new address** on the
same machine is a move too (`agenthix hq address`), with hq stopped for those minutes.

**Sites and machines follow hq to a new address** ([ADR-0113](../adr/adr-0113-a-moved-hqs-sites-follow-it-by-challenge-response.md)).
Before it stops, hq tells each connected site, host service and the Fleet Console its new address over the connection
each has (`hq/src/fleet/addressMove.ts`). Each keeps both addresses and switches only once the new address passes a
mutual challenge–response on the credential hash hq already holds (`core/src/host/moveCheck.ts`,
`hq/src/fleet/moveCheck.ts`): the credential never crosses the network, so a stranger's address learns nothing. One that
was offline is pointed on its own machine with `agenthix site hq-address` or `agenthix console hq-address`, after the
same check.


## Decisions behind this

[ADR-0112](../adr/adr-0112-every-backup-is-sealed-its-key-held-by-a-machine.md) ·
[ADR-0113](../adr/adr-0113-a-moved-hqs-sites-follow-it-by-challenge-response.md) ·
[ADR-0119](../adr/adr-0119-a-sites-backup-carries-its-authority.md)
