import { useState, type ReactNode } from 'react'
import { useQuery, getSpaces } from 'wasp/client/operations'
import { FormField, NativeSelect, type Refusal } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { refusedFrom, type SpaceRow } from '../../projects/screen/newProjectSpaces'
import { noTemplateSpaceWords, templateSpaces } from './templateSpaces'

export type TemplateSpace = {
  /** The space to send on apply; undefined while there is none to send. */
  spaceId: string | undefined
  /** Apply cannot work here (no team space, or the one wanted is refused): Apply is a refused control with this reason. */
  refusal: Refusal | null
  /** The spaces are still being read: Apply waits. */
  waiting: boolean
  field: ReactNode
  /** Pressed Apply: the space stays the one sent, so a read after a refusal never moves it to another. */
  pin: () => void
  /** hq refused the space when applying: its words go under the field until another space is chosen. */
  refused: (reason: string) => void
}

/**
 * The space a workforce template's projects go in (spaces screens N14, as New project's): the team spaces the person
 * administers, General first; one is said as text; none is said under the field, with whom to ask. Asked only when the
 * template makes a project (`asks`).
 */
export function useTemplateSpace(asks: boolean): TemplateSpace {
  const spacesQuery = useQuery(getSpaces)
  const read = useBackgroundRead(spacesQuery, { what: 'Your spaces' })
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [hqRefusal, setHqRefusal] = useState<{ spaceId: string; reason: string } | null>(null)

  const loaded = !!spacesQuery.data
  const rows = (spacesQuery.data ?? []) as SpaceRow[]
  const choices = templateSpaces(rows)
  const gone = loaded ? refusedFrom(rows, choices, chosenId ?? undefined) : null
  const space = gone ? undefined : choices.find(c => c.id === chosenId) ?? choices[0]
  const none = loaded && choices.length === 0 ? noTemplateSpaceWords(rows) : null
  const refusedHere = hqRefusal && hqRefusal.spaceId === (chosenId ?? space?.id) ? hqRefusal.reason : gone?.reason ?? null

  const choose = (id: string) => { setChosenId(id); setHqRefusal(null) }
  const reason = none ?? refusedHere
  const refusal: Refusal | null = !asks || !reason ? null
    : { title: none ? 'Nothing was applied' : `No project was made in ${gone?.name ?? space?.name ?? 'that space'}`, reason, detail: `${reason} Nothing was changed.` }

  const field = !asks ? null : (
    <FormField label="Space" htmlFor="template-space" hint={none ?? 'Its projects go here, Private, with you as their admin.'} error={refusedHere ?? undefined}>
      {read.failedWithoutData ? read.nudge : loaded && choices.length === 1 && !gone ? (
        // One space to put them in: said, not offered as a choice.
        <output id="template-space" className="block py-1.5 text-body text-text-primary">{choices[0].name}</output>
      ) : loaded && choices.length === 0 ? null : (
        <NativeSelect id="template-space" value={gone ? '' : space?.id ?? ''} disabled={!loaded} onChange={e => choose(e.target.value)}>
          {!loaded && <option value="">Loading…</option>}
          {gone && <option value="" disabled>{gone.name}</option>}
          {choices.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </NativeSelect>
      )}
    </FormField>
  )

  return {
    spaceId: asks && !reason ? space?.id : undefined,
    refusal,
    waiting: asks && !loaded,
    field,
    pin: () => { if (space) setChosenId(space.id) },
    refused: (words: string) => {
      const id = chosenId ?? space?.id
      if (id) { setChosenId(id); setHqRefusal({ spaceId: id, reason: words.replace(/\s*Nothing was changed\.$/, '') }) }
      void spacesQuery.refetch()
    },
  }
}
