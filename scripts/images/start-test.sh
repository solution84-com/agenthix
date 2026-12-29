#!/usr/bin/env bash
# Starts one image and passes only if it starts and answers, so an image that cannot start is never published:
#   scripts/images/start-test.sh <part> <image>
# <part> is one of the parts the release publishes: host, console, hq-server, hq-web, relay, site-server, agent, executor,
# computer.
# An image carries no version: the host service and the Fleet Console are given theirs when they run, so here each
# need only answer.
#
# What it asks of each:
#   host         its status, through its CLI on the owner socket (`status`), with a state folder of its own
#   console      its status, from inside its container, where it listens
#   hq-server    its health, against a throwaway Postgres
#   site-server  its health, against a throwaway Postgres, and the git and ripgrep it runs
#   hq-web       its page
#   relay        it refuses to start without its secret and says so, and with it answers its health path and a
#                browser's request (a 404 for a path that is no ticket, on any host)
#   agent        its harnesses' versions, run hardened (read-only root, writable /tmp and /home/agent, no capabilities),
#                the launcher, and its tools-stage-key label
#   executor     as a step runs it (read-only root, no network, no capabilities): uid 1001, gh and push-bundle
#                present, no credential helper in any git config, and of the agent image's files only the starter
#   computer     its kernel and its disk, started as a virtual machine by a processor emulated in software (so it needs no
#                KVM), up to the line that says it is ready
#
# Everything it makes is named from one prefix of its own for the run (`imgtest-<part>-<pid>`), and everything it
# made, and only that, is removed when it ends, whether it passes or not: it never touches another container,
# network or volume, publishes no port, mounts no Docker socket and removes no image.
set -uo pipefail
cd "$(dirname "$0")/../.." || exit 2

PART="${1:-}"
IMAGE="${2:-}"
case "$PART" in
  host | console | hq-server | hq-web | relay | site-server | agent | executor | computer) ;;
  *) echo "Usage: $0 <host|console|hq-server|hq-web|relay|site-server|agent|executor|computer> <image>" >&2; exit 2 ;;
esac
[ -n "$IMAGE" ] || { echo "Usage: $0 $PART <image>" >&2; exit 2; }

RUN="imgtest-$PART-$$"
# The host service's namespace: lower-case letters and digits, never the default install's, so whatever it would
# name carries the run's own prefix.
NS="imgtest$$"
TIMEOUT="${START_TEST_TIMEOUT:-180}"
containers=()
network=""
state=""

say() { echo "start test, $PART: $*"; }
fail() {
  say "FAILS: $*"
  for c in ${containers[@]+"${containers[@]}"}; do
    echo "--- logs of $c ---"
    docker logs --tail 80 "$c" 2>&1
  done
  exit 1
}

cleanup() {
  # Told to stop again (a runner's TERM after the terminal's Ctrl-C), it still finishes, or containers stay.
  trap '' INT TERM HUP
  if [ -n "$state" ] && [ "${#containers[@]}" -gt 0 ]; then
    # What the host service wrote belongs to root on a Linux machine, so it is removed from inside.
    docker exec "${containers[0]}" sh -c 'rm -rf /state/* /state/.[!.]*' > /dev/null 2>&1
  fi
  for c in ${containers[@]+"${containers[@]}"}; do docker rm -f -v "$c" > /dev/null 2>&1; done
  [ -n "$network" ] && docker network rm "$network" > /dev/null 2>&1
  [ -n "$state" ] && rm -rf "$state"
}
trap cleanup EXIT

start() {
  local name="$1"; shift
  containers+=("$name")
  docker run -d --name "$name" "$@" > /dev/null || fail "$name did not start"
}

