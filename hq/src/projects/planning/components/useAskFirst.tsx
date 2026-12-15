import { useState, type ReactNode } from 'react'
import { ConfirmDialog } from '@agenthix/ui/primitives'

export interface Asked { title: string; description: string; confirmLabel: string; onConfirm: () => void }

/** Asks before a change the person couldn't undo themselves, such as taking off what they can't see. */
export function useAskFirst(): { ask: (a: Asked) => void; dialog: ReactNode } {
  const [asked, setAsked] = useState<Asked | null>(null)
  return {
    ask: setAsked,
    dialog: asked && (
      <ConfirmDialog
        open title={asked.title} description={asked.description} confirmLabel={asked.confirmLabel} onCancel={() => setAsked(null)}
        onConfirm={() => { setAsked(null); asked.onConfirm() }}
      />
    ),
  }
}
