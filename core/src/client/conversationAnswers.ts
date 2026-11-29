/**
 * Who answers in a shared conversation, and on which model (the unit's collaboration spec, section 7, and *Which model
 * answers*). hq answers these while shared conversations are on; with them off nothing here is sent or taken.
 *
 * **The model picker.** Its first entry is *Automatic*, the value `AUTOMATIC_MODEL`: each agent answers on its own
 * model. Any other value is a model via a provider (`ModelChoice.value`), the person's own pick for every agent that
 * answers them, where the agent's lists allow it. `getModelChoices` answers `current: AUTOMATIC_MODEL` for a person
 * who has picked none; `setConversationModel` takes it, and a pick is only ever the asking person's.
 *
 * **Every answer shows the model that wrote it.** An agent's reply (`TEXT`) and a failed one (`FAILED`) carry
 * `AnswerModel.model` in their body: the model via its provider, as a person reads it ("Claude Sonnet 5 · via
 * Anthropic"). A reply written before carries none.
 *
 * **Mentions.** `@handle` in a person's message names an agent; `mentionedHandles` is how hq reads them. A mention goes
 * straight to the agent named, and a mention in the main conversation of an agent not yet in it adds it as a member.
 */

/** The model picker's *Automatic*: each agent answers on its own model. */
export const AUTOMATIC_MODEL = 'automatic'

/** On an agent's reply's body (`TextBody`, `FailedBody`): the model that wrote it, with its provider. */
export type AnswerModel = { model?: string }

/** *Agents answer only when mentioned*, set by a conversation's admin; off by default. */
export type SetAgentsAnswerOnlyWhenMentionedArgs = { conversationId: string; on: boolean }

/** A handle as an agent's is written: letters, digits, `-` and `_`, starting with a letter or digit. */
const MENTION = /(^|[^\w@/.-])@([a-z0-9][a-z0-9_-]{0,63})(?![\w-]|[/.@][\w-])/gi

/** The handles a message's text mentions, lower-cased, each once, in the order first written. */
export function mentionedHandles(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(MENTION)) {
    const handle = m[2]!.toLowerCase()
    if (!out.includes(handle)) out.push(handle)
  }
  return out
}
