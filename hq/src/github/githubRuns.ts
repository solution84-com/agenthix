/**
 * GitHub Actions — workflows, runs, dispatch (ADR-0037).
 * Target-keyed (RepoAttachment): GitHub is the source of truth, so these are stateless
 * reads/relays — no parallel DB state. Ported from the project-centric reference branch.
 */
import { githubFetch } from './githubClient'
import { withRepoApi } from './repoApi'
import type { RepoTarget } from '../storage/repoAttachmentService'

export type WorkflowItem = { id: number; name: string; path: string; state: string }
export type RunSummary = {
  id: number; name: string; status: string; conclusion: string | null
  runNumber: number; headSha: string; createdAt: string; htmlUrl: string
}

export function listWorkflows(target: RepoTarget, userId: string): Promise<WorkflowItem[]> {
  return withRepoApi({ target, userId, needs: 'read', permissions: { actions: 'read' } }, async ({ owner, repo, token }) => {
    const res = await githubFetch(token, `/repos/${owner}/${repo}/actions/workflows`)
    const data = (await res.json()) as { workflows: WorkflowItem[] }
    return data.workflows.map((w) => ({ id: w.id, name: w.name, path: w.path, state: w.state }))
  })
}

export function listRuns(target: RepoTarget, userId: string, perPage = 20): Promise<RunSummary[]> {
  return withRepoApi({ target, userId, needs: 'read', permissions: { actions: 'read' } }, async ({ owner, repo, token }) => {
    const res = await githubFetch(token, `/repos/${owner}/${repo}/actions/runs?per_page=${perPage}`)
    const data = (await res.json()) as {
      workflow_runs: Array<{
        id: number; name?: string; display_title?: string; status: string; conclusion: string | null
        run_number: number; head_sha?: string; created_at: string; html_url: string
      }>
    }
    return data.workflow_runs.map((r) => ({
      id: r.id,
      name: r.name ?? r.display_title ?? '',
      status: r.status,
      conclusion: r.conclusion,
      runNumber: r.run_number,
      headSha: (r.head_sha ?? '').slice(0, 7),
      createdAt: r.created_at,
      htmlUrl: r.html_url,
    }))
  })
}
