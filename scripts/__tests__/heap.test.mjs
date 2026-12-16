import { test } from 'node:test'
import assert from 'node:assert/strict'
import { raisedHeap } from '../dev/heap.mjs'

test("a smaller heap cap is raised, a larger one is kept, and other options stay", () => {
  assert.equal(raisedHeap('', 6144), '--max-old-space-size=6144')
  assert.equal(raisedHeap(undefined, 6144), '--max-old-space-size=6144')
  assert.equal(raisedHeap('--max-old-space-size=3072 --enable-source-maps', 6144), '--max-old-space-size=3072 --enable-source-maps --max-old-space-size=6144')
  assert.equal(raisedHeap('--max-old-space-size=8192', 6144), '--max-old-space-size=8192')
  assert.equal(raisedHeap('--max-old-space-size=8192 --max-old-space-size=2048', 6144), '--max-old-space-size=8192 --max-old-space-size=2048 --max-old-space-size=6144')
})
