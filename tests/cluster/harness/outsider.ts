/**
 * Something beside the Site's machines that is not one of them, such as another device of the same network: a network of
 * its own on the first machine, which has a route to its addresses and answers on them only by way of it.
 */
import { first, must, run } from './cluster'

const NAME = 'outsider'
const [NEAR, FAR] = ['10.211.255.249', '10.211.255.250']

/** Answers on `port` of each address. Returns what takes it away. */
export function outsider(addresses: string[], port: number): () => void {
  const leave = () => { run(first, `systemctl stop ${NAME}; ip netns del ${NAME}; ip link del ${NAME}0`) }
  leave()
  must(run(first, `set -e
    ip netns add ${NAME}
    ip link add ${NAME}0 type veth peer name eth0 netns ${NAME}
    ip addr add ${NEAR}/30 dev ${NAME}0; ip link set ${NAME}0 up
    ip -n ${NAME} addr add ${FAR}/30 dev eth0; ip -n ${NAME} link set eth0 up; ip -n ${NAME} link set lo up
    ip -n ${NAME} route add default via ${NEAR}
    ${addresses.map(a => `ip -n ${NAME} addr add ${a}/32 dev lo; ip route replace ${a}/32 via ${FAR}`).join('\n    ')}
    systemd-run -q --collect --unit=${NAME} ip netns exec ${NAME} python3 -m http.server ${port} -d /run
    for i in $(seq 50); do timeout 1 bash -c '</dev/tcp/${addresses[0]}/${port}' 2>/dev/null && exit 0; sleep 0.2; done; exit 1`), 'Nothing beside the machine')
  return leave
}
