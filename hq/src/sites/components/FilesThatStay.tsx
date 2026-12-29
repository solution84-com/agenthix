/** What a delete leaves on a site's machines: before it, and once it is done. Nothing while it is read, or when nothing stays. */
export function FilesThatStay({ lines, failed = false }: { lines: string[] | undefined; failed?: boolean }) {
  if (failed && !lines) return <p className="text-body text-text-secondary">Whether older copies of the files stay on a machine could not be read.</p>
  return lines?.length ? <div className="space-y-2 text-body text-text-primary">{lines.map(line => <p key={line}>{line}</p>)}</div> : null
}
