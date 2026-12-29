import test from 'node:test'
import assert from 'node:assert/strict'
import { measure, compare, summary, review, demo } from './lens.js'
const chunk = (n) => ({ bytes: n + 1, inputs: { 'private.ts': { bytesInOutput: n } } })
const a = measure({ outputs: { 'a.js': chunk(1024), 'b.css': chunk(2), 'a.js.map': chunk(999) } })
const b = measure({ outputs: { 'x.mjs': chunk(2050) } })
const diff = compare(a, b)
test('counts repeated contributions and excludes maps', () => {
  assert.equal(a.total, 1028)
  assert.equal(diff.rows[0].delta, 1024)
  assert.equal(diff.delta, 1023)
  assert.equal(diff.overhead, -1)
})
test('rejects invalid data', () => {
  for (const meta of [{}, { outputs: { 'a.js': chunk(-1) } }]) assert.throws(() => measure(meta))
})
test('redacts paths and runs the actual SDK tool loop', async () => {
  assert.ok(!JSON.stringify(summary(diff)).includes('private'))
  let calls = 0
  assert.match(await review(diff, demo, () => calls++), /M1/)
  assert.equal(calls, 2)
})
test('unchanged build', async () => {
  assert.match(await review(compare(a, a), demo, () => {}), /No input/)
})

import { chain, scenario, evidence } from './lens.js'
import { sample } from './samples.js'
import { spawnSync } from 'node:child_process'
test('finds shortest paths in a cyclic import graph, skipping external imports', () => {
  const graph = measure({
    inputs: {
      root: { imports: [{ path: 'a' }, { path: 'b' }, { path: 'outside', external: true }] },
      a: { imports: [{ path: 'a2' }] },
      a2: { imports: [{ path: 'leaf' }] },
      b: { imports: [{ path: 'leaf' }] },
      leaf: { imports: [{ path: 'root' }] },
    },
    outputs: { 'out.js': { ...chunk(5), entryPoint: 'root' } },
  })
  assert.deepEqual(chain(graph, 'leaf'), ['root', 'b', 'leaf'])
  assert.deepEqual(chain(graph, 'outside'), [])
})
test('budget simulation subtracts increases only, once per id', () => {
  const d = compare(...sample(0))
  assert.equal(d.delta, 52 * 1024)
  const all = new Set(d.all.map((r) => r.id))
  assert.equal(scenario(d, 260 * 1024, all).reduction, 90 * 1024)
  assert.equal(scenario(d, 260 * 1024, new Set([d.rows[0].id])).projected, 218 * 1024)
  assert.equal(scenario(d, d.after, new Set()).margin, 0)
})
test('reconciles all samples including an unchanged build', () => {
  for (const i of [0, 1, 2]) {
    const d = compare(...sample(i))
    assert.equal(
      d.rows.reduce((sum, r) => sum + r.delta, d.overhead),
      d.delta,
    )
  }
})
test('rejects invalid numbers and malformed records', () => {
  for (const n of [NaN, Infinity, -5, 2.1, Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => measure({ outputs: { 'out.js': chunk(n) } }))
  assert.throws(() => measure({ outputs: { 'bad.js': { bytes: 42, inputs: [] } } }))
})
test('never forwards paths to the provider, even in a tool result', async () => {
  const calls = []
  const session = {
    ...demo,
    async chat(req) {
      calls.push(JSON.stringify(req.messages))
      return demo.chat(req)
    },
  }
  const tools = []
  await review(diff, session, (name) => tools.push(name))
  assert.deepEqual(tools, ['bundle_diff', 'check_budget'])
  assert.equal(calls.length, 3)
  assert.ok(calls.every((c) => !c.includes('private.ts')))
  assert.ok(!JSON.stringify(evidence(diff, 1024, new Set())).includes('private'))
})
test('rejects answers without evidence', async () => {
  const session = {
    ...demo,
    async chat() {
      return {
        model: 'fake',
        finishReason: 'stop',
        message: { role: 'assistant', content: 'Looks fine' },
      }
    },
  }
  await assert.rejects(
    review(diff, session, () => {}),
    /Incomplete evidence/,
  )
})
test('scripted session supports all review questions', async () => {
  for (const focus of [0, 1, 2]) {
    const output = await review(
      compare(...sample(0)),
      demo,
      () => {},
      undefined,
      260 * 1024,
      new Set(),
      focus,
    )
    assert.match(output, /KiB/)
  }
})
test('CI distinguishes pass, exceeded budget, and bad input', () => {
  for (const [limit, exit] of [
    ['140', 0],
    ['128', 1],
    ['bad', 2],
  ]) {
    const r = spawnSync(process.execPath, ['cli.js', 'baseline.json', 'baseline.json', limit], {
      encoding: 'utf8',
    })
    assert.equal(r.status, exit)
    if (exit !== 2) assert.equal(JSON.parse(r.stdout).pass, exit === 0)
  }
})
