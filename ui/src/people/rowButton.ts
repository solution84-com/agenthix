/** One button whose ::after covers the whole row, so the row is the tap target; a picture's profile trigger sits above it. */
export const ROW_BUTTON = [
  'block max-w-full truncate rounded-lg text-left text-body text-text-primary hover:underline',
  'after:absolute after:inset-0 after:rounded-lg after:content-[\'\']',
  'focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent',
].join(' ')
