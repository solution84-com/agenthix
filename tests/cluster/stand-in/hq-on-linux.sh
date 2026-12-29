# HQ installed, built and its browser tests run, as a contributor would on Linux: from the public repository, with no secret.
# Says its state in the last line of ~/hq-try/said, which is what the test asks for.
# Run again, it goes on from what is installed. ONLY_BUILD=1 stops once it is built, and AGAIN=1 builds a second copy, with what the first one downloaded still there.
T=~/hq-try; mkdir -p $T; cd $T; exec > >(while IFS= read -r line; do printf '%(%T)T %s\n' -1 "$line"; done >> $T/log) 2>&1
say() { echo "$(date +%T) $*" | tee -a $T/said; }
( while sleep 5; do awk '/MemTotal/{t=$2}/MemAvailable/{print int((t-$2)/1024)}' /proc/meminfo; done >> $T/memory ) & watch=$!
trap 'kill $watch' EXIT
step() { say "begins: $1"; from=$(date +%s); shift; if "$@"; then say "done in $(( $(date +%s) - from ))s, most memory used so far $(sort -n $T/memory | tail -1) MB"; else say "FAILED: $*"; say END; exit 1; fi; }
export CI=1 WASP_TELEMETRY_DISABLE=1
# A key for this try alone: hq and its site don't start without one, and the stack takes it from its environment.
export SECRETS_MASTER_KEY=$(openssl rand -base64 32)
[ -d code/.git ] || step clone git clone -q --depth 1 https://github.com/solution84-com/agenthix code
cd code
step 'install and build' scripts/dev/worktree-setup.sh
[ -z "$AGAIN" ] || { cd ..; step 'clone again' git clone -q --depth 1 https://github.com/solution84-com/agenthix again; cd again; step 'install and build again' scripts/dev/worktree-setup.sh; cd ../code; }
[ -z "$ONLY_BUILD" ] || { say END; exit; }
step 'the browser' sh -c 'cd hq && npx playwright install --with-deps chromium'
docker rm -f -v hq-try-db >/dev/null 2>&1
step database sh -c 'docker run -d --name hq-try-db -e POSTGRES_PASSWORD=try -p 127.0.0.1:5439:5432 postgres:16-alpine -c max_connections=300 && for i in $(seq 60); do docker exec hq-try-db pg_isready -q -h 127.0.0.1 && break; sleep 1; done'
export TEST_DB_SERVER_URL=postgresql://postgres:try@127.0.0.1:5439/postgres
counts() { say "$(node -e "const r=JSON.parse(require('fs').readFileSync(process.env.HOME+'/hq-try/out/result.json'));console.log(JSON.stringify(r.counts), r.failures.map(f=>'\n  '+JSON.stringify(f)).join(''), r.reruns.map(f=>'\n  alone: '+f.verdict).join(''))")"; }
begin=$(date +%s); say 'begins: browser tests'
node scripts/regression/e2e-stack.mjs --flags shipped --workers "${WORKERS:-3}" --out "$HOME/hq-try/out" $SPECS
code=$?
say "ended after $(( $(date +%s) - begin ))s, most memory used so far $(sort -n $T/memory | tail -1) MB"
counts
[ $code = 0 ] || say 'FAILED: the browser tests'
say END
