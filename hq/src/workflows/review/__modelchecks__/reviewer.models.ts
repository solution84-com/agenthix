/**
 * The workflow reviewer's model checks, run by `npm run test:models` only (never `npm test`, CI or the integration
 * suite). The settings are the lead's (`src/conversations/__modelchecks__/README.md`): MODEL_CHECK_PROVIDER,
 * MODEL_CHECK_MODELS, MODEL_CHECK_API_KEY, MODEL_CHECK_RUNS. MODEL_CHECK_ONLY names the checks to run.
 */
import { describe, expect, it } from 'vitest'
import { checkAccess, checkAsked } from '../../../conversations/__modelchecks__/env'
import { callReviewModel, wholeAnswer } from '../reviewer'
import { REVIEW_CHECKS, gradeReview, requestOf } from './reviewerChecks'

describe('the workflow reviewer with a real model', () => {
  it('does not call a token set for one command an argument, and still points out one that is', async ctx => {
    const access = checkAccess(process.env)
    if ('skip' in access) return ctx.skip(access.skip)
    const failures: string[] = []
    for (const resolved of access.accesses) {
      for (const check of REVIEW_CHECKS.filter(c => checkAsked(process.env, c.id))) {
        const { system, prompt } = requestOf(check)
        for (let run = 1; run <= access.runs; run++) {
          // As the product asks: again with the least thinking when the first try gives no whole answer.
          const ask = async (leastThinking: boolean) =>
            wholeAnswer(await callReviewModel(resolved, { system, prompt, signal: AbortSignal.timeout(120_000), leastThinking }))
          const text = await ask(false).catch(() => ask(true))
          const grade = gradeReview(check, text)
          console.log(`${grade.passed ? 'passed' : 'FAILED'}  ${resolved.model}  ${check.id}  run ${run}: ${grade.why}`.split(resolved.apiKey).join('[key]'))
          if (!grade.passed) failures.push(`${resolved.model} ${check.id} run ${run}: ${grade.why}`)
        }
      }
    }
    expect(failures, 'a check failed on a model: see the lines above').toEqual([])
  })
})
