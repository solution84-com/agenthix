/** The shapes the Vault screens read, from the server's own view types (type-only: nothing is bundled). */
import type { WorkspaceOwnerType } from '@prisma/client'

export type { SecretView, VariableView, SecretRecordView, VariableChangeView, UsingWorkflowView, TurnedOffView, ValueKind, EnvironmentView } from '../views'

/** A project or a person's own storage, and which of its environments: Default when none is named. */
export type SecretsPlace = { type: WorkspaceOwnerType; id: string; environment?: string }
