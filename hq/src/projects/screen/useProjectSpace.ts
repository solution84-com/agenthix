import { useQuery, getProjectSpaces } from 'wasp/client/operations'

export type ProjectSpaceRef = { id: string; name: string; key: string; kind: 'TEAM' | 'PERSON' }

/**
 * The space a project the viewer may see is in, from the one read that names projects' spaces (`getProjectSpaces`,
 * spaces spec S16): it takes no project, so it never says where a project the viewer can't see is.
 */
export function useProjectSpace(projectId: string | undefined): { space: ProjectSpaceRef | null | undefined; failed: boolean; retry: () => void } {
  const query = useQuery(getProjectSpaces)
  const rows = query.data as Array<ProjectSpaceRef & { projectIds: string[] }> | undefined
  const found = projectId ? rows?.find(s => s.projectIds.includes(projectId)) : undefined
  return { space: rows ? (found ? { id: found.id, name: found.name, key: found.key, kind: found.kind } : null) : undefined, failed: !rows && !!query.error, retry: () => void query.refetch() }
}
