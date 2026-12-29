# Every 10 seconds, one line on what a machine is busy with, until it is stopped: which of processor, memory and disk a slow
# build waits for. The processors' time is in hundredths of a second over all of them.
now() { awk '/^cpu /{print $2+$3, $4, $6, $9, $5}' /proc/stat; }
disk() { awk '$3 ~ /^(vd[a-z]|nvme[0-9]+n[0-9]+|sd[a-z])$/{r+=$6; w+=$10; t+=$13} END{print int(r/2048), int(w/2048), t}' /proc/diskstats; }
set -- $(now) $(disk)
while sleep 10; do
  was=("$@"); set -- $(now) $(disk); is=("$@"); d=(); for i in 0 1 2 3 4 5 6 7; do d+=($(( ${is[$i]} - ${was[$i]} ))); done
  mem=$(awk '/^MemAvailable/{a=$2}/^MemFree/{f=$2}/^Dirty/{d=$2}/^SwapFree/{s=$2} END{printf "available %d free %d dirty %d", a/1024, f/1024, d/1024}' /proc/meminfo)
  echo "$(date -u +%T) working ${d[0]} kernel ${d[1]} disk-wait ${d[2]} taken ${d[3]} idle ${d[4]} | read ${d[5]} MB wrote ${d[6]} MB disk-busy ${d[7]} ms | $mem MB | $(ps -eo pcpu,comm --sort=-pcpu | sed -n '2,4p' | tr -s ' ' | tr '\n' ',')"
done
