/**
 * The secret store's database side: the only code that touches `PlaceSecret`, `SecretRecord`, `PlaceVariable` and
 * `PlaceVariableChange`, and the reads of approved workflow versions it needs for *Used by*. A secret's row comes out
 * as `SecretMeta`, which has no value; the reads of a ciphertext are `sealed` and `allSealed`, for `store.ts`'s
 * `valuesForRun` and `valuesToMask`.
 *
 * Behind an interface so the store's rules are tested against an in-memory one (`useSecretsDb`); the database itself
 * is tested in `db.integration.test.ts`.
 */
import { prisma } from 'wasp/server'
import type { PlaceSecretKind, Prisma, SecretRecordAction, VariableChangeAction } from '@prisma/client'
import { DEFAULT_ENVIRONMENT } from '@agenthix/core'
import { computerSettings } from '../computers/settings'
import { environmentOf, placeWhere, shelfWhere as where, type Place, type Shelf } from './place'

export type SecretMeta = {
  id: string
  name: string
  kind: PlaceSecretKind
  description: string
  issuer: string
  renewAt: string
  rotateBy: Date | null
  createdById: string
  createdAt: Date
  replacedAt: Date
  replacedById: string | null
}

export type SecretRecordRow = {
  secretName: string
  secretId: string | null
  action: SecretRecordAction
  byUserId: string | null
  runId: string | null
  at: Date
}

export type VariableRow = {
  id: string
  name: string
  value: string
  createdById: string
  updatedById: string | null
  createdAt: Date
  updatedAt: Date
}

export type VariableChangeRow = {
  name: string
  action: VariableChangeAction
  oldValue: string | null
  newValue: string | null
  byUserId: string
  at: Date
}

export type EnvironmentRow = { id: string; name: string; createdAt: Date; forComputers: boolean; forComputersById: string | null; forComputersAt: Date | null }

/** An approved version of a workflow of the place, as *Used by* reads it. */
export type ApprovedVersion = {
  workflowId: string
  workflowName: string
  enabled: boolean
  definition: unknown
  githubSecretNames: string[]
}

export type DueRotation = { place: Shelf; id: string; name: string; rotateBy: Date }

export type NewSecret = Omit<SecretMeta, 'createdAt' | 'replacedAt' | 'replacedById'> & { ciphertext: Buffer }
export type Replacement = { kind: PlaceSecretKind; ciphertext: Buffer; replacedById: string; rotateBy: Date | null }

export interface SecretsDb {
  secretByName(place: Shelf, name: string): Promise<SecretMeta | null>
  secrets(place: Shelf): Promise<SecretMeta[]>
  secretNames(place: Shelf): Promise<string[]>
  /** False when the place already has a secret of that name, or its environment is gone. */
  createSecret(place: Shelf, secret: NewSecret, record: SecretRecordRow): Promise<boolean>
  replaceSecret(id: string, r: Replacement, record: SecretRecordRow): Promise<void>
  describeSecret(id: string, d: Pick<SecretMeta, 'description' | 'issuer' | 'renewAt' | 'rotateBy'>): Promise<void>
  deleteSecret(id: string, record: SecretRecordRow): Promise<void>
  /** The named secrets' ciphertexts: only for `valuesForRun`. */
  sealed(place: Shelf, names: string[]): Promise<Array<{ id: string; name: string; ciphertext: Buffer }>>
  /** Every secret of the place, of all its environments: only for `valuesToMask`. */
  allSealed(place: Place): Promise<Array<{ id: string; name: string; environment: string; ciphertext: Buffer }>>
  addRecords(place: Shelf, records: SecretRecordRow[]): Promise<void>
  /** Newest first. */
  records(place: Shelf, name: string): Promise<SecretRecordRow[]>

  variableByName(place: Shelf, name: string): Promise<VariableRow | null>
  variables(place: Shelf): Promise<VariableRow[]>
  /** False when the place already has a variable of that name, or its environment is gone. */
  createVariable(place: Shelf, name: string, value: string, byUserId: string): Promise<boolean>
  /** Every write keeps its change, old → new, in the same transaction. */
  updateVariable(place: Shelf, v: VariableRow, value: string, byUserId: string): Promise<void>
  deleteVariable(place: Shelf, v: VariableRow, byUserId: string): Promise<void>
  /** Newest first. */
  variableChanges(place: Shelf, name: string): Promise<VariableChangeRow[]>

  /** Those a person added, by name: Default is always there, whether or not it has a row. */
  environments(place: Place): Promise<EnvironmentRow[]>
  createEnvironment(place: Place, name: string, byUserId: string): Promise<boolean>
  /** False when it holds a secret or a variable. */
  deleteEnvironment(place: Shelf): Promise<boolean>
  /** Default has a row from the first time it is said of it. */
  setForComputers(place: Shelf, on: boolean, byUserId: string): Promise<void>
  /** Whether anything in it was set, changed or deleted since. */
  changedSince(place: Shelf, at: Date): Promise<boolean>
  /** The environment of each Computer of the project that was given one's values and still runs, and whether the organisation has Computers at all. */
  computersHolding(place: Place): Promise<{ on: boolean; environments: string[] }>
  approvedVersions(place: Place): Promise<ApprovedVersion[]>
  /** Secrets with a rotate-by date on or before `before`. */
  dueRotations(before: Date): Promise<DueRotation[]>
}

