/** Where a task and a milestone are opened: by their key, one page each. */
export const taskHref = (key: string) => `/tasks/${encodeURIComponent(key)}`
export const milestoneHref = (key: string) => `/milestones/${encodeURIComponent(key)}`
