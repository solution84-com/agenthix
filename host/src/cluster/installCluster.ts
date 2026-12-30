/**
 * Making this machine a Site's cluster (ADR-0240): what the machine must have is asked before anything is changed, then
 * its firewall, K3s from files checked against their pins, and the signing check. Every step finds what is already
 * there, so running it again repairs and changes nothing else.
 */
import crypto from 'node:crypto'
import { isIPv4 } from 'node:net'
import { ADDRESS_BLOCKS, CLUSTER_PORTS, DISK_FULL_PERCENT } from '@agenthix/core'
import { ADMISSION_HOST, ADMISSION_NAMESPACE, admissionManifests } from '../admission/manifests'
import { Refusal } from '../owner/results'
import { commandRunner } from '../protections/firewall'
import type { ClusterMachine } from '../state/installation'
import type { StateFolder } from '../state/folder'
import { download } from './downloads'
import { kernelRefusal } from './joinCheck'
import { machineSize } from '../figures/capacity'
import { agentArgs, kubeletSettings, serverArgs } from './k3s'
import { Kubectl } from './kubectl'
import type { Machine } from './machine'
import { K3S } from './pins'
import { databaseNamespace } from './sitePods'


/** What a machine joined with. It lets in nothing once its minutes have passed. */
const JOIN_TOKEN = '/etc/rancher/k3s/agenthix-join-token'

/** Says whose K3s this is, so one that a person or another installation runs here is never touched. */
const OWNER = '/etc/rancher/k3s/agenthix-installation'

/** `agent`: K3s runs here as on a Site's further machine. */
export type MachineFacts = { kernel: string; processor: string; address: string; systemd: boolean; k3s: 'none' | 'ours' | 'other'; agent: boolean; portHeld: boolean; kvm: boolean; virtualMachine: boolean }

/** `KEY=value` lines, read from the machine without changing it. */
const FACTS = `
echo "kernel=$(uname -r)"
echo "processor=$(uname -m)"
echo "address=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \\([0-9.]*\\).*/\\1/p' | head -1)"
[ -d /run/systemd/system ] && echo systemd=yes
[ -c /dev/kvm ] && echo kvm=yes
systemd-detect-virt --quiet --vm 2>/dev/null && echo virtualMachine=yes
if [ -e /etc/systemd/system/k3s.service ] || [ -e /etc/systemd/system/k3s-agent.service ] || command -v k3s >/dev/null 2>&1; then
  [ "$(cat ${OWNER} 2>/dev/null)" = "$1" ] && echo k3s=ours || echo k3s=other
fi
[ -e /etc/systemd/system/k3s-agent.service ] && echo agent=yes
ss -Hltn "sport = :$2" 2>/dev/null | grep -q . && echo portHeld=yes
true`

export async function machineFacts(machine: Machine, namespace: string): Promise<MachineFacts> {
  const out = await machine.script(FACTS, [namespace, String(CLUSTER_PORTS.kubernetesApi)])
  const said = Object.fromEntries(out.split('\n').filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))
  return {
    kernel: said.kernel ?? '', processor: said.processor ?? '', address: said.address ?? '', systemd: said.systemd === 'yes',
    k3s: said.k3s === 'ours' || said.k3s === 'other' ? said.k3s : 'none', agent: said.agent === 'yes', portHeld: said.portHeld === 'yes', kvm: said.kvm === 'yes', virtualMachine: said.virtualMachine === 'yes',
  }
}

const ARCHITECTURES: Record<string, 'arm64' | 'amd64'> = { aarch64: 'arm64', x86_64: 'amd64' }

/** Why this machine can't be a Site's; null when it can. */
export function machineRefusal(f: MachineFacts): string | null {
  const kernel = kernelRefusal(f.kernel)
  if (kernel) return kernel
  if (!ARCHITECTURES[f.processor]) return `This machine's processor is ${f.processor || 'unknown'}. A Site's machine is x86-64 or ARM, 64-bit.`
  if (!f.systemd) return 'This machine does not start its services with systemd, which running a Site needs.'
  if (f.k3s === 'other') return 'K3s is already installed on this machine, and not by this installation. A Site needs a machine whose K3s is its own.'
  if (f.k3s === 'none' && f.portHeld) return `Something on this machine already uses port ${CLUSTER_PORTS.kubernetesApi}, which the Site's cluster needs.`
  if (!isIPv4(f.address)) return 'This machine has no IPv4 address on a network, which the Site needs.'
  return null
}

/** This machine in its cluster: the recorded one, else named after the installation, at the address it has now. */
export async function chooseClusterMachine(machine: Machine, namespace: string, recorded?: ClusterMachine): Promise<ClusterMachine> {
  const facts = await machineFacts(machine, namespace)
  const refusal = machineRefusal(facts)
  if (refusal) throw new Refusal('failed', `${refusal} Nothing was changed.`)
  return recorded ?? { machine: `${namespace}-1`, address: facts.address }
}

