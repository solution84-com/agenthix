# Installing

Part of [Deploying Agenthix](deployment.md).

Start the host service, then ask it to install:

```sh
docker run -d --name agenthix-host --restart unless-stopped \
  -v /var/run/docker.sock:/var/run/docker.sock -v ~/.agenthix:/state \
  -v agenthix-host-figures:/run/host-figures -e TZ=Europe/London \
  --network host --cap-add NET_ADMIN \
  --label com.docker.compose.project=agenthix-host <host service image>
docker exec -it agenthix-host agenthix install
```

- **`~/.agenthix`** is the state folder: every setting and secret of what the host service runs, the machine's
  capacity, nightly backups and their key, scheduled changes, and the host service's own keys. It is readable by
  its owner only, and the host service never moves it. A site's data — its workspaces — is in `site/data` inside it.
- **`TZ`** is the machine's own time zone, since nightly backups, the maintenance window and scheduled changes run
  in the container's time.
- **The figures volume** holds the socket the site reads the machine's ceilings and protections from.
- **`--network host --cap-add NET_ADMIN`** is what the agent protections need: the firewall the host service
  changes is the machine's own. The host service itself is not `--privileged`. On Linux it installs K3s by running
  commands on the machine from a container of its own image that is, removed when each command ends
  (`host/src/cluster/machine.ts`). The Docker socket already allows that, so it adds no power.

`agenthix install` (`host/src/install/install.ts`) asks one question — the address people will open hq at — then:

1. checks every image's signature, and pulls them by digest;
2. on Linux, sets the machine up as the site's cluster ([below](#the-sites-cluster));
3. makes every secret in the state folder — hq's database password, `JWT_SECRET`, hq's and the site's own
   `SECRETS_MASTER_KEY`, the site's database password, `HQ_PAIRING_SECRET` and `HQ_CONSOLE_PAIRING_SECRET`
   (`host/src/state/secrets.ts`) — and writes hq's and the site's compose projects (`host/src/compose/projects.ts`).
   A value already set is never replaced, so running it again starts what is stopped and changes nothing;
4. starts hq and waits for it, then the site, named after the machine to begin with, which dials hq-web over hq's
   private link network;
