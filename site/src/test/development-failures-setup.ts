// The run's failures in development (adr-0236): cleared at the start, summarised at the end. Wrapped, because vitest
// passes its own argument to a global setup and the function takes a folder.
import { developmentFailuresGlobalSetup } from '@agenthix/core/testing'

export default () => developmentFailuresGlobalSetup()
