import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Section, ShowMore } from './Section'

export const ISSUES_ID = 'issues'
const FIRST = 5

/** Issues (N6): what stopped, each row given by the page. With none it isn't shown. */
export function IssuesSection({ rows }: { rows: readonly ReactNode[] }) {
  const [all, setAll] = useState(false)
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => { if (all) list.current?.querySelectorAll<HTMLElement>(':scope > li')[FIRST]?.querySelector<HTMLElement>('a, button')?.focus() }, [all])
  if (rows.length === 0) return null
  const shown = all || rows.length <= FIRST + 1 ? rows : rows.slice(0, FIRST)
  return (
    <Section id={ISSUES_ID} title="Issues">
      <ul ref={list}>{shown}</ul>
      {rows.length > shown.length && <ShowMore count={rows.length - shown.length} what="issues" onClick={() => setAll(true)} />}
    </Section>
  )
}
