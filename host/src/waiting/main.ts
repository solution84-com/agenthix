/** The waiting page's server: the host service's image, started by its fifth entry point while HQ is closed (container.ts). */
import { SERVICE_PORTS } from '@agenthix/core'
import { parseWaiting, waitingServer } from './page'

const waiting = parseWaiting(process.argv[2])
if (!waiting) {
  console.error('It was not told what HQ is closed for.')
  process.exit(1)
}
const server = waitingServer(waiting)
server.listen(SERVICE_PORTS.hq.web)
process.on('SIGTERM', () => { server.close(() => process.exit(0)) })
