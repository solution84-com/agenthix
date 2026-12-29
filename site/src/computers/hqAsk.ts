/** Asks hq for one of this Site's Computers, as the model relay asks it (modelRelay/usageReportClient.ts). */
import { prisma } from '#db'
import { HQ_COMPUTER_PATH, type ComputerAllowed, type ComputerAsk, type ComputerEntered } from '@agenthix/core'
import { readConnectionToken } from '../server/hq/connectionToken'

const TIMEOUT_MS = 15_000

/** `status`: what the Computer is answered with. */
export class NotAllowed extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export async function askHq<A extends ComputerAsk>(ask: A): Promise<A extends { ask: 'enter' } ? ComputerEntered : ComputerAllowed> {
  const [config, connection] = await Promise.all([prisma.siteConfig.findFirst(), prisma.hqConnection.findFirst()])
  const hqUrl = connection?.hqUrl ?? process.env.HQ_URL
  const token = readConnectionToken(connection?.connectionToken)
  if (!config?.siteId || !token || !hqUrl) throw new NotAllowed('This Site is not connected to HQ.', 503)
  const res = await fetch(new URL(HQ_COMPUTER_PATH, hqUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Site-Id': config.siteId },
    body: JSON.stringify(ask),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null)
  if (!res) throw new NotAllowed('HQ did not answer. Try again.', 503)
  const body = await res.json().catch(() => null) as { error?: unknown } | null
  if (res.ok && body) return body as Awaited<ReturnType<typeof askHq<A>>>
  if (res.status === 403 && typeof body?.error === 'string') throw new NotAllowed(body.error, 403)
  throw new NotAllowed('HQ could not decide. Try again.', 503)
}
