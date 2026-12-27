import { useCallback, useEffect, useState } from 'react'
import { ISSUES_ID } from './IssuesSection'
import { goTo } from './WorkCounts'
import { NEXT_ID, NOW_ID } from './WorkSections'
import type { CountCard } from './workWords'
import { QUESTIONS_ID } from '../../../questions/components/QuestionRows'

/** Going from a count to its list (H1). Late ones are in Now and in Next, so both are shown in full, and the first is gone to. */
export function useGoToList(): { all: boolean; go: (key: CountCard['key']) => void } {
  const [all, setAll] = useState(false)
  const [late, setLate] = useState(0)
  useEffect(() => {
    if (late === 0) return
    const first = document.querySelector<HTMLElement>('[data-late] a')
    first?.scrollIntoView?.({ block: 'center' })
    first?.focus({ preventScroll: true })
  }, [late])
  const go = useCallback((key: CountCard['key']) => {
    if (key === 'late') { setAll(true); setLate(n => n + 1) }
    else if (key === 'need') goTo(document.getElementById(QUESTIONS_ID) ? QUESTIONS_ID : ISSUES_ID)
    else goTo(key === 'running' ? NOW_ID : NEXT_ID)
  }, [])
  return { all, go }
}
