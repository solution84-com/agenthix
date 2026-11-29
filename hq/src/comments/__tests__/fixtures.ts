/** Small worlds for the comments' rules: who reads which place and which conversation's part. */
import type { CommentAccessDeps } from '../access'
import type { PartReaderDeps } from '../readers'

export type World = {
  /** person → places they can access (`project:<id>`, `person:<id>`) */
  places: Record<string, string[]>
  /** person → places they only read (Viewers) */
  viewers?: Record<string, string[]>
  /** `conversation|channel` → readers, with whether each may post; `conversation|@place` for a place's channel not opened yet */
  parts: Record<string, Record<string, boolean>>
  /** record ids the person does not see (an unsent attachment) */
  hiddenRecords?: string[]
}

const placeOf = (loc: { ownerType: string; ownerId: string }) => `${loc.ownerType === 'user' ? 'person' : 'project'}:${loc.ownerId}`

export function accessOf(w: World): CommentAccessDeps {
  return {
    async location(loc, user, use) {
      const p = placeOf(loc)
      if ((w.places[user] ?? []).includes(p)) return true
      return use === 'read' && (w.viewers?.[user] ?? []).includes(p)
    },
    async part(c, ch, user) {
      const may = w.parts[`${c}|${ch ?? ''}`]?.[user]
      return may === undefined ? null : { mayPost: may }
    },
    async place(p, user) {
      return (w.places[user] ?? []).includes(p) || (w.viewers?.[user] ?? []).includes(p)
    },
    async recordSeen(t) {
      const id = 'artefact' in t ? t.artefact : 'attachment' in t ? t.attachment : ''
      return !(w.hiddenRecords ?? []).includes(id)
    },
  }
}

export function readersOf(w: World): PartReaderDeps {
  return {
    async readers(c, ch) { return Object.keys(w.parts[`${c}|${ch ?? ''}`] ?? {}) },
    async placeReaders(c, place) { return Object.keys(w.parts[`${c}|@${place}`] ?? {}) },
  }
}

export const ART = '20261124T091502114Z-a1b2c3d4'
export const ATT = '20261124T101200456Z-3f2e1d0c'
export const placeFile = (project: string, path = 'plans/pricing.md') => ({ loc: { ownerType: 'project' as const, ownerId: project, workspaceId: null, taskId: null }, path })
