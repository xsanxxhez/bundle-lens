import test from 'node:test'
import assert from 'node:assert/strict'
import { sample } from './samples.js'
import { compare, measure } from './lens.js'
import { prEndpoint, scanPR, examplePR } from './github.js'
import {
  timing,
  indexGraph,
  projectPlan,
  toolData,
  agentTools,
  descriptions,
  localAgent,
  converse,
} from './studio.js'
const pair = sample(0),
  diff = compare(...pair),
  graph = indexGraph(pair[1], diff)
const data = toolData(diff, pair[1], graph, 260 * 1024, new Set(), new Map())
test('fractional deferral updates only selected inputs', () => {
  const p = projectPlan(diff, new Map([['M5', 50]]))
  assert.equal(p.projected, 257 * 1024)
  assert.equal(diff.after, 296 * 1024)
})
test('latency and processing are separate from transferred fraction', () => {
  assert.deepEqual(timing(1048576, 8, 40, 25, 0.5), [40, 524.288, 25])
})
test('agent results contain no input paths', () => {
  assert.equal(JSON.stringify(data).includes('recharts'), false)
  assert.deepEqual(data.inspect_import_chain[0].chain, ['M8', 'M9', 'M5'])
  assert.ok(graph.parents.get('node_modules/recharts/index.js').has('src/pages/analytics.tsx'))
})
test('possible duplicates are distinguished from repeated chunk output', () => {
  const a = 'node_modules/a/index.js',
    b = 'node_modules/c/node_modules/a/index.js'
  const build = measure({
    outputs: {
      'a.js': { bytes: 2, inputs: { [a]: { bytesInOutput: 1 }, [b]: { bytesInOutput: 1 } } },
      'b.js': { bytes: 1, inputs: { [b]: { bytesInOutput: 1 } } },
    },
  })
  const g = indexGraph(build, compare(build, build))
  assert.equal(g.repeated.length, 1)
  assert.equal(g.copies.length, 1)
})
test('disabled and inherited tool names cannot be called', async () => {
  const tools = agentTools(data, ['check_budget'], () => {})
  assert.equal((await tools.listTools()).length, 1)
  await assert.rejects(tools.callTool('bundle_diff'))
  await assert.rejects(tools.callTool('constructor'))
})
test('agent follows six real SDK calls and a restricted follow-up', async () => {
  const calls = []
  const options = {
    session: localAgent,
    history: [],
    question: 'Full review',
    data,
    enabled: Object.keys(descriptions),
    trace: (t) => calls.push(t),
  }
  const answer = await converse(options)
  assert.equal(calls.length, 6)
  assert.match(answer, /M5/)
  calls.length = 0
  await converse({
    ...options,
    history: [
      { role: 'user', content: 'Full review' },
      { role: 'assistant', content: answer },
    ],
    question: 'What is the budget?',
    enabled: ['check_budget'],
  })
  assert.deepEqual(calls, ['check_budget'])
})
test('GitHub accepts only public PR URL shapes', () => {
  assert.equal(
    prEndpoint('https://github.com/x/y/pull/42/files'),
    'https://api.github.com/repos/x/y/pulls/42',
  )
  for (const url of [
    'https://evil.com/x/y/pull/42',
    'https://github.com/a/../pull/1',
    'http://github.com/x/y/pull/1',
  ])
    assert.throws(() => prEndpoint(url))
})
test('walks added lines, ignoring removals and type imports', () => {
  assert.deepEqual(
    scanPR(examplePR.files).map((f) => [f.n, f.pkg]),
    [
      [5, 'recharts'],
      [2, 'recharts'],
    ],
  )
  const f = scanPR([
    {
      filename: 'x.ts',
      patch:
        "@@ -10,2 +12,3 @@\n-import x from 'x'\n import b from './b'\n+import type {X} from 'x'\n+import y from 'y'",
    },
  ])
  assert.equal(f.length, 1)
  assert.equal(f[0].n, 14)
})
