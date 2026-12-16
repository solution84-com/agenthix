/**
 * An opaque cursor for a page of a read: the place in its order of the last item given, so the next page starts after
 * it. A cursor that does not decode, or whose place is not of the shape the read expects, reads as null.
 */
export function encodeCursor(place: unknown): string {
  return Buffer.from(JSON.stringify(place)).toString('base64url')
}

export function decodeCursor<T>(raw: unknown, isPlace: (value: unknown) => value is T): T | null {
  if (typeof raw !== 'string' || raw === '') return null
  try {
    const value: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
    return isPlace(value) ? value : null
  } catch {
    return null
  }
}
