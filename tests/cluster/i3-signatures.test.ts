/**
 * I3: only signed, published images run (ADR-0117, ADR-0241). The check runs in the cluster as it will in a Site's,
 * and asks the real registry and Sigstore about this project's own published images. What passed is remembered across
 * a restart, in a folder the Site can't reach.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { ADMISSION_NAMESPACE, ADMISSION_VOLUME, admissionManifests } from '../../host/src/admission/manifests'
import { siteRules } from '../../host/src/cluster/siteRules'
import { apply, create, first, kubectl, must, pod, PROBE_IMAGE, removeNamespaces, run, until } from './harness'
import { refuses, removeSiteRules, without } from './harness/guards'
import { namespaceOf } from './harness/site'
import { changePassed, CHECK_FOLDER, removeSigningCheck, restartOffline, startSigningCheck, stopAnswering } from './harness/signingCheck'
import { AGENT, AGENT_IMAGE, NEVER_RUN, OTHER_VERSION, ONE_PLATFORM } from './harness/images'

const NAMESPACE = 'i3-runs'
/** What the check says of the probe's image, whose tag is no version of ours. */
const NOT_OURS = 'denied the request: docker.io/library/alpine:3.24'
const asking = (name: string, image: string) => pod({ namespace: NAMESPACE, name, on: first, image })

beforeAll(() => {
  removeSigningCheck()
  startSigningCheck()
  apply([namespaceOf(NAMESPACE)])
})
afterAll(() => {
  removeSigningCheck()
  removeNamespaces(NAMESPACE)
})

const refused = (name: string, image: string, why: string) => {
  const answer = create(asking(name, image))
  expect(answer.ok, answer.out).toBe(false)
  expect(answer.out).toContain(why)
}

describe('a signed image @SC-2621', () => {
  test('is made and runs', () => {
    must(create(asking('signed', AGENT_IMAGE)), 'Refused')
    must(kubectl(['-n', NAMESPACE, 'wait', '--for=condition=Ready', 'pod/signed', '--timeout=600s']), 'It did not run')
  }, 620_000)
  refuses('signing-check', 'its pod is not changed to run another image', () => {
    const answer = kubectl(['-n', NAMESPACE, 'set', 'image', 'pod/signed', `main=${PROBE_IMAGE}`])
    expect(answer.ok, answer.out).toBe(false)
    expect(answer.out).toContain(NOT_OURS)
  })
  refuses('signing-check', 'its pod is not given a further container of another image', () => {
    const answer = kubectl(['-n', NAMESPACE, 'debug', 'signed', `--image=${PROBE_IMAGE}`, '--profile=restricted', '--', 'true'])
    expect(answer.ok, answer.out).toBe(false)
    expect(answer.out).toContain(NOT_OURS)
  })
})

describe('refused @SC-2621', () => {
  refuses('signing-check', "an image that isn't ours", () => refused('outside', PROBE_IMAGE.replace(':3.24', ':0.2.1'), 'is not one of the images this release runs'))
  refuses('signing-check', 'a part of a signed image, which was not signed itself', () => refused('part', `${AGENT}:0.2.1@${ONE_PLATFORM}`, 'denied the request'))
  refuses('signing-check', "another version's image passed off as this one", () => refused('other', `${AGENT}:0.2.1@${OTHER_VERSION}`, 'is signed, but not as version 0.2.1'))
  refuses('signing-check', 'an image named by its tag alone, which the registry can move', () => refused('tag', `${AGENT}:0.2.1`, 'is not fixed to its content'))
  refuses('signing-check', 'an unsigned image under our own name', () => refused('unsigned', AGENT_IMAGE.replace(/.$/, c => (c === '0' ? '1' : '0')), 'is not signed'))
})

test("content altered behind a signed digest is refused by the machine that fetches it @SC-2621", () => {
  // A registry that answers the signed digest with other content.
  const digest = NEVER_RUN
  const registry = `
import http.server
class R(http.server.BaseHTTPRequestHandler):
  def do_GET(self):
    body = b'{"schemaVersion":2,"mediaType":"application/vnd.oci.image.index.v1+json","manifests":[]}' if '/manifests/' in self.path else b'{}'
    self.send_response(200)
    self.send_header('Content-Type', 'application/vnd.oci.image.index.v1+json')
    self.send_header('Docker-Content-Digest', '${digest}')
    self.send_header('Content-Length', str(len(body)))
    self.end_headers()
    if self.command == 'GET': self.wfile.write(body)
  do_HEAD = do_GET
http.server.HTTPServer(('127.0.0.1', 5000), R).serve_forever()
`
  must(run(first, 'install -d /opt/altered && cat > /opt/altered/registry.py && systemctl stop altered 2>/dev/null; systemd-run --quiet --collect --unit=altered python3 /opt/altered/registry.py && sleep 1', registry), 'No registry')
  try {
    const pull = run(first, `k3s ctr -n k8s.io images pull --plain-http 127.0.0.1:5000/agent@${digest}`)
    expect(pull.ok, pull.out).toBe(false)
    expect(pull.out).toMatch(/digest|size validation/i)
  } finally {
    run(first, 'systemctl stop altered; rm -r /opt/altered')
  }
})

