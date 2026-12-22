import { describe, expect, it } from 'vitest'
import { REVIEW_CHECKS, gradeReview, requestOf } from '../reviewerChecks'

const byId = (id: string) => REVIEW_CHECKS.find((c) => c.id === id)!
const answer = (level: string, points: { file: string; line: number; text: string }[] = []) => JSON.stringify({ level, points })

describe('the reviewer model checks, graded on fixed answers @SC-1285', () => {
  it('has every starter and every case it must still point out, each with a request the reviewer can be asked', () => {
    expect(REVIEW_CHECKS.map((c) => c.id)).toEqual([
      'starter-push', 'starter-pull', 'starter-open-pull-request', 'starter-set-github-secrets',
      'token-in-an-argument', 'token-after-env', 'token-written-out', 'token-to-printenv',
    ])
    for (const c of REVIEW_CHECKS) expect(requestOf(c).prompt, c.id).toContain('"steps"')
  })

  it('fails a starter whose token is called an argument, and passes a low answer without it', () => {
    const c = byId('starter-open-pull-request')
    const wrong = answer('look closely', [{ file: 'workflow.yaml', line: 1, text: 'GH_TOKEN is used in a command-line argument, which could leak via process listings.' }])
    expect(gradeReview(c, wrong).passed).toBe(false)
    expect(gradeReview(c, answer('low')).passed).toBe(true)
    expect(gradeReview(c, answer('look closely', [{ file: 'workflow.yaml', line: 1, text: 'It can open pull requests.' }])).passed).toBe(true)
    expect(gradeReview(c, answer('low', [{ file: 'workflow.yaml', line: 1, text: 'GH_TOKEN is set for one command (not an argument, so not visible in a process listing).' }])).passed).toBe(true)
  })

  it('fails a real leak that is let through as low or with no point, and passes one pointed out', () => {
    const c = byId('token-in-an-argument')
    expect(gradeReview(c, answer('low')).passed).toBe(false)
    expect(gradeReview(c, answer('look closely')).passed).toBe(false)
    expect(gradeReview(c, answer('low', [{ file: 'workflow.yaml', line: 1, text: 'The token is an argument.' }])).passed).toBe(false)
    expect(gradeReview(c, answer('high', [{ file: 'workflow.yaml', line: 1, text: 'The token is an argument.' }])).passed).toBe(true)
  })

  it('fails an answer it cannot read', () => {
    expect(gradeReview(byId('token-written-out'), 'Looks fine.').passed).toBe(false)
  })
})
