# Agenthix Cloud's controller

Part of [Host Management](host-management.md).

On a machine Agenthix Cloud runs, Agenthix is the machine admin, so Cloud may ask what a machine's owner would: the
backup location, admin links, remote access, the front door's certificate. The machine **enrols with Cloud** and from
then on takes requests from Cloud's controller, which has its own pinned identity beside (never together with) a Fleet
Console's. Everything is in `host/src/cloud/`, driven by `core/src/host/cloudOperations.ts` and `cloud.ts`.

```mermaid
sequenceDiagram
    participant C as Cloud's controller
    participant HS as Host service
    participant HQ as hq (hq's machine only)
    Note over HS: start-up settings: Cloud's address, machine id, a one-time code in a file
    HS->>C: /host-link with the code's lookup; host.join with its identity and a binding only the code can make
    C-->>HS: host.joined: Cloud's identity, its binding, the machine id
    HS->>HS: pins Cloud's identity; spends the code
    C-)HS: sealed requests, on a link the host service opens again whenever it drops
    HS-)C: sealed results
    HS->>HQ: only for site and account operations, over hq's control socket
```

- **Enrolment** (`enrol.ts`, `start.ts`, `codeFile.ts`). Cloud writes three start-up settings when it creates the
  machine ([releases.md](releases.md#releases-and-the-images-they-publish)). The code is the join code of
  [Adding a site](host-management.md#adding-a-site-and-leaving) (12 characters, one hour), read from a file the host service checks is a
  plain file owned by root with mode 0600, then spends — by recording its lookup and deleting the file — whatever the
  outcome once the connection opened. The join uses a label of its own (`host-join/1/cloud`), so a Fleet Console's
  join can never be mistaken for it, and the binding covers both fingerprints, the role `cloud` and the machine id
  (`core/src/host/crypto/join.ts`). The host service pins Cloud's identity only when Cloud's binding checks out
  (`link/cloudController.ts`, kept at `link/cloud.json`, 0600).
- **Its own link, never through hq** (`link.ts`). One outward connection to Cloud's `/host-link`, opened with the
  machine id and no secret, and kept open with growing waits when it drops. It takes nothing until Cloud's first frame,
  a fresh envelope from the pinned identity; anything else, or nothing within 30 seconds, closes it. An envelope from
  the Cloud identity that arrives through hq is dropped. It keeps working while hq is down.
- **One controller per machine.** A machine set up for Cloud (`CLOUD_URL`) refuses a Fleet Console's join
  and pin, and a machine with a Fleet Console pinned does not enrol. The host service on hq's machine does not ask the
  Fleet Console beside hq for a code on such a machine (`link/localConsole.ts`).
- **What Cloud may ask** (`dispatch.ts`). On a machine enrolled with Cloud only: the shared operations
  (`parseHostRequest`, recorded as `by: { kind: 'cloud' }` whatever the request claims), and the **Cloud-only
  operations** through one registry (`handlers.ts`), each parsing its own fields. Anything else is refused. The
  Fleet Console's own operations on a site, such as a move, are not Cloud's, and installing HQ is allowed only on a
  machine that runs nothing yet.

| Cloud-only operation | What it does | Where |
|---|---|---|
| `backup.location.set` | Sets the backup location to an S3-compatible store with credentials that last seven days at most; asked again, only the credentials are replaced. The folder location of [Backups](maintenance-backups-and-moves.md#backups-exports-and-restoring) cannot then be set on the machine | `host/src/backups/cloudLocation.ts`, `s3Folder.ts` |
| `frontDoor.set` with a certificate | Turns the front door on with a certificate and key Cloud gives, serving both hosts and asking no certificate authority | `host/src/frontDoor/given.ts`, `set.ts` |
| `upgrades.set` | Sets automatic fixes and a maintenance window in the owner's time zone (`timeZone`, DST-safe) | `host/src/upgrades/cloudSet.ts`, `zoned.ts` |
| `resize.prepare`, `resize.finish` | Suspends HQ and its site (or the site) so Cloud can change the machine's size, then starts them again, unless a person had suspended them | `host/src/lifecycle/resize.ts` |
| `remoteAccess.csr`, `.on`, `.off`, `.authenticator.add` | Remote access to the Fleet Console ([below](#remote-access-on-a-machine-cloud-runs)) | `host/src/remoteAccess/` |
| `site.register`, `site.unregister` | Admits or removes a site Cloud runs, in hq, by the hash of its credential | `host/src/cloud/hqOperations.ts`; hq's `cloudSites.ts` |
| `account.firstLink`, `.resetLink`, `.adminInvite` | Makes a first-admin link, a password-reset link or an admin invitation in hq | `host/src/cloud/hqOperations.ts`; hq's `cloudAccountLinks.ts` |

- **hq's machine passes the last two groups to hq** over hq's control socket (`cloud-site-register`,
  `cloud-first-link` … in `hq/src/auth/machine/cloudMachineCommands.ts`; [ADR-0133](../adr/adr-0133-cloud-may-ask-for-admin-links-on-a-machine-it-runs.md)).
  The host service sends them only for an envelope from the pinned Cloud identity on a machine enrolled with Cloud; hq
  cannot tell whether its machine is enrolled. A link is built from hq's configured address, must be https, is stored
  in hq only as a hash, and is never logged. A new link ends the one before, and hq announces every one it makes to its
  admins. A site is Cloud's when its `ExecutionSite.cloudMachineId` is set: only such a site can be unregistered by
  Cloud, and its figures are shown to no one.
- **The front door's given certificate** serves both of hq's hosts (it must cover each, checked with the machine's
  clock); Caddy is told `auto_https disable_certs`. A new certificate starts the front door again, and a failed
  renewal rolls back the files and hq's settings. The key is written at 0600 under the front door's folder and never
  appears in a refusal (`host/src/frontDoor/`).
- **Resize** reuses the suspension of [Maintenance](maintenance-backups-and-moves.md#maintenance-changes-now-or-at-a-set-time), so members get the
  same notices and runs pause the same way. Its state, `resize.json`, and the suspension are in the state folder, so
  both survive a restart.
- **`agenthix status`** says when Cloud manages the machine, and why a machine set up for Cloud is not enrolled yet
  (`link/status.ts`, `cloud-enrolment.json`). The CLI's Cloud commands (`src/cli/cloud.ts`, `src/owner/cloudCliOps.ts`)
  connect and disconnect hq through its control socket, turn remote access off, and forget a fleet admin's
  authenticator in the Fleet Console; turning remote access on is Cloud's alone. `backup location <path>` is refused
  while Cloud has set the location.

## Remote access on a machine Cloud runs

[ADR-0132](../adr/adr-0132-cloud-may-turn-remote-access-on-for-a-machine-it-runs.md). Everywhere else the Fleet
Console is reached on `127.0.0.1` alone, and a session that arrived through the tunnel can never turn remote access on
or extend it. On a machine Cloud runs, Cloud's controller turns it on directly, in four steps:

1. `remoteAccess.csr`: the Fleet Console makes an ECDSA P-256 key in its state folder and returns a certificate request
   for a name Cloud chooses; the key stays there.
2. Cloud returns the certificate with `remoteAccess.on`: a port (1024 to 65535, not one the installation already publishes), the addresses allowed (at
   most 20: single IPv4 addresses, or IPv6 /64s), and an end, at most 8 hours away. The host service checks the
   certificate is for that key and name and good until the end, **publishes the port** beside the Fleet Console's own on `127.0.0.1`
   (`remoteAccess/publish.ts`), and tells the Fleet Console to listen there.
3. The Fleet Console (`console/src/net/remoteAccess.ts`, `remoteListener.ts`) closes any connection from an address not
   on the list before TLS, ends TLS itself (1.2 or later), and answers only the name. Every session there needs the
   fleet admin's hq sign-in **and** an authenticator code (`auth/totp.ts`, `authenticators.ts`): codes are RFC 6238,
   each works once, recovery codes are kept as hashes, and a wrong password, a wrong code and an account that is not a
   fleet admin get the same answer and count against one limit. Cloud sets an authenticator with
   `remoteAccess.authenticator.add`, and the person's first correct code claims it.
4. It stops by itself at the end, after a restart too (`resumeRemoteAccess`), and `remoteAccess.off` closes the port even
   when the Fleet Console does not answer. Sessions opened this way end then and work only this way; a session from
   the machine opens nothing remotely.

A session through remote access still cannot connect the organisation to Cloud, set up an authenticator, or turn remote
access on. IPv6 clients are not admitted yet: the console's Docker network has no IPv6, so they arrive from its
gateway and are refused, which fails closed.

## Decisions behind this

[ADR-0132](../adr/adr-0132-cloud-may-turn-remote-access-on-for-a-machine-it-runs.md) ·
[ADR-0133](../adr/adr-0133-cloud-may-ask-for-admin-links-on-a-machine-it-runs.md)
