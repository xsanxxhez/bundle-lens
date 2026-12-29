function bytes(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid byte count')
  return n
}
function record(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Expected an esbuild metafile')
  return value
}
export function measure(meta) {
  const inputs = new Map(),
    chunks = new Map(),
    parents = new Map()
  let total = 0,
    attributed = 0
  const queue = []
  for (const [file, output] of Object.entries(record(meta?.outputs))) {
    if (!/\.(?:[mc]?js|css)$/i.test(file)) continue
    total = bytes(total + bytes(output.bytes))
    if (typeof output.entryPoint === 'string') queue.push(output.entryPoint)
    for (const [path, entry] of Object.entries(record(output.inputs))) {
      const n = bytes(entry.bytesInOutput)
      inputs.set(path, bytes((inputs.get(path) ?? 0) + n))
      attributed = bytes(attributed + n)
      if (n) {
        if (!chunks.has(path)) chunks.set(path, [])
        chunks.get(path).push({ file, n })
      }
    }
  }
  if (!total) throw Error('Expected nonempty JS or CSS outputs')
  const entries = new Set(queue)
  const edges = new Map(
    Object.entries(meta.inputs ?? {}).map(([p, input]) => [
      p,
      (input.imports ?? [])
        .filter((edge) => !edge.external && typeof edge.path === 'string')
        .map((edge) => edge.path),
    ]),
  )
  // Multi-source BFS gives the shortest path from any emitted entry, even with cycles.
  for (const entry of queue) parents.set(entry, null)
  for (const path of queue) {
    for (const edge of meta.inputs?.[path]?.imports ?? []) {
      if (edge.external || typeof edge.path !== 'string' || parents.has(edge.path)) continue
      parents.set(edge.path, path)
      queue.push(edge.path)
    }
  }
  return { total, inputs, chunks, parents, entries, edges, remainder: total - attributed }
}
export function chain(build, path) {
  const result = []
  if (build.parents.has(path)) {
    while (path !== null) {
      result.push(path)
      path = build.parents.get(path)
    }
  }
  return result.reverse()
}
export function compare(before, after) {
  const paths = new Set([...before.inputs.keys(), ...after.inputs.keys()])
  const all = [...paths]
    .sort()
    .map((path, i) => {
      const old = before.inputs.get(path) ?? 0
      const size = after.inputs.get(path) ?? 0
      return { path, id: 'M' + (i + 1), old, size, delta: size - old }
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
  return {
    before: before.total,
    after: after.total,
    delta: after.total - before.total,
    overhead: after.remainder - before.remainder,
    all,
    rows: all.filter((r) => r.delta),
  }
}
export function summary(diff) {
  const { before, after, delta, overhead, rows } = diff
  return {
    before,
    after,
    delta,
    overhead,
    changed: rows.length,
    top: rows.slice(0, 8).map(({ id, old, size, delta }) => ({ id, old, size, delta })),
  }
}
export function scenario(diff, limit, ids) {
  const reduction = diff.all.reduce((sum, r) => sum + (ids.has(r.id) ? Math.max(0, r.delta) : 0), 0)
  return {
    limit,
    reduction,
    projected: diff.after - reduction,
    margin: limit - diff.after + reduction,
  }
}
export const kib = (n) => (n > 0 ? '+' : '') + (n / 1024).toFixed(1)
export function evidence(diff, limit, ids) {
  return { bundle_diff: summary(diff), check_budget: scenario(diff, limit, ids) }
}
export const questions = [
  'Explain the largest changes and suggest one check before shipping.',
  'Can the selected rollbacks meet the budget? Quantify the remaining gap or headroom.',
  'What did the net change hide? Contrast additions with reductions and explain any uncertainty.',
]
export async function review(
  diff,
  session,
  trace,
  signal,
  limit = diff.before,
  ids = new Set(),
  focus = 0,
) {
  const data = evidence(diff, limit, ids)
  const seen = new Set()
  const tools = {
    async listTools() {
      return Object.keys(data).map((name) => ({
        name,
        description:
          name === 'bundle_diff'
            ? 'Emitted bytes and eight largest absolute input changes. overhead is the change in unattributed bytes.'
            : 'Byte limit and projected size after reversing selected increases. Negative margin means over budget.',
        annotations: { readOnlyHint: true },
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      }))
    },
    async callTool(name) {
      if (!Object.hasOwn(data, name)) throw Error('Unknown tool')
      seen.add(name)
      trace(name, data[name])
      return JSON.stringify(data[name])
    },
  }
  const { runConversation, finalAnswer } = await import('./sdk.js')
  const messages = await runConversation({
    session,
    tools,
    signal,
    maxSteps: 4,
    maxToolCalls: 3,
    messages: [
      {
        role: 'system',
        content:
          'Call bundle_diff and check_budget before answering. Use only tool measurements. Cite module IDs. Never infer module names. Use KiB (1024 bytes), plain text, under 75 words. Rollback projections are estimates.',
      },
      { role: 'user', content: questions[focus] },
    ],
  })
  const answer = finalAnswer(messages)?.content
  if (!answer || seen.size !== 2)
    throw Error('Incomplete evidence. Retry with a tool-capable model.')
  return answer
}
export const demo = {
  providerId: 'local',
  model: 'scripted',
  async chat({ messages }) {
    const results = messages.filter((m) => m.role === 'tool')
    if (results.length < 2) {
      const name = ['bundle_diff', 'check_budget'][results.length]
      return {
        model: this.model,
        finishReason: 'toolCalls',
        message: { role: 'assistant', content: '', toolCalls: [{ id: name, name, arguments: {} }] },
      }
    }
    const [{ delta, top }, { reduction, margin, projected }] = results.map((r) =>
      JSON.parse(r.content),
    )
    const focus = questions.indexOf(messages.find((m) => m.role === 'user').content)
    const lead = top[0],
      drop = top.filter((r) => r.delta < 0).sort((a, b) => a.delta - b.delta)[0]
    const direction = lead?.delta > 0 ? 'added' : 'shed'
    const note = lead
      ? lead.id +
        ' ' +
        direction +
        ' ' +
        kib(Math.abs(lead.delta)).slice(1) +
        ' KiB. Other changes combined account for ' +
        kib(delta - lead.delta) +
        ' KiB.'
      : 'No input changed size. Check generated wrappers and build settings.'
    const budget =
      (projected / 1024).toFixed(1) +
      ' KiB ' +
      (reduction ? 'projected' : 'emitted') +
      ', ' +
      (Math.abs(margin) / 1024).toFixed(1) +
      ' KiB ' +
      (margin < 0 ? 'over budget.' : 'below the limit.')
    const content =
      focus === 1
        ? 'Reversing the selected increases saves ' +
          (reduction / 1024).toFixed(1) +
          ' KiB on paper. ' +
          budget +
          ' Rebuild to verify the estimate.'
        : focus === 2
          ? 'Net change of ' +
            kib(delta) +
            ' KiB. ' +
            note +
            (drop
              ? ' Largest offset among the reductions is ' +
                drop.id +
                ' (' +
                kib(drop.delta) +
                ' KiB).'
              : '')
          : note +
            ' ' +
            budget +
            (lead?.delta > 0 ? ' Check whether ' + lead.id + ' is needed on first load.' : '')
    return { model: this.model, finishReason: 'stop', message: { role: 'assistant', content } }
  },
}