running() { [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" = true ]; }

# Runs the check given until it passes, while the container is still running, for up to $TIMEOUT seconds.
wait_for() {
  local container="$1" what="$2"; shift 2
  local deadline=$((SECONDS + TIMEOUT))
  while [ "$SECONDS" -lt "$deadline" ]; do
    if "$@" > /dev/null 2>&1; then return 0; fi
    running "$container" || fail "$container stopped before $what"
    sleep 1
  done
  fail "$what, within ${TIMEOUT}s"
}

secret() { head -c 32 /dev/urandom | base64 | tr -d '\n'; }

# A throwaway Postgres on the run's own network, the same image a host service installs, fixed by digest.
postgres() {
  local pg
  pg="$(sed -nE "s/^export const POSTGRES_IMAGE = '([^']+)'.*/\1/p" host/src/images/published.ts)"
  [ -n "$pg" ] || fail "no Postgres image named in host/src/images/published.ts"
  network="$RUN"
  docker network create "$network" > /dev/null || fail "the network $network could not be made"
  DB_PASSWORD="$(secret | tr -dc 'A-Za-z0-9')"
  start "$RUN-db" --network "$network" -e POSTGRES_PASSWORD="$DB_PASSWORD" -e POSTGRES_DB=startup "$pg"
  wait_for "$RUN-db" "Postgres answered" docker exec "$RUN-db" pg_isready -U postgres -d startup
  DATABASE_URL="postgresql://postgres:$DB_PASSWORD@$RUN-db:5432/startup"
}

# GET <url> from inside <container> with its own Node, printing the body; fails unless the answer is 200.
fetch_inside() {
  docker exec "$1" node -e "fetch(process.argv[1]).then(async r => { const b = await r.text(); process.stdout.write(b); process.exit(r.status === 200 ? 0 : 1) }, () => process.exit(1))" "$2"
}

docker image inspect "$IMAGE" >/dev/null 2>&1 || { say "FAILS: there is no image $IMAGE on this machine"; exit 1; }

