/** The images of this checkout that the cluster runs: the host service's and the agents'. */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { copyTo } from '../../../scripts/cluster/machines.mjs'
import { testImage } from '../../../scripts/images/tag.mjs'
import { machines, must, run } from './cluster'

/** Built by `scripts/images/start-test-all.sh host`. */
const IMAGE = process.env.HOST_IMAGE || testImage('host')
export const HOST_IMAGE = `docker.io/${IMAGE}`
/** Built by `scripts/images/start-test-all.sh agent`. */
const AGENTS_IMAGE = process.env.AGENT_TEST_IMAGE || testImage('agent')
export const OWN_AGENT_IMAGE = `docker.io/${AGENTS_IMAGE}`

/** Built by `scripts/images/start-test-all.sh site-server`. */
const SITE = process.env.SITE_IMAGE || testImage('site-server')
export const SITE_IMAGE = `docker.io/${SITE}`

export const loadSiteImage = () => load(SITE, 'site-image')
export const loadHostImage = () => load(IMAGE, 'host-image')
export const loadAgentImage = () => load(AGENTS_IMAGE, 'agent-image')

/** Puts an image of the checkout on every machine, unless the same one is there. */
function load(image: string, name: string): void {
  const id = execFileSync('docker', ['image', 'inspect', '-f', '{{.Id}}', image], { encoding: 'utf8' }).trim()
  const mark = `/opt/k3s/${name}`
  const missing = machines.filter(m => run(m, `cat ${mark}`).out !== id)
  if (!missing.length) return
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cluster-image-')), `${name}.tar`)
  try {
    execFileSync('docker', ['save', '-o', file, image])
    for (const m of missing) {
      copyTo(m.name, file, `/opt/k3s/${name}.tar`)
      must(run(m, `k3s ctr -n k8s.io images import /opt/k3s/${name}.tar && rm /opt/k3s/${name}.tar && echo -n ${id} > ${mark}`), `No ${name} on ${m.name}`)
    }
  } finally {
    fs.rmSync(path.dirname(file), { recursive: true, force: true })
  }
}
