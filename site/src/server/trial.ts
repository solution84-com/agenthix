import { hqConnectionManager } from './hq/hqConnection'
import { connectFromPairingSecretIfConfigured } from './registration/pairing'
import { Logger } from './utils/logger'

const logger = new Logger('startup')

/**
 * The rest of the site's start while an upgrade is on trial (core's trial/setting.ts), after its database has moved on
 * and its control socket answers: it reaches hq once, which its status then says, and hangs up, so hq has no line to
 * send work on. Nothing of `setup.ts` after this point may run: it deletes leftovers and brings branches back.
 */
export async function startOnTrial(): Promise<void> {
  logger.info('An upgrade is being checked: this site takes no work and cleans nothing up until that has ended.')
  hqConnectionManager.onlyCheck()
  await connectFromPairingSecretIfConfigured()
  await hqConnectionManager.start()
}
