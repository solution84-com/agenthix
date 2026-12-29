#!/bin/bash
# Where there is no network card (way-out.py): a stand-in for one, whose every connection and question for a name is sent
# to way-out.py. Run again as it is, since the service may restart.
set -e
modprobe -a dummy vmw_vsock_virtio_transport
ip link show out0 >/dev/null 2>&1 || ip link add out0 type dummy
ip addr replace 10.77.0.2/24 dev out0
ip link set out0 up
ip route replace default via 10.77.0.1 src 10.77.0.2
resolvectl dns out0 1.1.1.1
resolvectl domain out0 '~.'
nat() { iptables -w -t nat "$@"; }
if ! nat -L WAYOUT -n >/dev/null 2>&1; then
  nat -N WAYOUT
  nat -A WAYOUT -p tcp -j REDIRECT --to-ports 5301
  nat -A WAYOUT -p udp --dport 53 -j REDIRECT --to-ports 5300
  # By its own address, so that an answer comes from where it was asked.
  nat -A OUTPUT -o out0 -p udp --dport 53 -j DNAT --to-destination 10.77.0.2:5300
  nat -A OUTPUT -o out0 -j WAYOUT
  # A container's: all but what stays between containers.
  nat -A PREROUTING -d 172.16.0.0/12 -j RETURN
  nat -A PREROUTING -d 192.168.0.0/16 -j RETURN
  nat -A PREROUTING -m addrtype ! --dst-type LOCAL -j WAYOUT
fi
exec python3 /usr/local/lib/agenthix/way-out.py
