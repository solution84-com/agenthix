#!/usr/bin/env bash
# Builds every image a machine runs, for this machine's own platform, and start-tests each (start-test.sh): part of
# the full regression before a unit merges to main:
#   scripts/images/start-test-all.sh [<part> ...]
# With parts named, only those. The images are tagged imgtest/<part>:<tag> and kept, with this checkout's own tag
# (scripts/images/tag.mjs), each labelled content-key=<key> (scripts/images/keys.mjs, over the working tree as it is
# now): a part is built only when its image is missing or carries another key, so a second run builds only what changed.
# START_TEST_NO_BUILD=1 tests the ones already built.
# Each is built as a machine's own build is (with no version, as the release builds them). It stops at nothing:
# every image is tested, and it fails at the end if any one did. The parts are listed in scripts/images/parts.json.
# A build is refused when Docker's disk has under 20 GB free (IMAGE_BUILD_MIN_FREE_GB changes the floor), unless every
# image is already built (scripts/images/free-disk.mjs).
set -uo pipefail
cd "$(dirname "$0")/../.." || exit 2
# No credential helper for this script's Docker commands, which can wait on one for ever with no terminal; the images
# it pulls are public (scripts/dev/docker-config.mjs). A DOCKER_CONFIG the caller set is kept.
if [ -z "${DOCKER_CONFIG:-}" ]; then
  DOCKER_CONFIG="$(node scripts/dev/docker-config.mjs)" || exit 2
  if [ -n "$DOCKER_CONFIG" ]; then export DOCKER_CONFIG; else unset DOCKER_CONFIG; fi
fi

TOOLS_KEY="$(node scripts/images/keys.mjs --worktree --tools-key)" || { echo "Could not compute the tools stage key." >&2; exit 2; }
KEYS="$(node scripts/images/keys.mjs --worktree --json)" || { echo "Could not compute the content keys." >&2; exit 2; }
TAG="$(node scripts/images/tag.mjs)" || { echo "Could not name this checkout's images." >&2; exit 2; }
PARTS="$(node scripts/images/parts.mjs)" || { echo "Could not read scripts/images/parts.json." >&2; exit 2; }
# hq fetches the robots bundle while building. A GitHub token is optional: with one (GH_TOKEN, else the GitHub CLI's
# login) the download goes through GitHub's API; without one it is fetched from the release's public address.
if [ -z "${GH_TOKEN:-}" ] && command -v gh >/dev/null; then
  GH_TOKEN="$(gh auth token 2>/dev/null || true)"
  [ -z "$GH_TOKEN" ] || export GH_TOKEN
fi

wanted=" $* "
results=()
failed=0
# The list is read on its own descriptor, so nothing run in the loop can swallow it from stdin.
while read -r part file target <&3; do
  [ "$#" -eq 0 ] || [[ "$wanted" == *" $part "* ]] || continue
  image="imgtest/$part:$TAG"
  echo "=== $part"
  key="$(node -p 'JSON.parse(process.argv[1])[process.argv[2]]' "$KEYS" "$part")"
  if [ "${START_TEST_NO_BUILD:-}" != 1 ]; then
    have="$(docker image inspect -f '{{index .Config.Labels "content-key"}}' "$image" 2>/dev/null || true)"
    have_tools="$(docker image inspect -f '{{index .Config.Labels "tools-stage-key"}}' "$image" 2>/dev/null || true)"
    case "$part" in agent | executor) ;; *) have_tools="$TOOLS_KEY" ;; esac
    if [ "$have" = "$key" ] && [ "$have_tools" = "$TOOLS_KEY" ]; then
      echo "Already built for this content ($key)."
    else
      node scripts/images/free-disk.mjs || exit 2
      args=(-f "$file" -t "$image" --label "content-key=$key")
      # The agent and executor images share one tools stage; its key is what hq compares across an image upgrade.
      case "$part" in agent | executor) args+=(--label "tools-stage-key=$TOOLS_KEY") ;; esac
      [ "$target" = - ] || args+=(--target "$target")
      [ -n "${GH_TOKEN:-}" ] && args+=(--secret id=github_token,env=GH_TOKEN)
      if ! docker build "${args[@]}" .; then
        results+=("FAILS  $part: it does not build")
        failed=$((failed + 1))
        continue
      fi
    fi
  fi
  if scripts/images/start-test.sh "$part" "$image"; then
    results+=("passes $part")
  else
    results+=("FAILS  $part: it does not start and answer")
    failed=$((failed + 1))
  fi
done 3<<< "$PARTS"

[ "${#results[@]}" -gt 0 ] || { echo "No image is named $*: the parts are $(echo "$PARTS" | cut -d' ' -f1 | paste -sd, - | sed 's/,/, /g')." >&2; exit 2; }
echo
echo "=== start test, every image"
printf '%s\n' "${results[@]}"
if [ "$failed" -gt 0 ]; then echo "$failed failed"; exit 1; fi
echo "all pass"