5. starts the Fleet Console and connects this machine to it;
6. prints one link for the first account, which holds the organisation admin and fleet admin roles. The link opens
   setup, which happens in hq ([deployment.md](deployment.md#setup-happens-in-hq)).

It then prints a one-line command that saves a two-line shortcut, `/usr/local/bin/agenthix` (or `~/.local/bin`), which
runs `docker exec -it agenthix-host agenthix "$@"`; without it, the `docker exec` form works the same.

### The site's cluster

On Linux the site and its database run in a K3s cluster, at first of this one machine
([ADR-0240](../adr/adr-0240-a-site-is-one-or-more-linux-machines-run-as-one-k3s-cluster.md)); hq and the Fleet Console
stay in Docker. On Docker Desktop, in a demo, and where a site was already installed in Docker, the site is in Docker.

- **What it asks of the machine**, before it changes anything (`machineRefusal`, `host/src/cluster/installCluster.ts`):
  Linux 6.12 or later, x86-64 or 64-bit ARM, systemd, an IPv4 address, port 6443 free, and no K3s that is someone
  else's. A machine that can't is refused in words.
- **What it does**: applies the cluster's firewall, installs the K3s it is pinned to from files checked against their
  checksums, then the signing check, and puts the site's images in the cluster's store. A development build runs images
  built on the machine, which carry no signature, so it installs no signing check.
- **The firewall is checked every minute** with the agent protections, and put back when something changed it. While it
  can't be, the site starts no agent. Nor does it before K3s has applied its network policies after a start of the machine.
- **The site's project file stays the one description of the site**, wherever it runs. With a cluster recorded in
  `installation.json`, the host service turns it into Kubernetes objects (`host/src/cluster/sitePods.ts`) and sends what
  it would ask compose to the cluster instead (`siteProject.ts`), so upgrades, backups, moves and erases are the same
  steps. The site is in the namespace `agenthix-site`, its database in `agenthix-site-db`.
- **How the site reaches hq**: hq-web has a fixed address on hq's private link network, and that network alone is opened
  to the machine's pods. The network rules of an agent's pod keep it off every installation network.
- **More machines** are added and taken out in the Fleet Console ([host-management.md](host-management.md#adding-a-site-and-leaving)).
  The site and its database stay on the first.
- **Uninstall removes K3s** and its firewall table. Erasing hq or the site leaves them for the next install.

**An installation** is everything one host service runs on a machine, and it is identified by its **namespace**. The
host service records it once, at its first start, in `installation.json` in its state folder, from `INSTALL_NAMESPACE` on
the `docker run` that started it, else the default, `agenthix`. The host service's own container must be named
`<namespace>-host`; a start where it is not is refused, with nothing recorded, and so is a state folder that records
another namespace than `INSTALL_NAMESPACE` says. Besides the namespace, `installation.json` holds the two ports the
installation publishes and its agents' address range ([below](#the-ports-an-installation-publishes)); every container
the installation runs carries them as labels, which another installation's host service reads before it publishes
anything (`host/src/state/installation.ts`).

Every name on the machine is `<namespace>-<part>[-<what>]`, from that namespace (`host/src/state/namespace.ts`): the containers `agenthix-host`,
`agenthix-hq-server`, `agenthix-hq-web`, `agenthix-relay`, `agenthix-hq-storage-folders` (a one-shot that exits), `agenthix-hq-db`, `agenthix-site-server`, `agenthix-site-db`,
`agenthix-console` and `agenthix-agent-<id>`; the volumes `agenthix-hq-db-data`, `agenthix-hq-storage`,
`agenthix-site-db-data`, `agenthix-console-state` and `agenthix-host-figures`; the networks `agenthix-hq-internal`,
`agenthix-site-internal`, `agenthix-hq-link`, `agenthix-edge` and `agenthix-console`; and the databases `agenthix_hq`
and `agenthix_site`. Volumes and networks are named explicitly, so compose adds no prefix of its own. Labels are
`agenthix.<key>`.

**The address ranges an install uses.** Its own networks each take one /24 (256 addresses) from `10.214.0.0/16`,
and its agents' networks one /29 each from the **agent slice** it was given ([below](#the-agent-slice)); nothing is left to Docker's default pool, which on a
machine with many networks reaches 192.168.0.0/16, where a home or office network usually is, and would cut HQ off
from a model on another computer there. A network that already exists keeps its subnet whenever its compose file is
written again; a new one takes the first /24 that no Docker network and none of the machine's own addresses
overlaps, so two installs on one machine never share one (`host/src/compose/subnets.ts`). When the range has none
left, install refuses and says to remove the Docker networks no longer needed. A local network inside `10.213.0.0/16`
cannot be reached from the agents; on Docker Desktop the host service sees only
the virtual machine's addresses, not the computer's, so the same holds there for `10.214.0.0/16`.

**One group per part.** Docker Desktop groups containers by their compose project, which is also what the host service
starts, upgrades and removes with `--remove-orphans`, so each part that lives a life of its own is its own group:
`agenthix-hq`, `agenthix-site`, `agenthix-console` and `agenthix-front-door`, by compose; `agenthix-host`, the host
service and its launcher, by the label `com.docker.compose.project` on the `docker run` above, which the launcher
carries to each new version; and `agenthix-agents`, the agent containers and their networks, and a workflow run's step and
proxy containers ([workflows.md](workflows.md)), by the same label, which the site sets. The agents never share the site's group, whose next upgrade would remove them as orphans mid-run. Their
group is deleted as one in Docker Desktop, or with `docker compose -p agenthix-agents down`; erasing the site, or HQ
with it, takes it down too. An agent container holds nothing kept nowhere else, and is made again when needed.

## The ports an installation publishes

An installation publishes two ports on the machine, and no more: **HQ's** and **the Fleet Console's**. Both are the
machine admin's to choose, because they are the only ports of Agenthix that can clash with other software; everything
inside the containers, and in development, keeps Agenthix's own numbers. [ports.md](ports.md) is the one table of every
port and address block.

| Port | Default | Chosen with | Changed with |
|---|---|---|---|
| HQ's | 7800 | `install --hq-port <port>`, or the port of a plain `http://` address | `agenthix hq address <address>` |
| The Fleet Console's | 7801, on `127.0.0.1` only | `install --console-port <port>`, `console install --console-port <port>` | `agenthix console port <port>` |

- **Chosen once, then kept.** The port is recorded in `installation.json` at the install and read back by every operation
  after it; a re-run of `install` changes nothing that is set, and refuses a flag that names another port rather than
  ignoring it (`host/src/install/ports.ts`). For a machine HQ moves to, or a restore, `console connect` and
  `restore` take the same two flags.
- **HQ's address and its port agree.** A plain `http://` address names the port browsers open it on (80 when it names
  none), and that is HQ's published port; `--hq-port` must agree with it or is refused. An `https://` address says
  nothing of the port, because a front door or the machine's own web server answers on 443: HQ's port is then
  `--hq-port`, else what was recorded, else 7800, on `127.0.0.1` for that proxy to reach.
- **What may be chosen:** a port from 1024 to 32767, below the range operating systems give to outgoing connections,
  where a listener can lose its port at random; HQ may also take 80 or 443. The two cannot be the same port.
  (`CHOSEN_PORT_RANGE` and the defaults are in `core/src/ports/ports.ts`.)

**The check.** Before anything is published, and before anything is fetched or written, one check
(`host/src/install/portCheck.ts`) is asked by every operation that publishes a port: `install`, `restore`,
`console install`, a move received, `hq address`, `console port`, the front door on 80 and 443, and a remote access
port. It refuses with every problem at once: a port outside the range; a port this installation already uses for
another of its parts; a port another installation on the machine holds (read from the `ports` label on its
containers, running or stopped); and a port held now, found by trying to listen on the address it would be published on
and, when Docker publishes it for a container, named by that container, else reported as a program outside Docker. A
port this installation's own containers already hold is not a problem; it is what a re-run finds. A refusal says what
is wrong, who holds the port, and how to choose another, and ends "Nothing was changed."

**A part kept from starting.** A port can be free at install and taken by the time the machine starts again after a
reboot, when Docker starts the containers in no particular order. Docker then leaves that part stopped. `agenthix
status` says so for each part (HQ, the Fleet Console, the front door): which port, who holds it, and what to do; the
Fleet Console shows the same from the figures the host service sends HQ, and the host service writes it to its log shortly
after it starts (`host/src/status/portsBlocked.ts`). Free the port, or move the part to another.

## Several installations on one machine

The supported configuration is **one installation on a machine**
([ADR-0108](../adr/adr-0108-a-machine-carries-at-most-one-hq-and-one-site.md)). More than one runs only for **testing**, where a
test installation runs beside an installed copy: each starts under a namespace of its own (`INSTALL_NAMESPACE`, and a
host container named `<namespace>-host`), on ports it chooses, so nothing is shared by name or by port. The check
above is what keeps them apart: a port another installation's labels list is refused as theirs. The
`running-locally` skill (`.agents/skills/running-locally/`) shows how to start one.

## A demo installation

A public demo of hq is an installation with one more setting, `DEMO_MODE`
([ADR-0186](../adr/adr-0186-a-demo-is-a-setting-of-the-install.md)). It is not a feature flag and not a separate build:
the same signed images, with the setting written into hq's and the site's environment by the host service and read
once at start. Without it nothing demo-related is reachable and an installation behaves as before.

`agenthix install --demo` (only at a first install; an installed hq is never turned into a demo or back) changes six
things (`host/src/install/install.ts`, `host/src/compose/projects.ts`):

- `DEMO_MODE=true` reaches hq-server, the site and hq's relay, and the installation record keeps `demo: true`, so every
  later compose rewrite keeps it.
- **The site gets no Docker socket**, so no agent container can start. Its runtime is scripted.
- **No Fleet Console** is installed or joined, `--console-port` is refused, and every Fleet Console command and
  `hq fleet-admin` is refused on a demo's owner socket.
- **No nightly backup** is taken.
- **No first-account link** is made: hq seeds its sample organisation at start, and the site seeds its part.
- **Logs are capped**: every container of a demo's hq and site keeps at most three log files of 10 MB
  (`CAPPED_LOGS`), so the demo's privacy notice can say how long a log line lasts. Every front door has the same cap,
  since it can log a visitor's address.

**The reset.** The host service wipes the demo every 6 hours, at 00:00, 06:00, 12:00 and 18:00 UTC, and on demand with
`agenthix demo reset` (it asks first; `--yes` for a script; refused on any installation that is not a demo)
(`host/src/demo/reset.ts`). It stops hq and the site, removes their containers, databases, hq's storage and the site's
data folder, starts hq, waits for it, then starts the site, which both seed again. It removes containers and volumes,
never networks. The time of the last finished reset is kept in the state folder, and a reset missed while the host
service was down runs when it starts. A reset that fails is logged and tried again at the next time; nothing alerts
anyone.

**One front door for two installations.** Only one front door can hold ports 80 and 443, so a demo beside another
installation (under its own `INSTALL_NAMESPACE`, [above](#several-installations-on-one-machine)) is served by that
installation's front door:

```sh
docker exec -it agenthix-host agenthix front-door add-installation demo      # and remove-installation demo
```

DNS for the demo's address and its files host must already point at the machine. A demo whose default files host would be two levels
under the domain, beyond a wildcard certificate's reach, names its own (`install --demo --files <host>`, or `hq files-address <host>` later; run
`add-installation` again after a change). The command joins the front door to the
demo's edge network, adds a block for each name, gets their certificates and rolls everything back if it cannot
(`host/src/frontDoor/installations.ts`, `neighbours.ts`). The demo's files host answers every file as a download and
never as a page (`Content-Disposition: attachment`, `nosniff`), so the demo cannot show a visitor's upload as a page
under its domain. The front door has no per-address request limit; the demo's limits are inside hq (entries per
address, storage per visitor and in all) and are listed in the guide's [Trying the demo](../guide/getting-started/trying-the-demo.md).

**Erase order.** `hq erase` on the demo cannot remove the demo's edge network while the other installation's front door
is attached to it. Run `front-door remove-installation demo` on the other installation first.

## The agent slice

An installation with a site gives its agent containers a **slice** of `10.213.0.0/16`: a /20 (4,096 addresses),
picked once when the site is first installed, as the first slice that overlaps no Docker network, none of the machine's
own addresses and no slice another installation labels its containers with. It is recorded in `installation.json` and
read back by every operation after, so an upgrade or a rewritten compose file never picks again. The agents'
networks are a /29 each inside it, and the firewall rules that stop agents reaching the machine and its network cover
only that slice, so one installation's rules never reach another's agents (`host/src/compose/agentSlice.ts`). When
none is left, install refuses and says what to remove. Tests create their networks in `10.211.0.0/16`.
