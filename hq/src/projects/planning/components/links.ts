/** Where a task and a milestone are opened: by their key, one page each. */
export const taskHref = (key: string) => `/tasks/${encodeURIComponent(key)}`
export const milestoneHref = (key: string) => `/milestones/${encodeURIComponent(key)}`
/** A milestone where it is named: at its key, or, out of the person's sight, at an address that says nothing of its project (roadmap.md RD10a). */
export const milestonePageHref = ({ key, address }: { key?: string; address?: string }): string | undefined => {
  const at = key ?? address
  return at && milestoneHref(at)
}

/** Where on a milestone's page its ungrouped tasks are: the page opens at them (RD10c). */
export const UNGROUPED_AT = '#ungrouped'
export const ungroupedHref = (m: { key?: string; address?: string }): string => `${milestonePageHref(m) ?? ''}${UNGROUPED_AT}`
