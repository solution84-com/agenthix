import type { TaskTypeKind } from '@agenthix/core'

/** A built-in type with a colour of its own, or any other. */
export type TaskTypePillKind = TaskTypeKind | 'INITIATIVE'

const PILL_COLOUR: Partial<Record<string, string>> = {
  EPIC: 'bg-type-epic-subtle text-type-epic',
  INITIATIVE: 'bg-type-initiative-subtle text-type-initiative',
}

/**
 * A task's type as a word, first on a row's or a card's quiet line: no icon to learn. Epic is purple and Initiative
 * blue, by the built-in `kind` and never by the name, which anyone may type; every other type is a neutral chip. On a
 * ticked row, marked `data-ticked`, whose fill is a chip's own, that chip takes the card's.
 */
export function TaskTypePill({ name, kind }: { name: string; kind?: TaskTypePillKind | (string & {}) }) {
  const colour = (kind && PILL_COLOUR[kind]) ?? 'bg-chip text-text-secondary in-data-ticked:bg-card'
  return <span data-testid="type-pill" title={name} className={`max-w-[9rem] shrink-0 truncate rounded-full px-2 text-micro font-medium leading-[18px] ${colour}`}>{name}</span>
}
