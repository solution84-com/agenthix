// A stand-in for a model provider, so the install test sends a message without calling a real model: an
// OpenAI-compatible endpoint, added in HQ as "Own endpoint", that answers every chat with the same few words.
//   node scripts/install-test/stand-in-model.mjs <port> <log file>
// It listens on every address, since HQ's server reaches it from its container at the machine's network address,
// and writes one line per request to the log, which run.sh reads to say how many replies it gave.
// A picture in the last message (an `image_url` part) is counted into the reply; a message that also asks
// `stand-in: refuse images` is refused, as a model that reads text only refuses one, so the resend without it is seen.
// A message that asks `stand-in: slowly` is streamed a word every SLOW_WORD_MS, so a screen that opened as it was sent
// is listening before the reply ends and sees it arrive piece by piece.
// A message that asks `stand-in: run <command>`, of a model given a tool named `bash`, is answered with a call of it, and
// the tool's result with what the command printed. One that printed `not yet` last, or was stopped
// partway, is called again, so a run can be kept at work.
// One that asks `stand-in: on a computer in <environment>: <command>` (or without `in …`), of a model given the Computer
// tools, is answered with a call that starts one, then one that runs the command there, again while it still starts.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPLY = 'The stand-in model answers.'
const MODEL = 'stand-in'

