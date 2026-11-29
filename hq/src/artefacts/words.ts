import type { ArtefactPlaceResult } from '@agenthix/core'

/** A site's refusal to place an artefact's files, in words for the agent or the person (never a path on the site's disk). */
export function placeRefusalWords(r: Extract<ArtefactPlaceResult, { ok: false }>): string {
  switch (r.code) {
    case 'run_not_here': return "This run's working folder is not on its site any more."
    case 'bad_destination': return 'That folder is not one inside this place.'
    case 'outside': return 'That folder leads outside the place, through a link.'
    case 'not_a_folder': return 'Something that is not a folder stands on the way to it.'
    case 'too_many_names': return 'Too many files there already share these names.'
    case 'copy_in': return `${r.refusal?.entry ? `${r.refusal.entry}: ` : ''}${r.detail}.`
    default: return "The site couldn't write the files."
  }
}
