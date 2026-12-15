import { useEffect, useState } from 'react'

const WAIT_MS = 200

/** What was typed, once the person has stopped: a search asks HQ for a word, not for each letter. Cleared at once. */
export function useSettled(text: string): string {
  const [settled, setSettled] = useState(text)
  useEffect(() => {
    if (!text) { setSettled(''); return }
    const t = setTimeout(() => setSettled(text), WAIT_MS)
    return () => clearTimeout(t)
  }, [text])
  return text ? settled : ''
}

/** What putting a task under, or on, something of another project tells the people of its own (access.md A17). */
export const willSee = (projectName: string) => `People in ${projectName} will see its name and date.`
