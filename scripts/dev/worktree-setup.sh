#!/usr/bin/env bash
# Makes a new worktree ready to typecheck, test and run a stack: installs the modules a change needs, as CI installs
# them, and builds core, which the others take as a package. A worktree starts with no installs at all.
#
#   scripts/dev/worktree-setup.sh [module…]     from the worktree's root; no module: core, ui, hq, site and relay
#
# With hq, it also builds hq's server once (scripts/regression/hq-built.mjs --build), and with the relay, the relay, which
# the browser tests' stacks run from (scripts/regression/e2e-stack.mjs).
#
# A module already installed is left as it is. hq installs through its own script (scripts/install.sh), which compiles
# Wasp with the heap it needs. Run it through the machine's heavy lock (`heavy scripts/dev/worktree-setup.sh`) when
# other work shares the machine.
set -euo pipefail
cd "$(dirname "$0")/../.."

modules=("$@")
[ ${#modules[@]} -gt 0 ] || modules=(core ui hq site relay)

install() {
  local module="$1"
  if [ -d "$module/node_modules" ]; then echo "$module: already installed"; return; fi
  echo "$module: installing"
  case "$module" in
    hq) hq/scripts/install.sh ;;
    *) (cd "$module" && npm ci --no-audit --no-fund) ;;
  esac
}

# core first: every other module takes its build.
install core
[ -f core/dist/index.js ] || (cd core && npm run build)
for module in "${modules[@]}"; do
  [ "$module" = core ] && continue
  [ -f "$module/package-lock.json" ] || { echo "no module called $module"; exit 1; }
  install "$module"
done
for module in "${modules[@]}"; do
  # The stacks run the relay from its build.
  if [ "$module" = relay ] && [ ! -f relay/dist/relay.js ]; then (cd relay && npm run build); fi
  if [ "$module" = hq ] && [ ! -f hq/.wasp/out/server/bundle/server.js ]; then
    echo "hq: building its server, for the browser tests' stacks"
    node scripts/regression/hq-built.mjs --build
  fi
done
echo "ready: ${modules[*]}"
