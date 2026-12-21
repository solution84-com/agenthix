# Identity and Trust

Every credential in the system: who issues it, who holds it, what it lets the holder do, how long it lives,
and how it is checked.

```mermaid
flowchart LR
    B["Browser"] -->|"session token, as a bearer"| HQ["hq: users, roles, signing key"]
    S["Execution Site: no users"] -->|"machine credential"| HQ
    HQ -->|"run capability, signed JWT, in the dispatch"| S
    HQ -->|"public key at /.well-known/jwks.json"| S
    B -->|"file ticket, in the link's path"| RL["hq's relay"]
    S -->|"relay pass"| RL
    RL -->|"hq's relay secret"| HQ
    C["Agent container"] -->|"opaque platform token"| S
    C -->|"relay token"| S
    S -->|"provider key, added per request"| M["Model provider"]
    HQ -->|"a workflow run's secrets and GitHub token; a repository token for hq's own git work"| S
    S -->|"a step's own secrets, in a tmpfs"| EX["Executor container: one workflow step"]
    HM["Fleet Console: no users"] -->|"console credential; envelopes signed and sealed to a host"| HQ
    HS["Host service: one per machine"] -->|"its own machine credential, to the host link"| HQ
```

**hq holds every identity; a site holds none.** People sign in to hq and nowhere else. An Execution Site
has no user, session or login tables
([ADR-0042](../adr/adr-0042-hq-is-the-orgs-own.md),
[ADR-0065](../adr/adr-0065-a-site-serves-no-web-page.md)): it trusts hq because hq signs what it sends,
and it checks those signatures itself with hq's public key, without asking hq each time. An agent container
holds even less: only opaque tokens the site issued and can revoke, and, when a run uses a person's Claude
subscription, that subscription's login. **No secret of a place and no GitHub token ever enters it**: those are used
only by approved workflows, in executor containers of their own ([workflows.md](workflows.md)).

**Machines have an authority of their own, which hq does not hold.** The host service on each machine acts only on
commands from its owner socket or from the one Fleet Console it pinned, each signed and sealed so that hq relays them
unread ([machines-and-the-fleet.md](machines-and-the-fleet.md); [host-management.md](host-management.md)).

---

## The credentials at a glance

