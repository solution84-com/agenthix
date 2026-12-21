# Machines and the fleet

Part of [Identity and Trust](identity-and-trust.md).

hq holds the organisation's authority and none over machines
([ADR-0107](../adr/adr-0107-the-host-service-alone-holds-a-machines-authority.md)). Each machine's authority is its
host service's, and the Fleet Console asks it to act; hq carries their messages and checks who may sign in.
[host-management.md](host-management.md) describes the parts; this is what each holds and how it is checked.

```mermaid
sequenceDiagram
    participant B as Browser on 127.0.0.1
    participant HM as Fleet Console
    participant HQ as hq
    participant HS as Host service
    B->>HM: username and password
    HM->>HQ: signIn.check over the console link
    HQ-->>HM: the account, and whether it is a fleet admin
    HM-->>B: session cookie, and a CSRF token once
    B->>HM: an action, with both
    HM->>HM: sign with its key; seal to the host's pinned key
    HM->>HQ: envelope
    HQ->>HS: the same envelope, unread, over the host link
    HS->>HS: open only against the pinned Fleet Console; parse against the closed set
    HS-->>HQ: answer, signed and sealed to the Fleet Console
    HQ-->>HM: the same answer
```

- **Identities, pinned at join.** The host service and the Fleet Console each hold an Ed25519 key to sign and an
  X25519 key to be sealed to, made once and named by one fingerprint (`host/src/identity/identity.ts`,
  `core/src/host/crypto/keys.ts`). When a machine joins, a fleet admin compares the machine's fingerprint with its
  machine admin, and each side pins the other's.
- **Envelopes hq cannot read or make** (`core/src/host/envelope.ts`, `crypto/envelope.ts`). Every message between the
  Fleet Console and a host service is signed by its sender, sealed to its recipient with a fresh X25519 key through
  HKDF-SHA-256 to an AES-256-GCM key, and carries an id, a send time and an expiry of at most 5 minutes; an id already
  accepted is refused. hq reads only the header, to route it, and passes it only between a host service and the Fleet
  Console it pinned (`hq/src/fleet/relay/relayHub.ts`).
- **One-time codes never reach hq.** A join code, 12 characters of Crockford base32 (60 bits) living one hour, yields
  a lookup, which hq is given to admit the machine, and a binding key, which hq never sees; each side proves its key
  under the binding, so hq can neither join a machine of its own nor swap a key in (`core/src/host/join.ts`,
  `crypto/join.ts`). Moving the Fleet Console works the same way, and a machine moves its pin only on a certificate the
  Fleet Console it already pins signed (`host/src/link/handover.ts`).
- **The links to hq.** A host service holds its host link with a machine credential of its own, which hq issues when
  a fleet admin accepts the join and keeps as a hash (`RelayHost.credentialHash`, `hq/src/fleet/joins.ts`). The Fleet
  Console holds its link with `HQ_CONSOLE_PAIRING_SECRET` on hq's machine, or with a credential it gets once for a
  one-time code from `agenthix hq console-code` (`ConsoleCredential`, `hq/src/fleet/consoleCredential.ts`); one Fleet
  Console at a time, so a new credential retires the one before.
