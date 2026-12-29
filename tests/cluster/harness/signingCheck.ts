/** The signing check as the host service sets it up, from an image of this checkout and a certificate made here. */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ADMISSION_HOST, ADMISSION_NAMESPACE, ADMISSION_VOLUME, admissionManifests } from '../../../host/src/admission/manifests'
import { apply, first, kubectl, must, removeNamespaces, run, until } from './cluster'
import { without } from './guards'
import { HOST_IMAGE, loadHostImage } from './hostImage'
import { pod } from './pods'

const WEBHOOK = 'image-signatures'
/** Where the check keeps what passed, on the first machine. */
export const CHECK_FOLDER = '/var/lib/agenthix-admission-test'
const PASSED = `${CHECK_FOLDER}/passed.json`

function certificate() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cluster-certificate-'))
  try {
    const at = (name: string) => path.join(dir, name)
    const openssl = (...args: string[]) => execFileSync('openssl', args, { stdio: 'pipe' })
    const newKey = ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes']
    openssl('req', '-x509', ...newKey, '-keyout', at('ca.key'), '-out', at('ca.crt'), '-days', '2', '-subj', '/CN=cluster-test')
    openssl('req', ...newKey, '-keyout', at('tls.key'), '-out', at('tls.csr'), '-subj', `/CN=${ADMISSION_HOST}`)
    fs.writeFileSync(at('names'), `subjectAltName=DNS:${ADMISSION_HOST}\n`)
    openssl('x509', '-req', '-in', at('tls.csr'), '-CA', at('ca.crt'), '-CAkey', at('ca.key'), '-CAcreateserial', '-days', '2', '-extfile', at('names'), '-out', at('tls.crt'))
    const read = (name: string) => fs.readFileSync(at(name), 'utf8')
    return { certificate: read('tls.crt'), key: read('tls.key'), authority: read('ca.crt') }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const deployment = ['-n', ADMISSION_NAMESPACE, 'rollout', 'status', `deployment/${WEBHOOK}`, '--timeout=180s']

type Manifest = { kind: string; spec?: { template: { spec: { volumes: { name: string; persistentVolumeClaim?: object }[] } } } }

/** The check with a folder that goes when its pod does, in place of the machine's. */
const forgetful = (m: Manifest): Manifest => {
  if (m.kind !== 'Deployment') return m
  const { template } = m.spec!
  const volumes = template.spec.volumes.map(v => (v.persistentVolumeClaim ? { name: v.name, emptyDir: {} } : v))
  return { ...m, spec: { ...m.spec, template: { ...template, spec: { ...template.spec, volumes } } } }
}

export function startSigningCheck(): void {
  loadHostImage()
  must(run(first, `install -d -m 0700 -o 1001 -g 1001 ${CHECK_FOLDER}`), 'No folder for the check')
  const made = admissionManifests({ image: HOST_IMAGE, ...certificate(), machine: first.name, folder: CHECK_FOLDER }) as Manifest[]
  const manifests = without('kept-passes') ? made.map(forgetful) : made
  const isGate = (m: Manifest) => m.kind === 'ValidatingWebhookConfiguration'
  apply(manifests.filter(m => !isGate(m)))
  must(kubectl(deployment), 'The signing check did not start')
  if (!without('signing-check')) apply(manifests.filter(isGate))
}

/** Starts the check again where the registry's name leads to a port nothing answers on. It stays so from then on. */
export async function restartOffline(): Promise<void> {
  const template = {
    metadata: { annotations: { 'agenthix.io/restarted': String(Date.now()) } },
    spec: { hostAliases: [{ ip: '127.0.0.1', hostnames: ['ghcr.io'] }] },
  }
  must(kubectl(['-n', ADMISSION_NAMESPACE, 'patch', 'deployment', WEBHOOK, '-p', JSON.stringify({ spec: { template } })]), 'Not restarted')
  must(kubectl(deployment), 'The signing check did not start again')
  if (without('signing-check')) return
  // Ready a moment before Kubernetes' API sends it anything. The probe's image is refused without asking the registry.
  const probe = JSON.stringify(pod({ namespace: 'default', name: 'asked', on: first }))
  await until('the signing check to answer again', 60, () => kubectl(['create', '--dry-run=server', '-f', '-'], probe).out.includes('denied the request'))
}

/** Changes the file of what passed, as `sed` or another filter does, keeping its owner and mode. */
export function changePassed(filter: string): void {
  // Without its volume the check keeps no file on the machine.
  if (without('kept-passes')) return
  must(run(first, `set -e; before=$(cat ${PASSED}); after=$(${filter} < ${PASSED}); [ "$before" != "$after" ]; printf '%s' "$after" > ${PASSED}`), 'The file did not change')
}

/** Stops the check and leaves the gate that asks it. */
export function stopAnswering(): void {
  must(kubectl(['-n', ADMISSION_NAMESPACE, 'scale', `deployment/${WEBHOOK}`, '--replicas=0']), 'Not stopped')
  must(kubectl(['-n', ADMISSION_NAMESPACE, 'wait', '--for=delete', 'pod', '-l', `app=${WEBHOOK}`, '--timeout=60s']), 'Still there')
}

export function removeSigningCheck(): void {
  kubectl(['delete', 'validatingwebhookconfiguration', WEBHOOK, '--ignore-not-found'])
  removeNamespaces(ADMISSION_NAMESPACE)
  // A volume that is kept stays held for the claim that went, so the next check could not take it.
  must(kubectl(['delete', 'pv', ADMISSION_VOLUME, '--ignore-not-found', '--timeout=60s']), 'Its volume stayed')
  must(run(first, `rm -rf ${CHECK_FOLDER}`), 'Its folder stayed')
}
