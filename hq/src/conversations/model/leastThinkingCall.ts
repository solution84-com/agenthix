/**
 * The model and options of a single call hq makes itself, with the least thinking the model takes: each provider's own
 * setting, by the rules a reply spoken aloud follows (leastReasoning.ts, anthropicThinking.ts, openRouterCaching.ts).
 * A model those rules don't cover is sent nothing and thinks as it would.
 */
import type { LanguageModel } from 'ai'
import type { SharedV3ProviderOptions } from '@ai-sdk/provider'
import type { ResolvedAccess } from '../contract'
import { leastThinkingFor } from './anthropicThinking'
import { leastReasoningOptions } from './leastReasoning'
import { languageModelFor, type ModelCallExtras } from './providers'

export function leastThinkingCall(
  access: ResolvedAccess, fetch?: ModelCallExtras['fetch'],
): { model: LanguageModel; providerOptions: SharedV3ProviderOptions } {
  const anthropicThinking = access.provider === 'anthropic' ? leastThinkingFor(access.model) : null
  const extras: ModelCallExtras = {
    ...(fetch ? { fetch } : {}),
    ...(anthropicThinking ? { anthropicThinking } : {}),
    ...(access.provider === 'openrouter' ? { openRouter: { breakpoints: [], noReasoning: true } } : {}),
  }
  return { model: languageModelFor(access, extras), providerOptions: leastReasoningOptions({ access, spoken: true }) }
}
