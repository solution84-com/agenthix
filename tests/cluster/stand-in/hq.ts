/** hq's place: what the Site tells it is kept for the test to read. */
export const told: { event: string; data: Record<string, unknown> }[] = []
export const hqConnectionManager = { sendEvent: (event: string, data: Record<string, unknown>) => { told.push({ event, data }) }, onOpen: () => {} }
