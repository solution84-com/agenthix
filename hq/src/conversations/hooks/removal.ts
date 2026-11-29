/**
 * A read of a conversation refused as not found (requireConversationReader answers 404 to anyone not in it): the
 * person is no longer in it. A 403 is taken the same way, as no read of a conversation answers it otherwise.
 */
export const isRemoval = (error: unknown): boolean => {
  const status = (error as { statusCode?: number } | null)?.statusCode
  return status === 404 || status === 403
}
