/** Starts the stand-ins (stand-in/) as pods on the first machine: the Site, with its own account and folder, and hq. */
import { createRequire } from 'node:module'
import path from 'node:path'
import { CLUSTER_ENV, CLUSTER_PORTS, SITE_POD_LABELS } from '@agenthix/core'
import { SITE_ACCOUNT, siteAccount, siteAccountName } from '../../../host/src/cluster/siteAccount'
import { siteRules } from '../../../host/src/cluster/siteRules'
import { apply, first, kubectl, machines, must, run, until } from './cluster'
import { OWN_AGENT_IMAGE } from './hostImage'

const HERE = path.resolve(import.meta.dirname, '../stand-in')

/** One file, since the pod has none of the packages. */
async function program(entry: string): Promise<string> {
  const { build } = createRequire(path.resolve(HERE, '../../../site/package.json'))('esbuild') as typeof import('../../../site/node_modules/esbuild')
  const { outputFiles } = await build({
    entryPoints: [path.join(HERE, entry)], bundle: true, write: false, platform: 'node', target: 'node22', format: 'cjs', logLevel: 'error',
    nodePaths: [path.resolve(HERE, '../../../site/node_modules')],
    plugins: [{
      name: 'stand-ins',
      setup(b) {
        b.onResolve({ filter: /^#db$/ }, () => ({ path: path.join(HERE, 'db.ts') }))
        b.onResolve({ filter: /\/hqConnection$/ }, () => ({ path: path.join(HERE, 'hq.ts') }))
      },
    }],
  })
  return outputFiles[0]!.text
}

export type StandIn = {
  ask<T = unknown>(request: Record<string, unknown>): T
  /** As the Site's process stops and is started again: nothing it held in memory is left. */
  restart(): Promise<void>
}

/** `entry`: a program of `stand-in/`, run on the first machine with `root` at the path it has there. */
async function standIn({ namespace, name, entry, root, env, account, again = 'Never', labels = { app: name } }: { again?: 'Never' | 'Always'; labels?: Record<string, string>; namespace: string; name: string; entry: string; root: string; env: Record<string, string>; account?: string }): Promise<StandIn> {
  const at = `${root}/run/${name}.cjs`
  must(run(first, `mkdir -p ${root}/run && cat > ${at} && chown 1001:1001 ${at}`, await program(entry)), 'No program')
  const start = async () => {
    apply([{
      apiVersion: 'v1', kind: 'Pod', metadata: { namespace, name, labels },
      spec: {
        nodeName: first.name, ...(account ? { serviceAccountName: account, automountServiceAccountToken: true } : {}), terminationGracePeriodSeconds: 0, restartPolicy: again,
        securityContext: { runAsUser: 1001, runAsGroup: 1001 },
        containers: [{
          name, image: OWN_AGENT_IMAGE, imagePullPolicy: 'Never', command: ['node', at, 'serve'],
          env: Object.entries(env).map(([name, value]) => ({ name, value })), volumeMounts: [{ name: 'root', mountPath: root }],
        }],
        volumes: [{ name: 'root', hostPath: { path: root, type: 'Directory' } }],
      },
    }])
    await until(`the stand-in ${name}`, 60, () => kubectl(['-n', namespace, 'logs', name]).out.includes('ready'))
      .catch((err: Error) => { throw new Error(`${err.message}\n${kubectl(['-n', namespace, 'logs', name]).out.slice(-3000)}\n${kubectl(['-n', namespace, 'describe', 'pod', name]).out.slice(-1200)}`) })
  }
  await start()
  return {
    ask<T>(request: Record<string, unknown>): T {
      const said = kubectl(['-n', namespace, 'exec', name, '--', 'node', at, 'ask', JSON.stringify(request)])
      if (!said.ok || !said.out) throw new Error(`The stand-in ${name} did not answer: ${said.out}\n${kubectl(['-n', namespace, 'logs', name, '--tail=20']).out}`)
      const answer = JSON.parse(said.out.slice(said.out.indexOf('{'))) as { ok?: T; error?: string }
      if (answer.error !== undefined) throw new Error(answer.error)
      return answer.ok as T
    },
    async restart() {
      must(kubectl(['-n', namespace, 'delete', 'pod', name, '--wait=true', '--timeout=60s']), 'Not stopped')
      await start()
    },
  }
}

/** `machine`: whose projects it works for, with that machine's folder as `root`. */
export async function standInSite({ namespace, root, rulesRoot = root, machine = first.name }: { namespace: string; root: string; rulesRoot?: string; machine?: string }): Promise<StandIn> {
  apply([{ apiVersion: 'v1', kind: 'Namespace', metadata: { name: namespace } }, ...siteAccount(namespace)])
  apply(siteRules({ root: rulesRoot, account: siteAccountName(namespace) }))
  return standIn({
    namespace, name: 'site', entry: 'site.ts', root, account: SITE_ACCOUNT,
    env: {
      [CLUSTER_ENV.machine]: machine, [CLUSTER_ENV.machines]: machines.map(m => m.address).join(','), [CLUSTER_ENV.siteAddress]: '10.43.0.99',
      SITE_CONTAINER_NAME: 'site', SITE_ROOT: root, AGENT_IMAGE: OWN_AGENT_IMAGE, AGENT_CONTAINER_ISOLATION: 'true', HOME: '/tmp', AGENT_CONTAINER_MEMORY: '512m',
    },
  })
}

/** The Site's door for Computers (stand-in/door.ts), at a fixed address; `namespace` is there already, held no longer to what a run's is, since the Site's folder is mounted. */
export async function standInDoor({ namespace, root, address }: { namespace: string; root: string; address: string }): Promise<StandIn> {
  const port = CLUSTER_PORTS.computers
  apply([{ apiVersion: 'v1', kind: 'Namespace', metadata: { name: namespace } }, { apiVersion: 'v1', kind: 'Service', metadata: { namespace, name: 'door' }, spec: { clusterIP: address, selector: SITE_POD_LABELS, ports: [{ port }] } }])
  must(run(first, `mkdir -p ${root} && chown 1001:1001 ${root}`), 'No folder')
  return standIn({ namespace, name: 'door', entry: 'door.ts', root, env: { SITE_ROOT: root, HOME: '/tmp' }, labels: SITE_POD_LABELS })
}

/** An hq the released Site dials (stand-in/hqServer.ts), at a fixed address. */
export async function standInHq({ namespace, root, address }: { namespace: string; root: string; address: string }): Promise<StandIn> {
  apply([
    { apiVersion: 'v1', kind: 'Namespace', metadata: { name: namespace } },
    { apiVersion: 'v1', kind: 'Service', metadata: { namespace, name: 'hq' }, spec: { clusterIP: address, selector: { app: 'hq' }, ports: [{ port: 8080 }] } },
  ])
  return standIn({ namespace, name: 'hq', entry: 'hqServer.ts', root, env: {}, again: 'Always' })
}
