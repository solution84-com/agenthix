#!/usr/bin/env bash
# Makes a throwaway Linux machine look like the virtual machine Docker has on a Mac, so an installation there runs its
# agents in Docker, as on every Mac (ADR-0244), and not in a K3s cluster: CI has no Mac that can run Docker. Docker says
# the machine's name, and Colima's is always `colima`; Lima gives the Mac an address and this name.
#
#   scripts/install-test/dockers-own-machine.sh     on a CI runner or a test machine only: it renames the machine
set -euo pipefail

[ "$(uname)" = Linux ] || { echo 'This is for a Linux machine made for a test.' >&2; exit 2; }
echo '127.0.1.1 colima' | sudo tee -a /etc/hosts >/dev/null
echo '192.168.5.2 host.lima.internal' | sudo tee -a /etc/hosts >/dev/null
sudo hostname colima
[ "$(docker info --format '{{.Name}}')" = colima ] || { echo 'Docker did not take the new name.' >&2; exit 1; }
