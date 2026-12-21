# hq's address and its front door

Part of [Deploying Agenthix](deployment.md).

## hq's address

**The address decides where hq-web listens** (`listenerFor`, `host/src/install/address.ts`):

| Address | hq-web listens on | Proxies trusted |
|---|---|---|
| `http://localhost:…`, or another loopback name | `127.0.0.1`, on the address's port | 1 |
| `http://` a network address or name | `0.0.0.0`, on the address's port | 1 |
| `https://…` | `127.0.0.1`, on HQ's published port, behind a front door | 2 |

**`HQ_URL` is set when hq-web starts.** The browser app is built once with a placeholder address, and hq-web's start
script puts `HQ_URL` in its place ([ADR-0111](../adr/adr-0111-hqs-browser-app-takes-its-address-when-it-starts.md)), so
changing hq's address is a restart — done as a move, `agenthix hq address <address>`, so that sites and machines follow
([maintenance-backups-and-moves.md](maintenance-backups-and-moves.md#moves)).

**`HQ_TRUSTED_PROXIES`** is how many proxies hq trusts to report a caller's real address: `hq-web` itself, and the
front door when there is one. hq uses the caller's address in its per-address limits, so with a front door hq-web must
stay on `127.0.0.1`, or a caller reaching hq-web around it could claim any address.

**Files have their own origin**, `FILES_ORIGIN` ([ADR-0114](../adr/adr-0114-uploaded-files-are-served-from-their-own-origin.md);
`filesOriginFor`, `host/src/install/address.ts`): `files.localhost` on hq's own port for a local address,
`files.<hq's host>` for a domain, and none for a bare network address — unless a person named another host, with
`install --files <host>`, `hq files-address <host>` or `front-door on --files <host>` (`host/src/install/filesAddress.ts`).
A named host is checked as the front door checks its hosts and is never hq's own; it takes hq's scheme and port, and is
recorded in hq's settings (`filesChosen`), so it is kept through an upgrade, a demo reset, a new address, a move's restore
and a front door turned on without `--files`. A neighbour's front door reads the new host from the installation's hq-web
when `front-door add-installation` runs again. hq's relay answers there, never hq-server
([below](#hqs-relay)). On a bare address tickets are opened on hq's own address under `/relay/`, where every answer is a
download (a picture keeps its type, so an image tag still draws it, and text is read and drawn by the page), so PDF
preview needs a files address.

### hq's relay

The `relay` container in hq's compose set carries the bytes of every file a browser opens: a site's, the uploads
hq keeps (task attachments, pictures), and conversations' files from hq's conversation store
([ADR-0153](../adr/adr-0153-relays-carry-every-file-byte-and-hq-only-signs-tickets.md);
[files-and-relays.md](files-and-relays.md)). hq-server serves no file. It publishes nothing and is reached by hq-web
alone (`hq/docker/Caddyfile`):

| On hq-web | Goes to |
|---|---|
| `/t/*` and `/viewer/pdf` on the files host | the relay: a ticket, and the PDF viewer page. Nothing else is answered on the files host |
| `/relay-line` on hq's host | the relay: the WebSocket a site dials to hold its file line |
| `/relay/*` on hq's host | the relay, unchanged: a ticket on a bare address |

hq-web compresses nothing under `/t/` or `/relay/`: a PDF is read by byte range, and a range of a compressed answer is
not a range of the file. The relay dials hq-server for its own link on hq's private network, so `/relay-link` has no
route through hq-web. Its environment (`host/src/compose/projects.ts`; the full list is in `relay/AGENTS.md`):

| Variable | Set to |
|---|---|
| `HQ_RELAY_SECRET` | A secret made at install, the same in hq-server's environment; at least 32 characters |
| `RELAY_HQ_ADDRESS` | hq-server on hq's private network |
| `HQ_URL`, `FILES_ORIGIN` | hq's address, the one origin given CORS, and the files address |
| `RELAY_PORT` | The relay's server port ([ports.md](ports.md)) |
| `HQ_UPLOADS_ROOT` | `/hq-storage`, where the upload folders of hq's storage volume are mounted, each read-only: `tasks/`, `agents/`, `people/`, `teams/` and `org/images/`, and nothing else of the volume |
| `HQ_CONVERSATIONS_ROOT` | `/hq-conversations`, where the volume's `conversations/` folder, hq's conversation store, is mounted read-only, apart from the uploads |

**The relay is never given hq's storage volume whole**, which also holds hq's logs, models, caches and the
organisation's skill sources: each folder it serves is a mount of its own, of that folder of the volume
(`host/src/compose/relayStorage.ts`, `hq/compose.yml`). A folder of a volume can be mounted only once it exists, so
the one-shot `hq-storage-folders`, run from hq-server's image as hq-server's user, with no network and no
capabilities, makes each one, and the relay starts once it has finished. It exits when done, so it is listed as
exited, not running. Mounting a folder of a volume needs Docker Engine 26.0 or later (API 1.45), so the host
service refuses to install, upgrade or restore HQ on an older engine, saying which engine it found
(`host/src/install/dockerEngine.ts`). The host service carries its own Compose; running `hq/compose.yml` by hand
needs a current Compose that supports volume subpaths.

When the relay is stopped, files cannot be opened or downloaded and screens say so; the rest of hq carries on.

## In front of hq

**The host service's front door.** `agenthix front-door on` runs Caddy on ports 80 and 443, holding the certificates for
hq's host and its files host and passing both to hq-web over the machine's edge network (`host/src/frontDoor/`). It warns
first that it takes both ports for the whole machine, is refused while either is in use, checks its configuration
before anything changes and puts everything back if a certificate cannot be had. It needs a domain whose DNS points at
the machine, and both ports reachable from the internet. `front-door off` stops it.

**On a machine Agenthix Cloud runs,** Cloud gives the front door a certificate and its key instead
(`frontDoor.set`, accepted from Cloud's controller alone; [cloud-controller.md](cloud-controller.md#agenthix-clouds-controller)):
Caddy then asks no certificate authority for any name, the pair is written at 0600 under the front door's folder and
mounted read-only into its container, one certificate serves both hosts and must cover each, and a new certificate
starts the front door again. A files host Cloud gives is kept through an address change; with a certificate and none
given, only hq's host is routed and files are opened on hq's own address, under the bare `/relay/t/…` path, where a PDF can only be downloaded.

**The machine's own front door.** With an `https://` address and no front door of the host service's, point the
machine's own web server at hq-web for both hq's host and the files host, passing the `Host` header and WebSocket
upgrades through. A front door in a container joins the `agenthix-edge` network and reaches `http://agenthix-hq-web:4100` (hq-web's own port inside its container, which never changes);
one on the machine reaches `http://127.0.0.1:<HQ's published port>`, 7800 unless chosen otherwise. For nginx:

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl;
    server_name hq.example.com files.hq.example.com;
    # ssl_certificate and ssl_certificate_key: your own

    client_max_body_size 50m;   # nginx's default is 1 MB; set it to the largest upload you expect

    location / {
        proxy_pass http://127.0.0.1:7800;   # HQ's published port
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 1h;
    }
}
```

For Caddy on `agenthix-edge`, `hq.example.com, files.hq.example.com { reverse_proxy agenthix-hq-web:4100 }`; Traefik,
Nginx Proxy Manager or a Cloudflare Tunnel route the same two hosts the same way.

**Live previews** need a wildcard host name of their own and a certificate for each app
([ADR-0169](../adr/adr-0169-live-apps-travel-through-relays.md),
[sites/site_live_preview.md](sites/site_live_preview.md)). A live app is reached at `p-<id>.<preview domain>`, built from
the pattern `PREVIEW_PATTERN`, which the host service sets for hq-server, hq's relay and hq-web from the preview domain:

- **A server with a domain.** One wildcard DNS record, then `agenthix front-door on --previews <preview domain>`. The front
  door asks for one certificate per app on its first open, after asking hq (`/preview-certificate-ask`), which says yes
  only for an app id it has recorded and for the check name. The command runs three checks (DNS, port 443 with a
  certificate a browser accepts, the relay answering behind it) and puts everything back if one fails.
- **hq-web** sends the preview names to the relay, not to hq-server.
- **A laptop with hq at `http://localhost:<port>`** needs nothing: the pattern is `p-<id>.preview.localhost:<port>`.
- **A bare network address** has no pattern, so no live previews; the rest of hq is unaffected.
- **Your own web server** sends the wildcard name to hq's address and holds a certificate covering it.

Live previews are also per site: a fleet admin switches them on in the Fleet Console, and the machine's firewall rules for
the live-preview part of the agent address range must hold ([ports.md](ports.md)).
