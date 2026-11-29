import type { PlaceToolGroup } from '../../places/placeTypes'
import { FilesTool } from './FilesTool'
import { KnowledgeTool } from './KnowledgeTool'
import { WorkspacesTool } from './WorkspacesTool'
import { ArtefactsTool } from '../../artefacts/components/ArtefactsTool'
import { filesToolCounts, type FilesToolCounts } from './filesToolCounts'
import { useFolder, useKnowledge, useWorkspaces, type Owner } from './filesToolData'

/** What the three tools show beside their names in the tools list; undefined while the place is not known yet. */
export function useFilesToolCounts(owner: Owner | undefined): FilesToolCounts {
  const files = useFolder(owner ?? { ownerType: 'user', ownerId: '' }, '', !!owner)
  // No owner yet (the place is still loading, or a personal project has no storage): ask nothing.
  const knowledge = useKnowledge(owner ?? { ownerType: 'user', ownerId: '' }, !!owner)
  const workspaces = useWorkspaces(owner ?? { ownerType: 'user', ownerId: '' })
  if (!owner) return {}
  return filesToolCounts({ files: files.data, pages: knowledge.data, workspaces: workspaces.workspaces })
}

/**
 * The Files heading of a place's tools list (every screen reviewed spec §3): Files, Knowledge and Workspaces, each a
 * tool of its own. A shared project also has Artefacts: the artefacts of the
 * conversations homed there, read from their records (an artefact is a conversation's, never a file of the place).
 * A project and the person's own space differ only in whose storage it is.
 */
export function filesToolGroup({ owner, siteLabel, counts, personal, artefactsOf }: {
  owner: Owner
  siteLabel: string | null
  counts: FilesToolCounts
  personal?: boolean
  /** The project whose conversations' artefacts the Artefacts tool lists. */
  artefactsOf?: string
}): PlaceToolGroup {
  return {
    label: 'Files',
    tools: [
      { id: 'files', label: 'Files', count: counts.files, render: () => <FilesTool owner={owner} /> },
      ...(artefactsOf ? [{ id: 'artefacts', label: 'Artefacts', render: () => <ArtefactsTool projectId={artefactsOf} /> }] : []),
      { id: 'knowledge', label: 'Knowledge', count: counts.knowledge, render: () => <KnowledgeTool owner={owner} personal={personal} /> },
      { id: 'workspaces', label: 'Workspaces', count: counts.workspaces, render: () => <WorkspacesTool owner={owner} siteLabel={siteLabel} /> },
    ],
  }
}
