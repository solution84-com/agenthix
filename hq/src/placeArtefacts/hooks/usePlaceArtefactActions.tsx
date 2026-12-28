import { useMemo, useState } from 'react'
import { deletePlaceArtefact, openPlaceArtefact, restorePlaceArtefact } from 'wasp/client/operations'
import { ConfirmDialog, useAttention } from '@agenthix/ui/primitives'
import type { ArtefactOpenAnswer } from '../../artefacts/tickets'
import type { OpenAsk } from '../../artefacts/hooks/useArtefactOpen'
import { notReadyWords, saveFrom } from '../../artefacts/opening'
import { pressFailureWords, tryAgain } from '../../shared/failureWords'
import type { PlaceArtefactView } from '../rows'

export const askPlace: OpenAsk = args => openPlaceArtefact(args) as Promise<ArtefactOpenAnswer>

type Named = Pick<PlaceArtefactView, 'id' | 'title' | 'entry'>

/**
 * What a person can do with a place's own artefact: download one file, delete it (kept 30 days) and restore it. Each is
 * a press, so a failure is the attention dialog; a success is what the list or the page then shows.
 */
export function usePlaceArtefactActions() {
  const attention = useAttention()
  const [deleting, setDeleting] = useState<Named | null>(null)

  return useMemo(() => {
    const press = (title: string, action: () => Promise<unknown>) => {
      const run = () => {
        action().catch((err: unknown) => attention.show({ title, text: pressFailureWords(err), ...tryAgain(err, run) }))
      }
      run()
    }
    const download = (view: Named, path: string = view.entry) => {
      const name = path.split('/').pop() ?? path
      const title = `${name} was not downloaded`
      const run = () => {
        askPlace({ artefactId: view.id, path, purpose: 'download' })
          .then(a => {
            if (a.state === 'ready' || a.state === 'no-files-address') saveFrom(a.link)
            else attention.show({ title, text: notReadyWords(a.state), retry: a.state === 'no-relay' ? run : undefined })
          })
          .catch((err: unknown) => attention.show({ title, text: pressFailureWords(err), ...tryAgain(err, run) }))
      }
      run()
    }
    const restore = (view: Named) => press(`“${view.title}” was not restored`, () => restorePlaceArtefact({ artefactId: view.id }))
    const confirmed = (view: Named) => {
      setDeleting(null)
      press(`“${view.title}” was not deleted`, () => deletePlaceArtefact({ artefactId: view.id }))
    }
    return {
      download, restore, remove: (view: Named) => setDeleting(view),
      dialogs: (
        <>
          <ConfirmDialog
            open={deleting !== null}
            title={`Delete “${deleting?.title ?? ''}”?`}
            description="It stops being shown to everyone who can see it now. It can be restored for 30 days."
            confirmLabel="Delete"
            destructive
            onConfirm={() => { if (deleting) confirmed(deleting) }}
            onCancel={() => setDeleting(null)}
          />
          {attention.dialog}
        </>
      ),
    }
  }, [attention, deleting])
}

export type PlaceArtefactActions = ReturnType<typeof usePlaceArtefactActions>
