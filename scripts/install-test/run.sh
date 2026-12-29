#!/usr/bin/env bash
# The install test: the product tested in the shape it is installed in, since a send that froze over plain http at a
# network address once passed every test run at localhost. It is a test installation: it installs the images the image
# start test keeps (building any that is missing), starts a host service of its own, `<namespace>-host` with INSTALL_NAMESPACE set to a namespace it makes up and a
# state folder of its own, runs `agenthix install` at this machine's network address over plain http on free ports it
# chooses, and walks through HQ in a real browser (hq/e2e/install/): the first admin made, a message sent to a stand-in model
# (no real model is called), a conversation opened, the Fleet Console opened. Then it removes only what it made.
# Setup's speech providers cannot be checked with their vendors from a test: the walkthrough answers that call and
# puts each provider in the install's database from inside its hq-server container (speech-provider.cjs), so no
# database address or secrets key is read out of the install.
#
#   scripts/install-test/run.sh
#
# A host service built here (`dev`) is the one kind that runs images built here, so no signature check is bypassed.
# It runs beside whatever else is installed here: the host service's own check refuses a port or address block
# another installation holds. It refuses, touching nothing, when a port it was told to use is taken. Settings, all
# optional:
#   INSTALL_TEST_IP            the network address to install at (found from the machine's own when unset)
#   INSTALL_TEST_HQ_PORT       HQ's port; INSTALL_TEST_CONSOLE_PORT the Fleet Console's (on 127.0.0.1);
#                              INSTALL_TEST_MODEL_PORT the stand-in model's. Each is a free port chosen when unset.
#   INSTALL_TEST_NO_BUILD=1  build nothing: a missing image is an error (the release build installs the candidate's images)
#   INSTALL_TEST_AGENTS       cluster or docker: where the site's agents must run on this machine, checked once installed
#   INSTALL_TEST_KEEP=1      leave everything running afterwards, and say how to remove it
#   INSTALL_TEST_LOGS        where the logs go (a new folder under the system's temporary folder)
#   IMAGE_BUILD_MIN_FREE_GB  the free disk a build needs, 20 GB unless set; below it nothing is built (scripts/images/free-disk.mjs)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOGS="${INSTALL_TEST_LOGS:-$(mktemp -d "${TMPDIR:-/tmp}/install-test-logs.XXXXXX")}"
mkdir -p "$LOGS"

say() { printf '\n== %s\n' "$*"; }
fail() { printf '\nThe install test failed: %s\n' "$*" >&2; exit 1; }

command -v docker >/dev/null || fail 'Docker is not on this machine.'
command -v node >/dev/null || fail 'Node is not on this machine.'
# No credential helper for this script's Docker commands, which can wait on one for ever with no terminal; the images
# it pulls are public (scripts/dev/docker-config.mjs). A DOCKER_CONFIG the caller set is kept.
if [ -z "${DOCKER_CONFIG:-}" ]; then
  DOCKER_CONFIG="$(node "$ROOT/scripts/dev/docker-config.mjs")" || fail 'could not make a Docker configuration without a credential helper.'
  if [ -n "$DOCKER_CONFIG" ]; then export DOCKER_CONFIG; else unset DOCKER_CONFIG; fi
fi

# --- Names, from core's branding module, never written here ----------------------------------------------------
if [ ! -f "$ROOT/core/dist/index.js" ]; then
  say 'Building core, for the image names'
  (cd "$ROOT/core" && npm run build >/dev/null)
fi
core() { node --input-type=module -e "const m = await import('$ROOT/core/dist/index.js'); console.log($1)"; }
CLI="$(core 'm.BRANDING.cliCommand')"
image() { core "m.imageName('$1')"; }

# Free ports it chooses from the range a person may choose from, unless told which to use; each is checked before
# anything is touched.
RANGE_FIRST="$(core 'm.CHOSEN_PORT_RANGE.first')"
RANGE_LAST="$(core 'm.CHOSEN_PORT_RANGE.last')"
CHOSEN=()
while IFS= read -r port; do CHOSEN+=("$port"); done < <(node "$ROOT/scripts/install-test/ports.mjs" free 3 "$RANGE_FIRST" "$RANGE_LAST")
HQ_PORT="${INSTALL_TEST_HQ_PORT:-${CHOSEN[0]}}"
CONSOLE_PORT="${INSTALL_TEST_CONSOLE_PORT:-${CHOSEN[1]}}"
MODEL_PORT="${INSTALL_TEST_MODEL_PORT:-${CHOSEN[2]}}"

# A namespace of its own for the run: every name the host service makes starts with it, and nothing else is touched.
NS="hti$(LC_ALL=C tr -dc 'a-z0-9' </dev/urandom | head -c 8 || true)"
[[ "$NS" =~ ^hti[a-z0-9]{8}$ ]] || fail "could not make a namespace (got $NS)."

