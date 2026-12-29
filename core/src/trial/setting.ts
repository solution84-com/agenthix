/**
 * The trial of a new version: the host service writes `UPGRADE_TRIAL=true` into hq's and the site's environment while it
 * checks an upgrade. The new version then moves its database on, sets itself up and shows that the site and hq reach each
 * other, and does nothing else: no clean-up, no work, nothing that reaches a person or another system. An upgrade that
 * fails its check is put back, which can undo a database and never what was sent. Once the check has passed both are
 * started again without it, and everything that waited runs then. Anything but exactly `true` is off.
 */
export const UPGRADE_TRIAL_ENV = 'UPGRADE_TRIAL'

export function isUpgradeTrial(env: Record<string, string | undefined>): boolean {
  return env[UPGRADE_TRIAL_ENV] === 'true'
}

/**
 * Why, and until when, the host service had stopped everything here, written into the site's environment as it starts it
 * again after an upgrade or a restore: a run that was going then ended for that, and is carried on (runPause.ts). One
 * that a later crash ends is told apart by its time.
 */
export const STOPPED_FOR_ENV = 'STOPPED_FOR'

/** `by`: what ended them, in words that follow "Paused for". */
export type StoppedFor = { until: string; by: string }

export const stoppedForText = ({ until, by }: StoppedFor): string => `${until} ${by}`

export function parseStoppedFor(env: Record<string, string | undefined>): StoppedFor | null {
  const [, until, by] = /^(\S+) (.{1,200})$/.exec(env[STOPPED_FOR_ENV] ?? '') ?? []
  return until && by && !Number.isNaN(Date.parse(until)) ? { until, by } : null
}
