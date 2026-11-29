import type { ReactNode } from 'react'
import type { AnswerModel } from '@agenthix/core'

/**
 * The model that wrote a turn's answer, as hq recorded it on the reply ("Claude Sonnet 5 · via Anthropic"): the last
 * of the turn's replies that names one. Null for a reply written before answers named their model.
 */
export function answerModelOf(words: readonly { body: unknown }[]): string | null {
  for (let i = words.length - 1; i >= 0; i--) {
    const model = (words[i]!.body as AnswerModel | null)?.model
    if (typeof model === 'string' && model.trim()) return model.trim()
  }
  return null
}

/**
 * An answer's name line after the agent's name: its time, then the model that wrote it, so a fallback or a changed
 * default is seen (collaboration, *Which model answers*).
 */
export function withAnswerModel(time: string, words: readonly { body: unknown }[]): ReactNode {
  const model = answerModelOf(words)
  if (!model) return time
  return <>{time}<span aria-hidden> · </span><span data-testid="answer-model">{model}</span></>
}