const META = {
  id: true, name: true, kind: true, description: true, issuer: true, renewAt: true, rotateBy: true, createdById: true,
  createdAt: true, replacedAt: true, replacedById: true,
} as const
const RECORD = { secretName: true, secretId: true, action: true, byUserId: true, runId: true, at: true } as const
const VARIABLE = { id: true, name: true, value: true, createdById: true, updatedById: true, createdAt: true, updatedAt: true } as const
const ENVIRONMENT = { id: true, name: true, createdAt: true, forComputers: true, forComputersById: true, forComputersAt: true } as const
const CHANGE = { name: true, action: true, oldValue: true, newValue: true, byUserId: true, at: true } as const

const isUniqueClash = (err: unknown) => typeof err === 'object' && err !== null && (err as { code?: string }).code === 'P2002'

/**
 * Whether the environment is there, held until the transaction ends: one can't be deleted while something is added to
 * it, nor anything be added to one being deleted. Default always is, and is never deleted.
 */
async function holdEnvironment(tx: Prisma.TransactionClient, place: Shelf): Promise<boolean> {
  const name = environmentOf(place)
  if (name === DEFAULT_ENVIRONMENT) return true
  const rows = await tx.$queryRaw<unknown[]>`SELECT "id" FROM "PlaceEnvironment" WHERE "placeType"::text = ${place.type} AND "placeId" = ${place.id} AND "name" = ${name} FOR UPDATE`
  return rows.length > 0
}