| Credential | Issued by | Held by | Lets the holder | Lives |
|---|---|---|---|---|
| hq session token | hq (Wasp auth) | A browser, in its local storage; sent as `Authorization: Bearer`, never a cookie | Use hq as that person, within their role | Until sign-out or Wasp's session expires |
| Machine credential, site | The host service that runs the site, its hash registered with hq by the Fleet Console (or the pairing secret, for hq's site) | The site, encrypted; the host service's state folder; the site's backups | Connect to hq's control channel; call hq's site endpoints | Until the site is removed, or renewed by a restore |
| Run capability | hq, signed per run | The site, never the container | Act for one run: its agent, its boundary, its permissions | 15 minutes, renewed while the run lasts |
| File ticket | hq, signed per file opened, and recorded | A browser, in the link it fetches from a relay | Read one file at one version, for one purpose, through one relay; refused once the file changes | 5 minutes ([files-and-relays.md](files-and-relays.md#tickets-and-passes)) |
| Relay pass | hq, signed per site and relay | The site | Hold a line to that one relay | 1 hour, renewed at 80% of that |
| hq's relay secret | The host service at install (`HQ_RELAY_SECRET`) | hq-server and hq's relay, in their environment; hq keeps its hash | Hold hq's relay's link to hq | Until changed |
| Turn capability | hq, in process, per turn of a conversation | hq's memory for the turn, never stored or sent | Let the lead call hq's own operations as the author of the message it answers | One turn, 15 minutes at most ([the conversation layer](conversation-layer.md#the-lead-in-hq)) |
| Platform token | The site | The agent's harness | Reach the site's platform tools as the current turn | One run, or a whole conversation for a harness kept across turns; it means something only while a turn runs |
| Relay token | The site | The agent's harness | Send model requests through the site's relay, only from its own container | A turn on OpenCode; a Claude process's life, meaning something only during a turn |
| Provider API key | An organisation admin on Providers, the machine admin, or Agenthix Cloud's controller for Cloud itself | hq, encrypted; the site in memory for a run, and hq's own process for a conversation's turn | Call a model provider | Until changed |
| Claude subscription login | A person signing in through hq | hq, encrypted; the runner's harness home on the site | Use that Claude subscription | Refreshed by Claude Code |
| Place secret | A project's administrators, or a person for their own storage, typed or uploaded once | hq, encrypted; for one run of an approved workflow, the site's memory and the tmpfs of each step that names it | Whatever the secret itself allows, only from approved steps | Until replaced or deleted |
| GitHub installation token | hq's GitHub App, through the mint gate | A workflow step that names `GITHUB_TOKEN`, for one run; the site's memory, for one call of hq's own git work | One repository, with only the permissions named | About an hour; a workflow run's is revoked when the run ends |
| Host service keys | The host service, once | Its state folder | Sign what it sends its Fleet Console; open what is sealed to it | For good; never replaced |
| Fleet Console keys | The Fleet Console, once | Its state volume | Sign and seal commands to host services | Until the Fleet Console is replaced |
| Machine credential, host service | hq, when a fleet admin accepts the machine's join | The host service's state folder | Hold a host link to hq's relay | Until the machine is disconnected |
| Console credential | hq: the pairing secret on hq's machine, or a credential for a one-time code | The Fleet Console | Hold the console link | Until another Fleet Console takes over |
| Fleet Console session | The Fleet Console, at sign-in through hq | A browser: an HTTP-only cookie and a CSRF token | Use the Fleet Console as a fleet admin | An hour unused, twelve at most, or until the role is gone |
| One-time code | The Fleet Console, or hq for `console-code --no-machines` | Read out by a fleet admin to a machine admin | Join a machine, restore a site, or move the Fleet Console | One hour, once |
| Backup key | The host service, or one shown once to a person | The machine; the person who set a backup location or made an export | Open a sealed backup | For as long as the backup is kept |
| Cloud enrolment code | Agenthix Cloud, when it creates a machine | A file on that machine, 0600, owned by root | Enrol the machine with Cloud's controller | One hour, once; the file is deleted when it is spent |
| Cloud controller identity | Agenthix Cloud, its own keys | A host service on a machine Cloud runs, as a pin (`link/cloud.json`, 0600) | Let Cloud ask that machine its operations, over a link of Cloud's own | Until the pin is deleted |
| hq's Cloud connection key | hq, at the first *Connect* of a connection | hq's database, encrypted; never leaves hq | Sign hq's requests to Cloud | Until hq disconnects (the key is destroyed even when Cloud cannot be reached) |
| Cloud access token | Agenthix Cloud, for a signed request | hq's memory only | Post a downtime notice, ask for an ID token | At most an hour; never stored |
| Cloud account link | A person signing in to hq, then to Cloud | hq's database: Cloud's issuer and the account's subject, nothing else | Sign in to hq as that person with an Agenthix account | Until the person unlinks it, or is erased |
| Authenticator code, for remote access | Agenthix Cloud sets it up; a person's first correct code claims it | The Fleet Console, on a machine Cloud runs (0600); recovery codes as hashes | Sign in to the Fleet Console through remote access, with the person's hq sign-in | An unclaimed code lapses at the time Cloud set; sessions it opens end when remote access does |
| Registry credential | An administrator of a staging machine | The host service's state folder, 0600, apart from the machine's Docker configuration | Pull private images and check their signatures | Until the first release makes the packages public |

---

## People, in hq

Sign-in, invitations, the ways back in, roles, project and space access, leaving and privacy are in [people-in-hq.md](people-in-hq.md).

---

## hq's signing key and tokens

hq signs tokens with one RSA key (RS256), generated at first boot and stored with its private half
encrypted (`hq/src/server/identity/signingKeyService.ts`). The public half is served at
`GET /.well-known/jwks.json` (`identityApi.ts`). Tokens are minted in `tokenService.ts`, with issuer
`agenthix-hq`, and their lifetimes are in `core/src/protocol/capability.ts`
([ADR-0040](../adr/adr-0040-hq-issued-token-ttls.md)):

| Token | `aud` (audience) | Lifetime |
|---|---|---|
| Run capability | The one site the run is placed on | 15 minutes, renewed after 80% of that (12 minutes) |
| Identity token, for a signed-in person | A site | 1 hour; only a check endpoint on the site uses it today |
| File ticket | The site that serves the file; for a file hq keeps, hq's relay | 5 minutes, signed in `hq/src/relays/relayTokens.ts` |
| Relay pass | The relay; its subject the site | 1 hour |

**How a site checks one** (`site/src/server/identity/verifyHqToken.ts`, `tokenVerify.ts`): it fetches hq's
public key once and caches it, refetching only for a key id it has not seen; then it checks the signature,
algorithm, issuer, expiry and token type, and that the audience is **its own** site id. A capability minted
for a sibling site is refused here, so a token copied from one site cannot be replayed on another. File tickets and
relay passes are checked the same way, by core's `verifyRelayToken`, on the site before it reads a byte and on the
relay before it keeps a site's line.

---

## The run capability

What a run may do, the runner claim, who a task is done on behalf of and a person's own connection to hq are in [run-capability.md](run-capability.md).

---

## What the container holds

The capability never enters the container. The site keeps it, and gives the harness **opaque tokens**:
random strings that mean something only to this site, which looks them up in memory and can revoke them
at once.

```mermaid
sequenceDiagram
    participant C as Harness in the container
    participant S as Execution Site
    participant HQ as hq
    C->>S: POST /mcp, Bearer platform token
    S->>S: token to the current turn's capability, verify it
    S->>HQ: POST /api/v1/data, machine credential and X-Run-Capability
    HQ->>HQ: verify capability, check the boundary and the run's person
    HQ-->>S: result
    S-->>C: tool result
```

- **The platform token** (`site/src/server/runtime/runTokens.ts`, `conversationTokens.ts`). A harness that
  stays running across a conversation's turns holds one token for the conversation. During a turn it points
  at that turn's capability; between turns it points at nothing, so a process left running can still use
  its files and network but cannot act through the platform
  ([ADR-0082](../adr/adr-0082-a-conversation-acts-with-its-current-turns-authority.md) ·
[ADR-0089](../adr/adr-0089-every-task-runs-on-behalf-of-a-person.md) ·
[ADR-0090](../adr/adr-0090-a-connection-to-hq-is-a-persons-own.md)). It is revoked when
  the conversation is released. The harness receives it as `SITE_MCP_KEY`.
- **Platform tools** (`/mcp`, `site/src/server/mcp/handler.ts`): the site resolves the token, verifies the
  capability, hides the tools it never allows, and forwards each data tool to hq's `POST /api/v1/data`
  (`site/src/server/hq/dataClient.ts`). hq authenticates the site, verifies the capability against that
  site, validates the arguments and checks the run's boundary and its person before running the operation
  (`hq/src/server/controlplane/dataApi.ts`, `authorize.ts`). The site holds no authorization policy for
  platform data. The tools themselves are in [mcp/tools.md](mcp/tools.md).
- **The relay token** is for model requests only; see [the model relay](sites/model-relay.md).
- Every tool call, whether platform or built in, also passes the site's gate
  ([tools/tool-control.md](tools/tool-control.md)).

---

## The site's machine credential

A site proves it is itself with a **machine credential**. For hq's own site it is the shared `HQ_PAIRING_SECRET`
([ADR-0070](../adr/adr-0070-hq-and-its-own-site-are-connected-by-configuration.md)). For any other site, **the host
service that runs it makes the credential** and answers only its hash, which the Fleet Console registers with hq over
its link (`host/src/install/managedSite.ts`, `hq/src/fleet/siteCredentials.ts`;
[ADR-0115](../adr/adr-0115-a-site-takes-part-when-a-fleet-admin-or-cloud-adds-it.md)): the credential never crosses
the network, and nothing else in hq creates or removes one.

- **hq keeps only its SHA-256 hash** (`ExecutionSite.credentialHash`) and compares in constant time
  (`hq/src/sites/credentials.ts`).
- **The site is given it in its environment**, as hq's own site is given the pairing secret, and keeps it encrypted
  with its own `SECRETS_MASTER_KEY` (`HqConnection.connectionToken`, `site/src/server/hq/connectionToken.ts`,
  `site/src/server/registration/pairing.ts`). A value it cannot decrypt counts as none, and the site pairs again from
  its environment. The host service keeps it in its state folder, and the site's backups carry it, sealed.
- It is sent as the bearer on the control channel, the content transport, and every HTTPS call the site
  makes to hq. hq checks it with `authenticateSite`.
- **It ends** when a fleet admin disconnects the machine in the Fleet Console, or the machine disconnects itself and
  tells hq (`hq/src/sites/revokeSite.ts`). **A restore renews it** before the restored site starts, and from then on
  the backup's credential is refused ([ADR-0119](../adr/adr-0119-a-sites-backup-carries-its-authority.md); [machines-and-the-fleet.md](machines-and-the-fleet.md)).
  There is no other way to replace it: a site gets a new credential by being disconnected and connected again.
  How a site connects and leaves is in [site-participation.md](site-participation.md).

---

## Machines and the fleet

What the host service, the Fleet Console and Agenthix Cloud's controller hold, and how each is checked, is in [machines-and-the-fleet.md](machines-and-the-fleet.md).

---

## Model credentials

- **Providers hold the keys, in hq**, encrypted under `SECRETS_MASTER_KEY`: at most one per vendor for the organisation
  (`AiProvider` rows), and a person's own Claude subscription as a provider owned by that person. A key is checked with its
  vendor before it is stored, **written only through one module** (`hq/src/providers/write.ts`) by an organisation admin, the
  machine admin or Agenthix Cloud's controller, and **never returned by any read**: only its last four characters. The only
  way to a key is the store's `credentialOf`, for hq's own calls and for building a run's provider descriptor. Neither a
  project nor an agent holds a key, and hq reads none from its environment. A Claude subscription is a login rather than a
  key, and needs the person to have accepted Anthropic's terms.
- **Chosen per call** by the resolver ([model-resolution.md](model-resolution.md)), not by whoever holds a credential: it
  picks the model via a provider, and the provider is what is presented. A person's login is offered only for work in
  their own place and goes only to a run whose runner is that person, into their own harness home
  ([ADR-0105](../adr/adr-0105-a-run-uses-the-login-of-the-person-it-is-for.md)); a task's run in a shared project runs as
  the project in a shared home, so it can never be given one.
- **Automated runs use the same rule.** A run a schedule starts is resolved exactly like any other run in its
  place; there is no separate key for automated work.
- **A conversation's own turns use a key and no login.** hq calls the provider itself with the organisation's key for the
  model the resolver chose. A Claude login is never used for a turn. The key is read for the turn and not stored with the
  conversation, which records only which provider it talked through.
- **Carried in the dispatch** to the site as a provider descriptor ([dispatch.md](dispatch.md)),
  which keeps it in memory for the run and stores none of it.
- **Never in the container**, except a subscription's login: see [the model relay](sites/model-relay.md).
- **A refreshed login comes back.** Claude Code refreshes a subscription's login in the harness home, and
  the site reports the new one with the `site.credentialRefreshed` event. hq accepts it only against a grant it made when it
  handed that login to that site for that run, only if it is newer than what is stored, and only to update an existing
  login (`hq/src/sites/subscriptionGrants.ts`). This is the one piece of credential data a site writes back
  to hq; separately, `site.credentialHealth` reports, with no secret in it, that a login has stopped
  working.
- **No person's outside accounts.** A run never loads accounts a person connected to a vendor outside
  Agenthix; Claude Code's claude.ai connectors are switched off for every run
  ([ADR-0080](../adr/adr-0080-a-run-never-carries-a-persons-own-connected-accounts.md)).

---

## Git and workflow secrets

Repositories are reached through the organisation's **GitHub App**, whose private key only hq holds,
encrypted (`hq/src/github/githubApp.ts`). Every installation token passes **the mint gate**
(`hq/src/github/mintGate.ts`): the repository comes from the location's own connection, found by its place and
workspace, the place must still be allowed to connect to that GitHub account, accounts and repositories are matched
by GitHub's ids, and the token is minted fresh for one repository with exactly the permissions named.

**An agent's container holds no git credential at all.** It commits locally; to share, it runs the approved `push`
workflow, and a plain `git push` there fails with a message naming it. A step of that workflow gets the run's token
as a file, and hq revokes it when the run ends. A place's own secrets reach a site only in a run instruction, for an
approved version that names them. Both are in [workflows.md](workflows.md).

---

## Secrets at rest

| Where | What | How |
|---|---|---|
| hq database | The signing key's private half, provider keys and subscription logins, the GitHub App's keys | Encrypted with AES-256-GCM under `SECRETS_MASTER_KEY` (`hq/src/server/crypto/secretCrypto.ts`) |
| hq database | Places' secrets (`PlaceSecret`); tokens minted for workflow runs, until they expire, so masking can find them (`WorkflowMintedToken`) | The same, each value bound to its row and its place as associated data, so a value copied elsewhere fails to decrypt (`hq/src/secrets/store.ts`) |
| hq database | Sites' and host services' machine credentials, the pairing secret, the console credential, one-time codes' lookups, invite and mobile tokens | SHA-256 hash only; never read back |
| site database | The machine credential | Encrypted under the site's own `SECRETS_MASTER_KEY` |
| site memory | A workflow run's instruction, with its secrets, for the run's length ([workflows.md](workflows.md)); run capabilities; platform and relay tokens; the one-use tickets a Claude process trades for its relay token ([model relay](sites/model-relay.md#relay-tokens)); the turn's provider API keys | Never written to disk; lost on restart |
| The host service's state folder | The secrets of what it runs (database passwords, `JWT_SECRET`, both `SECRETS_MASTER_KEY`s, the pairing secrets, a site's machine credential), its own keys, its machine credential, the machine's backup key, nightly backups | Plain files readable by the folder's owner only (`host/src/state/folder.ts`); backups sealed |
| The Fleet Console's state volume | Its keys, its credential to hq, sessions | Readable by its owner only; sessions as hashes |
| A runner's harness home on the site | A Claude subscription's login, `.credentials.json` | Plain file, written for a run granted that subscription; removed when the last run using it ends, or when a run without one arrives and no other run is using it (`site/src/agents/runtime/boundaryClaudeHome.ts`) |

A database copied without its environment cannot be decrypted.

---

## What must not break

- **A site never gets user records**, and never decides who a person is. Entitlement is checked in hq.
- **The audience pin.** Every capability is checked against the verifying site's own id.
- **The runner comes from the signed capability**, never from the dispatch.
- **The container never holds the capability, a provider API key, a GitHub token or a place's secret.** A
  Claude subscription's login is the one exception, and only in its own runner's harness home.
- **Every GitHub installation token passes the mint gate**, names its permissions and reaches one repository.
- **A conversation's token resolves to nothing between turns.**
- **hq stores machine credentials and connection tokens only as hashes.**
- **hq can relay a command to a machine but cannot read, alter or make one**, and never sees a one-time code, only
  its lookup.
- **The fleet admin role is granted only by a fleet admin or a machine admin of hq's machine**, never by an
  organisation admin. Agenthix Cloud grants no role: a link it asks for on a machine it runs (a first-admin
  link, a reset, an admin invitation) is an ordinary one, announced to hq's admins, and the account a first-admin link
  makes is the first account, which holds the role as any first account does ([ADR-0133](../adr/adr-0133-cloud-may-ask-for-admin-links-on-a-machine-it-runs.md)).
- **A machine has one controller**, a Fleet Console's or Agenthix Cloud's, and Cloud's link never passes through hq.
- **hq's Cloud connection key never leaves hq**, and a sign-in with an Agenthix account only ever signs in a person
  already linked, who always keeps a password.
- **A space role grants nothing in a project, and an organisation admin gets into one they cannot see only by a recorded take-over.**
- **A project or task key resolves only for someone who may know the project exists.**
- **Nothing acts for nobody.** An agent's run is held to its boundary and its person
  ([ADR-0101](../adr/adr-0101-a-run-is-bounded-by-the-person-it-is-for.md)); an outside tool reaches hq only through a person's own connection.

## Decisions behind this

[ADR-0040](../adr/adr-0040-hq-issued-token-ttls.md) ·
[ADR-0041](../adr/adr-0041-chat-session-privacy.md) ·
[ADR-0042](../adr/adr-0042-hq-is-the-orgs-own.md) ·
[ADR-0060](../adr/adr-0060-authority-comes-from-the-boundary.md) ·
[ADR-0101](../adr/adr-0101-a-run-is-bounded-by-the-person-it-is-for.md) ·
[ADR-0062](../adr/adr-0062-people-are-members-agents-are-assigned.md) ·
[ADR-0070](../adr/adr-0070-hq-and-its-own-site-are-connected-by-configuration.md) ·
[ADR-0074](../adr/adr-0074-a-container-is-keyed-on-its-boundary-and-its-runner.md) ·
[ADR-0077](../adr/adr-0077-within-a-boundary-a-running-chat-is-visible-its-content-is-not.md) ·
[ADR-0080](../adr/adr-0080-a-run-never-carries-a-persons-own-connected-accounts.md) ·
[ADR-0082](../adr/adr-0082-a-conversation-acts-with-its-current-turns-authority.md) ·
[ADR-0089](../adr/adr-0089-every-task-runs-on-behalf-of-a-person.md) ·
[ADR-0090](../adr/adr-0090-a-connection-to-hq-is-a-persons-own.md) ·
[ADR-0107](../adr/adr-0107-the-host-service-alone-holds-a-machines-authority.md) ·
[ADR-0109](../adr/adr-0109-the-host-manager-is-a-site-that-signs-its-commands.md) ·
[ADR-0110](../adr/adr-0110-fleet-admin-is-a-role-on-hq-accounts.md) ·
[ADR-0112](../adr/adr-0112-every-backup-is-sealed-its-key-held-by-a-machine.md) ·
[ADR-0113](../adr/adr-0113-a-moved-hqs-sites-follow-it-by-challenge-response.md) ·
[ADR-0115](../adr/adr-0115-a-site-takes-part-when-a-fleet-admin-or-cloud-adds-it.md) ·
[ADR-0119](../adr/adr-0119-a-sites-backup-carries-its-authority.md) ·
[ADR-0130](../adr/adr-0130-cloud-features-are-gated-by-their-own-conditions.md) ·
[ADR-0131](../adr/adr-0131-a-machine-may-pull-private-images-with-registry-credentials.md) ·
[ADR-0132](../adr/adr-0132-cloud-may-turn-remote-access-on-for-a-machine-it-runs.md) ·
[ADR-0133](../adr/adr-0133-cloud-may-ask-for-admin-links-on-a-machine-it-runs.md) ·
[ADR-0134](../adr/adr-0134-an-hq-connects-to-cloud-by-device-approval-and-signed-tokens.md) ·
[ADR-0147](../adr/adr-0147-a-secret-is-used-only-by-a-workflow-a-person-approved-run-by-the-platform.md) ·
[ADR-0229](../adr/adr-0229-a-space-groups-projects-and-owns-nothing.md)
