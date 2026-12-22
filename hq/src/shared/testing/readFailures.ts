/** A failed read as Wasp's client throws it: the four that must never be told as one another, and a timeout. */
const http = (statusCode: number, message?: string) => Object.assign(
  new Error(message ?? `Request failed with status code ${statusCode}: POST http://hq/operations/x`),
  { statusCode, data: message ? { message } : undefined },
)
const unanswered = (name: string) => Object.assign(new Error('Request failed: POST http://hq/operations/x'), { name })

/** Its name, the failure, the words it earns, and whether asking again can help. */
export const READ_FAILURES: [string, Error, string, boolean][] = [
  ['a 403', http(403, 'Only an admin may read this.'), 'Only an admin may read this.', false],
  ['a 404', http(404), 'This could not be found.', false],
  ['a 500', http(500), 'Something went wrong in HQ.', true],
  ['no answer', unanswered('NetworkError'), 'HQ did not answer.', true],
  ['a timeout', unanswered('TimeoutError'), 'HQ did not answer.', true],
]