- **Signing in to the Fleet Console is hq's check.** The Fleet Console has no accounts: it asks hq whether a username
  and password sign in (`hq/src/fleet/signInCheck.ts`, held to hq's sign-in limit, keeping nothing) and lets in only a
  fleet admin. Its session is an HTTP-only, same-site strict cookie and a CSRF token returned once, both needed on
  every request: cookies are not kept apart by port, so a cookie alone opens nothing. Sessions are kept as hashes and
  end after an hour unused, twelve hours at most, or when hq says the role is gone (`console/src/auth/`). It answers
  only on its machine's loopback (`console/src/http/guards.ts`), except for the published port of remote access on a
  machine Agenthix Cloud runs, where a session also needs an authenticator code, works only there, and is secure-cookie
  only (`console/src/net/`, `http/routes/remoteSignIn.ts`; [cloud-controller.md](cloud-controller.md#remote-access-on-a-machine-cloud-runs)).
- **Agenthix Cloud's controller has an identity of its own.** On a machine Cloud runs, the host service enrols with
  Cloud using a one-time code Cloud wrote, in the same join as a Fleet Console's but under a label of its own
  (`host-join/1/cloud`) and a binding that names the role `cloud` and the machine id, so a join of one kind can never
  be taken for the other (`core/src/host/crypto/join.ts`). A
  machine pins one controller, never both. From then on the host service opens an envelope only against the pinned
  Cloud identity, on Cloud's own link (the envelopes of a Fleet Console and of Cloud are never accepted on each
  other's path, and a Cloud envelope that arrives through hq is dropped), and records every request as Cloud's
  whatever it claims (`host/src/cloud/`).
- **What a controller may ask is closed.** A host service takes a controller's request through core's
  `parseHostRequest` alone (`host/src/link/envelopes.ts`); the operations that stay on the machine — setting the
  backup location among them — are reached only through its owner socket, by `docker exec`.
- **hq proves itself to Cloud with a signed request, not a shared secret**
  ([ADR-0134](../adr/adr-0134-an-hq-connects-to-cloud-by-device-approval-and-signed-tokens.md);
  [cloud-connection.md](cloud-connection.md)). hq makes an Ed25519 key at the first *Connect* of a connection, keeps it
  encrypted under `SECRETS_MASTER_KEY` and signs a short-lived client assertion (EdDSA, 60 seconds) for every request to
  Cloud's token and revoke endpoints, polling included; its client id is the key's RFC 7638 thumbprint. Cloud gives
  hq access tokens of at most an hour, which hq keeps in memory. hq accepts an approval page only on Cloud's configured
  address.
- **Signing in to hq with an Agenthix account** is OpenID Connect's authorization code flow with PKCE (`S256`), asking
  for the scope `openid` alone. hq keeps no cookies, so `state` cannot tie a return to the browser that left: each
  sign-in also has a **browser binding**, a secret handed to the tab that started it and kept in that tab's session
  storage, which the return must present. hq keeps only its hash, compares it in constant time, takes a flow once, and
  lets it lapse after 10 minutes (`hq/src/cloud/signInFlows.ts`). hq checks the ID token's issuer (Cloud's origin),
  audience, `azp`, nonce and times, and refuses `alg: none`; it does not check a signature, relying on TLS and its own
  signed request to the token endpoint, as OpenID Connect allows. Linking needs the person's password again, held to
  the limit changing a password has, because otherwise a session left open could link someone else's account and stay
  in after a password change. A sign-in with a linked account makes hq's own session, as a password does; an account
  not linked is refused, nothing here makes an account, and a password always works. The link holds the issuer and the
  subject, unique together, so a different Cloud address can never sign someone in through another issuer's subject.
- **Backups and their keys** ([ADR-0112](../adr/adr-0112-every-backup-is-sealed-its-key-held-by-a-machine.md);
  `host/src/backups/keys.ts`, `seal.ts`). A nightly backup is sealed to the machine's own key, 32 random bytes in the
  state folder. A copy in the backup location and an export are sealed to a key of 120 random bits shown once to a
  person, of which the machine keeps only the public half.
- **A site's backup carries its authority** ([ADR-0119](../adr/adr-0119-a-sites-backup-carries-its-authority.md)).
  The backup holds, sealed, the site's machine credential, so whoever holds a backup and its key holds no more than
  the backup already gives. A restored site renews its credential before it starts
  (`POST /api/v1/sites/restore-renew`, `hq/src/fleet/siteRestore.ts`): hq needs the backup's credential **and** the
  machine credential of a machine a fleet admin confirmed for restoring that site within 24 hours, and accepts only
  while neither the site nor the machine it ran on is connected. From then on the backup's credential is refused.
- **A moved hq proves itself without the credentials crossing the network**
  ([ADR-0113](../adr/adr-0113-a-moved-hqs-sites-follow-it-by-challenge-response.md)): at a new address hq proves it
  holds a site's or host service's credential hash, and the site or host service proves it knows the credential
  (`core/src/host/moveCheck.ts`, `hq/src/fleet/moveCheck.ts`).
- **Every grant of the fleet admin role, export and erase is announced** to every fleet admin and organisation admin
  (`hq/src/fleet/announce.ts`), and what fleet admins did is recorded in hq (`FleetActivity`, `hq/src/fleet/activity.ts`).

## Decisions behind this

[ADR-0107](../adr/adr-0107-the-host-service-alone-holds-a-machines-authority.md) ·
[ADR-0112](../adr/adr-0112-every-backup-is-sealed-its-key-held-by-a-machine.md) ·
[ADR-0113](../adr/adr-0113-a-moved-hqs-sites-follow-it-by-challenge-response.md) ·
[ADR-0119](../adr/adr-0119-a-sites-backup-carries-its-authority.md) ·
[ADR-0134](../adr/adr-0134-an-hq-connects-to-cloud-by-device-approval-and-signed-tokens.md)
