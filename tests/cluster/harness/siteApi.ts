/** The Site's own account on the test cluster, and the Kubernetes API as the Site calls it, from this machine. */
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { siteAccount } from '../../../host/src/cluster/siteAccount'
import { clusterApi, type ClusterApi } from '../../../site/src/agents/cluster/api'
import { apply, first, kubectl, machines, must, run, until } from './cluster'
import { copyTo } from '../../../scripts/cluster/machines.mjs'
import { namespaceOf } from './site'

async function freePort(): Promise<number> {
  const server = net.createServer()
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  const { port } = server.address() as net.AddressInfo
  await new Promise(r => server.close(r))
  return port
}

/** The API through a tunnel to the first machine, as the Site's account in `namespace`. */
export async function siteApi(namespace: string): Promise<{ api: ClusterApi; close(): void }> {
  apply([namespaceOf(namespace), ...siteAccount(namespace)])
  const token = must(kubectl(['-n', namespace, 'create', 'token', 'agenthix-site', '--duration=2h']), 'No token').trim()
  const authority = must(run(first, 'cat /var/lib/rancher/k3s/server/tls/server-ca.crt'), 'No authority')
  const port = await freePort()
  const config = path.join(process.env.LIMA_HOME || path.join(os.homedir(), '.lima'), first.name, 'ssh.config')
  const tunnel = spawn('ssh', ['-F', config, '-o', 'ControlPath=none', '-o', 'ExitOnForwardFailure=yes', '-N', '-L', `127.0.0.1:${port}:127.0.0.1:6443`, `lima-${first.name}`], { stdio: 'ignore' })
  const api = clusterApi({ url: `https://127.0.0.1:${port}`, authority, token: () => token })
  let answers = false
  await until('the tunnel to the Kubernetes API', 30, () => {
    void api.call('GET', '/version').then(() => { answers = true }, () => {})
    return answers
  })
  return { api, close: () => { tunnel.kill() } }
}

/** An image with the starter where our images have it, on every machine; small, since the agent's is large. */
export function starterImage(): string {
  const root = path.resolve(import.meta.dirname, '../../..')
  const image = 'cluster-test/starter:dev'
  execFileSync('docker', ['build', '-q', '--target', 'launcher', '-t', 'cluster-test/launcher', '-f', 'site/docker/agent.Dockerfile', '.'], { cwd: root, stdio: 'pipe' })
  execFileSync('docker', ['build', '-q', '-t', image, '-'], {
    input: 'FROM cluster-test/launcher\nRUN mkdir -p /usr/local/lib/agenthix/bin && cp /src/agenthix-start /usr/local/lib/agenthix/bin/ && chmod 755 /usr/local/lib/agenthix/bin/agenthix-start\n', stdio: ['pipe', 'pipe', 'pipe'],
  })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cluster-starter-'))
  try {
    execFileSync('docker', ['save', '-o', path.join(dir, 'image.tar'), image])
    for (const m of machines) {
      copyTo(m.name, path.join(dir, 'image.tar'), '/opt/k3s/starter.tar')
      must(run(m, 'k3s ctr -n k8s.io images import /opt/k3s/starter.tar && rm /opt/k3s/starter.tar'), `No image on ${m.name}`)
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
  return `docker.io/${image}`
}
