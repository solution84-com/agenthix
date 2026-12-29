/**
 * The Vault's operations (spec part 3; screens in part 5, U6). Members of a place read names,
 * descriptions and variables' values; only its administrators write. No answer carries a secret's value: a value
 * comes in once, with add or replace, and never goes out.
 */
import { HttpError } from 'wasp/server'
import { DEFAULT_ENVIRONMENT } from '@agenthix/core'
import type {
  AddPlaceSecret, AddPlaceVariable, DeletePlaceSecret, DeletePlaceVariable, DescribePlaceSecret, EditPlaceVariable,
  GetPlaceSecretHistory, GetPlaceSecrets, GetPlaceVariableHistory, GetPlaceVariables, ReplacePlaceSecret,
  TurnOffWhatUsesIt,
  AddPlaceEnvironment, DeletePlaceEnvironment, GetPlaceEnvironments, ProveMyself, SetEnvironmentForComputers,
} from 'wasp/server/operations'
import { requireReadPlace } from './access'
import { environmentOf, isPlace, type Place, type Shelf } from './place'
import { placeEnvironmentsView, placeSecretsView, placeVariablesView, secretHistoryView, variableHistoryView } from './reads'
import { SecretsRefusal, type SecretsRefusalCode } from './refusal'
import type { SecretDescription, SecretValueInput } from './rules'
import { addSecret, deleteSecret, describeSecret, replaceSecret } from './store'
import { turnOffWhatUses } from './turnOff'
import { proposeGitHubSecretName, type StarterProposal } from '../workflows/starters/propose'
import { addEnvironment, deleteEnvironment, setForComputers } from './environments'
import { proveItIsMe, requireProof } from '../auth/freshProof'
import { addVariable, deleteVariable, editVariable, type VariableSave } from './variables'
import type {
  PlaceEnvironmentsView, PlaceSecretsView, PlaceVariablesView, SecretRecordView, TurnedOffView, ValueKind, VariableChangeView, VariableSaveView,
} from './views'

type Ctx = { user?: { id: string } | null }
type PlaceArgs = { place: Shelf }
type Named = PlaceArgs & { name: string }
type DescriptionArgs = { description?: string; issuer?: string; renewAt?: string; rotateBy?: Date | string | null }

const STATUS: Record<SecretsRefusalCode, number> = {
  not_allowed: 403, not_found: 404, exists: 409, invalid: 400, in_use: 409, unreadable: 409,
}

async function answering<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (err) {
    if (err instanceof SecretsRefusal) throw new HttpError(STATUS[err.code], err.message, { code: err.code, workflows: err.workflows })
    throw err
  }
}

function userOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401)
  return context.user.id
}

/** Its Default environment, unless another is named. */
function placeOf(args: unknown): Shelf {
  const place = (args as Partial<PlaceArgs> | undefined)?.place
  if (!isPlace(place)) throw new HttpError(400, 'Which project or own storage?')
  const { environment } = place as Shelf
  if (environment !== undefined && typeof environment !== 'string') throw new HttpError(400, 'Which environment?')
  return { type: place.type, id: place.id, ...(environment ? { environment } : {}) }
}

function nameOf(args: unknown): string {
  const name = (args as { name?: unknown } | undefined)?.name
  if (typeof name !== 'string' || !name) throw new HttpError(400, 'Which one?')
  return name
}

function kindOf(args: unknown): ValueKind {
  const kind = (args as { kind?: unknown } | undefined)?.kind
  if (kind !== 'secret' && kind !== 'variable') throw new HttpError(400, 'A secret or a variable?')
  return kind
}

function valueOf(args: unknown): SecretValueInput {
  const value = (args as { value?: unknown } | undefined)?.value
  if (!value || typeof value !== 'object') throw new HttpError(400, 'The secret has no value: type it or choose a file.')
  return value as SecretValueInput
}

function descriptionOf(args: DescriptionArgs): Partial<SecretDescription> {
  return {
    description: args.description, issuer: args.issuer, renewAt: args.renewAt,
    // Left out keeps the date a secret has; null or empty clears it.
    rotateBy: args.rotateBy === undefined ? undefined : args.rotateBy === null || args.rotateBy === '' ? null : new Date(args.rotateBy),
  }
}

const saveView = (s: VariableSave): VariableSaveView =>
  s.saved ? { saved: true, variable: { name: s.variable.name, value: s.variable.value } } : s

export const getPlaceSecrets: GetPlaceSecrets<PlaceArgs, PlaceSecretsView> = (args, context) => answering(async () => {
  const userId = userOf(context)
  const place = placeOf(args)
  await requireReadPlace(place, userId, 'Reading this place’s secrets')
  return placeSecretsView(place, userId)
})

export const getPlaceVariables: GetPlaceVariables<PlaceArgs, PlaceVariablesView> = (args, context) => answering(async () => {
  const userId = userOf(context)
  const place = placeOf(args)
  await requireReadPlace(place, userId, 'Reading this place’s variables')
  return placeVariablesView(place, userId)
})

export const getPlaceSecretHistory: GetPlaceSecretHistory<Named, SecretRecordView[]> = (args, context) => answering(async () => {
  const place = placeOf(args)
  await requireReadPlace(place, userOf(context), 'Reading a secret’s history')
  return secretHistoryView(place, nameOf(args))
})

