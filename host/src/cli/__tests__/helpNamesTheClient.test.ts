import { describe, it, expect } from 'vitest'
import { helpText } from '../messages'

describe('the host command\'s help opens by naming the command-line client @SC-2497', () => {
  it('says agenthix-cli is the one that works inside hq as you', () => {
    const [first, second] = helpText('0.2.0').split('\n')
    expect(first).toMatch(/runs .* on this machine/)
    expect(second).toMatch(/agenthix-cli/)
    expect(second).toMatch(/inside hq as yourself/)
  })
})
