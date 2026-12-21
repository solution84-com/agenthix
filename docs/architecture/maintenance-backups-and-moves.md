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
- **Suspend** stops hq or a site and keeps everything; **resume** starts it again. A suspended hq is resumed on its own
  machine, since the Fleet Console reaches machines only through hq.
- **Erase** takes a final sealed backup, removes what ran, and keeps that backup in a bin for 30 days, when everything
  is purged, the backup location's copies included (`host/src/lifecycle/bin.ts`). An hq is erased at once or on a
  date with a countdown shown to its people.

---

## Backups, exports and restoring

**Every site is backed up nightly by its own machine, and every backup is sealed**
([ADR-0112](../adr/adr-0112-every-backup-is-sealed-its-key-held-by-a-machine.md)). A backup holds the site's database
and data folder, with its workspaces; hq's machine's backup also holds hq's database, its storage folder and its
secrets, `SECRETS_MASTER_KEY` among them (`host/src/backups/parts.ts`).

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
5. The site starts and connects as itself, named after its new machine.

**After a restore, hq and the site reconcile** (`hq/src/sites/restoreReconcile.ts`): each time a site connects hq asks
what it holds; for a restored site it tells the organisation admins what was lost, and a restored hq takes back the
workspaces it recognises on the site that holds them and reports the rest.

---

## Moves

**A site moves to a new machine** with *Move site…*: a one-time code, `agenthix console connect` on the new machine,
which must run nothing yet, and the fingerprint confirmed. At its time the site's runs pause, it is read-only from the
moment the final backup starts, and the old machine passes the sealed backup to the new one in chunks it signs, which
hq relays and cannot read (`host/src/move/`). The site keeps its id, its credential and its workspaces, and takes the
new machine's name. The old machine removes its copy only after the site answers hq from the new machine; if the new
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
