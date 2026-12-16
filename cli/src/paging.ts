/**
 * Lists that page: a tool that takes a `cursor` and answers `nextCursor` gives a page at a time. The client reads on
 * across pages to `--limit` items (50 by default), or with `--all` to the end, and answers as one page holding them all.
 */
import type { Tool } from './commands.js'
import type { CallResult, HqClient } from './hqClient.js'

export const DEFAULT_LIMIT = 50
/** Never more pages than this in one command, so a cursor that never ends can't keep it going. */
const MAX_PAGES = 10_000

/** `all`, or at most `limit` items. */
export type Paging = { all: boolean; limit: number }

/** A paged answer: its items, how many hq says there are, and whether more remain past what was read. */
export type Paged = CallResult & { count?: number; key?: string; total?: number; more?: boolean }

export function pages(tool: Tool): boolean {
  return Boolean(tool.inputSchema?.properties?.cursor)
}

/** The most a page holds, from the tool's words for its `limit` ("at most 200"); none when it doesn't say. */
function largestPage(tool: Tool): number | undefined {
  const words = tool.inputSchema?.properties?.limit?.description ?? ''
  const most = /at most (\d+)/i.exec(words)
  return most ? Number(most[1]) : undefined
}

type Page = { record: Record<string, unknown>; key: string; items: unknown[]; nextCursor: string | null }

/** The page an answer is: one list beside `nextCursor`; null when it is not one. */
function pageOf(text: string): Page | null {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value) || !('nextCursor' in value)) return null
  const record = value as Record<string, unknown>
  const lists = Object.entries(record).filter(([, v]) => Array.isArray(v))
  const next = record.nextCursor
  if (lists.length !== 1 || (next !== null && typeof next !== 'string')) return null
  return { record, key: lists[0]![0], items: lists[0]![1] as unknown[], nextCursor: next || null }
}

export async function callPaged(client: HqClient, tool: Tool, args: Record<string, unknown>, paging: Paging): Promise<Paged> {
  const takesLimit = Boolean(tool.inputSchema?.properties?.limit)
  const items: unknown[] = []
  let cursor = typeof args.cursor === 'string' ? args.cursor : undefined
  let last: Page | null = null
  for (let n = 0; n < MAX_PAGES; n++) {
    const size = paging.all ? largestPage(tool) : paging.limit - items.length
    const result = await client.call(tool.name, { ...args, ...(takesLimit && size !== undefined ? { limit: size } : {}), ...(cursor ? { cursor } : {}) })
    // A refusal or a failure on any page is the command's: what earlier pages gave is not shown as if it were all.
    if (result.error) return result
    const page = pageOf(result.text)
    if (!page) return n === 0 ? result : { text: 'hq answered a later page in another shape, so nothing is shown.', error: true, code: null }
    items.push(...page.items)
    last = page
    if (!page.nextCursor || page.nextCursor === cursor) break
    cursor = page.nextCursor
    if (!paging.all && items.length >= paging.limit) break
  }
  const kept = paging.all ? items : items.slice(0, paging.limit)
  const more = kept.length < items.length || Boolean(last!.nextCursor)
  // hq's note says how to read the next page, which the client has done: it is left out.
  const { note: _note, ...rest } = last!.record
  const total = typeof rest.total === 'number' ? rest.total : undefined
  return {
    text: JSON.stringify({ ...rest, [last!.key]: kept, nextCursor: kept.length < items.length ? null : last!.nextCursor }),
    error: false, count: kept.length, key: last!.key, total, more,
  }
}

/** What the client says when more remain than it read. */
export function moreNote(paged: Paged): string | null {
  if (!paged.more || paged.error) return null
  return `Showing ${paged.count}${paged.total !== undefined ? ` of ${paged.total}` : ''}. Add --all for every one, or --limit <n>.`
}
