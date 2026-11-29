import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { adminUserId } from './conversationRecords'

/**
 * A file in the e2e administrator's own space, written as an agent leaves one: straight into the site's storage, at
 * the path the site keeps a person's files ({SITE_ROOT}/users/<id>/container/files, as `seed-e2e-files.mjs` writes),
 * since hq has no operation that writes a place's file. SITE_ROOT comes from the environment (the regression's stack
 * sets it), else site/.env.server, else the site's default. Each spec writes files of its own run's name, so comments
 * left on them by an earlier run are never counted.
 */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

function siteRoot(): string {
  let raw = process.env.SITE_ROOT
  const file = path.join(repoRoot, 'site/.env.server')
  if (!raw && existsSync(file)) {
    const line = readFileSync(file, 'utf8').split('\n').find(l => l.trim().startsWith('SITE_ROOT='))
    raw = line?.slice(line.indexOf('=') + 1).trim().replace(/^"|"$/g, '')
  }
  raw ||= path.join(repoRoot, 'site', 'site')
  return raw.startsWith('~/') ? path.join(homedir(), raw.slice(2)) : raw
}

export const COMMENTS_FOLDER = 'e2e-comments'

export type PlaceFile = { userId: string; path: string }

/** Writes (or writes again) `name` in the administrator's files under `e2e-comments/`, and names it for the viewer. */
export async function writePlaceFile(name: string, content: string): Promise<PlaceFile> {
  const userId = await adminUserId()
  const rel = `${COMMENTS_FOLDER}/${name}`
  const full = path.join(siteRoot(), 'users', userId, 'container', 'files', rel)
  mkdirSync(path.dirname(full), { recursive: true })
  writeFileSync(full, content)
  return { userId, path: rel }
}

/**
 * The address of a place's file in the full-screen view (`viewerAddress.ts`, `?open=`), opened from a conversation so
 * Chat is pinned to it.
 */
export function placeFileAddress(file: PlaceFile, conversationId: string, page = '/chat'): string {
  const target = {
    kind: 'file', ref: { space: 'place', loc: { ownerType: 'user', ownerId: file.userId }, path: file.path },
    placePath: '/space', from: { kind: 'conversation', conversationId },
  }
  return `${page}?open=${Buffer.from(JSON.stringify(target), 'utf8').toString('base64url')}`
}
