/**
 * Agenthix Cloud behind its flag, `cloud` (adr-0189; in development, off in a release), by core's one rule with this
 * container's own `NODE_ENV`. The host service receives no organisation switches; its only switch is a developer's
 * `DEV_FEATURES`, read from its own environment in a development build alone (adr-0236): `-e NODE_ENV=development
 * -e DEV_FEATURES=cloud` on the `docker run` of a host image built on the machine. So it is off in production — the
 * image — and in a test run unless a test switches it on (`withFeature`). Off, the machine behaves as one an
 * organisation runs itself: Cloud's start-up settings are ignored, Cloud's link and operations refuse, and the command
 * line offers no `cloud` commands.
 */
import { devFeatureSwitches, isFeatureOn } from '@agenthix/core'

export function cloudFeatureOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return isFeatureOn('cloud', { env, switches: devFeatureSwitches(env) })
}

export const CLOUD_NOT_AVAILABLE = 'Agenthix Cloud is not available in this build of the host service. Nothing was changed.'
