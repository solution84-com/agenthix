import { describe, expect, it } from 'vitest'
import { siteRules } from '../siteRules'

const rules = (root = '/srv/agenthix') => siteRules({ root, account: 'system:serviceaccount:site:site' })

describe('the folders a volume may be', () => {
  const pattern = new RegExp(/matches\(r'([^']+)'\)/.exec(JSON.stringify(rules()))![1]!)
  it.each(['projects/p1/container', 'users/u1/code', 'homes/projects/p1', 'homes/users/u1/personal', 'run-staging/users/u1/p1', 'run-scratch/projects/p1',
    'executor/runs/r1', 'sign-ins/claude-Ab1', 'git-file-reads/1b9d6bcd-bbfd'])('%s', path => {
    expect(`/srv/agenthix/${path}`).toMatch(pattern)
  })
  it.each(['', 'projects', 'projects/p1', 'projects/../container', 'projects/p1/knowledge', 'projects/p1/container/files', 'executor/runs', 'executor/runs/..', 'executor/runs/r1/out', 'sign-ins', 'homes/users/u1', 'homes/users/u1/..', 'homes/users/../p1', 'projects/p1/container\n'])('not %j', path => {
    expect(`/srv/agenthix/${path}`).not.toMatch(pattern)
  })
  it('not the same folders under another root', () => expect('/srv/other/projects/p1/container').not.toMatch(pattern))
})

it("refuses a root whose name would change the pattern's meaning", () => {
  for (const root of ['/srv/../a', "/srv/a'", '/srv/(a|b)', 'srv', '/']) expect(() => rules(root), root).toThrow()
})

it('takes a dot in the root as a dot', () => {
  const volumes = JSON.stringify(siteRules({ root: '/root/.agenthix/site/data', account: 'a' }))
  expect(volumes).toContain('/root/[.]agenthix/site/data(-homes/[a-z0-9-]+)?/(')
})

it('lets a volume be a place\'s own folder, and nothing beside the root', () => {
  const pattern = new RegExp(/matches\(r'([^']+)'\)/.exec(JSON.stringify(rules('/srv/data')))![1]!)
  for (const p of ['/srv/data/projects/p1/container', '/srv/data/homes/users/u1/p1', '/srv/data-homes/agenthix-2/projects/p1/container']) expect(pattern.test(p), p).toBe(true)
  for (const p of ['/srv/data', '/srv/data-away', '/srv/data-homes', '/srv/data-homes/agenthix-2', '/srv/data-homes/../projects/p1/container', '/srv/data-homes/a/b/projects/p1/container', '/srv/data-other/projects/p1/container', '/srv/database', '/srv/data/exchange/c1', '/srv/data/projects/../container']) expect(pattern.test(p), p).toBe(false)
})

it('ends no run to make room for another, and gives the Site no other part of the order', () => {
  const classes = rules().filter(o => (o as { kind: string }).kind === 'PriorityClass') as { metadata: { name: string }; value: number; globalDefault: boolean; preemptionPolicy: string }[]
  expect(classes.map(c => [c.metadata.name, c.globalDefault, c.preemptionPolicy])).toEqual([['agenthix-home', true, 'Never'], ['agenthix-away', false, 'Never'], ['agenthix-computer', false, 'Never']])
  expect(classes[0]!.value).toBeGreaterThan(classes[1]!.value)
  expect(classes[1]!.value).toBeGreaterThan(classes[2]!.value)
  expect(JSON.stringify(rules())).toContain("priorityClassName in ['agenthix-home','agenthix-away','agenthix-computer']")
})
