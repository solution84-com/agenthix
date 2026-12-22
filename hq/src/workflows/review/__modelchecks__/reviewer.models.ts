/**
 * The workflow reviewer's model checks, run by `npm run test:models` only (never `npm test`, CI or the integration
 * suite). The settings are the lead's (`src/conversations/__modelchecks__/README.md`): MODEL_CHECK_PROVIDER,
 * MODEL_CHECK_MODELS, MODEL_CHECK_API_KEY, MODEL_CHECK_RUNS. MODEL_CHECK_ONLY names the checks to run.
 */
import { generateText } from 'ai'
import { describe, expect, it } from 'vitest'
import { checkAccess, checkAsked } from '../../../conversations/__modelchecks__/env'
import { languageModelFor } from '../../../conversations/model/providers'
import { REVIEW_CHECKS, gradeReview, requestOf } from './reviewerChecks'

describe('the workflow reviewer with a real model', () => {
  it('does not call a token set for one command an argument, and still points out one that is', async ctx => {
    const access = checkAccess(process.env)
    if ('skip' in access) return ctx.skip(access.skip)
    const failures: string[] = []
    for (const resolved of access.accesses) {
      const model = languageModelFor(resolved)
      for (const check of REVIEW_CHECKS.filter(c => checkAsked(process.env, c.id))) {
        const { system, prompt } = requestOf(check)
        for (let run = 1; run <= access.runs; run++) {
          const { text } = await generateText({ model, system, prompt, maxOutputTokens: 1_500, abortSignal: AbortSignal.timeout(120_000) })
          const grade = gradeReview(check, text)
          console.log(`${grade.passed ? 'passed' : 'FAILED'}  ${resolved.model}  ${check.id}  run ${run}: ${grade.why}`.split(resolved.apiKey).join('[key]'))
          if (!grade.passed) failures.push(`${resolved.model} ${check.id} run ${run}: ${grade.why}`)
        }
      }
    }
    expect(failures, 'a check failed on a model: see the lines above').toEqual([])
  })
})
