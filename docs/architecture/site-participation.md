# How a site takes part

Part of [The Control Channel](control-channel.md).

A site connects to an hq in one of two ways, and in both the site holds its credential in its environment from the
start: nothing is registered or approved on the site's side.

**hq's own site is connected by configuration**
([ADR-0070](../adr/adr-0070-hq-and-its-own-site-are-connected-by-configuration.md)). One secret,
`HQ_PAIRING_SECRET`, is set in both apps' environments by the host service at install. At every boot hq makes sure one
default `ExecutionSite` row exists holding the secret's hash (`ensureDefaultSite`, `hq/src/sites/defaultSite.ts`), and
the site uses the secret as its credential (`site/src/server/registration/pairing.ts`). It reaches hq-web by its
container name over hq's private link network, never through `localhost`. It is first named after hq's machine, which
the host service passes as `HQ_MACHINE_NAME`, can be renamed, and is shown tagged, *hq-box · HQ's site* (`hq/src/shared/siteName.ts`). It
cannot be removed or made to leave; it goes only with hq. When hq refuses it, the host service on hq's machine passes
the cause through hq's control socket, so hq can say why (`hq/src/sites/defaultSiteCause.ts`).

**Every other site takes part when a fleet admin adds it in the Fleet Console**
([ADR-0115](../adr/adr-0115-a-site-takes-part-when-a-fleet-admin-or-cloud-adds-it.md)), on a machine whose host
service has just joined the Fleet Console with a one-time code
([host-management.md](host-management.md#adding-a-site-and-leaving)):

```mermaid
sequenceDiagram
    participant HM as Fleet Console
    participant HQ as hq
    participant HS as Host service
    participant S as Site
    HM-)HS: install the site (signed, sealed, relayed by hq)
    HS->>HS: make the site's credential; write its compose project with it
    HS-->>HM: the credential's hash only
    HM->>HQ: site.register over the console link: the hash and the name, for this machine
    HQ->>HQ: an ExecutionSite row holding the hash, under the name given
    HS->>S: start
    S->>HQ: /hq-link with the credential
    HQ->>HQ: the row takes the site's own id
```

- hq accepts and removes a non-default site's credential **only from the Fleet Console** over its link (`site.register`,
  `site.remove`; `hq/src/fleet/siteCredentials.ts`), or from Agenthix Cloud for the sites it runs. Cloud asks the host
  service on hq's machine over its own link, and that host service passes the request over hq's control socket
  (`site.register`, `site.unregister`; `hq/src/fleet/cloudSites.ts`; [cloud-controller.md](cloud-controller.md#agenthix-clouds-controller)).
  Such a site's row holds `cloudMachineId`, the machine Cloud knows it by, and only a row that has it can be removed
  by Cloud. Nothing an organisation admin reaches in hq adds or removes a site, and hq has no route for Cloud to call: it
  never takes a request from Cloud directly.
- The row holds a placeholder id until the site's first connection with the credential replaces it
  (`registrationService.ts`), as the default site's does.
- A site's name is its machine's, from hq's own record of the machine; two sites of one name are refused.
- There is no registration route and no registration token: a site cannot ask to join from a machine the Fleet Console
  does not know.

**The site's own command.** `agenthix-site` talks to the running site over a Unix socket only the machine's user can
open (`site/src/server/control/controlSocket.ts`; `<SITE_ROOT>/run/control.sock`, or `SITE_CONTROL_SOCKET` in the
image). It accepts `status` and `unregister`.

**Leaving.** A site is taken out when a fleet admin disconnects its machine in the Fleet Console (`site.remove`), or
when its machine disconnects itself, which tells hq with the site's own credential (`POST /api/v1/sites/leave`,
`hq/src/sites/leaveApi.ts`) and its machine's (`POST /api/v1/hosts/leave`, `machineLeaveApi.ts`). Either way
`revokeSite` (`hq/src/sites/revokeSite.ts`) marks the row `REVOKED`, closes its sockets and fails its running and held
tasks, and records who took it out: the Fleet Console, or the machine itself (`leftByItself`). A site restored on a new
machine renews its credential first, and from then on the old machine's copy is refused, and told why
([machines-and-the-fleet.md](machines-and-the-fleet.md); `hq/src/fleet/replacedSite.ts`).

**Notifications to admins.** Execution Sites raises persistent notifications
(`hq/src/notifications/persistent.ts`) to organisation admins, each clearing itself when its problem is
fixed (`hq/src/sites/siteNotifications.ts`): a site that needs upgrading, one not connected while a held task or
instruction waits on it, hq's own site not running, and Docker not running or a disk nearly full. A site counts as not
connected once hq has not heard from it for 90 seconds, counted from hq's own start at the earliest, so a restart or
a network blip tells nobody. Each pass works out the whole state from the database and runs where a state changes and
every 30 seconds, so a missed event cannot leave a notification stuck. Fleet admins get their own about machines —
one not heard from for 10 minutes, one that left by itself — judged from the host link rather than the site's channel
([host-management.md](host-management.md#a-machine-that-stops-answering)).

## Decisions behind this

[ADR-0070](../adr/adr-0070-hq-and-its-own-site-are-connected-by-configuration.md) ·
[ADR-0115](../adr/adr-0115-a-site-takes-part-when-a-fleet-admin-or-cloud-adds-it.md)
