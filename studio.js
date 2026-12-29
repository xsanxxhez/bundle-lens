import { chain, evidence } from './lens.js'

export function indexGraph(build, diff) {
  const children = new Map(),
    parents = new Map()
  const add = (map, a, b) => {
    if (!map.has(a)) map.set(a, new Set())
    map.get(a).add(b)
  }
  for (const [path, edges] of build.edges) {
    for (const to of edges) {
      add(children, path, to)
      add(parents, to, path)
    }
  }
  const rows = new Map(diff.all.filter((r) => r.size).map((r) => [r.path, r]))
  const groups = new Map()
  for (const r of rows.values()) {
    const key = r.path
      .replaceAll('\\', '/')
      .split('/node_modules/')
      .at(-1)
      .replace(/^node_modules\//, '')
    if (key === r.path || !r.path.includes('node_modules/')) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(r.id)
  }
  const copies = [...groups.values()].filter((g) => g.length > 1)
  const repeated = [...rows.values()].filter((r) => build.chunks.get(r.path)?.length > 1)
  const candidates = [...rows.values()]
    .filter(
      (r) =>
        parents.get(r.path)?.size === 1 && !build.entries.has(r.path) && !/\.css$/i.test(r.path),
    )
    .sort((a, b) => b.size - a.size)
  return { children, parents, rows, copies, repeated, candidates }
}
export function projectPlan(diff, plan) {
  let savings = 0
  const all = diff.all.map((r) => {
    const reduction = Math.round((r.size * (plan.get(r.id) ?? 0)) / 100)
    savings += reduction
    return { ...r, size: r.size - reduction, delta: r.delta - reduction }
  })
  return { all, savings, projected: diff.after - savings }
}
export function timing(size, mbps, rtt, cpu, ratio) {
  return [rtt, (size * ratio * 8) / (mbps * 1000), (size / 1048576) * cpu]
}
export const descriptions = {
  bundle_diff: 'Build totals and largest changes, in bytes.',
  check_budget: 'Budget and projected impact of reversing checked increases.',
  inspect_import_chain:
    'Shortest import chains of leading modules. IDs only. Null denotes an unmeasured input.',
  find_duplicates:
    'Potential duplicate paths and repeated contributions across chunks. Verify before deduplication.',
  lazy_candidates:
    'Single-importer JS modules by size. Verify route and side effects before splitting.',
  simulate_optimization:
    'User-selected reductions to modeled initial payload. Does not imply total output savings.',
}
export function toolData(diff, build, graph, limit, selected, plan) {
  const projection = projectPlan(diff, plan)
  return {
    ...evidence(diff, limit, selected),
    inspect_import_chain: [...graph.rows.values()].slice(0, 12).map((r) => ({
      id: r.id,
      chain: chain(build, r.path)
        .slice(-12)
        .map((p) => graph.rows.get(p)?.id ?? null),
    })),
    find_duplicates: {
      possibleCopies: graph.copies.slice(0, 10).map((g) => g.slice(0, 10)),
      multipleOutputs: graph.repeated.slice(0, 10).map((r) => r.id),
    },
    lazy_candidates: graph.candidates.slice(0, 8).map(({ id, size }) => ({ id, size })),
    simulate_optimization: {
      projected: projection.projected,
      reduction: projection.savings,
      changes: [...plan].slice(0, 12).map(([id, percent]) => ({ id, percent })),
    },
  }
}
export function agentTools(data, enabled, trace) {
  const allowed = new Set(enabled)
  return {
    async listTools() {
      return Object.keys(descriptions)
        .filter((name) => allowed.has(name))
        .map((name) => ({
          name,
          description: descriptions[name],
          annotations: { readOnlyHint: true },
          inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        }))
    },
    async callTool(name) {
      if (!Object.hasOwn(descriptions, name) || !allowed.has(name)) throw Error('Tool disabled')
      const result = JSON.stringify(data[name])
      trace(name, JSON.parse(result))
      return result
    },
  }
}
export async function converse({ session, history, question, data, enabled, signal, trace }) {
  let calls = 0
  const { runConversation, finalAnswer } = await import('./sdk.js')
  const messages = await runConversation({
    session,
    signal,
    maxSteps: 8,
    maxToolCalls: 6,
    tools: agentTools(data, enabled, (...a) => {
      calls++
      trace(...a)
    }),
    messages: [
      {
        role: 'system',
        content:
          'You are a frontend performance engineer. Call relevant enabled tools before answering. Use only observed facts and module IDs like M5. All sizes in bytes, report KiB. Distinguish initial-load estimates from full output. Suggest concrete verification steps. Use plain text under 130 words.',
      },
      ...history,
      { role: 'user', content: question },
    ],
  })
  const answer = finalAnswer(messages)?.content
  if (!calls || !answer) throw Error('No verified tool response. Try a tool-capable model.')
  return answer
}
export const localAgent = {
  providerId: 'offline',
  model: 'scripted',
  async chat({ messages, tools }) {
    const used = messages.filter((m) => m.role === 'tool')
    const question = messages.findLast((m) => m.role === 'user').content
    const available = tools.map((t) => t.name)
    const intent = /duplic|cop(y|ies)/i.test(question)
      ? ['find_duplicates']
      : /chain|import/i.test(question)
        ? ['inspect_import_chain']
        : /budget|limit|fit/i.test(question)
          ? ['check_budget', 'simulate_optimization']
          : available
    let wanted = available.filter((n) => intent.includes(n) || n === 'bundle_diff')
    if (!wanted.length) wanted = available
    const next = wanted[used.length]
    if (next)
      return {
        model: this.model,
        finishReason: 'toolCalls',
        message: {
          role: 'assistant',
          content: '',
          toolCalls: [{ id: next, name: next, arguments: {} }],
        },
      }
    const results = Object.fromEntries(used.map((m, i) => [wanted[i], JSON.parse(m.content)]))
    const kb = (n) => (n / 1024).toFixed(1) + ' KiB'
    const parts = []
    const lead = results.bundle_diff?.top[0]
    if (results.bundle_diff)
      parts.push(
        lead
          ? lead.id + ' has the largest absolute change (' + kb(lead.delta) + ').'
          : 'No module size changed.',
      )
    const b = results.check_budget
    if (b)
      parts.push(
        'Rollback estimate ' +
          kb(b.projected) +
          ', ' +
          kb(Math.abs(b.margin)) +
          (b.margin < 0 ? ' over budget.' : ' available.'),
      )
    const chain = results.inspect_import_chain?.find((r) => r.chain.length > 1)
    if (results.inspect_import_chain)
      parts.push(
        chain
          ? 'Import path ' + chain.chain.map((id) => id || '?').join(' → ') + '.'
          : 'No multi-step import path recorded.',
      )
    const copies = results.find_duplicates
    if (copies)
      parts.push(
        'Repeated inputs in this sample of results: ' +
          (copies.multipleOutputs.join(', ') || 'none') +
          '. Possible copies: ' +
          (copies.possibleCopies.flat().join(', ') || 'none') +
          '.',
      )
    const candidate = results.lazy_candidates?.[0]
    if (results.lazy_candidates)
      parts.push(
        candidate
          ? 'Check if ' + candidate.id + ' can wait until interaction (' + kb(candidate.size) + ').'
          : 'No single-importer candidates.',
      )
    if (results.simulate_optimization)
      parts.push('Modeled initial payload ' + kb(results.simulate_optimization.projected) + '.')
    return {
      model: this.model,
      finishReason: 'stop',
      message: { role: 'assistant', content: parts.join(' ') },
    }
  },
}