export const REFUSE_IMAGES = 'stand-in: refuse images'
export const SLOWLY = 'stand-in: slowly'
export const SLOW_WORD_MS = 300
export const RUN = /stand-in: run ([^\n"<]+)/
export const ON_COMPUTER = /stand-in: on a computer(?: in ([\w -]+))?: ([^\n"<]+)/
export const RAN = 'It printed:'
/** What a Computer's tool says while it isn't there yet (site/src/computers/tools.ts). */
const NOT_YET = /still starting|waiting for room/
/** Between two asks while the Computer waits for room: that answer comes at once, and without a pause it would be asked for many times a second. */
const ASKS_AGAIN_MS = 5000

const wordsOf = (message) => (typeof message?.content === 'string' ? message.content
  : (message?.content ?? []).filter((p) => p.type === 'text').map((p) => p.text).join(' '))

/** The next step of what is asked to be done on a Computer: a call, or what the last one said. Null when nothing is. */
function computerStepOf(body) {
  // Each harness puts a prefix of its own before a tool's name.
  const tool = (name) => (body.tools ?? []).find((t) => t.function?.name?.endsWith(name))?.function.name
  // start_computer is not among the tools listed to a run: it is called by name through use_tool (ADR-0193).
  const [use, run] = [tool('use_tool'), tool('computer_run')]
  if (!use || !run) return null
  const messages = body.messages ?? []
  const asked = messages.filter((m) => m.role === 'system' || m.role === 'user').map((m) => ON_COMPUTER.exec(wordsOf(m))).filter(Boolean).at(-1)
  if (!asked) return null
  const [environment, command] = [asked[1]?.trim(), asked[2].trim()]
  const results = messages.filter((m) => m.role === 'tool').map((m) => wordsOf(m).trim())
  if (!results.length) return { call: { name: use, arguments: JSON.stringify({ name: 'start_computer', input: environment ? { environment } : {} }) } }
  const joined = /"joined":\s*true/.test(results[0])
  if (joined && (results.length === 1 || NOT_YET.test(results.at(-1)))) return { call: { name: run, arguments: JSON.stringify({ command }) }, later: /waiting for room/.test(results.at(-1)) }
  return { said: results.at(-1) }
}

/** The command the conversation asks for (a task's words are in an agent's instructions), and what it printed once it has run; null when none is asked for. */
function commandOf(body) {
  if (!(body.tools ?? []).some((t) => t.function?.name === 'bash')) return null
  const messages = body.messages ?? []
  const command = messages.filter((m) => m.role === 'system' || m.role === 'user').map((m) => RUN.exec(wordsOf(m))?.[1].trim()).filter(Boolean).at(-1)
  if (!command) return null
  const result = messages.filter((m) => m.role === 'tool').at(-1)
  const printed = result ? wordsOf(result).trim() : null
  return { command, printed: /not yet$|aborted the command|execution was interrupted/.test(printed ?? '') ? null : printed }
}

/** The last user message's pictures, whether its words ask for them to be refused, and whether to answer slowly. */
function picturesOf(body) {
  const last = [...(body.messages ?? [])].reverse().find((m) => m.role === 'user')
  const parts = Array.isArray(last?.content) ? last.content : []
  const words = typeof last?.content === 'string' ? last.content : parts.filter((p) => p.type === 'text').map((p) => p.text).join(' ')
  return { count: parts.filter((p) => p.type === 'image_url').length, refuse: words.includes(REFUSE_IMAGES), slowly: words.includes(SLOWLY) }
}

const replyOf = (pictures) => (pictures ? `${REPLY} It sees ${pictures} image${pictures === 1 ? '' : 's'}.` : REPLY)

const completion = (id, reply = REPLY) => ({
  id, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: MODEL,
  choices: [{ index: 0, message: { role: 'assistant', content: reply }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 1, completion_tokens: 5, total_tokens: 6 },
})

const chunk = (id, delta, finish = null) => ({
  id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: MODEL,
  choices: [{ index: 0, delta, finish_reason: finish }],
})

async function chat(res, body) {
  const id = `chatcmpl-${Date.now()}`
  const pictures = picturesOf(body)
  if (pictures.count > 0 && pictures.refuse) {
    res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: 'The stand-in reads text only.' } }))
    return
  }
  const asked = commandOf(body)
  const step = computerStepOf(body)
  const printed = step?.said ?? asked?.printed
  const reply = printed != null ? `${REPLY} ${RAN} ${printed}` : replyOf(pictures.count)
  if (!body.stream) {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(completion(id, reply)))
    return
  }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
  const send = (data) => res.write(`data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`)
  send(chunk(id, { role: 'assistant', content: '' }))
  const call = step?.call ?? (asked && asked.printed === null
    ? { name: 'bash', arguments: JSON.stringify({ command: asked.command, description: 'Runs what it was asked' }) }
    : null)
  if (call) {
    if (step?.later) await new Promise((r) => setTimeout(r, ASKS_AGAIN_MS))
    send(chunk(id, { tool_calls: [{ index: 0, id: `call_${id}`, type: 'function', function: call }] }))
    send(chunk(id, {}, 'tool_calls'))
    send('[DONE]')
    res.end()
    return
  }
  for (const word of reply.split(/(?<= )/)) {
    if (pictures.slowly) await new Promise((r) => setTimeout(r, SLOW_WORD_MS))
    send(chunk(id, { content: word }))
  }
  send(chunk(id, {}, 'stop'))
  if (body.stream_options?.include_usage) send({ ...chunk(id, {}), choices: [], usage: completion(id).usage })
  send('[DONE]')
  res.end()
}

export function standInModel(log = () => {}) {
  return http.createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      const path = (req.url ?? '').split('?')[0].replace(/^\/v1/, '')
      log(`${req.method} ${path}`)
      let body = {}
      try { body = raw ? JSON.parse(raw) : {} } catch { /* answered below as not found */ }
      if (req.method === 'GET' && path === '/models') {
        res.writeHead(200, { 'content-type': 'application/json' })
          .end(JSON.stringify({ object: 'list', data: [{ id: MODEL, object: 'model', owned_by: 'install-test' }] }))
      } else if (req.method === 'POST' && path === '/chat/completions') {
        void chat(res, body)
      } else {
        res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: 'The stand-in answers chats only.' } }))
      }
    })
  })
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [port, file] = process.argv.slice(2)
  if (!port || !file) {
    console.error('Usage: node stand-in-model.mjs <port> <log file>')
    process.exit(2)
  }
  standInModel((line) => fs.appendFileSync(file, `${new Date().toISOString()} ${line}\n`))
    .listen(Number(port), '0.0.0.0', () => console.log(`The stand-in model answers on port ${port}.`))
}
