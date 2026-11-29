/**
 * Running a call a person approved (conversation layer spec, Approval): the lead's own call, as it was asked, as
 * the person who answered — their authority in the conversation's place, minted now, with that one tool let
 * through — never as the person who was asked, and never with the reason the card showed.
 */
import { prisma } from 'wasp/server'
import { HttpError } from 'wasp/server'
import { callOperation } from '../../../server/controlplane/operations'
import { ControlPlaneError } from '../../../server/controlplane/types'
import { allowOnce } from '../../../server/controlplane/turnCaller'
import type { OperationEnd, ToolCallOutcome } from '../../contract'
import { openText } from '../../sealing'
import { mintTurnCapability } from '../../tools/mintTurnCapability'
import { capResult } from '../../tools/turnTools'
import { toolNamed } from './registryLater'
import { leadAgentId } from '../../taskThread/lead'
import { readingPlaces, withPlacesRead, withinPlaces } from '../../placesRead'
import { reachOfCall } from '../../tools/partReach'
import { addPlacesRead } from '../../store/operations'
import { notInPart } from '../../coordinator/partTools'
import { partFilterOf } from '../../members/parts'

export interface ApprovedCall {
  operationId: string
  conversationId: string
  turnId: string | null
  toolName: string
  args: Record<string, unknown>
}

/** A result as the completion card and the lead read it: capped, as text. */
export function summaryOf(result: unknown): string {
  const capped = capResult(result)
  return typeof capped === 'string' ? capped : JSON.stringify(capped)
}

/** A refusal's own words; anything else is not for a person to read. */
function refusalOf(err: unknown): string | null {
  if (err instanceof ControlPlaneError) return err.message
  if (err instanceof HttpError && err.statusCode < 500) return err.message
  return null
}

async function startedLine(operationId: string): Promise<string> {
  const row = await prisma.operation.findUnique({ where: { id: operationId }, select: { title: true } })
  const title = row ? openText(row.title) : 'the work'
  return `Started ${title}; its result comes back here when it ends.`
}

/** How a conversation tool's answer ends the call that asked for it. Work it started reports on its own. */
async function endOf(outcome: ToolCallOutcome): Promise<OperationEnd> {
  switch (outcome.status) {
    case 'done': return { state: 'COMPLETED', result: { summary: summaryOf(outcome.result) } }
    case 'accepted':
    case 'waitingApproval': return { state: 'COMPLETED', result: { summary: await startedLine(outcome.operationId) }, noReport: true }
    case 'refused': return { state: 'FAILED', error: outcome.reason }
  }
}

export async function runApprovedCall(call: ApprovedCall, answererId: string): Promise<OperationEnd> {
  const conversation = await prisma.conversation.findUnique({
    where: { id: call.conversationId },
    select: { id: true, home: true, projectId: true, taskId: true, openedById: true, agentId: true },
  })
  const agentId = conversation ? await leadAgentId(conversation) : null
  if (!conversation || !agentId) return { state: 'FAILED', error: "This conversation's agent no longer exists" }
  try {
    const minted = await mintTurnCapability({
      conversation, turnId: call.turnId ?? `approval:${call.operationId}`, agentId, actingUserId: answererId,
    })
    // The call runs for the part its operation was routed to: a tool that part is not offered (one nobody placed,
    // or one person's alone where others read) is not run by an approval either (coordinator/partTools.ts).
    const routed = await prisma.operation.findUnique({ where: { id: call.operationId }, select: { channelId: true } })
    const channelId = routed?.channelId ?? null
    const part = await partFilterOf(call.conversationId, channelId)
    const refused = notInPart(call.toolName, part)
    if (refused) return { state: 'FAILED', error: refused }
    // And held where it runs to what every reader of that part can access, as a call in the turn is (tools/partReach.ts).
    const reach = await reachOfCall(call.toolName, part)
    const capability = { ...allowOnce(minted, call.toolName), ...(channelId ? { channelId } : {}) }
    const own = await toolNamed(call.toolName)
    if (own) {
      const outcome = withPlacesRead(await readingPlaces(() => withinPlaces(reach, () => own.run(capability, call.args, { signal: new AbortController().signal }))))
      if (outcome.status === 'done' && outcome.sourcePlaces) await addPlacesRead(prisma, call.operationId, outcome.sourcePlaces)
      return await endOf(outcome)
    }
    // Its card is written from the operation once this ends: the places the call read are added to it first.
    const { result, read } = await readingPlaces(() => withinPlaces(reach, () => callOperation(call.toolName, { kind: 'turn', turn: capability }, call.args)))
    await addPlacesRead(prisma, call.operationId, read)
    return { state: 'COMPLETED', result: { summary: summaryOf(result) } }
  } catch (err) {
    const refusal = refusalOf(err)
    if (refusal) return { state: 'FAILED', error: refusal }
    throw err
  }
}
