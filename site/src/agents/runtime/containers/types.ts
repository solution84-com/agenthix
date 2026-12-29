/**
 * What the site asks of whatever runs its containers, so that no other code names it (ADR-0241): Docker today,
 * Kubernetes on a cluster. A container is known by its name, and found by its labels.
 */
import type { ChildProcess } from 'node:child_process'

export type Output = { stdout: string; stderr: string }

export type ListAsk = {
  /** Every label a container must carry, and its value; null: any value. */
  labels: Record<string, string | null>
  /** The labels to give back with each container. */
  show?: string[]
  /** Those that have stopped too. */
  stopped?: boolean
  timeoutMs: number
}
export type Found = { name: string; labels: Record<string, string> }

export type RunAsk = {
  user?: string
  /** The call is abandoned after this, not cancelled. Left out: none. */
  timeoutMs?: number
}

export type OpenAsk = {
  user?: string
  folder?: string
  /** The process's own environment. No value is ever on a command line. */
  env?: Record<string, string>
  signal?: AbortSignal
}

/** What the runtime says of a container from outside it. A limit it does not know is 0. */
export type ContainerFacts = { oomKilled: boolean; memory: number; pids: number }

export interface Containers {
  /** Rejects when the runtime does not answer. */
  list(ask: ListAsk): Promise<Found[]>
  isRunning(name: string, timeoutMs: number): Promise<boolean>
  facts(name: string, timeoutMs: number): Promise<ContainerFacts>
  /** Ends and removes it. `absent`: the runtime says it was not there. `pod`: that one alone, by Kubernetes' own id. */
  remove(name: string, timeoutMs: number, pod?: string): Promise<'removed' | 'absent'>
  /** Runs a command in it to its end. Rejects when the command fails. */
  run(name: string, command: readonly string[], ask?: RunAsk): Promise<Output>
  /** Starts a command in it and gives its three streams. */
  open(name: string, command: readonly string[], ask?: OpenAsk): ChildProcess
}
