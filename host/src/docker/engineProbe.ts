/** The Docker Engine the containers run on: its version and the API version it speaks, as `docker version` says. */
import type { DockerRunner } from './docker'

export type DockerEngine = { version: string; apiVersion: string }

/** A space between the two, read by any run of white space: `docker version` aligns a tab into spaces. */
export const ENGINE_ARGS = ['version', '--format', '{{.Server.Version}} {{.Server.APIVersion}}']

/** Null when Docker did not answer, or answered without an API version. */
export async function dockerEngine(run: DockerRunner): Promise<DockerEngine | null> {
  const r = await run(ENGINE_ARGS, { timeoutMs: 15_000 })
  if (r.code !== 0) return null
  const [version = '', apiVersion = ''] = r.stdout.trim().split(/\s+/)
  return /^\d+\.\d+$/.test(apiVersion) ? { version, apiVersion } : null
}