export const prismaSecretsDb: SecretsDb = {
  secretByName: (place, name) => prisma.placeSecret.findUnique({
    where: { placeType_placeId_environment_name: { ...where(place), name } }, select: META,
  }),
  secrets: place => prisma.placeSecret.findMany({ where: where(place), select: META, orderBy: { name: 'asc' } }),
  secretNames: async place => (await prisma.placeSecret.findMany({
    where: where(place), select: { name: true }, orderBy: { name: 'asc' },
  })).map(r => r.name),
  createSecret: async (place, s, record) => {
    try {
      return await prisma.$transaction(async (tx) => {
        if (!(await holdEnvironment(tx, place))) return false
        await tx.placeSecret.create({ data: { ...where(place), ...s, ciphertext: s.ciphertext } })
        await tx.secretRecord.create({ data: { ...where(place), ...record } })
        return true
      })
    } catch (err) {
      if (isUniqueClash(err)) return false
      throw err
    }
  },
  replaceSecret: async (id, r, record) => {
    const row = await prisma.placeSecret.findUniqueOrThrow({ where: { id }, select: { placeType: true, placeId: true, environment: true } })
    await prisma.$transaction([
      prisma.placeSecret.update({
        where: { id },
        data: {
          kind: r.kind, ciphertext: r.ciphertext, replacedById: r.replacedById, replacedAt: record.at,
          rotateBy: r.rotateBy,
        },
      }),
      prisma.secretRecord.create({ data: { ...row, ...record } }),
    ])
  },
  describeSecret: async (id, d) => {
    await prisma.placeSecret.update({ where: { id }, data: d })
  },
  deleteSecret: async (id, record) => {
    const row = await prisma.placeSecret.findUniqueOrThrow({ where: { id }, select: { placeType: true, placeId: true, environment: true } })
    await prisma.$transaction([
      prisma.placeSecret.delete({ where: { id } }),
      // The record outlives the secret: it keeps the name, not the row.
      prisma.secretRecord.updateMany({ where: { secretId: id }, data: { secretId: null } }),
      prisma.secretRecord.create({ data: { ...row, ...record, secretId: null } }),
    ])
  },
  sealed: async (place, names) => (await prisma.placeSecret.findMany({
    where: { ...where(place), name: { in: names } }, select: { id: true, name: true, ciphertext: true },
  })).map(r => ({ id: r.id, name: r.name, ciphertext: Buffer.from(r.ciphertext) })),
  allSealed: async place => (await prisma.placeSecret.findMany({
    where: placeWhere(place), select: { id: true, name: true, environment: true, ciphertext: true },
  })).map(r => ({ ...r, ciphertext: Buffer.from(r.ciphertext) })),
  addRecords: async (place, records) => {
    if (records.length) await prisma.secretRecord.createMany({ data: records.map(r => ({ ...where(place), ...r })) })
  },
  records: (place, name) => prisma.secretRecord.findMany({
    where: { ...where(place), secretName: name }, select: RECORD, orderBy: { at: 'desc' },
  }),

  variableByName: (place, name) => prisma.placeVariable.findUnique({
    where: { placeType_placeId_environment_name: { ...where(place), name } }, select: VARIABLE,
  }),
  variables: place => prisma.placeVariable.findMany({ where: where(place), select: VARIABLE, orderBy: { name: 'asc' } }),
  createVariable: async (place, name, value, byUserId) => {
    try {
      return await prisma.$transaction(async (tx) => {
        if (!(await holdEnvironment(tx, place))) return false
        await tx.placeVariable.create({ data: { ...where(place), name, value, createdById: byUserId } })
        await tx.placeVariableChange.create({ data: { ...where(place), name, action: 'SET', oldValue: null, newValue: value, byUserId } })
        return true
      })
    } catch (err) {
      if (isUniqueClash(err)) return false
      throw err
    }
  },
  updateVariable: async (place, v, value, byUserId) => {
    await prisma.$transaction([
      prisma.placeVariable.update({ where: { id: v.id }, data: { value, updatedById: byUserId } }),
      prisma.placeVariableChange.create({
        data: { ...where(place), name: v.name, action: 'CHANGED', oldValue: v.value, newValue: value, byUserId },
      }),
    ])
  },
  deleteVariable: async (place, v, byUserId) => {
    await prisma.$transaction([
      prisma.placeVariable.delete({ where: { id: v.id } }),
      prisma.placeVariableChange.create({
        data: { ...where(place), name: v.name, action: 'DELETED', oldValue: v.value, newValue: null, byUserId },
      }),
    ])
  },
  variableChanges: (place, name) => prisma.placeVariableChange.findMany({
    where: { ...where(place), name }, select: CHANGE, orderBy: { at: 'desc' },
  }),

  environments: place => prisma.placeEnvironment.findMany({ where: placeWhere(place), select: ENVIRONMENT, orderBy: { createdAt: 'asc' } }),
  createEnvironment: async (place, name, createdById) => {
    try {
      await prisma.placeEnvironment.create({ data: { ...placeWhere(place), name, createdById } })
      return true
    } catch (err) {
      if (isUniqueClash(err)) return false
      throw err
    }
  },
  deleteEnvironment: place => prisma.$transaction(async (tx) => {
    await holdEnvironment(tx, place)
    if (await tx.placeSecret.count({ where: where(place) }) || await tx.placeVariable.count({ where: where(place) })) return false
    await tx.placeEnvironment.deleteMany({ where: { ...placeWhere(place), name: environmentOf(place) } })
    return true
  }),

  setForComputers: async (place, forComputers, forComputersById) => {
    const key = { ...placeWhere(place), name: environmentOf(place) }
    const data = { forComputers, forComputersById, forComputersAt: new Date() }
    await prisma.placeEnvironment.upsert({ where: { placeType_placeId_name: key }, create: { ...key, createdById: forComputersById, ...data }, update: data })
  },
  changedSince: async (place, at) => {
    const [secret, variable] = await Promise.all([
      prisma.secretRecord.findFirst({ where: { ...where(place), action: { in: ['SET', 'REPLACED', 'DELETED'] }, at: { gt: at } }, select: { id: true } }),
      prisma.placeVariableChange.findFirst({ where: { ...where(place), at: { gt: at } }, select: { id: true } }),
    ])
    return !!secret || !!variable
  },

  computersHolding: async (place) => {
    if (place.type !== 'project') return { on: false, environments: [] }
    const [settings, rows] = await Promise.all([
      computerSettings(),
      prisma.computer.findMany({ where: { projectId: place.id, state: { not: 'ENDED' }, environmentAt: { not: null }, environment: { not: null } }, select: { environment: true } }),
    ])
    return { on: settings.on, environments: rows.map(r => r.environment!) }
  },

  approvedVersions: async place => (await prisma.workflowVersion.findMany({
    where: { state: 'APPROVED', workflow: placeWhere(place) },
    select: { definition: true, githubSecretNames: true, workflow: { select: { id: true, name: true, enabled: true } } },
  })).map(v => ({
    workflowId: v.workflow.id, workflowName: v.workflow.name, enabled: v.workflow.enabled,
    definition: v.definition, githubSecretNames: v.githubSecretNames,
  })),
  dueRotations: async before => (await prisma.placeSecret.findMany({
    where: { rotateBy: { not: null, lte: before } },
    select: { id: true, name: true, placeType: true, placeId: true, environment: true, rotateBy: true },
  })).flatMap(r => (r.rotateBy ? [{ id: r.id, name: r.name, rotateBy: r.rotateBy, place: { type: r.placeType, id: r.placeId, environment: r.environment } }] : [])),
}

let override: SecretsDb | null = null

export function secretsDb(): SecretsDb {
  return override ?? prismaSecretsDb
}

/** Tests only: put an in-memory database in place, or null to go back to Prisma. */
export function useSecretsDb(db: SecretsDb | null): void {
  override = db
}
