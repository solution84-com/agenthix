/**
 * A person as whoever reads a record of what they did sees them: "You" for the reader's own. What they did through a
 * connection names it and them, to them too: "Claude Code, for Avery".
 */
export function personWords(by: { userId: string | null; viaConnection: string | null }, readerId: string | null, names: ReadonlyMap<string, string>): string {
  const name = by.userId ? names.get(by.userId) : undefined
  if (by.viaConnection) return `${by.viaConnection}, for ${name ?? 'a removed person'}`
  return by.userId !== null && by.userId === readerId ? 'You' : name ?? 'A removed person'
}
