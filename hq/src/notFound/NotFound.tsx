import { Link, useNavigate } from 'react-router'
import { BUTTON_PRIMARY, Button } from '@agenthix/ui/primitives'
import type { Breadcrumb } from '../shared/layouts/ScreenBar'
import type { NotFoundWords } from './notFoundWords'

export const NOT_FOUND_CRUMB: Breadcrumb = { label: 'Not found' }

/** Nothing at this address: what that means and the ways on, in place of the content. A final answer, so no Try again. */
export function NotFound({ words }: { words: NotFoundWords }) {
  const navigate = useNavigate()
  return (
    <section aria-labelledby="not-found-title" data-testid="not-found" className="mx-auto max-w-md px-4 py-16 text-center">
      <div role="status">
        <h1 id="not-found-title" className="break-words text-h2 font-medium text-text-primary">{words.title}</h1>
        <p className="mt-2 text-body text-text-secondary">{words.why}</p>
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link to={words.way.href} className={`inline-flex min-h-9 items-center rounded-button px-4 py-1.5 text-body font-button max-sm:min-h-11 ${BUTTON_PRIMARY}`}>{words.way.label}</Link>
        {/* A tab opened on this address has nowhere to go back to. */}
        {window.history.length > 1 && <Button variant="secondary" onClick={() => navigate(-1)}>Go back</Button>}
      </div>
    </section>
  )
}
