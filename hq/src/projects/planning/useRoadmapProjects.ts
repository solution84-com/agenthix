import { getProjects, useQuery } from 'wasp/client/operations'
import { inRoadmapOrder, type ListedProject } from './roadmapProjects'

/** Every project whose tasks the person sees, in the roadmap's order; undefined until read. */
export function useRoadmapProjects() {
  const query = useQuery(getProjects)
  const projects = Array.isArray(query.data) ? inRoadmapOrder(query.data as ListedProject[]) : undefined
  return { query, projects }
}
