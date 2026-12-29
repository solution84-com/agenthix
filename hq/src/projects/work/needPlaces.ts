/**
 * Where each thing that needs someone is shown (Home and Questions spec, N6): what stops a task or a run is a question or an issue,
 * on Home and a project's Overview; what stops no work stays in the bell. One table for the notices and one for the
 * reasons a task is held or failed, so that a new kind is placed here or its test fails. Pure: the browser reads it too.
 */
import * as reasons from '../../agents/taskExecutionReasons'
import {
  AGENT_JOIN_REQUEST_TYPE, COMPUTER_NOTIFICATION_TYPES, CONVERSATION_NOTIFICATION_TYPES, FLEET_MACHINE_NOTIFICATION_TYPES, ORG_NOTIFICATION_TYPES, PROVIDER_NOTIFICATION_TYPES,
  QUESTION_NOTIFICATION, ROUTINE_FAILING_TYPE, RUN_SHORT_NOTIFICATION, SECRET_ROTATION_NOTIFICATION, SITE_NEARLY_OUT_NOTIFICATION, SITE_NOTIFICATION_TYPES,
} from '../../notifications/notificationKinds'

/** `record`: shown from the question or the task itself, so its notice isn't shown beside it. */
export type NoticePlace = 'question' | 'issue' | 'bell' | 'record'

export const NOTICE_PLACES: Readonly<Record<string, NoticePlace>> = {
  tool_approval: 'question',
  [CONVERSATION_NOTIFICATION_TYPES.approval]: 'question',
  [AGENT_JOIN_REQUEST_TYPE]: 'question',
  [QUESTION_NOTIFICATION]: 'record',
  task_waiting: 'record',
  credential_health: 'issue',
  [PROVIDER_NOTIFICATION_TYPES.notWorking]: 'issue',
  [ROUTINE_FAILING_TYPE]: 'issue',
  [SITE_NOTIFICATION_TYPES.offlineWithWork]: 'issue',
  [SITE_NOTIFICATION_TYPES.hqSiteDown]: 'issue',
  [SITE_NOTIFICATION_TYPES.health]: 'issue',
  [SITE_NOTIFICATION_TYPES.machineAway]: 'issue',
  [RUN_SHORT_NOTIFICATION]: 'issue',
  [COMPUTER_NOTIFICATION_TYPES.notSaved]: 'issue',
  // An agent waits in a conversation until its person tells it to carry on.
  [COMPUTER_NOTIFICATION_TYPES.ready]: 'issue',
  [COMPUTER_NOTIFICATION_TYPES.wontCome]: 'issue',
  [COMPUTER_NOTIFICATION_TYPES.releasedSoon]: 'bell',
  [SITE_NOTIFICATION_TYPES.upgrade]: 'bell',
  [SITE_NOTIFICATION_TYPES.diskFilling]: 'bell',
  [SITE_NEARLY_OUT_NOTIFICATION]: 'bell',
  [FLEET_MACHINE_NOTIFICATION_TYPES.left]: 'bell',
  [FLEET_MACHINE_NOTIFICATION_TYPES.notHeardFrom]: 'bell',
  [ORG_NOTIFICATION_TYPES.bypassed]: 'bell',
  [ORG_NOTIFICATION_TYPES.invitations]: 'bell',
  [ORG_NOTIFICATION_TYPES.teamProposed]: 'bell',
  [SECRET_ROTATION_NOTIFICATION]: 'bell',
}

/** One nobody placed is not lost: it stays in the bell. */
export const placeOfNotice = (type: string): NoticePlace => NOTICE_PLACES[type] ?? 'bell'

/**
 * What a stored reason means for who is asked. `wait`: it carries on by itself, so nobody is asked: another agent's
 * answer, a person's (its question asks), a free agent, slot or site (a site down has its own notice).
 */
export type ReasonPlace = 'question' | 'issue' | 'wait'

export const REASON_PLACES: Readonly<Record<string, ReasonPlace>> = {
  [reasons.MANIFEST_BLOCKED_REASON]: 'question',
  [reasons.WAITING_FOR_ANSWER_REASON]: 'wait',
  [reasons.WAITING_FOR_PERSON_REASON]: 'wait',
  [reasons.HELD_FOR_RECONNECT_REASON]: 'wait',
  [reasons.HELD_FOR_MOVE_REASON]: 'wait',
  [reasons.WAITING_FOR_AGENT_REASON]: 'wait',
  [reasons.WAITING_FOR_SLOT_REASON]: 'wait',
  [reasons.WAITING_FOR_DISK_REASON]: 'wait',
  [reasons.WAITING_FOR_BRANCH_REASON]: 'wait',
  [reasons.WAITING_FOR_END_REASON]: 'wait',
  [reasons.DISPATCH_DECLINED_REASON]: 'wait',
  [reasons.SITE_REVOKED_REASON]: 'issue',
  [reasons.UNPLACEABLE_REASON]: 'issue',
  [reasons.AUTOMATION_OFF_REASON]: 'issue',
  [reasons.NO_AGENT_REASON]: 'issue',
  [reasons.SETTER_LEFT_REASON]: 'issue',
  [reasons.CONNECTED_AGENT_HAS_IT_REASON]: 'issue',
  [reasons.LOST_ACCESS_REASON]: 'issue',
  [reasons.REWORDED_REASON]: 'issue',
  [reasons.NEW_OWNER_REASON]: 'issue',
  [reasons.RUN_PERSON_LOST_ACCESS_REASON]: 'issue',
}

/** A task that was to start and didn't, and that nothing will start by itself: it isn't held or failed, only left. */
export const COULD_NOT_START: readonly string[] = [
  reasons.NO_AGENT_REASON, reasons.AUTOMATION_OFF_REASON, reasons.SETTER_LEFT_REASON, reasons.CONNECTED_AGENT_HAS_IT_REASON, reasons.UNPLACEABLE_REASON,
]
