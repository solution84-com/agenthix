import { FROM_PARAM, PROJECT_PARAM, TAB_PARAM } from '../paths'

/** Where a task and a milestone are opened: by their key, one page each. */
export const taskHref = (key: string) => `/tasks/${encodeURIComponent(key)}`
export const milestoneHref = (key: string) => `/milestones/${encodeURIComponent(key)}`
/** A milestone where it is named: at its key, or, out of the person's sight, at an address that says nothing of its project (roadmap.md RD10a). */
export const milestonePageHref = ({ key, address }: { key?: string; address?: string }): string | undefined => {
  const at = key ?? address
  return at && milestoneHref(at)
}

/** In a milestone's place in its address: the tasks with none. No key is in small letters. */
export const NO_MILESTONE_AT = 'none'
/** Where the ungrouped tasks with no milestone are listed: one project's, or every project's the person sees, or those chosen (`from`). */
export function noMilestoneHref({ projectKey, from = [] }: { projectKey?: string; from?: readonly string[] }): string {
  const params = new URLSearchParams(projectKey ? { [PROJECT_PARAM]: projectKey } : from.map(f => [FROM_PARAM, f]))
  return `/milestones/${NO_MILESTONE_AT}${params.size > 0 ? `?${params.toString()}` : ''}`
}

/** In a milestone's place in its address, as `none` is: everything operational. */
export const OPERATIONAL_AT = 'operational'
/** Where everything operational is listed: one project's, or every project's the person sees, or those chosen (`from`). */
export function operationalHref({ projectKey, from = [], tab = 'open' }: { projectKey?: string; from?: readonly string[]; tab?: 'open' | 'done' }): string {
  const params = new URLSearchParams(projectKey ? { [PROJECT_PARAM]: projectKey } : from.map(f => [FROM_PARAM, f]))
  if (tab === 'done') params.set(TAB_PARAM, tab)
  return `/milestones/${OPERATIONAL_AT}${params.size > 0 ? `?${params.toString()}` : ''}`
}

/** Where on a milestone's page its ungrouped tasks are: the page opens at them (RD10c). */
export const UNGROUPED_AT = '#ungrouped'
export const ungroupedHref = (m: { key?: string; address?: string }): string => `${milestonePageHref(m) ?? ''}${UNGROUPED_AT}`