# --- Refuse before touching anything -----------------------------------------------------------------------------
taken="$(node "$ROOT/scripts/install-test/ports.mjs" taken "$HQ_PORT" "$CONSOLE_PORT" "$MODEL_PORT")"
[ -z "$taken" ] || fail "port $taken is already in use here. Nothing was touched; free it, or choose others with INSTALL_TEST_HQ_PORT, INSTALL_TEST_CONSOLE_PORT and INSTALL_TEST_MODEL_PORT."

if [ -z "${INSTALL_TEST_IP:-}" ]; then
  if command -v ipconfig >/dev/null && [ "$(uname)" = Darwin ]; then
    INSTALL_TEST_IP="$(ipconfig getifaddr en0 || ipconfig getifaddr en1 || true)"
  else
    INSTALL_TEST_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}' | head -1)"
  fi
fi
[[ "${INSTALL_TEST_IP:-}" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "could not find this machine's network address: set INSTALL_TEST_IP."
case "$INSTALL_TEST_IP" in 127.*) fail "$INSTALL_TEST_IP is this machine only; the test needs its network address." ;; esac
ADDRESS="http://$INSTALL_TEST_IP:$HQ_PORT"
MODEL_URL="http://$INSTALL_TEST_IP:$MODEL_PORT/v1"
echo "Namespace $NS; HQ at $ADDRESS; the Fleet Console on 127.0.0.1:$CONSOLE_PORT; the stand-in model at $MODEL_URL; logs in $LOGS"

# --- Every image, the ones the image start test built ----------------------------------------------------------------
# The parts are listed in scripts/images/parts.json. The test installs the images the start test keeps
# (imgtest/<part>:<this checkout's tag>, scripts/images/tag.mjs) and builds none of its own: a part whose image is missing is built, and started, by
# scripts/images/start-test-all.sh. The installation finds them by a tag that carries the test's namespace
# (install --image-tag), never by their bare names, which every checkout on the machine shares.
TAG="$(node "$ROOT/scripts/images/tag.mjs")"
PARTS="$(node "$ROOT/scripts/images/parts.mjs" | cut -d ' ' -f 1)"
for part in $PARTS; do
  if ! docker image inspect "imgtest/$part:$TAG" >/dev/null 2>&1; then
    [ "${INSTALL_TEST_NO_BUILD:-0}" != 1 ] || fail "the image imgtest/$part:$TAG is missing, and INSTALL_TEST_NO_BUILD=1 builds none. Nothing was touched."
    node "$ROOT/scripts/images/free-disk.mjs" || fail 'there is not enough free disk to build the images.'
    say "Building imgtest/$part:$TAG (scripts/images/start-test-all.sh)"
    "$ROOT/scripts/images/start-test-all.sh" "$part" >"$LOGS/build-$part.log" 2>&1 \
      || { tail -40 "$LOGS/build-$part.log" >&2; fail "the image imgtest/$part:$TAG did not build and start."; }
  fi
done
HOST_IMAGE="imgtest/host:$TAG"

# --- Tear down only what it made --------------------------------------------------------------------------------
STATE="$(mktemp -d "${TMPDIR:-/tmp}/install-test-state.XXXXXX")"
MODEL_PID=''
ours() { # <containers|volumes|networks|tags>: the names that carry the namespace
  case "$1" in
    containers) docker ps --all --format '{{.Names}}' | grep -E "^$NS-" ;;
    volumes) docker volume ls --format '{{.Name}}' | grep -E "^$NS-" ;;
    networks) docker network ls --format '{{.Name}}' | grep -E "^$NS-" ;;
    tags) docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E ":$NS-test$" ;;
  esac || true
}
# On Linux an install sets the machine up as the Site's K3s cluster; one that was there before is not ours.
K3S_REMOVE=/usr/local/bin/k3s-uninstall.sh
K3S_WAS_HERE=0
[ -e "$K3S_REMOVE" ] && K3S_WAS_HERE=1
teardown() {
  local status=$?
  # Told to stop again (a runner's TERM after the terminal's Ctrl-C), it still finishes, or containers stay.
  trap '' INT TERM HUP
  [ -n "$MODEL_PID" ] && kill "$MODEL_PID" 2>/dev/null || true
  for c in $(ours containers); do docker logs "$c" >"$LOGS/container-$c.log" 2>&1 || true; done
  if [ "${INSTALL_TEST_KEEP:-0}" = 1 ]; then
    echo "Kept. To remove it: the containers, volumes and networks whose names start with $NS-, the image tags :$NS-test, the firewall table" \
      "${NS}_agents, and $STATE. On Linux, the Site's cluster too: $K3S_REMOVE and the firewall table ${NS}_cluster."
    exit "$status"
  fi
  say "Removing what the test made ($NS)"
  for c in $(ours containers); do docker rm -f "$c" >/dev/null 2>&1 || true; done
  for v in $(ours volumes); do docker volume rm -f "$v" >/dev/null 2>&1 || true; done
  for n in $(ours networks); do docker network rm "$n" >/dev/null 2>&1 || true; done
  # The agent protections' firewall table is the namespace's own; the state folder's files are the container's.
  if [ "$K3S_WAS_HERE" = 0 ] && [ -e "$K3S_REMOVE" ]; then sudo -n "$K3S_REMOVE" >"$LOGS/k3s-uninstall.log" 2>&1 || echo "K3s was not removed: run sudo $K3S_REMOVE" >&2; fi
  for table in agents cluster; do
    docker run --rm --network host --cap-add NET_ADMIN --entrypoint nft "$HOST_IMAGE" delete table inet "${NS}_$table" >/dev/null 2>&1 || true
  done
  docker run --rm -v "$STATE:/state" --entrypoint sh "$HOST_IMAGE" -c 'rm -rf /state/* /state/.[!.]*' >/dev/null 2>&1 || true
  rm -rf "$STATE"
  for t in $(ours tags); do docker image rm "$t" >/dev/null 2>&1 || true; done
  left="$(ours containers; ours volumes; ours networks; ours tags)"
  [ -z "$left" ] || echo "Not removed, remove by hand: $left" >&2
  echo "Logs: $LOGS"
  exit "$status"
}
trap teardown EXIT
for part in $PARTS; do [ "$part" = host ] || docker tag "imgtest/$part:$TAG" "$(image "$part"):$NS-test"; done

