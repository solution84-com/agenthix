/** Looks at the Computers now rather than at the next pass. Free of imports, and does nothing until they are watched. */
let wake: (() => void) | null = null

export function setComputersWake(fn: (() => void) | null): void {
  wake = fn
}

export function nudgeComputers(): void {
  wake?.()
}
