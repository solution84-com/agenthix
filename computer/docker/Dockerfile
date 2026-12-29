# syntax=docker/dockerfile:1
# A Computer (ADR-0243): the disk its virtual machine starts from, and the kernel that starts it, in one image that
# KubeVirt reads both from. The system is built as an ordinary container's is, and then written into a disk file, so
# building it needs Docker alone (ADR-0069) and no privilege. Build context: the repository root.
#   docker build -t agenthix-computer -f computer/docker/Dockerfile .

FROM node:24.23.0-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143 AS node

FROM ubuntu:26.04@sha256:a8417def3fc37c2d8cf513fe69ef871d415a45a27847779fae461c5047710edd AS system
# What the kernel needs to find its disk and its network is built into it, so there is no first small system to make.
# The rest is for work: what an app is built and tested with. Of the kernel's modules, those for hardware go: there is none.
RUN export DEBIAN_FRONTEND=noninteractive \
 && apt-get update \
 && apt-get install -y --no-install-recommends \
      linux-image-virtual systemd systemd-sysv systemd-resolved udev dbus kmod iproute2 \
      bash ca-certificates curl git ripgrep build-essential pkg-config python3 python3-venv unzip xz-utils sudo \
      docker.io docker-buildx docker-compose-v2 iptables \
 && apt-get clean && rm -rf /var/lib/apt/lists/* /boot/initrd.img* \
 && cd /usr/lib/modules/*/kernel && rm -rf sound zfs drivers/net/ethernet drivers/net/wireless \
 && find drivers -mindepth 1 -maxdepth 1 ! -name block ! -name char ! -name md ! -name net ! -name vhost ! -name virtio -exec rm -rf {} + \
 && depmod "$(basename "$(dirname "$PWD")")"
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx
COPY computer/system/ /
COPY computer/docker/kernel.mjs /opt/kernel.mjs
# The machine is its agents' whole: they work as this user, who may become root and has Docker. Nobody signs in.
RUN useradd --create-home --uid 1001 --shell /bin/bash work \
 && passwd -l root && usermod -aG docker work \
 && echo 'work ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/work && chmod 0440 /etc/sudoers.d/work \
 && systemctl enable systemd-networkd systemd-resolved computer-way-out computer-enter computer-work computer-ready \
 && systemctl mask getty.target serial-getty@.service apt-daily.timer apt-daily-upgrade.timer systemd-networkd-wait-online.service \
 && node /opt/kernel.mjs "$(readlink -f /boot/vmlinuz)" /kernel \
 && rm -rf /boot/* /opt/kernel.mjs

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS disk
RUN apt-get update && apt-get install -y --no-install-recommends e2fsprogs qemu-utils && rm -rf /var/lib/apt/lists/*
COPY --from=system / /system
# Docker keeps these three for itself while it builds. Each start is a new Computer, with a name for its machine of its own.
RUN rm -f /system/kernel /system/.dockerenv \
 && ln -sf ../run/systemd/resolve/stub-resolv.conf /system/etc/resolv.conf \
 && printf '127.0.0.1 localhost\n127.0.1.1 computer\n' > /system/etc/hosts \
 && echo computer > /system/etc/hostname \
 && : > /system/etc/machine-id \
 && truncate -s 40G /disk.raw \
 && mke2fs -q -t ext4 -L system -m 0 -d /system /disk.raw \
 && mkdir /out && qemu-img convert -c -O qcow2 /disk.raw /out/disk.qcow2 \
 && rm /disk.raw

# KubeVirt runs a virtual machine as this user, and reads the disk from /disk.
FROM scratch
COPY --from=disk --chown=107:107 /out/disk.qcow2 /disk/disk.qcow2
COPY --from=system --chown=107:107 /kernel /boot/kernel
