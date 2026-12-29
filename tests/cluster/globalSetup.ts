import { MACHINES, list } from '../../scripts/cluster/machines.mjs'

export default function setup() {
  const states: Record<string, string> = list()
  const down = MACHINES.filter(m => states[m.name] !== 'Running').map(m => m.name)
  if (down.length) throw new Error(`The test cluster is not up (${down.join(', ')}). Start it: node scripts/cluster/cluster.mjs up`)
}
