/** Every operation Wasp serves, read from what it generated, so one added later is in the list without anyone adding it. */
import fs from 'node:fs'
import path from 'node:path'

const HQ = path.resolve(__dirname, '../../../..')
const GENERATED = path.join(HQ, '.wasp/out/server/src')

export type ServedOperation = { name: string; kind: 'query' | 'action'; /** Its module, from hq's root. */ module: string; export: string }

function operationsIn(dir: 'queries' | 'actions'): ServedOperation[] {
  return fs.readdirSync(path.join(GENERATED, dir)).filter(f => f.endsWith('.ts')).sort().map((f) => {
    const text = fs.readFileSync(path.join(GENERATED, dir, f), 'utf8')
    const found = /import (?:\{ (\w+)(?: as \w+)? \}|(\w+)) from '[^']*?\/(src\/[^']+)'/.exec(text)
    if (!found) throw new Error(`could not read which function ${dir}/${f} serves`)
    return { name: f.slice(0, -3), kind: dir === 'queries' ? 'query' : 'action', module: found[3]!, export: found[1] ?? 'default' }
  })
}

export const everyOperation = (): ServedOperation[] => [...operationsIn('queries'), ...operationsIn('actions')]

export async function handlerOf(op: ServedOperation): Promise<(args: unknown, context: unknown) => unknown> {
  const base = path.join(HQ, op.module)
  const file = [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), base].find(f => fs.existsSync(f) && fs.statSync(f).isFile())
  if (!file) throw new Error(`no file for ${op.module}`)
  const module = await import(/* @vite-ignore */ file) as Record<string, unknown>
  const handler = module[op.export]
  if (typeof handler !== 'function') throw new Error(`${op.module} has no function ${op.export}`)
  return handler as (args: unknown, context: unknown) => unknown
}
