# How fast a machine is at what a build does, in milliseconds, to compare a Computer with the machine it is on. Needs python3 and a C compiler.
D=$(mktemp -d -p "${1:-$HOME}"); trap 'rm -r "$D"' EXIT; cd "$D" || exit 1
took() { local from; from=$(date +%s%N); "${@:2}" >/dev/null 2>&1 || { echo "$1: failed"; return; }; echo "$1: $(( ($(date +%s%N) - from) / 1000000 )) ms"; }
forks() { for _ in $(seq 2000); do /bin/true; done; }
files() { for i in $(seq 200); do mkdir "d$i"; for j in $(seq 50); do echo "$i $j" > "d$i/$j"; done; done; sync; }
numbers() { head -c 1G /dev/zero | sha256sum; }
four() { for _ in 1 2 3 4; do numbers & done; wait; }
messages() { python3 -c "$PING"; }
apart() { python3 -c "import os
def at(n): os.sched_setaffinity(0, {n})
$PING"; }
PING='
import os
a, b = os.pipe(), os.pipe()
child = os.fork() == 0
if "at" in globals(): at(1 if child else 0)
if child:
    for _ in range(20000): os.write(b[1], os.read(a[0], 1))
    os._exit(0)
for _ in range(20000): os.write(a[1], b"x"); os.read(b[0], 1)
'
# As a type check reads its memory: all over it, each read waiting for the one before.
reads() { cc -O2 -o reads -x c - <<'C' && ./reads "$1"
#include <stdio.h>
#include <stdlib.h>
int main(int c, char **v) {
  size_t n = atol(v[1]) * 131072, at = 0; size_t *m = malloc(n * 8);
  for (size_t i = 0; i < n; i++) m[i] = (i * 1664525 + 1013904223) % n;
  for (long i = 0; i < 20000000; i++) at = m[at];
  return at == n;
}
C
}
memory() { dd if=/dev/zero of=/dev/shm/speed bs=1M count=512; rm /dev/shm/speed; }
took 'one processor, 1 GB hashed' numbers
took 'four processors, 1 GB hashed on each' four
took '2,000 programs started' forks
took '20,000 messages between two programs' messages
took '20,000 between two on processors of their own' apart
took '512 MB written to memory' memory
took '20 million reads all over 64 MB' reads 64
took '20 million reads all over 2 GB' reads 2048
took '1 GB written to the disk' dd if=/dev/zero of=big bs=1M count=1024 conv=fsync
took '10,000 small files written' files