/**
 * The files are in the state folder, which is on the machine; `$1` is where. A token to join with comes on standard input.
 * K3s is started once, here and not by its own script: stopped in the seconds in which it first makes its resource
 * types, it never finishes them, and ends itself a minute into every start after that.
 */
const INSTALL = `
from=$1; owner=$2; kubelet=$3; settings=$4; service=$5; shift 5
install -d -m 0755 /etc/rancher/k3s "$(dirname "$kubelet")" /var/lib/rancher/k3s/agent/images
printf '%s' "$owner" > ${OWNER}
if [ "$service" = k3s-agent ]; then (umask 077; cat > ${JOIN_TOKEN}.new); if [ -s ${JOIN_TOKEN}.new ]; then mv ${JOIN_TOKEN}.new ${JOIN_TOKEN}; else rm ${JOIN_TOKEN}.new; fi; fi
now=$(mktemp); printf '%s' "$settings" > "$now"
changed=; cmp -s "$now" "$kubelet" || { install -m 0600 "$now" "$kubelet"; changed=yes; }; rm "$now"
if ! cmp -s "$from/k3s" /usr/local/bin/k3s; then install -m 0755 "$from/k3s" /usr/local/bin/k3s.new; mv /usr/local/bin/k3s.new /usr/local/bin/k3s; changed=yes; fi
cp "$from/images.tar.zst" /var/lib/rancher/k3s/agent/images/k3s-airgap-images.tar.zst
unit=/etc/systemd/system/$service.service; was=$(cat "$unit" "$unit.env" 2>/dev/null | sha256sum)
INSTALL_K3S_SKIP_DOWNLOAD=true INSTALL_K3S_SKIP_START=true sh "$from/install.sh" "$@" >/dev/null
[ "$was" = "$(cat "$unit" "$unit.env" 2>/dev/null | sha256sum)" ] || changed=yes
if [ -n "$changed" ] || ! systemctl -q is-active "$service"; then
  systemctl restart "$service" || { journalctl -u "$service" -n 3 --no-pager -o cat >&2; exit 1; }
fi`

/** A resource type left unfinished by a K3s that was stopped, by a power cut for one, is finished once it is written to. */
const READY = `
types='{range .items[*]}{.metadata.name}{" "}{.status.conditions[?(@.type=="Established")].status}{"\\n"}{end}'
for i in $(seq 90); do k3s kubectl wait --for=condition=Ready nodes --all --timeout=5s >/dev/null 2>&1 && break; sleep 2; done
k3s kubectl wait --for=condition=Ready nodes --all --timeout=5s >/dev/null
for i in $(seq 60); do
  k3s kubectl -n kube-system get deployment/coredns >/dev/null 2>&1 && break
  sleep 2
  [ $((i % 5)) -ne 0 ] || for type in $(k3s kubectl get crd -o jsonpath="$types" 2>/dev/null | awk '$2 == "False" { print $1 }'); do k3s kubectl annotate crd "$type" --overwrite agenthix.io/finish="$i" >/dev/null 2>&1 || :; done
done
k3s kubectl -n kube-system rollout status deployment/coredns --timeout=180s >/dev/null`

type Install = { machine: Machine; state: StateFolder; stateOnMachine: string; namespace: string }

async function install({ machine, state, stateOnMachine, namespace }: Install, service: 'k3s' | 'k3s-agent', args: readonly string[], token?: string): Promise<void> {
  const arch = ARCHITECTURES[(await machineFacts(machine, namespace)).processor]!
  const release = `https://github.com/k3s-io/k3s/releases/download/${encodeURIComponent(K3S.version)}`
  const at = (name: string) => state.path('cluster', 'downloads', name)
  await download(`${release}/${arch === 'arm64' ? 'k3s-arm64' : 'k3s'}`, K3S[arch].binary, at('k3s'))
  await download(`${release}/k3s-airgap-images-${arch}.tar.zst`, K3S[arch].images, at('images.tar.zst'))
  await download(`https://raw.githubusercontent.com/k3s-io/k3s/${encodeURIComponent(K3S.version)}/install.sh`, K3S.installScript, at('install.sh'))
  const from = [stateOnMachine.replace(/\/+$/, ''), 'cluster', 'downloads'].join('/')
  const { file, content } = kubeletSettings(DISK_FULL_PERCENT)
  await machine.script(INSTALL, [from, namespace, file, content, service, ...args], { timeoutMs: 10 * 60_000, input: token ?? '' })
}