export const getPlaceVariableHistory: GetPlaceVariableHistory<Named, VariableChangeView[]> = (args, context) => answering(async () => {
  const place = placeOf(args)
  await requireReadPlace(place, userOf(context), 'Reading a variable’s history')
  return variableHistoryView(place, nameOf(args))
})

/**
 * *Also set it on GitHub, for GitHub workflows* (spec part 3, *Adding a secret*) proposes adding the name to the
 * place's `set-github-secrets`, which an administrator approves next; the secret is added either way, and a
 * proposal HQ couldn't make is answered with its reason.
 */
type GitHubProposalView = StarterProposal | { workflow: 'set-github-secrets'; proposed: false; message: string }

export const addPlaceSecret: AddPlaceSecret<
  Named & DescriptionArgs & { value: SecretValueInput; alsoOnGitHub?: boolean },
  { name: string; github: GitHubProposalView | null }
> =
  (args, context) => answering(async () => {
    const place = placeOf(args)
    const s = await addSecret(place, userOf(context), { name: nameOf(args), value: valueOf(args), ...descriptionOf(args) })
    if (args?.alsoOnGitHub !== true) return { name: s.name, github: null }
    if (environmentOf(place) !== DEFAULT_ENVIRONMENT) {
      return { name: s.name, github: { workflow: 'set-github-secrets', proposed: false, message: `The secret was added, but only those of ${DEFAULT_ENVIRONMENT} can be set on GitHub from here.` } }
    }
    try {
      return { name: s.name, github: await proposeGitHubSecretName(place, s.name) }
    } catch (err) {
      if (!(err instanceof HttpError)) throw err
      return { name: s.name, github: { workflow: 'set-github-secrets' as const, proposed: false as const, message: `The secret was added, but HQ couldn't propose setting it on GitHub: ${err.message}` } }
    }
  })

export const replacePlaceSecret: ReplacePlaceSecret<Named & { value: SecretValueInput; rotateBy?: Date | string | null }, { name: string }> =
  (args, context) => answering(async () => {
    const rotateBy = args?.rotateBy == null || args.rotateBy === '' ? null : new Date(args.rotateBy)
    const s = await replaceSecret(placeOf(args), userOf(context), nameOf(args), valueOf(args), rotateBy)
    return { name: s.name }
  })

export const describePlaceSecret: DescribePlaceSecret<Named & DescriptionArgs, { name: string }> =
  (args, context) => answering(async () => {
    const s = await describeSecret(placeOf(args), userOf(context), nameOf(args), descriptionOf(args))
    return { name: s.name }
  })

export const deletePlaceSecret: DeletePlaceSecret<Named, { ok: true }> = (args, context) => answering(async () => {
  await deleteSecret(placeOf(args), userOf(context), nameOf(args))
  return { ok: true as const }
})

export const addPlaceVariable: AddPlaceVariable<Named & { value: string; notASecret?: boolean }, VariableSaveView> =
  (args, context) => answering(async () =>
    saveView(await addVariable(placeOf(args), userOf(context), nameOf(args), args?.value, { notASecret: args?.notASecret === true })))

export const editPlaceVariable: EditPlaceVariable<Named & { value: string; notASecret?: boolean }, VariableSaveView> =
  (args, context) => answering(async () =>
    saveView(await editVariable(placeOf(args), userOf(context), nameOf(args), args?.value, { notASecret: args?.notASecret === true })))

export const deletePlaceVariable: DeletePlaceVariable<Named, { ok: true }> = (args, context) => answering(async () => {
  await deleteVariable(placeOf(args), userOf(context), nameOf(args))
  return { ok: true as const }
})

export const turnOffWhatUsesIt: TurnOffWhatUsesIt<Named & { kind: ValueKind }, TurnedOffView> = (args, context) => answering(async () => {
  const r = await turnOffWhatUses(placeOf(args), userOf(context), kindOf(args), nameOf(args))
  return { workflows: r.workflows, runsStopped: r.runsStopped.length, next: r.next }
})

export const getPlaceEnvironments: GetPlaceEnvironments<{ place: Place }, PlaceEnvironmentsView> = (args, context) => answering(async () => {
  const userId = userOf(context)
  const place = placeOf(args)
  await requireReadPlace(place, userId, 'Reading this place’s environments')
  return placeEnvironmentsView(place, userId)
})

export const addPlaceEnvironment: AddPlaceEnvironment<Named, { name: string }> = (args, context) => answering(async () => {
  await addEnvironment(placeOf(args), userOf(context), nameOf(args))
  return { name: nameOf(args) }
})

export const deletePlaceEnvironment: DeletePlaceEnvironment<Named, { ok: true }> = (args, context) => answering(async () => {
  await deleteEnvironment({ ...placeOf(args), environment: nameOf(args) }, userOf(context))
  return { ok: true as const }
})

/** `proof`: what `proveMyself` answered this browser. Turning it on needs one. */
export const setEnvironmentForComputers: SetEnvironmentForComputers<Named & { on: boolean; proof?: string }, { on: boolean }> =
  (args, context) => answering(async () => {
    const userId = userOf(context)
    const on = args?.on
    if (typeof on !== 'boolean') throw new HttpError(400, 'On or off?')
    await setForComputers({ ...placeOf(args), environment: nameOf(args) }, userId, on, () => requireProof(userId, args?.proof))
    return { on }
  })

export const proveMyself: ProveMyself<{ password: string }, { proof: string; until: Date }> = (args, context) =>
  proveItIsMe(userOf(context), args?.password)
