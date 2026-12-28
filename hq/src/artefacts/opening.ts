import type { ArtefactOpenAnswer } from './tickets'

/** Hands a link to the browser to save, as every download is: the browser shows it (handler 16). */
export function saveFrom(url: string) {
  const a = document.createElement('a')
  a.href = url
  a.rel = 'noopener'
  a.download = ''
  document.body.appendChild(a)
  a.click()
  a.remove()
}

/** Why an artefact's answer gave nothing to open or save, in words. */
export function notReadyWords(state: Exclude<ArtefactOpenAnswer['state'], 'ready' | 'no-files-address'>): string {
  switch (state) {
    case 'deleted': return 'This artefact was deleted.'
    case 'removed': return "Its files were removed under the organisation's retention policy."
    case 'draft': return 'The agent has not shown it yet.'
    case 'missing': return "This artefact's files are missing."
    case 'no-relay': return "HQ's relay isn't answering, so its files can't be reached right now."
  }
}