case "$PART" in
  host)
    state="$(mktemp -d)"
    start "$NS-host" -e INSTALL_NAMESPACE="$NS" -v "$state:/state" "$IMAGE"
    host_answers() { docker exec "$NS-host" agenthix status | grep -qF "host service "; }
    wait_for "$NS-host" "it answered its status on the owner socket" host_answers
    say "passes: answers on its owner socket as a host service"
    ;;
  console)
    # An address on the container's own loopback, where nothing answers: the console starts and keeps dialling.
    start "$RUN" -e CONSOLE_HQ_ADDRESS=http://127.0.0.1:9 "$IMAGE"
    console_answers() { fetch_inside "$RUN" http://127.0.0.1:4301/api/status | grep -qF "\"version\":"; }
    wait_for "$RUN" "it answered its status" console_answers
    say "passes: answers its status"
    ;;
  hq-server)
    postgres
    start "$RUN" --network "$network" -e PORT=4101 -e DATABASE_URL="$DATABASE_URL" \
      -e WASP_SERVER_URL=http://localhost:4100 -e WASP_WEB_CLIENT_URL=http://localhost:4100 \
      -e JWT_SECRET="$(secret)" -e SECRETS_MASTER_KEY="$(secret)" -e HQ_STORAGE_ROOT=/hq-storage "$IMAGE"
    hq_healthy() { fetch_inside "$RUN" http://127.0.0.1:4101/health | grep -qF '"status":"ok"'; }
    wait_for "$RUN" "it answered its health" hq_healthy
    say "passes: migrated its database and answers its health"
    ;;
  site-server)
    postgres
    start "$RUN" --init --network "$network" -e PORT=4201 -e DATABASE_URL="$DATABASE_URL" \
      -e SITE_ROOT=/site-data -e SECRETS_MASTER_KEY="$(secret)" "$IMAGE"
    site_healthy() { fetch_inside "$RUN" http://127.0.0.1:4201/health | grep -qF '"status":"ok"'; }
    wait_for "$RUN" "it answered its health" site_healthy
    # The server runs git itself (a workspace's status, repository work), and ripgrep for knowledge search.
    docker exec "$RUN" git --version >/dev/null 2>&1 || fail "it has no git"
    docker exec "$RUN" rg --version >/dev/null 2>&1 || fail "it has no ripgrep"
    say "passes: migrated its database, answers its health, and has git and ripgrep"
    ;;
  hq-web)
    start "$RUN" -e HQ_URL=http://localhost:4100 "$IMAGE"
    web_page() { docker exec "$RUN" wget -qO- http://127.0.0.1:4100/ | grep -qE '<script[^>]+src="/[^"]+\.js"'; }
    wait_for "$RUN" "it served its page" web_page
    say "passes: serves the browser app's page"
    ;;
  relay)
    # Without its secret it stops at once and names what is missing (and never prints a secret it was given).
    out="$(docker run --rm --name "$RUN-refuses" -e RELAY_HQ_ADDRESS=http://127.0.0.1:9 "$IMAGE" 2>&1)" \
      && fail "it started without HQ_RELAY_SECRET"
    printf '%s' "$out" | grep -qF 'HQ_RELAY_SECRET is not set' || fail "it did not say HQ_RELAY_SECRET is missing: $out"
    # With it, on an address of its own loopback where hq does not answer: it listens and keeps dialling, and answers
    # its health path (the one hq's compose set checks) with ok, then refuses a path no ticket is.
    relay_secret="$(secret | tr -dc 'A-Za-z0-9')"
    start "$RUN" -e RELAY_HQ_ADDRESS=http://127.0.0.1:9 -e HQ_RELAY_SECRET="$relay_secret" -e HQ_URL=http://localhost:4100 "$IMAGE"
    relay_healthy() { fetch_inside "$RUN" http://127.0.0.1:4401/health | grep -qx 'ok'; }
    wait_for "$RUN" "it answered its health" relay_healthy
    relay_answers() { docker exec "$RUN" node -e "fetch('http://127.0.0.1:4401/t/x').then(async r => process.exit(r.status === 404 && (await r.text()).includes('Not found') ? 0 : 1), () => process.exit(1))"; }
    wait_for "$RUN" "it answered a browser's request" relay_answers
    docker logs "$RUN" 2>&1 | grep -qF "$relay_secret" && fail "it printed its secret"
    say "passes: refuses to start without its secret, answers its health, and answers a browser's request"
    ;;
  agent)
    # As the site runs it: under Docker's init, on no network, hardened (read-only root, a writable /tmp and
    # /home/agent, no capabilities). The folder arguments match site/src/agents/runtime/containerRunArgs.ts.
    containers+=("$RUN")
    # shellcheck disable=SC2016 # the script is for the container's shell, not this one
    check='
      claude --version && opencode --version
      test "$(id -u)" = 1001 || { echo "it does not run as uid 1001"; exit 1; }
      touch /tmp/w /home/agent/w || { echo "/tmp or /home/agent is not writable"; exit 1; }
      ! touch /usr/local/w 2> /dev/null || { echo "the root is writable"; exit 1; }
      test "$(grep ^CapEff /proc/self/status | tr -d "[:space:]")" = CapEff:0000000000000000 || { echo "a capability is held"; exit 1; }
      /usr/local/lib/agenthix/bin/agenthix-contain /bin/true || { echo "the launcher does not run"; exit 1; }
    '
    out="$(docker run --name "$RUN" --init --network none --read-only --tmpfs /tmp:rw,nosuid,nodev,size=64m,mode=1777 \
      --tmpfs /home/agent:rw,nosuid,nodev,size=64m,uid=1001,gid=1001,mode=0700 --cap-drop ALL \
      --security-opt no-new-privileges "$IMAGE" sh -c "$check" 2>&1)" \
      || fail "its harnesses did not run hardened: $out"
    tools_key="$(docker image inspect -f '{{index .Config.Labels "tools-stage-key"}}' "$IMAGE" 2>/dev/null)"
    [ "$tools_key" = "$(node scripts/images/keys.mjs --worktree --tools-key)" ] \
      || fail "its tools-stage-key label is '$tools_key', not the tools stage's key (build it with --label tools-stage-key=<key>)"
    say "passes: with $(printf '%s' "$out" | tr '\n' ' ')"
    ;;
  executor)
    # As the site starts a step: read-only root, a writable /tmp, no network, no capabilities.
    containers+=("$RUN")
    # shellcheck disable=SC2016 # the script is for the container's shell, not this one
    check='
      test "$(id -u)" = 1001 || { echo "it does not run as uid 1001"; exit 1; }
      gh --version | head -n 1
      command -v push-bundle > /dev/null || { echo "push-bundle is missing"; exit 1; }
      test -z "$(git config --show-origin --get-all credential.helper)" || { echo "git has a credential helper:"; git config --show-origin --get-all credential.helper; exit 1; }
      test ! -e /etc/gitconfig || { echo "there is a system git config"; exit 1; }
      for f in /usr/local/bin/agenthix-git-credential /usr/local/bin/claude /usr/local/bin/opencode; do
        test ! -e "$f" || { echo "$f is in the executor image"; exit 1; }
      done
      # The starter alone: in a cluster a step is given its values through it.
      held="$(find /usr/local/lib/agenthix -type f)"
      test "$held" = /usr/local/lib/agenthix/bin/agenthix-start || { echo "it holds more than the starter, or not that: $held"; exit 1; }
      echo "no credential helper, uid 1001"
    '
    out="$(docker run --name "$RUN" --init --network none --read-only --tmpfs /tmp:rw,size=64m --cap-drop ALL \
      --security-opt no-new-privileges "$IMAGE" sh -c "$check" 2>&1)" \
      || fail "it is not the executor image: $out"
    tools_key="$(docker image inspect -f '{{index .Config.Labels "tools-stage-key"}}' "$IMAGE" 2>/dev/null)"
    [ "$tools_key" = "$(node scripts/images/keys.mjs --worktree --tools-key)" ] \
      || fail "its tools-stage-key label is '$tools_key', not the tools stage's key (build it with --label tools-stage-key=<key>)"
    say "passes: $(printf '%s' "$out" | tr '\n' ' ')"
    ;;
  computer)
    # The emulator is no part of the image, and is Debian's own.
    emulator="imgtest/emulator:dev"
    printf 'FROM %s\nRUN apt-get update && apt-get install -y --no-install-recommends qemu-system-arm qemu-system-x86 && rm -rf /var/lib/apt/lists/*\n' "$(sed -nE 's/^FROM (debian[^ ]+) AS disk$/\1/p' computer/docker/Dockerfile)" \
      | docker build -q -t "$emulator" - > /dev/null || fail "the emulator's image does not build"
    containers+=("$RUN-files")
    docker create --name "$RUN-files" "$IMAGE" none > /dev/null || fail "it is not an image to read from"
    state="$(mktemp -d "${TMPDIR:-/tmp}/$RUN.XXXXXX")"
    docker cp -q "$RUN-files:/disk/disk.qcow2" "$state/disk.qcow2" && docker cp -q "$RUN-files:/boot/kernel" "$state/kernel" \
      || fail "its disk or its kernel is not where KubeVirt reads them"
    chmod 0644 "$state/disk.qcow2" "$state/kernel"
    case "$(docker image inspect -f '{{.Architecture}}' "$IMAGE")" in
      arm64) machine="qemu-system-aarch64 -M virt"; console=ttyAMA0 ;;
      *) machine="qemu-system-x86_64 -M q35"; console=ttyS0 ;;
    esac
    # The network card is KubeVirt's: the emulator's own on x86-64 is a real one's, whose driver the Computer leaves out.
    # shellcheck disable=SC2086 # the program and its machine are two words
    start "$RUN" --network none -v "$state:/computer:ro" "$emulator" $machine -cpu max -accel tcg,thread=multi -smp 2 -m 1024 \
      -nographic -no-reboot -nic user,model=virtio-net-pci -kernel /computer/kernel -append "root=/dev/vda rw console=$console quiet panic=-1" \
      -drive file=/computer/disk.qcow2,if=virtio,snapshot=on
    ready() { docker logs "$RUN" 2>&1 | grep -q "Computer is ready.*network yes"; }
    TIMEOUT="${START_TEST_TIMEOUT:-600}" wait_for "$RUN" "it said it was ready" ready
    say "passes: $(docker logs "$RUN" 2>&1 | grep -o 'Computer is ready.*' | head -n 1 | tr -d '\r')"
    ;;
esac
