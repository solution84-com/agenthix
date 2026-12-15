import { worksInProject, type ProjectRole } from '@agenthix/core'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from 'wasp/client/auth'
import {
  deleteArtefact, getCopyPlaces, getProjects, openArtefact, restoreArtefact, useQuery,
} from 'wasp/client/operations'
import { useAttention } from '@agenthix/ui/primitives'
import { actionErrorText } from '../../conversations/hooks/threadState'
import type { CopyPlace } from '../../conversations/components/attachmentToolsContext'
import type { ArtefactView } from '../rows'
import type { ArtefactOpenAnswer } from '../tickets'
import { copyChoiceOf, type CopyChoice } from '../copyChoice'
import { CopyArtefactDialog } from '../components/CopyArtefactDialog'
import { ShareArtefactDialog } from '../components/ShareArtefactDialog'
import { mayShare } from '../shareWords'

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

type Project = { id: string; name: string; isMember: boolean; myRole: ProjectRole | null }

/**
 * What a person can do with an artefact from its menus (artefacts spec sections 7 to 9): Copy to…, Share…, Download,
 * Delete and Restore. Each is a press, so a failure is the attention dialog with Try again (handler 1); a success the screen
 * shows (the list and the view read again on the artefact's event) says nothing (16).
 */
export function useArtefactActions(conversationId: string | null) {
  const { data: me } = useAuth()
  const { data: projectsRead } = useQuery(getProjects)
  const { data: placesRead } = useQuery(getCopyPlaces, { conversationId: conversationId ?? '' }, { enabled: !!conversationId })
  const attention = useAttention()
  const [copying, setCopying] = useState<{ view: ArtefactView; places: CopyPlace[] } | null>(null)
  const [sharing, setSharing] = useState<ArtefactView | null>(null)
  const share = useCallback((view: ArtefactView) => { if (mayShare(view)) setSharing(view) }, [])

  const copyChoice = useCallback((view: ArtefactView): CopyChoice => {
    const projects = (Array.isArray(projectsRead) ? projectsRead : []) as Project[]
    return copyChoiceOf(view.copyTo, {
      me: me?.id ?? null,
      project: (id) => {
        const p = projects.find(x => x.id === id)
        return p ? { name: p.name, mayWork: worksInProject(p) } : null
      },
      // Only the projects the server offers this person (conversations/copyPlaces.ts); their own space is added below.
      conversationPlaces: (placesRead?.places ?? []).flatMap(p => p.ownerType === 'project' ? [{ kind: 'project', projectId: p.ownerId, name: p.name }] : []),
    })
  }, [projectsRead, placesRead, me?.id])

  const copy = useCallback((view: ArtefactView) => {
    const choice = copyChoice(view)
    if ('refused' in choice) attention.show({ title: `“${view.title}” can't be copied`, text: choice.refused })
    else setCopying({ view, places: choice.places })
  }, [copyChoice, attention])

  const download = useCallback((view: ArtefactView, path: string = view.entry) => {
    const run = () => {
      openArtefact({ artefactId: view.id, path, purpose: 'download' })
        .then((answer) => {
          const a = answer as ArtefactOpenAnswer
          if (a.state === 'ready' || a.state === 'no-files-address') saveFrom(a.link)
          else attention.show({ title: `${path.split('/').pop()} was not downloaded`, text: notReadyWords(a.state), retry: a.state === 'no-relay' ? run : undefined })
        })
        .catch((err: unknown) => attention.show({ title: `${path.split('/').pop()} was not downloaded`, text: actionErrorText(err, "HQ didn't answer."), retry: run }))
    }
    run()
  }, [attention])

  const press = useCallback((title: string, action: () => Promise<unknown>, done?: () => void) => {
    const run = () => {
      action().then(() => done?.()).catch((err: unknown) => attention.show({ title, text: actionErrorText(err, "HQ didn't answer, so nothing was changed."), retry: run }))
    }
    run()
  }, [attention])

  const remove = useCallback((view: ArtefactView, done?: () => void) => {
    press(`“${view.title}” was not deleted`, () => deleteArtefact({ artefactId: view.id }), done)
  }, [press])

  const restore = useCallback((view: ArtefactView, done?: () => void) => {
    press(`“${view.title}” was not restored`, () => restoreArtefact({ artefactId: view.id }), done)
  }, [press])

  const dialogs: ReactNode = (
    <>
      {copying && <CopyArtefactDialog artefact={copying.view} places={copying.places} onClose={() => setCopying(null)} />}
      {sharing && <ShareArtefactDialog conversationId={sharing.conversationId} artefactId={sharing.id} onClose={() => setSharing(null)} />}
      {attention.dialog}
    </>
  )
  return useMemo(() => ({ copyChoice, copy, share, download, remove, restore, dialogs }), [copyChoice, copy, share, download, remove, restore, dialogs])
}

export type ArtefactActions = ReturnType<typeof useArtefactActions>
