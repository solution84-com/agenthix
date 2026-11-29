/**
 * The resolver's rule, with no database (models from one place, part 4): from what `snapshot.ts` reads, the model via
 * provider a call is made on, or one problem naming what is missing and who adds it. core's `providers/resolver.ts`
 * states the order; in short:
 *
 * - **May run:** a provider that works, of the call's type, reaching the model, which every list that applies lets
 *   run. A person's own Claude subscription serves only work in their own place (it never pays for hq's own calls,
 *   which use an API), and nothing in a conversation another person is in (adr-0218).
 * - **A choice fixed to the call** — the person's pick, or the model a conversation talks on for its own replies,
 *   titles and summaries — is used as it is or not at all: it is never switched silently, and its problem says why
 *   (part 1, *When a provider fails*). In a shared conversation a person's own pick is fixed only against a provider
 *   that stops working: one an agent's lists do not allow, or no provider reaches, gives way to the agent's own model.
 * - **Defaults** fall through: for work a conversation hands off, the model the conversation talks on first, so the
 *   lead and its workers run on one model; then the agent's own default model, then the organisation's. Each falls to
 *   the same model via another provider first, then the next layer, then the last resort: for a model call, the first
 *   provider's recommended model (ADR-0184) that may run, and only when none has one, the first model that may run.
 *   `fellBack` says what was not used, once.
 * - **The light model** (`listener`) has its own branch (`listener.ts`): a fast model from a short list, never a
 *   default above.
 */
import {
  defaultModelOf, modelPricesMicros, providerStateWorks, providerTypesOf, sttPricePerHourMicros,
  ttsPricePerMillionCharsMicros,
  type AiProviderCredentialKind, type AiProviderState, type AiProviderType, type AiProviderVendor, type CostBasis,
  type ModelViaProvider, type ResolveAnswer, type ResolvedFrom, type ResolveProblem, type ResolveProblemCode,
  type ResolveRequest, type Resolution, type UsagePurpose,
} from '@agenthix/core'
import { allowedByLists, type AppliedList } from './listMatch'
import { inworldPricesOf } from './inworldModelStore'
import { makerAndName, modelsReachedBy, reaches, runtimeFor, sameModelKey } from './modelKeys'
import { problemFor } from './problems'
import { BACKCHANNEL_MODELS, LISTENER_MODELS, listenerChoice } from './listener'
import { HEARING_VENDORS, listeningModelOf, VOICE_TTS_MODEL } from '../voice/voiceModels'

export type RouteProvider = {
  id: string
  name: string
  vendor: AiProviderVendor
  credentialKind: AiProviderCredentialKind
  state: AiProviderState
  /** Set for a person's own Claude subscription. */
  ownerUserId: string | null
  /** The types it serves, with the organisation's flags asked (`routeProviders`); the vendor's own when absent. */
  types?: readonly AiProviderType[]
}

const typesOfProvider = (p: Pick<RouteProvider, 'vendor' | 'types'>): readonly AiProviderType[] => p.types ?? providerTypesOf(p.vendor)

export type VoiceChoice = (ModelViaProvider & { voice?: string }) | null

/** One layer's choices: its default model (`conversation`, for conversations and their work alike), and its voice. */
export type Layers = {
  conversation: ModelViaProvider | null
  stt: VoiceChoice
  tts: VoiceChoice
}

export type Snapshot = {
  /** The organisation's providers, oldest first, and the asking person's own subscription. */
  providers: RouteProvider[]
  org: Layers
  agent: Layers | null
  agentName: string | null
  /** Every list that applies to the call. */
  lists: AppliedList[]
  /** The model the conversation talks on, once its first turn fixed it: its own calls', and its work's first choice. */
  conversationModel: ModelViaProvider | null
  billingProfileId: string
  /**
   * Another person is in the conversation the call serves (adr-0218): a person's own plan then serves nothing in it,
   * since the call carries what others wrote. Absent: no conversation, or one person's.
   */
  othersIn?: boolean
  /**
   * The asking person's own pick for this conversation (collaboration, *Which model
   * answers*); null or absent for *Automatic*. `conversationModel` is then null: nothing fixes a shared conversation's
   * model, so *Automatic* follows each agent's current setting.
   */
  personPick?: ModelViaProvider | null
}

const WORK: readonly UsagePurpose[] = ['worker', 'helper']
const VOICE: Partial<Record<UsagePurpose, AiProviderType>> = { stt: 'stt', tts: 'tts' }

/** Fallback speech model when voice moves to another provider than the one a choice named. */
function voiceModelOf(type: AiProviderType, vendor: AiProviderVendor): string {
  if (type === 'stt') return listeningModelOf(vendor)
  return vendor === 'inworld' ? VOICE_TTS_MODEL : ''
}

