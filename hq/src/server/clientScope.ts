/**
 * The client protocol version a request stated, carried to the operations that answer it (spaces spec S28). Wasp's
 * operations see no request, so the version `clientProtocolGuard` read is kept for the rest of the request in an
 * async-local store, entered by `clientScope` last, after the body has been read, so the operation's handler runs
 * directly inside it and nothing between them has to carry it.
 *
 * No version stated means hq's own pages, the same build as the server, which know every value (core's
 * `clientKnowsSpaceAccess`). Every app on the client protocol states one.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import type { RequestHandler } from 'express'
import {
  accessLevelForClient, projectRoleForClient, taskTypeKindForClient, type ProjectAccessLevel, type ProjectRole, type TaskTypeKind,
} from '@agenthix/core'
import { clientStatedOf } from './clientProtocol'

const stated = new AsyncLocalStorage<string | null>()

export const clientScope: RequestHandler = (_req, res, next) => {
  stated.run(clientStatedOf(res)?.version ?? null, next)
}

/** The version the request being answered stated; null for hq's own pages and for work no request started. */
export function statedClientVersion(): string | null {
  return stated.getStore() ?? null
}

/** Runs `fn` as if a client had stated `version`: for a socket handler, which has its own handshake's version. */
export function withStatedClientVersion<T>(version: string | null, fn: () => T): T {
  return stated.run(version, fn)
}

/** An access level as the client being answered can read it: `SPACE` is `PRIVATE` to one before 1.10. */
export function accessLevelForCaller(level: ProjectAccessLevel): ProjectAccessLevel {
  return accessLevelForClient(level, statedClientVersion())
}

/** A project role as the client being answered can read it: a Planner is a Viewer to one before 1.12. */
export function projectRoleForCaller<R extends ProjectRole | null>(role: R): R | 'VIEWER' {
  return role === null ? role : projectRoleForClient(role, statedClientVersion()) as R | 'VIEWER'
}

/** A task type's kind as the client being answered can read it: an Initiative is the project's own to one before 1.12. */
export function taskTypeKindForCaller(kind: TaskTypeKind): TaskTypeKind {
  return taskTypeKindForClient(kind, statedClientVersion())
}
