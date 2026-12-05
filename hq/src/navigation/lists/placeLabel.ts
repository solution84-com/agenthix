import { PERSON_SPACE_NAME } from '../../spaces/defaultSpaces'

/** What a list panel calls a project: Your space's own project is Your space, whatever its stored name. */
export function projectLabel(p: { name: string; personalSpace: boolean }): string {
  return p.personalSpace ? PERSON_SPACE_NAME : p.name
}
