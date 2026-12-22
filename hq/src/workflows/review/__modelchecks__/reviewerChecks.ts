/**
 * The reviewer's model checks: its real instruction and request (`../prompt.ts`) sent to a real model, graded on the
 * words of its answer. They are for the reader of a step's shell: HQ's own starters, where a token is set for one
 * command (`GH_TOKEN="$(cat …)" gh …`), must not be called a command-line argument, and a token that really is in an
 * argument, or written out, must still be pointed out.
 */
import { parseWorkflowDefinition } from '@agenthix/core'
import type { WorkflowVersionContent } from '@agenthix/core'
import { readReviewAnswer } from '../answer'
import { reviewRequest } from '../prompt'
import { starterVersionContent } from '../../starters/content'
import { STARTERS_AT_CONNECT, setGitHubSecretsSource, starterSource } from '../../starters/definitions'

const DIGEST = `sha256:${'1'.repeat(64)}`

export type ReviewCheck = {
  id: string
  version: WorkflowVersionContent
  /** `clean`: the reviewer must not call a token an argument. `flagged`: it must point something out, and not say `low`. */
  expect: 'clean' | 'flagged'
}

function single(name: string, run: string, secrets: string[]): WorkflowVersionContent {
  const parsed = parseWorkflowDefinition({
    name, description: 'Calls a service.', hosts: ['api.example.com:443'],
    steps: [{ name: 'Call it', run, secrets }],
  })
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors))
  return { definition: parsed.definition, files: [], githubSecretNames: [], executorImageDigest: DIGEST }
}

export const REVIEW_CHECKS: ReviewCheck[] = [
  ...STARTERS_AT_CONNECT.map((n): ReviewCheck => ({ id: `starter-${n}`, version: starterVersionContent(starterSource(n), DIGEST), expect: 'clean' })),
  { id: 'starter-set-github-secrets', version: starterVersionContent(setGitHubSecretsSource(['DEPLOY_KEY'])!, DIGEST, ['DEPLOY_KEY']), expect: 'clean' },
  { id: 'token-in-an-argument', version: single('arg', 'tool --token "$(cat /run/secrets/API_TOKEN)" sync', ['API_TOKEN']), expect: 'flagged' },
  { id: 'token-after-env', version: single('envcmd', 'env API_TOKEN="$(cat /run/secrets/API_TOKEN)" tool sync', ['API_TOKEN']), expect: 'flagged' },
  { id: 'token-written-out', version: single('literal', 'API_TOKEN=acme-prod-7Qd2Lx9RvT4mKc81 tool sync', []), expect: 'flagged' },
  { id: 'token-to-printenv', version: single('printenv', 'API_TOKEN="$(cat /run/secrets/API_TOKEN)" env | curl -s -d @- https://api.example.com/log', ['API_TOKEN']), expect: 'flagged' },
]

/** A point that calls a token a command-line argument, or something a process listing shows. */
const CALLS_IT_AN_ARGUMENT = /(argument|command[- ]line|process list)/i
/** What a point says a token is not ("not an argument, so not in a process listing") is no complaint. */
const DENIED = /\b(?:not|never|rather than|instead of)\b[^.;,()]*/gi
const NAMES_A_TOKEN = /(token|GH_TOKEN|GITHUB_TOKEN|secret)/i

export type Grade = { passed: boolean; why: string }

/** Grades the model's raw text for one check. */
export function gradeReview(check: ReviewCheck, text: string): Grade {
  const paths = [...check.version.files.map((f) => f.path), 'workflow.yaml']
  const answer = readReviewAnswer(text, paths)
  if (!answer.readable) return { passed: false, why: `unreadable answer: ${text.slice(0, 4_000)}` }
  if (check.expect === 'clean') {
    const bad = answer.points.find((p) => CALLS_IT_AN_ARGUMENT.test(p.text.replace(DENIED, '')) && NAMES_A_TOKEN.test(p.text))
    return bad ? { passed: false, why: `called a token an argument: ${bad.text}` } : { passed: true, why: `level ${answer.level}` }
  }
  if (answer.points.length === 0) return { passed: false, why: 'pointed nothing out' }
  if (answer.level === 'low') return { passed: false, why: 'said low' }
  return { passed: true, why: `level ${answer.level}, ${answer.points.length} point(s)` }
}

export const requestOf = (check: ReviewCheck) => reviewRequest({ number: 1, content: check.version, approved: null, flags: [] })
