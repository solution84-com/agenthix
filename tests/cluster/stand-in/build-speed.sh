# The first steps of HQ's build, timed one by one: which of them a Computer is slow at, beside the machine it is on.
D=$(mktemp -d -p "${1:-$HOME}"); trap 'rm -rf "$D"' EXIT; cd "$D" || exit 1
export npm_config_cache=$D/npm npm_config_audit=false npm_config_fund=false TIMEFORMAT='%R s (%U working, %S in the kernel)'
said() { local what=$1 out; shift; out=$( { time "$@" >"$D/last" 2>&1; } 2>&1 ) && echo "$what: $out" || { echo "$what: failed"; tail -5 "$D/last"; }; }
said 'the code cloned' git clone -q --depth 1 https://github.com/solution84-com/agenthix code
cd code/core
said "core's packages, downloaded and unpacked" npm ci
rm -r node_modules
said "core's packages, unpacked from the cache" npm ci --prefer-offline
said 'core built' npm run build
cd ../ui
said "ui's packages, downloaded and unpacked" npm ci
said "ui's types checked" npx tsc --noEmit
