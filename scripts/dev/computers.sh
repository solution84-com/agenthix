#!/usr/bin/env bash
# Try Computers on a Mac in development: hq, its relay, its site and the Mac's helper program (mac/), with a database
# server, files and an account of their own, so nothing of your usual development HQ is used. Ctrl+C stops all of it,
# and what was made is there at the next start.
#
# An internal alpha that the maintainers use. It isn't intended for public use and it isn't supported.
#
# Usage:
#   computers.sh             start everything; the page to open and how to sign in are printed first
#   computers.sh --reset     the same, after removing what an earlier try left
#
# Needs Apple's command-line tools (Swift), Docker, this checkout's agent, executor and computer images
# (scripts/images/start-test-all.sh agent executor computer), and the ports of core/src/ports/ports.ts free.
#
#   COMPUTERS_DEV_DIR   where it keeps everything (default ~/.agenthix.dev-computers); up to 40 GB for each Computer
#   COMPUTERS_REFUSED   this home's public addresses, comma-separated, which no Computer may reach. Unset, it asks a
#                       public DNS server which address this Mac comes from, past a VPN
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DIR="${COMPUTERS_DEV_DIR:-$HOME/.agenthix.dev-computers}"
case "$DIR" in /*) ;; *) DIR="$PWD/$DIR" ;; esac
DIR="${DIR%/}"
MARK="$DIR/.agenthix-computers-dev"
# Named for the folder, so that a try in another one never touches this one's.
DB="agenthix-dev-computers-db-$(printf %s "$DIR" | shasum | cut -c1-8)"
# One at a time: they would take the same ports.
LOCK="$HOME/.agenthix.dev-computers.lock"
stop() { echo "$1 It was not started." >&2; exit 1; }

RESET=false
case "${1:-}" in
  "") ;;
  --reset) RESET=true ;;
  *) stop "Unknown argument: $1 (valid: --reset)." ;;
esac

[ "$(uname)" = Darwin ] || stop "This is for a Mac: on Linux a site runs Computers itself."
[ "$(sysctl -n kern.hv_support)" = 1 ] || stop "This Mac can't run virtual machines."
command -v swift >/dev/null || stop "Apple's command-line tools are missing (xcode-select --install)."
docker info >/dev/null 2>&1 || stop "Docker isn't running."

eval "$(bash "$ROOT/scripts/dev/ports.sh")"
source "$ROOT/scripts/dev/require-free-ports.sh"
# hq and the site read these files even where a value below stands in front of theirs. One that is there is kept.
for app in hq site; do
  [ -f "$ROOT/$app/.env.server" ] || cp "$ROOT/$app/.env.server.example" "$ROOT/$app/.env.server"
done
# hq, its relay and the site read these from their files, and with other ports there they would find your usual hq.
agree() {
  local is
  is="$(sed -n "s/^$2=//p" "$ROOT/$1/.env.server" | tail -1 | tr -d "\"' ")"
  [ -z "$is" ] || [ "$is" = "$3" ] || stop "$1/.env.server has $2=$is, and this start needs $3. Use a checkout of its own, or change it there."
}
agree hq PORT "$HQ_SERVER_PORT"
agree hq HQ_RELAY_LINE_URL "ws://localhost:$RELAY_SERVER_PORT/relay-line"
agree site PORT "$SITE_SERVER_PORT"
agree site HQ_URL "http://localhost:$HQ_SERVER_PORT"
COMPUTERS_PORT="$(cd "$ROOT" && node --input-type=module -e 'console.log((await import("./core/src/ports/ports.ts")).CLUSTER_PORTS.computers)')"
require_free_ports HQ_WEB_PORT HQ_SERVER_PORT SITE_SERVER_PORT RELAY_SERVER_PORT
REQUIRE_FREE_PORTS_HINT="nothing: it is fixed" require_free_ports "$COMPUTERS_PORT"

image() {
  local tag
  for tag in "$(cd "$ROOT" && node scripts/images/tag.mjs "$1")" "agenthix-$1"; do
    if docker image inspect "$tag" >/dev/null 2>&1; then echo "$tag"; return; fi
  done
  stop "The image $1 isn't built (scripts/images/start-test-all.sh agent executor computer)."
}
AGENT_IMAGE="$(image agent)"
EXECUTOR_IMAGE="$(image executor)"
COMPUTER_IMAGE="$(image computer)"
export AGENT_IMAGE EXECUTOR_IMAGE COMPUTER_IMAGE

if [ -e "$DIR" ] && [ ! -f "$MARK" ] && [ -n "$(ls -A "$DIR")" ]; then stop "$DIR holds something this script didn't make."; fi
/usr/bin/shlock -f "$LOCK" -p $$ || stop "Another one runs already, or is starting (process $(cat "$LOCK" 2>/dev/null))."
# --- What stops it all, however it ends from here ---
PIDS=()
made=""
finish() {
  # Whatever fails, the rest is done: with its window closed, not even a line can be printed. A second Ctrl+C waits too.
  set +e
  trap '' INT TERM HUP
  trap - EXIT
  echo; echo "==> Stopping. Computers that run end now."
  # The helper first, while the site is there. Each of the others takes what it started along.
  for pid in ${PIDS[@]+"${PIDS[@]}"}; do kill -TERM -- "-$pid" 2>/dev/null || true; done
  for _ in $(seq 1 60); do
    local left=""
    for pid in ${PIDS[@]+"${PIDS[@]}"}; do kill -0 -- "-$pid" 2>/dev/null && left=yes; done
    [ -n "$left" ] || break
    sleep 0.5
  done
  for pid in ${PIDS[@]+"${PIDS[@]}"}; do kill -KILL -- "-$pid" 2>/dev/null || true; done
  # The containers this site's agents worked in, which would keep their memory. Another site's carry another's name.
  local site
  site="$(docker exec "$DB" psql -U agenthix -d site -qtAc 'SELECT "siteId" FROM "SiteConfig"' 2>/dev/null || true)"
  if [ -n "$site" ]; then docker ps -aq --filter "label=agenthix-dev.site=$site" | xargs docker rm -f >/dev/null 2>&1 || true; fi
  [ -z "$made" ] || docker rm "$made" >/dev/null 2>&1
  docker stop "$DB" >/dev/null 2>&1 || true
  rm -f "$LOCK"
  echo "==> Stopped. What you made is in $DIR and is there at the next start."
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
if [ "$RESET" = true ]; then
  docker rm -f -v "$DB" >/dev/null 2>&1 || true
  docker volume rm "$DB" >/dev/null 2>&1 || true
  if [ -f "$MARK" ]; then rm -rf "$DIR"; fi
fi
umask 077
mkdir -p "$DIR/hq" "$DIR/site" "$DIR/helper/link"
touch "$MARK"
# The site makes a folder and gives it to a container at once. Of a folder that was deleted and made again, as by --reset,
# Docker Desktop doesn't see what is new in it until something in Docker has looked at it from above.
docker run --rm --network none --entrypoint ls -v "$(dirname "$DIR"):/above:ro" "$AGENT_IMAGE" "/above/$(basename "$DIR")/site" >/dev/null 2>&1 || true
new="$(mktemp -d "$DIR/site/new-XXXXXX")"
mkdir "$new/in"
docker run --rm --network none --entrypoint true --mount "type=bind,source=$new/in,target=/in" "$AGENT_IMAGE" >/dev/null 2>&1 && seen=yes || seen=""
rm -rf "$new"
[ -n "$seen" ] || stop "Docker doesn't see a new folder in $DIR. Restart Docker, or set COMPUTERS_DEV_DIR to another folder."

# --- The database server ---
# Its data has a name, so it outlives the container, which any clean-up of Docker takes away.
docker volume inspect "$DB" >/dev/null 2>&1 || rm -f "$DIR/migrated"
if ! docker start "$DB" >/dev/null 2>&1; then
  docker run -d --name "$DB" -v "$DB:/var/lib/postgresql/data" -e POSTGRES_USER=agenthix -e POSTGRES_PASSWORD=agenthix -e POSTGRES_DB=hq \
    -p 127.0.0.1::5432 "$(awk '/image: postgres/ { print $2; exit }' "$ROOT/docker-compose.yml")" >/dev/null
fi
for _ in $(seq 1 60); do docker exec "$DB" psql -h 127.0.0.1 -U agenthix -d hq -qtAc 'SELECT 1' >/dev/null 2>&1 && break; sleep 0.5; done
[ -n "$(docker exec "$DB" psql -U agenthix -d hq -qtAc "SELECT 1 FROM pg_database WHERE datname = 'site'")" ] \
  || docker exec "$DB" psql -U agenthix -d hq -qc 'CREATE DATABASE site'
AT="$(docker port "$DB" 5432/tcp | head -1)"
HQ_DATABASE="postgresql://agenthix:agenthix@$AT/hq"
SITE_DATABASE="postgresql://agenthix:agenthix@$AT/site"

# --- The Mac's helper ---
echo "==> Building the helper"
(cd "$ROOT/mac" && swift build -c release --quiet)
HELPER="$DIR/helper/agenthix-computers"
cp -f "$(cd "$ROOT/mac" && swift build -c release --show-bin-path)/agenthix-computers" "$HELPER.new"
codesign -s - -f --entitlements "$ROOT/mac/computers.entitlements" "$HELPER.new" 2>/dev/null
mv -f "$HELPER.new" "$HELPER"

IMAGE_ID="$(docker image inspect -f '{{.Id}}' "$COMPUTER_IMAGE")"
if [ "$(cat "$DIR/helper/image" 2>/dev/null)" != "$IMAGE_ID" ]; then
  echo "==> Unpacking a Computer's disk"
  made="$(docker create "$COMPUTER_IMAGE" none)"
  docker cp -q "$made:/disk/disk.qcow2" "$DIR/helper/disk.qcow2"
  docker cp -q "$made:/boot/kernel" "$DIR/helper/kernel"
  docker rm "$made" >/dev/null
  made=""
  "$HELPER" unpack "$DIR/helper/disk.qcow2" "$DIR/helper/disk.raw"
  rm -f "$DIR/helper/disk.qcow2"
  echo "$IMAGE_ID" > "$DIR/helper/image"
fi

LINK="$DIR/helper/link"
if [ ! -f "$LINK/secret" ]; then
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 3650 -subj /CN=agenthix-computers \
    -keyout "$LINK/key.pem" -out "$LINK/cert.pem" 2>/dev/null
  openssl rand -hex 32 > "$LINK/secret"
fi
if [ -z "${COMPUTERS_REFUSED+set}" ]; then
  COMPUTERS_REFUSED="$("$HELPER" home 2>/dev/null || true)"
  [ -n "$COMPUTERS_REFUSED" ] || stop "This home's public address could not be found. Set COMPUTERS_REFUSED to it."
fi
HELPER_DIR="$DIR/helper" PORT="$COMPUTERS_PORT" REFUSED="$COMPUTERS_REFUSED" DOCKER_BYTES="$(docker info -f '{{.MemTotal}}')" node -e '
  const fs = require("node:fs"), { HELPER_DIR: at, PORT, REFUSED, DOCKER_BYTES } = process.env
  fs.writeFileSync(at + "/settings.json", JSON.stringify({
    port: Number(PORT), cert: at + "/link/cert.pem", secret: at + "/link/secret", disk: at + "/disk.raw", kernel: at + "/kernel",
    folder: at + "/computers", dockerGb: Math.ceil(Number(DOCKER_BYTES) / 1024 ** 3), refused: REFUSED.split(",").filter(Boolean),
  }), { mode: 0o600 })'

# --- An account, and both databases ---
[ -f "$DIR/sign-in" ] || printf 'DEV_LOGIN_USERNAME=owner\nDEV_LOGIN_PASSWORD=%s\n' "$(openssl rand -hex 8)" > "$DIR/sign-in"
set -a; source "$DIR/sign-in"; set +a
# What the databases hold is encrypted with these, so they stay with it and not with this checkout.
[ -f "$DIR/keys" ] || printf 'HQ_KEY=%s\nSITE_KEY=%s\n' "$(openssl rand -base64 32)" "$(openssl rand -base64 32)" > "$DIR/keys"
source "$DIR/keys"
for app in hq:$HQ_SERVER_PORT site:$SITE_SERVER_PORT; do
  file="$ROOT/${app%%:*}/.env.server"
  grep -q '^PORT=' "$file" || printf 'PORT=%s\n' "${app##*:}" >> "$file"
done
export DEV_LOGIN_ENABLED=true WASP_TELEMETRY_DISABLE=1 HQ_STORAGE_ROOT="$DIR/hq"
bash "$ROOT/hq/scripts/dev/ensure-secrets-key.sh"
bash "$ROOT/scripts/dev/pair.sh"
(cd "$ROOT/site" && DATABASE_URL="$SITE_DATABASE" npm run --silent db:deploy)
NOW="$(cd "$ROOT/hq" && find migrations schema.prisma -type f -print0 | sort -z | xargs -0 shasum | shasum)"
if [ "$(cat "$DIR/migrated" 2>/dev/null)" != "$NOW" ]; then
  echo "==> Making hq's database (it compiles hq, which takes some minutes)"
  export NODE_OPTIONS=--max-old-space-size=8192
  (cd "$ROOT/hq" && export DATABASE_URL="$HQ_DATABASE" SECRETS_MASTER_KEY="$HQ_KEY" && npx wasp db migrate-dev && npx wasp db seed)
  unset NODE_OPTIONS
  echo "$NOW" > "$DIR/migrated"
fi

# --- Everything, until Ctrl+C ---
set -m
"$HELPER" run "$DIR/helper/settings.json" > "$DIR/helper/log" 2>&1 & PIDS+=($!)
(cd "$ROOT/site" && DATABASE_URL="$SITE_DATABASE" SECRETS_MASTER_KEY="$SITE_KEY" SITE_ROOT="$DIR/site" COMPUTERS_HELPER_FOLDER="$LINK" npm run dev) > "$DIR/site.log" 2>&1 & PIDS+=($!)
DATABASE_URL="$HQ_DATABASE" SECRETS_MASTER_KEY="$HQ_KEY" bash "$ROOT/hq/scripts/dev/start.sh" > "$DIR/hq.log" 2>&1 & PIDS+=($!)
set +m
echo "==> Starting hq. The first start takes some minutes."
until curl -fs -o /dev/null "http://localhost:$HQ_WEB_PORT" && curl -s -o /dev/null "http://localhost:$HQ_SERVER_PORT" \
  && grep -q 'connected to the Site' "$DIR/helper/log"; do
  for pid in "${PIDS[@]}"; do kill -0 "$pid" 2>/dev/null || { echo "Something stopped by itself. See $DIR/hq.log, $DIR/site.log and $DIR/helper/log." >&2; exit 1; }; done
  sleep 2
done
cat <<EOF

  Ready: http://localhost:$HQ_WEB_PORT
  Sign in as $DEV_LOGIN_USERNAME, with the password in $DIR/sign-in
  Logs:  $DIR/hq.log, $DIR/site.log, $DIR/helper/log
  Stop:  Ctrl+C. Release Computers in hq first: what they hold is saved only then.

EOF
while sleep 5; do
  for pid in "${PIDS[@]}"; do kill -0 "$pid" 2>/dev/null || { echo "Something stopped by itself. See the logs above." >&2; exit 1; }; done
done