/** Providers in the order voice falls to them: for listening, Inworld first, its one key covering speech as well. */
function voiceOrder(type: AiProviderType, providers: readonly RouteProvider[]): RouteProvider[] {
  if (type !== 'stt') return [...providers]
  const rank = (p: RouteProvider) => {
    const at = (HEARING_VENDORS as readonly string[]).indexOf(p.vendor)
    return at < 0 ? HEARING_VENDORS.length : at
  }
  return [...providers].sort((a, b) => rank(a) - rank(b))
}

export type Unusable = Extract<ResolveProblemCode, 'model_not_reached' | 'provider_not_working' | 'model_not_allowed' | 'subscription_outside_own_place'>

function typeOf(purpose: UsagePurpose): AiProviderType {
  return VOICE[purpose] ?? 'llm'
}

/** Why a model via a provider may not be used for this call; null when it may. */
export function whyUnusable(choice: ModelViaProvider, req: ResolveRequest, snap: Snapshot): { code: Unusable; provider?: RouteProvider } | null {
  const provider = snap.providers.find(p => p.id === choice.providerId)
  if (!provider || !typesOfProvider(provider).includes(typeOf(req.purpose))) return { code: 'model_not_reached' }
  if (provider.ownerUserId !== null) {
    const own = req.place.kind === 'own' && req.place.userId === provider.ownerUserId
    if (!own || !WORK.includes(req.purpose) || snap.othersIn) return { code: 'subscription_outside_own_place', provider }
  }
  if (!providerStateWorks(provider.state)) return { code: 'provider_not_working', provider }
  if (typeOf(req.purpose) !== 'llm') return null
  if (!reaches(provider.vendor, choice.model)) return { code: 'model_not_reached', provider }
  if (!allowedByLists(snap.lists, makerAndName(provider.vendor, choice.model))) return { code: 'model_not_allowed', provider }
  return null
}

function basisOf(purpose: UsagePurpose, provider: RouteProvider, model: string): CostBasis {
  if (provider.credentialKind === 'subscription') return 'INCLUDED'
  if (provider.vendor === 'cloud') return 'AWAITING_ACTUAL'
  const priced = purpose === 'stt' ? sttPricePerHourMicros(provider.vendor, model)
    : purpose === 'tts' ? ttsPricePerMillionCharsMicros(provider.vendor, model)
      : provider.vendor === 'inworld' ? inworldPricesOf(model)
        : modelPricesMicros(provider.vendor, model)
  return priced === null ? 'UNPRICED' : 'ESTIMATED'
}

/** The answer for a choice that may run: who serves it, on what runtime, and on what basis its cost is written. */
function resolution(
  req: ResolveRequest, snap: Snapshot, choice: ModelViaProvider & { voice?: string }, from: ResolvedFrom,
  fellBack: Resolution['fellBack'],
): Resolution {
  const provider = snap.providers.find(p => p.id === choice.providerId)!
  return {
    purpose: req.purpose,
    model: { providerId: provider.id, model: choice.model },
    providerName: provider.name,
    vendor: provider.vendor,
    runtime: WORK.includes(req.purpose) ? runtimeFor(provider.vendor, provider.credentialKind, choice.model) : null,
    ...(choice.voice ? { voice: choice.voice } : {}),
    from,
    ...(fellBack ? { fellBack } : {}),
    basis: basisOf(req.purpose, provider, choice.model),
    billingProfileId: snap.billingProfileId,
  }
}

/** The same model via another provider that may serve this call; Anthropic's own key first, so Claude Code runs it. */
export function sameModelElsewhere(choice: ModelViaProvider, req: ResolveRequest, snap: Snapshot): ModelViaProvider | null {
  const from = snap.providers.find(p => p.id === choice.providerId)
  if (!from) return null
  const key = sameModelKey(from.vendor, choice.model)
  for (const p of snap.providers) {
    if (p.id === from.id) continue
    const same = modelsReachedBy(p.vendor).find(m => sameModelKey(p.vendor, m.model) === key)
    if (same && !whyUnusable({ providerId: p.id, model: same.model }, req, snap)) return { providerId: p.id, model: same.model }
  }
  return null
}

/** Every model via a provider this call may run on, in provider order and the catalogue's order. */
export function usableModels(req: ResolveRequest, snap: Snapshot, typed: ReadonlyMap<string, readonly string[]> = new Map()): ModelViaProvider[] {
  const out: ModelViaProvider[] = []
  for (const p of snap.providers) {
    for (const m of modelsReachedBy(p.vendor, typed.get(p.id) ?? [])) {
      const choice = { providerId: p.id, model: m.model }
      if (!whyUnusable(choice, req, snap)) out.push(choice)
    }
  }
  return out
}

/** The last resort for a model call: the first provider's recommended model that may run, else the first model that may run. */
function lastResortModel(req: ResolveRequest, snap: Snapshot): ModelViaProvider | null {
  for (const p of snap.providers) {
    const model = defaultModelOf(p.vendor, modelsReachedBy(p.vendor)).model
    if (model && !whyUnusable({ providerId: p.id, model }, req, snap)) return { providerId: p.id, model }
  }
  return usableModels(req, snap)[0] ?? null
}