# --- The host service, under the test's namespace ---------------------------------------------------------------
say 'Starting the host service'
docker run -d --name "$NS-host" \
  -v /var/run/docker.sock:/var/run/docker.sock -v "$STATE:/state" \
  -v "$NS-host-figures:/run/host-figures" -e TZ=UTC -e INSTALL_NAMESPACE="$NS" \
  --network host --cap-add NET_ADMIN \
  --label "com.docker.compose.project=$NS-host" "$HOST_IMAGE" >/dev/null
for _ in $(seq 1 60); do
  docker exec "$NS-host" "$CLI" status >/dev/null 2>&1 && break
  sleep 2
done
docker exec "$NS-host" "$CLI" status >/dev/null 2>&1 || fail 'the host service did not answer.'

say 'Starting the stand-in model'
node "$ROOT/scripts/install-test/stand-in-model.mjs" "$MODEL_PORT" "$LOGS/model.log" >"$LOGS/model-server.log" 2>&1 &
MODEL_PID=$!

say "Installing at $ADDRESS"
docker exec "$NS-host" "$CLI" install --address "$ADDRESS" --hq-port "$HQ_PORT" --console-port "$CONSOLE_PORT" --image-tag "$NS-test" --yes 2>&1 | tee "$LOGS/install.txt"
# The install wraps its words at the terminal's width, so the lines are joined before looking.
tr -s ' \n' ' ' < "$LOGS/install.txt" | grep -q 'Voice and dictation do not work at this address' \
  || fail 'the install did not say that voice and dictation need https or localhost at this address.'
LINK="$(grep -Eo 'https?://[^ ]+/invite/[^ ]+' "$LOGS/install.txt" | head -1 || true)"
[ -n "$LINK" ] || fail 'the install printed no link for the first account.'
HQ_SERVER="$NS-hq-server"
docker inspect "$HQ_SERVER" >/dev/null 2>&1 || fail "the install made no container $HQ_SERVER."

AGENTS=docker
[ "$K3S_WAS_HERE" = 0 ] && [ -e "$K3S_REMOVE" ] && AGENTS=cluster
echo "The site runs its agents in: $AGENTS"
[ "${INSTALL_TEST_AGENTS:-$AGENTS}" = "$AGENTS" ] || fail "the site was to run its agents in: $INSTALL_TEST_AGENTS."

say 'Walking through HQ in a browser'
(cd "$ROOT/hq" && INSTALL_TEST_HQ="$ADDRESS" INSTALL_TEST_LINK="$LINK" INSTALL_TEST_MODEL="$MODEL_URL" \
  INSTALL_TEST_HQ_SERVER="$HQ_SERVER" INSTALL_TEST_CONSOLE="http://127.0.0.1:$CONSOLE_PORT" npx playwright test --project install --workers 1 --output "$LOGS/playwright")

replies="$(grep -c 'POST /chat/completions' "$LOGS/model.log" 2>/dev/null || true)"
echo "The stand-in model answered ${replies:-0} chat requests; no real model was called."
say 'The install test passed'