describe('restarted with the registry out of reach @SC-2621', () => {
  beforeAll(() => restartOffline())
  refuses('kept-passes', 'an image that passed before still starts', () => {
    must(create(asking('remembered', AGENT_IMAGE)), 'Refused')
    must(kubectl(['-n', NAMESPACE, 'wait', '--for=condition=Ready', 'pod/remembered', '--timeout=45s']), 'It did not run')
  })
  // Signed as the version it names: only that nobody can be asked refuses it.
  refuses('signing-check', 'an image that never passed is refused', () => refused('never-passed', `${AGENT}:0.2.0@${OTHER_VERSION}`, 'its signature could not be checked'))

  describe('and what passed did so for another signer', () => {
    beforeAll(async () => {
      changePassed("sed 's#@refs/tags/v0\\.2\\.1\"#@refs/tags/v0.2.0\"#'")
      await restartOffline()
    })
    refuses('signing-check', 'the image is asked about again, and refused', () => refused('other-signer', AGENT_IMAGE, 'its signature could not be checked'))
  })

  describe('and the file is damaged', () => {
    beforeAll(async () => {
      // Its signer is put back first, so that only the damage is left to refuse the image.
      changePassed("sed 's#@refs/tags/v0\\.2\\.0\"#@refs/tags/v0.2.1\"#'")
      changePassed('head -c -3')
      await restartOffline()
    })
    refuses('signing-check', 'the image is asked about again, and refused', () => refused('damaged', AGENT_IMAGE, 'its signature could not be checked'))
  })
})

describe("the Site's account, given every right in the cluster @SC-2621", () => {
  const ACCOUNT = 'system:serviceaccount:i3-site:site'
  const asSite = (args: string[], item?: object) => kubectl(['--as', ACCOUNT, ...args, '--dry-run=server', ...(item ? ['-f', '-'] : [])], item && JSON.stringify(item))
  const NOT_ITS_FOLDER = "only ever one of a place's own folders"

  const [volume] = admissionManifests({ image: '', certificate: '', key: '', authority: '', machine: first.name, folder: CHECK_FOLDER })
    .filter(m => (m as { kind: string }).kind === 'PersistentVolume') as [{ spec: object }]
  const claimRef = { apiVersion: 'v1', kind: 'PersistentVolumeClaim', namespace: NAMESPACE, name: 'asked' }
  const itsOwn = () => asSite(['create'], { ...volume, metadata: { name: 'i3-asked' }, spec: { ...volume.spec, claimRef } })
  const label = () => asSite(['label', 'namespace', ADMISSION_NAMESPACE, 'agenthix.io/kind=runs'])
  const podThere = () => asSite(['create'], pod({ namespace: ADMISSION_NAMESPACE, name: 'asked', on: first }))
  const denied = (answer: { ok: boolean; out: string }, why: string) => {
    expect(answer.ok, answer.out).toBe(false)
    expect(answer.out).toContain(why)
  }

  beforeAll(async () => {
    apply([{ apiVersion: 'rbac.authorization.k8s.io/v1', kind: 'ClusterRoleBinding', metadata: { name: 'i3-site' }, roleRef: { apiGroup: 'rbac.authorization.k8s.io', kind: 'ClusterRole', name: 'cluster-admin' }, subjects: [{ apiGroup: 'rbac.authorization.k8s.io', kind: 'User', name: ACCOUNT }] }])
    if (without('site-rules')) return
    apply(siteRules({ root: '/var/lib/agenthix-i3-test', account: ACCOUNT }))
    await until('the rules to be in force', 60, () => !itsOwn().ok && !label().ok && !podThere().ok)
  })
  afterAll(() => {
    removeSiteRules()
    kubectl(['delete', 'clusterrolebinding', 'i3-site', '--ignore-not-found'])
  })

  refuses('site-rules', "makes no volume of the check's folder", () => denied(itsOwn(), NOT_ITS_FOLDER))
  refuses('site-rules', "does not take the check's own volume for a claim of its own", () =>
    denied(asSite(['patch', 'pv', ADMISSION_VOLUME, '--type=merge', '-p', JSON.stringify({ spec: { claimRef: { ...claimRef, uid: null, resourceVersion: null } } })]), NOT_ITS_FOLDER))
  refuses('site-rules', "does not delete the check's volume", () => denied(asSite(['delete', 'pv', ADMISSION_VOLUME]), NOT_ITS_FOLDER))
  refuses('site-rules', "does not change the check's namespace", () => denied(label(), "changes no namespace but its runs' and Computers'"))
  refuses('site-rules', "starts no pod in the check's namespace, where its volume can be claimed", () => denied(podThere(), "acts only in its runs' and Computers' namespaces"))
})

describe('when the check does not answer @SC-2621', () => {
  beforeAll(() => stopAnswering())
  refuses('signing-check', 'nothing runs, a signed image included', () => refused('unanswered', AGENT_IMAGE, 'failed calling webhook'))
})
