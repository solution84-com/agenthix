/** Where the roadmap and a milestone are. What is chosen on a roadmap is in its address (roadmap.md RD1). */
export const ROADMAP_HREF = '/roadmap'
/** A project's own Roadmap is a section of it (`?tool=roadmap`). */
export const ROADMAP_SECTION = 'roadmap'

export type RoadmapMode = 'cards' | 'flow'

/** A project is named by its key, as its own address names it; a key nobody sees is answered as one that isn't there. */
export const PROJECT_PARAM = 'project'
export const VIEW_PARAM = 'view'

export const roadmapModeOf = (params: URLSearchParams): RoadmapMode => (params.get(VIEW_PARAM) === 'flow' ? 'flow' : 'cards')

/** Every project's roadmap, or one project's, still in the Roadmap place. */
export function roadmapHref({ projectKey, mode = 'cards' }: { projectKey?: string; mode?: RoadmapMode } = {}): string {
  const params = new URLSearchParams()
  if (projectKey) params.set(PROJECT_PARAM, projectKey)
  if (mode === 'flow') params.set(VIEW_PARAM, mode)
  const query = params.toString()
  return query ? `${ROADMAP_HREF}?${query}` : ROADMAP_HREF
}

/** A milestone has one page, opened by its key as a task's is (RD10; `components/links.ts`). */
export const MILESTONES_PATH = '/milestones'
