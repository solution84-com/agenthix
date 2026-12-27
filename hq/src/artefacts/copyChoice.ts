/**
 * Where Copy to… may copy an artefact (artefacts spec section 8, R3), from what its record says (`copyTo`): into its
 * one source place, or, with none, any place the person may write (the conversation's own places first, then their own
 * space). With several source places, or one the person cannot write, nowhere, said with the reason before the press.
 * The server decides again and refuses anything else.
 */
import type { CopyPlace } from '../conversations/components/attachmentToolsContext'
import type { ArtefactView } from './rows'

export type CopyChoice = { places: CopyPlace[] } | { refused: string }

export type CopyFacts = {
  me: string | null
  /** A project's name, by id, and whether the person may add files there. */
  project: (id: string) => { name: string; mayWork: boolean; closed?: boolean } | null
  /** The projects of the conversation the person may work in, home first, as `getCopyPlaces` offers them. */
  conversationPlaces: readonly { kind: string; projectId?: string; name: string }[]
}

const placeIdOf = (value: string) => {
  const at = value.indexOf(':')
  return at < 0 ? null : { kind: value.slice(0, at), id: value.slice(at + 1) }
}

function placeName(value: string, facts: CopyFacts): string {
  const place = placeIdOf(value)
  if (place?.kind === 'project') return facts.project(place.id)?.name ?? 'another project'
  if (place?.kind === 'person') return place.id === facts.me ? 'Your space' : "someone's own space"
  return 'another place'
}

export function copyChoiceOf(copyTo: ArtefactView['copyTo'], facts: CopyFacts): CopyChoice {
  if ('none' in copyTo) {
    const names = copyTo.none.map(p => placeName(p, facts))
    return { refused: `This came from ${names.join(' and ')}; it can't be copied until it is shared.` }
  }
  if ('only' in copyTo) {
    const place = placeIdOf(copyTo.only)
    const name = placeName(copyTo.only, facts)
    if (place?.kind === 'project') {
      const project = facts.project(place.id)
      if (project?.closed) return { refused: `This came from ${name}, which is closed: nothing can be added there until one of its admins reopens it.` }
      if (project?.mayWork) return { places: [{ ownerType: 'project', ownerId: place.id, name: project.name }] }
      return { refused: `This came from ${name}, and you can't add files there. Ask one of its admins, or share it first.` }
    }
    if (place?.kind === 'person' && place.id === facts.me) return { places: [{ ownerType: 'user', ownerId: place.id, name: 'Your space' }] }
    return { refused: `This came from ${name}; copy it there, or share it first.` }
  }
  const places: CopyPlace[] = []
  for (const p of facts.conversationPlaces) {
    if (p.kind !== 'project' || !p.projectId || places.some(o => o.ownerId === p.projectId)) continue
    const project = facts.project(p.projectId)
    if (project ? project.mayWork && !project.closed : true) places.push({ ownerType: 'project', ownerId: p.projectId, name: p.name })
  }
  if (facts.me) places.push({ ownerType: 'user', ownerId: facts.me, name: 'Your space' })
  return places.length > 0 ? { places } : { refused: 'There is no place you can add files to.' }
}

/** The menu's words: "Copy to Storefront…" with one place, "Copy to…" with several or none. */
export function copyItemLabel(choice: CopyChoice): string {
  return 'places' in choice && choice.places.length === 1 ? `Copy to ${choice.places[0]!.name}…` : 'Copy to…'
}
