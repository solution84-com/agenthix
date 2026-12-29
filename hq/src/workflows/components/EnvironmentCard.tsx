import { environmentOfWorkflow, type WorkflowDefinition } from '@agenthix/core'

/** Which steps get each secret, in the order they are named. */
export function stepsBySecret(definition: Pick<WorkflowDefinition, 'steps'>): { secret: string; steps: string[] }[] {
  const out = new Map<string, string[]>()
  for (const s of definition.steps) for (const name of s.secrets) out.set(name, [...(out.get(name) ?? []), s.name])
  return [...out].map(([secret, steps]) => ({ secret, steps }))
}

/** What a version's steps are given: the environment its values come from, what that was before, and which step gets which secret. */
export function EnvironmentCard({ definition, was }: { definition: WorkflowDefinition; was: { environment: string; version: number } | null }) {
  const environment = environmentOfWorkflow(definition)
  const secrets = stepsBySecret(definition)
  return (
    <section aria-label="Environment and secrets" className="space-y-2 rounded-xl border border-border bg-card px-3 py-2.5" data-testid="review-environment">
      <p className="flex flex-wrap items-baseline gap-x-2 text-small">
        <span className="text-text-secondary">Environment</span>
        <span className="font-medium text-text-primary">{environment}</span>
        {was && was.environment !== environment && <span className="text-warning">was {was.environment} in version {was.version}</span>}
      </p>
      <div className="text-small">
        <p className="text-text-secondary">Secrets given to its steps</p>
        {secrets.length === 0 ? <p className="text-text-muted">None.</p> : (
          <ul className="mt-0.5 space-y-0.5 text-text-primary">
            {secrets.map(({ secret, steps }) => <li key={secret} className="break-words"><code className="font-mono">{secret}</code> to {steps.join(', ')}</li>)}
          </ul>
        )}
      </div>
      <p className="text-small text-text-muted">The environment is part of what you approve.</p>
    </section>
  )
}