function anyVoice(req: ResolveRequest, snap: Snapshot): (ModelViaProvider & { voice?: string }) | null {
  const type = typeOf(req.purpose)
  const p = voiceOrder(type, snap.providers)
    .find(x => typesOfProvider(x).includes(type) && !whyUnusable({ providerId: x.id, model: '' }, req, snap))
  return p ? { providerId: p.id, model: voiceModelOf(type, p.vendor) } : null
}

/** `soft`: a person's own pick in a shared conversation, which a list or a provider not reaching it passes over. */
type Layer = { choice: (ModelViaProvider & { voice?: string }) | null; from: ResolvedFrom; soft?: boolean }

/** Why a person's own pick is passed over for the agent's own model, silently: the answer's label shows the model used. */
const PASSED_OVER: readonly ResolveProblemCode[] = ['model_not_allowed', 'model_not_reached']

function layersFor(req: ResolveRequest, snap: Snapshot): { fixed: Layer | null; defaults: Layer[] } {
  if (req.pick) return { fixed: { choice: req.pick, from: 'pick' }, defaults: [] }
  const slot: keyof Layers = req.purpose === 'stt' ? 'stt' : req.purpose === 'tts' ? 'tts' : 'conversation'
  const talking = req.purpose === 'conversation' || req.purpose === 'title' || req.purpose === 'summary'
  if (talking && snap.conversationModel) return { fixed: { choice: snap.conversationModel, from: 'conversation' }, defaults: [] }
  const agent = req.purpose === 'voice_sample' ? null : snap.agent
  const own: Layer[] = [{ choice: agent?.[slot] ?? null, from: 'agent' }, { choice: snap.org[slot], from: 'organisation' }]
  const personPick = snap.personPick ?? null
  if (talking && personPick) return { fixed: { choice: personPick, from: 'pick', soft: true }, defaults: own }
  // Work a conversation hands off runs on the model its lead talks on (in a shared conversation, the asker's own
  // pick), unless that one may not be used for it.
  const first = snap.conversationModel ?? personPick
  const lead: Layer[] = WORK.includes(req.purpose) && first ? [{ choice: first, from: snap.conversationModel ? 'conversation' : 'pick' }] : []
  return { fixed: null, defaults: [...lead, ...own] }
}

function fail(code: ResolveProblemCode, req: ResolveRequest, snap: Snapshot, provider?: RouteProvider): ResolveAnswer {
  const problem: ResolveProblem = problemFor(code, { purpose: req.purpose, provider, agentName: snap.agentName })
  return { ok: false, problem }
}

export function decide(req: ResolveRequest, snap: Snapshot): ResolveAnswer {
  const type = typeOf(req.purpose)
  const ofType = snap.providers.filter(p => p.ownerUserId === null && typesOfProvider(p).includes(type))
  const { fixed, defaults } = layersFor(req, snap)

  if (fixed?.choice) {
    const why = whyUnusable(fixed.choice, req, snap)
    if (!why) return { ok: true, resolution: resolution(req, snap, fixed.choice, fixed.from, undefined) }
    // A person's pick an agent's lists rule out: that agent answers on its own model instead, never refused for it.
    if (!fixed.soft || !PASSED_OVER.includes(why.code)) return fail(why.code, req, snap, why.provider)
  }

  // The light model has its own branch: a fast model from its short list, never the agent's or the conversation's.
  // The hum service's too, from a list of its own.
  if (req.purpose === 'listener' || req.purpose === 'backchannel') {
    const lists = req.purpose === 'backchannel' ? BACKCHANNEL_MODELS : LISTENER_MODELS
    const choice = listenerChoice(snap.providers, c => !whyUnusable(c, req, snap), lists)
    if (choice) return { ok: true, resolution: resolution(req, snap, choice, 'organisation', undefined) }
    return fail(ofType.some(p => providerStateWorks(p.state)) ? 'no_allowed_model' : 'no_provider', req, snap)
  }

  let missed: Resolution['fellBack']
  for (const layer of defaults) {
    if (!layer.choice) continue
    const why = whyUnusable(layer.choice, req, snap)
    if (!why) return { ok: true, resolution: resolution(req, snap, layer.choice, layer.from, missed) }
    missed ??= { from: { providerId: layer.choice.providerId, model: layer.choice.model }, reason: why.code }
    const same = type === 'llm' ? sameModelElsewhere(layer.choice, req, snap) : null
    if (same) return { ok: true, resolution: resolution(req, snap, same, layer.from, missed) }
  }

  const fallback = type === 'llm' ? lastResortModel(req, snap) : anyVoice(req, snap)
  if (fallback) return { ok: true, resolution: resolution(req, snap, fallback, 'organisation', missed) }
  if (type !== 'llm' || !ofType.some(p => providerStateWorks(p.state))) return fail('no_provider', req, snap)
  return fail(defaults.some(l => l.choice) ? 'no_allowed_model' : 'no_default', req, snap)
}