import { describe, expect, it } from 'vitest'
import type { WorkflowDefinition } from '@agenthix/core'
import { maskFormHmac } from '../runsMasking'
import { buildRunInstruction, type InstructionInput } from '../runsInstruction'

const b = (s: string) => Buffer.from(s)
const definition: WorkflowDefinition = {
  name: 'deploy', description: 'd', environment: 'Staging',
  steps: [{ name: 'Build', run: 'ls', secrets: [], timeoutSeconds: null }, { name: 'Upload', run: 'up', secrets: ['KEY'], timeoutSeconds: null }],
  variables: [], parameters: [], hosts: [], github: {}, timeoutSeconds: 60, files: [],
}
const values = [
  { name: 'KEY', environment: 'Default', value: b('default-value-1234') },
  { name: 'KEY', environment: 'Production', value: b('production-value-1234') },
  { name: 'KEY', environment: 'Staging', value: b('staging-value-1234') },
  { name: 'SHARED', environment: 'Production', value: b('one-value-in-both') },
  { name: 'SHARED', environment: 'Staging', value: b('one-value-in-both') },
]
const input = (over: Partial<InstructionInput> = {}): InstructionInput => ({
  runId: 'r1', version: { hash: 'h', definition, files: [], githubSecretNames: [], executorImageDigest: 'd' },
  workspace: { ownerType: 'project', ownerId: 'p1', workspaceId: null },
  placeSecrets: new Map([['KEY', b('staging-value-1234')]]), forMasking: values, minted: new Map(), mintedForMasking: [],
  variables: {}, parameters: {}, github: null, ...over,
})

describe('a run of a workflow that names an environment @SC-2652', () => {
  it('sends the step its own environment’s value, and no other environment’s in plain', () => {
    const ins = buildRunInstruction(input())
    expect(ins.steps).toEqual([{ secrets: {} }, { secrets: { KEY: b('staging-value-1234').toString('base64') } }])
    const wire = JSON.stringify(ins)
    for (const other of ['production-value-1234', 'default-value-1234', 'one-value-in-both']) {
      expect(wire).not.toContain(other)
      expect(wire).not.toContain(b(other).toString('base64'))
    }
  })

  it('masks the values of every environment, though they share a name, and says which one was found', () => {
    const { masking } = buildRunInstruction(input())
    const labelOfValue = (value: string) => masking.forms.find((f) => f.hmac === maskFormHmac(Buffer.from(masking.key, 'base64'), b(value)))?.secretName
    expect(labelOfValue('staging-value-1234')).toBe('KEY (Staging)')
    expect(labelOfValue('production-value-1234')).toBe('KEY (Production)')
    expect(labelOfValue('default-value-1234')).toBe('KEY')
    // One value in two environments is told as the one this run was given.
    expect(labelOfValue('one-value-in-both')).toBe('SHARED (Staging)')
  })

  it('fails rather than sending an empty value when a named secret has none', () => {
    expect(() => buildRunInstruction(input({ placeSecrets: new Map() }))).toThrow('No value for KEY')
  })
})
