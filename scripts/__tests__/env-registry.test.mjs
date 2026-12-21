import { test } from 'node:test'
import assert from 'node:assert/strict'
import { exampleText, namesRead, problems, readRegistry } from '../env/registry.mjs'

test('the committed examples are as the registry generates them, and list every name their files read', () => {
  assert.deepEqual(problems(readRegistry()), [])
})

test('finds the names a compose file, a Caddyfile and code read', () => {
  const text = 'A: ${HQ_DOMAIN:?x}\nB: ${FILES_DOMAIN:-}\n{$PREVIEW_DOMAIN:off}\ndns x {env.DNS_API_TOKEN}\nprocess.env.DEMO_MODE env.RELAY_PORT $lower'
  assert.deepEqual([...namesRead(text)].sort(), ['DEMO_MODE', 'DNS_API_TOKEN', 'FILES_DOMAIN', 'HQ_DOMAIN', 'PREVIEW_DOMAIN', 'RELAY_PORT'])
})

const example = (names) => ({
  file: 'x/.env.example', module: 'x', audience: 'self-hoster', reads: ['x/compose.yml'], header: ['The settings.', ''],
  names,
})
const entry = (name, over = {}) => ({ name, kind: 'setting', required: false, default: '', writtenBy: 'person', description: [`What ${name} is.`], ...over })

test('generates the example: the header, then each name after its description, a name with the one before it kept together', () => {
  assert.equal(exampleText(example([entry('A', { default: '1' }), entry('B', { withPrevious: true, description: [] })])),
    '# The settings.\n#\n\n# What A is.\nA=1\nB=\n')
})

test('says when an example drifted, a file reads a name not listed, or an entry is malformed', () => {
  const ex = example([entry('A'), entry('A'), entry('S', { kind: 'secret', default: 'x' }), entry('W', { writtenBy: 'someone' })])
  const files = { 'x/.env.example': 'A=\n', 'x/compose.yml': 'A: ${A}\nB: ${B:-}\n' }
  const found = problems({ examples: [ex] }, (f) => files[f])
  assert.deepEqual(found, [
    'x/.env.example: A is listed twice',
    'x/.env.example: S is a secret with a default',
    'x/.env.example: W is written by "someone", not one of person, install, dev-script, image, host-service',
    'x/.env.example differs from what the registry generates: change scripts/env/registry.json, then run node scripts/env/registry.mjs --write',
    'x/compose.yml reads B, which x/.env.example does not list: add it to scripts/env/registry.json',
  ])
})
