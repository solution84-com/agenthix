import { formatCount } from '../shared/layouts/shellCountWords'

/** The count of conversations with something unread: the list's own count, on its rail item (and on a phone, the chat's icon and ⋮). */
export function CountBadge({ count }: { count: number }) {
  return (
    <span
      data-testid="dock-waiting"
      aria-hidden
      className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-text-primary px-1 text-micro font-medium leading-none text-surface-1 ring-2 ring-surface-0"
    >
      {formatCount(count)}
    </span>
  )
}
