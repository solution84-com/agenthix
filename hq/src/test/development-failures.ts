import { developmentFailuresGlobalSetup } from '@agenthix/core/testing'

// A failing test of an in-development feature's own group is recorded, not failed (adr-0236): cleared when the run
// starts, and listed under *Failures in development* when it ends. Wrapped, since vitest passes its own argument.
export default () => developmentFailuresGlobalSetup()