/** The Site's first machine. */
export async function installK3s(machine: Machine, state: StateFolder, stateOnMachine: string, namespace: string, here: ClusterMachine): Promise<void> {
  await install({ machine, state, stateOnMachine, namespace }, 'k3s', serverArgs({ name: here.machine, address: here.address, memoryBytes: machineSize().memoryBytes }, {
    pods: ADDRESS_BLOCKS.clusterPods, services: ADDRESS_BLOCKS.clusterServices, apiPort: CLUSTER_PORTS.kubernetesApi,
  }))
  await machine.script(READY, [], { timeoutMs: 10 * 60_000 })
}

/** Every further machine, with the token the first one gave it, or none on one that has joined. Whether it is ready is the first machine's to say. */
export function installK3sAgent(into: Install, here: ClusterMachine, server: string, token: string): Promise<void> {
  return install(into, 'k3s-agent', agentArgs({ name: here.machine, address: here.address, memoryBytes: machineSize().memoryBytes }, { address: server, apiPort: CLUSTER_PORTS.kubernetesApi }, JOIN_TOKEN), token)
}

/**
 * An authority for this one certificate, whose own key is thrown away. Made here by openssl: Node signs no certificate.
 * What it makes is parted by `#`, which no PEM text holds; its own first and last lines end in dashes.
 */
const CERTIFICATE = `
d=$(mktemp -d); trap 'rm -rf "$d"' EXIT; cd "$d"
new="-newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes"
openssl req -x509 $new -keyout ca.key -out ca.crt -days 3650 -subj "/CN=$1 signing check" 2>/dev/null
openssl req $new -keyout tls.key -out tls.csr -subj "/CN=$2" 2>/dev/null
printf 'subjectAltName=DNS:%s\\n' "$2" > names
openssl x509 -req -in tls.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 3650 -extfile names -out tls.crt 2>/dev/null
cat tls.crt; echo '#'; cat tls.key; echo '#'; cat ca.crt`

/** The signing check, which then stands before every pod (admission/manifests.ts). `image`: this host service's own. */
export async function installSigningCheck(kubectl: Kubectl, image: string, here: ClusterMachine, namespace: string, siteProject: string): Promise<void> {
  const [certificate, key, authority] = (await commandRunner('sh')(['-ec', CERTIFICATE, 'certificate', namespace, ADMISSION_HOST])).stdout.split('#\n')
  if (!certificate || !key || !authority) throw new Error("The signing check's certificate could not be made.")
  const folder = `/var/lib/${namespace}-signing-check`
  await kubectl.machine.script('install -d -m 0700 -o 1001 -g 1001 "$1"', [folder])
  await kubectl.apply(admissionManifests({ image, certificate, key, authority, machine: here.machine, folder, exempt: [databaseNamespace(siteProject)] }))
  // Its pod reads the certificate as it starts.
  await kubectl.call(['-n', ADMISSION_NAMESPACE, 'patch', 'deployment', 'image-signatures', '-p', JSON.stringify({
    spec: { template: { metadata: { annotations: { 'agenthix.io/certificate': crypto.createHash('sha256').update(certificate).digest('hex') } } } },
  })])
  await kubectl.call(['-n', ADMISSION_NAMESPACE, 'rollout', 'status', 'deployment/image-signatures', '--timeout=300s'], { timeoutMs: 330_000 })
}

/**
 * K3s's own script removes itself however it ends, and early on the folder with what says that this K3s is ours. While
 * K3s is still there both are put back, or nothing here would ever touch it again. An install that was cut short may have
 * left the program alone, with no script yet. `set -x` lines are not its reason.
 */
const REMOVE_K3S = `
unit() { [ -e /etc/systemd/system/k3s.service ] || [ -e /etc/systemd/system/k3s-agent.service ]; }
left() { [ -e /usr/local/bin/k3s ] || unit; }
said=$(mktemp); script=
for u in k3s-uninstall.sh k3s-agent-uninstall.sh; do
  f=/usr/local/bin/$u; [ -x $f ] || continue
  script=yes; cp -p $f $f.kept; $f >"$said" 2>&1 || true
  if left; then mv $f.kept $f; else rm -f $f.kept; fi
done
if [ -z "$script" ]; then unit && echo "its own uninstall script is missing" >"$said" || rm -f /usr/local/bin/k3s; fi
if left; then
  mkdir -p /etc/rancher/k3s; printf '%s' "$1" > ${OWNER}
  echo "K3s could not be removed from this machine: $(grep -v '^+' "$said" | tail -n 1)" >&2; rm -f "$said"; exit 1
fi
rm -rf "$said" ${OWNER} ${JOIN_TOKEN} "/var/lib/$1-signing-check"`

/** K3s and all it holds, taken off the machine; false when this installation has none here. Throws when it is still there. */
export async function removeK3s(machine: Machine, namespace: string): Promise<boolean> {
  if ((await machineFacts(machine, namespace)).k3s !== 'ours') return false
  await machine.script(REMOVE_K3S, [namespace], { timeoutMs: 5 * 60_000 })
  return true
}
