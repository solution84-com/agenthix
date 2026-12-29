// node --test scripts/install-test/__tests__/stand-in-model.test.mjs
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { RAN, REPLY, SLOWLY, SLOW_WORD_MS, standInModel } from '../stand-in-model.mjs'

const seen = []
const server = standInModel((line) => seen.push(line))
let base = ''

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${server.address().port}/v1`
})
after(() => server.close())

const post = (path, body) => fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

test('a streamed chat is answered word by word, then stopped, then done @SC-1149', async () => {
  const text = await (await post('/chat/completions', { model: 'stand-in', stream: true, stream_options: { include_usage: true } })).text()
  const events = text.split('\n\n').filter(Boolean).map((e) => e.replace(/^data: /, ''))
  assert.equal(events.at(-1), '[DONE]')
  const chunks = events.slice(0, -1).map((e) => JSON.parse(e))
  assert.equal(chunks.map((c) => c.choices[0]?.delta.content ?? '').join(''), REPLY)
  assert.ok(chunks.some((c) => c.choices[0]?.finish_reason === 'stop'))
  assert.ok(chunks.at(-1).usage)
})

test('a chat that asks for it slowly is streamed a word at a time, with time between the words @SC-1149', async () => {
  const started = Date.now()
  const text = await (await post('/chat/completions', { model: 'stand-in', stream: true, messages: [{ role: 'user', content: `Hello. ${SLOWLY}` }] })).text()
  const chunks = text.split('\n\n').filter(Boolean).map((e) => e.replace(/^data: /, '')).filter((e) => e !== '[DONE]').map((e) => JSON.parse(e))
  assert.equal(chunks.map((c) => c.choices[0]?.delta.content ?? '').join(''), REPLY)
  const words = REPLY.split(' ').length
  assert.ok(Date.now() - started >= words * SLOW_WORD_MS - 50)
})

test('a chat that is not streamed is answered whole @SC-1149', async () => {
  const body = await (await post('/chat/completions', { model: 'stand-in' })).json()
  assert.equal(body.choices[0].message.content, REPLY)
})

test('it answers chats and its model list only, and logs each request @SC-1149', async () => {
  assert.equal((await post('/embeddings', { input: 'x' })).status, 404)
  assert.equal((await (await fetch(`${base}/models`)).json()).data[0].id, 'stand-in')
  assert.ok(seen.includes('POST /chat/completions'))
  assert.ok(seen.includes('POST /embeddings'))
})

test('a chat that asks for a command is answered with a call of it, then with what it printed @SC-1149', async () => {
  const messages = [{ role: 'system', content: 'Title: stand-in: run echo hi\nMore words.' }, { role: 'user', content: 'Begin.' }]
  const ask = async (list, tools = [{ type: 'function', function: { name: 'bash' } }]) => {
    const text = await (await post('/chat/completions', { model: 'stand-in', stream: true, tools, messages: list })).text()
    return text.split('\n\n').filter(Boolean).map((e) => e.replace(/^data: /, '')).filter((e) => e !== '[DONE]').map((e) => JSON.parse(e).choices[0])
  }
  const called = await ask(messages)
  assert.equal(JSON.parse(called.find((c) => c.delta.tool_calls).delta.tool_calls[0].function.arguments).command, 'echo hi')
  assert.equal(called.at(-1).finish_reason, 'tool_calls')
  const said = (await ask([...messages, { role: 'tool', content: 'hi\n' }])).map((c) => c.delta.content ?? '').join('')
  assert.equal(said, `${REPLY} ${RAN} hi`)
  const again = await ask([...messages, { role: 'tool', content: 'not yet\n' }])
  assert.equal(JSON.parse(again.find((c) => c.delta.tool_calls).delta.tool_calls[0].function.arguments).command, 'echo hi')
  const lost = await ask([...messages, { role: 'tool', content: '[Tool execution was interrupted]' }])
  assert.equal(JSON.parse(lost.find((c) => c.delta.tool_calls).delta.tool_calls[0].function.arguments).command, 'echo hi')
  const stopped = await ask([...messages, { role: 'tool', content: '(no output)\n\n<shell_metadata>\nUser aborted the command\n</shell_metadata>' }])
  assert.equal(JSON.parse(stopped.find((c) => c.delta.tool_calls).delta.tool_calls[0].function.arguments).command, 'echo hi')
  assert.equal((await ask(messages, [])).map((c) => c.delta.content ?? '').join(''), REPLY)
})

test('a chat that asks for work on a Computer starts one in its environment, runs the command there, and again while it starts', async () => {
  const messages = [{ role: 'user', content: 'Title: stand-in: on a computer in Development: echo hi' }]
  const tools = ['agenthix_use_tool', 'agenthix_computer_run', 'bash'].map((name) => ({ type: 'function', function: { name } }))
  const next = async (...results) => {
    const list = [...messages, ...results.map((content) => ({ role: 'tool', content }))]
    const text = await (await post('/chat/completions', { model: 'stand-in', stream: true, tools, messages: list })).text()
    const chunks = text.split('\n\n').filter(Boolean).map((e) => e.replace(/^data: /, '')).filter((e) => e !== '[DONE]').map((e) => JSON.parse(e).choices[0].delta)
    return chunks.find((d) => d.tool_calls)?.tool_calls[0].function ?? chunks.map((d) => d.content ?? '').join('')
  }
  const run = { name: 'agenthix_computer_run', arguments: '{"command":"echo hi"}' }
  assert.deepEqual(await next(), { name: 'agenthix_use_tool', arguments: '{"name":"start_computer","input":{"environment":"Development"}}' })
  assert.deepEqual(await next('{"joined": true}'), run)
  assert.deepEqual(await next('{"joined": true}', 'Your Computer is still starting. Nothing was done.'), run)
  assert.equal(await next('{"joined": true}', 'hi'), `${REPLY} ${RAN} hi`)
  assert.equal(await next('Nothing was started.'), `${REPLY} ${RAN} Nothing was started.`)
})
