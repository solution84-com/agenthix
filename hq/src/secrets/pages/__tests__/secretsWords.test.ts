import { describe, it, expect } from 'vitest'
import { bytesToBase64, fileProblem, nameProblem, rotationWords, sourceWords, usedByWords } from '../secretsWords'

describe('secretsWords', () => {
  it('says what is wrong with a name before sending it @SC-1335', () => {
    expect(nameProblem('STAGING_KEY')).toBeNull()
    expect(nameProblem('')).toMatch(/name/)
    expect(nameProblem('staging')).toMatch(/Capitals/)
  })

  it('shows Rotate by in the week before the date and Overdue after it @SC-1331', () => {
    const rotateBy = new Date('2026-11-01T00:00:00Z')
    expect(rotationWords({ rotation: 'due_soon', rotateBy })).toEqual({ words: 'Rotate by 1 Nov', tone: 'warning' })
    expect(rotationWords({ rotation: 'overdue', rotateBy })).toEqual({ words: 'Overdue', tone: 'danger' })
    expect(rotationWords({ rotation: 'none', rotateBy: null })).toBeNull()
  })

  it('says who issues a secret and where to get a new one, so a person told to replace it can find it', () => {
    expect(sourceWords({ issuer: 'the staging server', renewAt: 'ssh-keygen on the server' })).toBe('Issued by the staging server · New one: ssh-keygen on the server')
    expect(sourceWords({ issuer: '', renewAt: 'ops runbook' })).toBe('New one: ops runbook')
    expect(sourceWords({ issuer: ' ', renewAt: '' })).toBeNull()
  })

  it('names what uses a value, or says it is not used @SC-1333', () => {
    expect(usedByWords(['a', 'b'])).toBe('a, b')
    expect(usedByWords([])).toBe('Not used by a workflow')
  })

  it('refuses a file over 48 KB or empty @SC-1327', () => {
    expect(fileProblem(48 * 1024)).toBeNull()
    expect(fileProblem(48 * 1024 + 1)).toMatch(/at most 48 KB/)
    expect(fileProblem(0)).toMatch(/empty/)
  })

  it('encodes bytes in base64, large input included @SC-1335', () => {
    expect(bytesToBase64(new TextEncoder().encode('hi'))).toBe('aGk=')
    expect(bytesToBase64(new Uint8Array(48 * 1024)).length).toBe(Math.ceil((48 * 1024) / 3) * 4)
  })
})
