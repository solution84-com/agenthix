/**
 * A person's own private tasks and what others read stay apart (access.md A15; roadmap.md RD7a, RD10b): neither goes on a
 * milestone or under a task of the other, so hq refuses it (`planning/privateTasks.ts`) and the screens don't offer it. Pure.
 */

/** `own`: it is the person's alone, Your space or a personal project. */
export interface MayBeOwn { own?: boolean }

/** Whether tasks of one may go on a milestone, or under a task, of the other. */
export const sameSide = (a: MayBeOwn, b: MayBeOwn): boolean => !!a.own === !!b.own
