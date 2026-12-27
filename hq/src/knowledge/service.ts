/** The knowledge service over the deps it is given: the five tools, each taking the tool's raw input (S8: never throws). */
import type { KnowledgeDeps } from './deps'
import { KnowledgePages, type KnowledgeAnswer } from './pages'
import type { KnowledgeReach } from './reach'
import { ReadRecord } from './readRecord'
import { searchKnowledgeIn } from './search'
import { reachNow } from './standing'

export type KnowledgeTool = (reach: KnowledgeReach, params: unknown) => Promise<string>

/** The same, saying besides whether it was refused and why: what a connection's caller is answered. */
export type KnowledgeAnswerer = (reach: KnowledgeReach, params: unknown) => Promise<KnowledgeAnswer>

export interface KnowledgeService {
  searchKnowledge: KnowledgeTool
  readKnowledge: KnowledgeTool
  writeKnowledge: KnowledgeTool
  editKnowledge: KnowledgeTool
  deleteKnowledge: KnowledgeTool
  answers: { search_knowledge: KnowledgeAnswerer; read_knowledge: KnowledgeAnswerer; write_knowledge: KnowledgeAnswerer; edit_knowledge: KnowledgeAnswerer }
}

const FAILED = 'The knowledge tool could not finish. Try again; if it keeps failing, whoever runs this installation can find why in HQ\'s log. Nothing was changed.'

export function createKnowledgeService(deps: KnowledgeDeps, reads = new ReadRecord()): KnowledgeService {
  const pages = new KnowledgePages(deps, reads)
  const safe = (tool: string, call: KnowledgeAnswerer): KnowledgeAnswerer => async (reach, params) => {
    try {
      return await call(await reachNow(deps, reach), params)
    } catch (err) {
      deps.log.warn('knowledge tool failed', { tool, error: err instanceof Error ? err.name : 'unknown' })
      return { text: FAILED, refused: 'unavailable' }
    }
  }
  const answers = {
    search_knowledge: safe('search_knowledge', async (r, p) => ({ text: await searchKnowledgeIn(deps, r, p) })),
    read_knowledge: safe('read_knowledge', (r, p) => pages.read(r, p)),
    write_knowledge: safe('write_knowledge', (r, p) => pages.write(r, p)),
    edit_knowledge: safe('edit_knowledge', (r, p) => pages.edit(r, p)),
  }
  const text = (call: KnowledgeAnswerer): KnowledgeTool => async (reach, params) => (await call(reach, params)).text
  return {
    searchKnowledge: text(answers.search_knowledge),
    readKnowledge: text(answers.read_knowledge),
    writeKnowledge: text(answers.write_knowledge),
    editKnowledge: text(answers.edit_knowledge),
    deleteKnowledge: text(safe('delete_knowledge', (r, p) => pages.delete(r, p))),
    answers,
  }
}
