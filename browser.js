import { measure, compare, chain, scenario, evidence, review, demo, questions } from './lens.js'
import { sample } from './samples.js'
const $ = (id) => document.getElementById(id)
const text = (id, t) => ($(id).textContent = t)
const el = (tag, t, cls = '') => {
  const e = document.createElement(tag)
  e.className = cls
  if (t != null) e.textContent = t
  return e
}
const icons = {
  github:
    'M9 22v-4c-4 1-4-2-6-2m12 6v-4c0-1-.3-1.6-1-2 5-.6 7-3 7-7 0-1-.5-2-1.5-3 .4-1 .4-2.5 0-4-2 0-3 .6-4 1.5a15 15 0 0 0-7 0C7 2.5 6 2 4.5 2c-.5 2-.4 3 0 4C3.5 7 3 8 3 9c0 4 2 6.4 7 7-.7.4-1 1-1 2',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  upload: 'M12 16V3M6 9l6-6 6 6M4 15v5h16v-5',
  edit: 'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  spark: 'M10 3Q10 12 1 13Q10 13 10 22Q11 13 19 13Q11 12 10 3ZM19 1v7m-3.5-3.5h7',
  play: 'M6 4v16l13-8Z',
  wallet: 'M21 8H5a2 2 0 0 1 0-4h13v4M3 6v12q0 2 2 2h16V8m0 4h-6v4h6',
  code: 'M7 6l-6 6 6 6m10-12 6 6-6 6M14 3l-4 18',
  sliders:
    'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.3',
  close: 'M5 5l14 14M19 5 5 19',
}
for (const node of document.querySelectorAll('[data-icon]')) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', icons[node.dataset.icon])
  svg.append(path)
  for (const [key, value] of Object.entries({
    width: node.tagName === 'H2' ? 21 : 16,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.8,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': true,
  }))
    svg.setAttribute(key, value)
  node.prepend(svg)
}
let builds,
  diff,
  limit = 260 * 1024,
  selected = new Set(),
  mode = 1,
  page = 0,
  sort = 'absolute',
  direction = -1,
  client,
  controller,
  log = []
const amount = (n) => +(n / 1024).toFixed(2)
const fmt = (n) => (Math.abs(n) < 1024 && n !== 0 ? n + ' B' : amount(n) + ' KiB')
const signed = (n) => (n > 0 ? '+' : '') + fmt(n)
const tone = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '')
const kind = (r) =>
  !r.delta ? 'Unchanged' : !r.old ? 'Added' : !r.size ? 'Removed' : r.delta > 0 ? 'Grew' : 'Shrank'
const colors = {
  Added: '#6444e8',
  Grew: '#cc522b',
  Shrank: '#068778',
  Unchanged: '#546da8',
  Removed: '#a33e73',
}
const name = (r) =>
  r.path.includes('node_modules/react-dom/')
    ? 'react-dom'
    : r.path
        .replaceAll('\\', '/')
        .replace(/\/index\.[cm]?[jt]sx?$/, '')
        .split('/')
        .pop() || r.id
for (const s of document.querySelectorAll('.legend span'))
  s.style.setProperty('--tone', colors[s.textContent])
function open(title, ...nodes) {
  text('title', title)
  $('body').replaceChildren(...nodes)
  if (!$('modal').open) $('modal').showModal()
  $('modal').scrollTop = 0
}
const close = () => $('modal').close()
$('close').onclick = close
function action(label, fn, cls = 'primary') {
  const b = el('button', label, cls)
  b.onclick = fn
  return b
}
function detail(r) {
  const build = builds[(mode === 0 && r.old) || !r.size ? 0 : 1]
  const path = chain(build, r.path)
  const list = el('ol')
  for (const step of path) list.append(el('li', step))
  const chunks = el('ul')
  for (const { file, n } of build.chunks.get(r.path) ?? [])
    chunks.append(el('li', file + ' · ' + fmt(n)))
  const nodes = [
    el('code', r.path),
    el('h3', fmt(r.old) + ' → ' + fmt(r.size) + '  (' + signed(r.delta) + ')'),
    el('h4', (build === builds[0] ? 'Before' : 'After') + ' · shortest import chain'),
    path.length ? list : el('p', 'No entry path recorded in this metafile.'),
    el('h4', 'Emitted in'),
    chunks,
  ]
  if (r.delta > 0)
    nodes.push(
      action(selected.has(r.id) ? 'Undo simulated rollback' : 'Simulate rollback', () => {
        toggle(r.id)
        close()
      }),
    )
  if (r.size)
    nodes.push(
      action(
        'Open graph',
        () => {
          close()
          focusPath = r.path
          showTab(1)
        },
        '',
      ),
    )
  open(r.id + ' · ' + name(r), ...nodes)
}
function map(
  target = $('tiles'),
  mode = Array.from($('mode').children).findIndex((b) => b.getAttribute('aria-pressed') === 'true'),
) {
  target.replaceChildren()
  const key = (r) => (mode === 0 ? r.old : mode === 1 || mode === 3 ? r.size : Math.abs(r.delta))
  const sorted = (mode === 3 ? projectPlan(diff, plan).all : diff.all)
    .filter(key)
    .sort((a, b) => key(b) - key(a))
  if (!sorted.length) {
    target.append(el('p', mode === 2 ? 'No input changed size.' : 'No attributed input bytes.'))
    return
  }
  const tiles = sorted.slice(0, 39)
  if (sorted.length > 39)
    tiles.push({ other: true, weight: sorted.slice(39).reduce((sum, r) => sum + key(r), 0) })
  const weight = (r) => (r.other ? r.weight : key(r))
  // Binary partition by weight along the longer edge. All areas are proportional before gutters.
  function pack(items, x, y, w, h) {
    if (items.length > 1) {
      const total = items.reduce((sum, r) => sum + weight(r), 0)
      let n = 1,
        left = weight(items[0])
      while (
        n < items.length - 1 &&
        Math.abs(total / 2 - left - weight(items[n])) < Math.abs(total / 2 - left)
      )
        left += weight(items[n++])
      const f = left / total
      if (w > h) {
        pack(items.slice(0, n), x, y, w * f, h)
        pack(items.slice(n), x + w * f, y, w * (1 - f), h)
      } else {
        pack(items.slice(0, n), x, y, w, h * f)
        pack(items.slice(n), x, y + h * f, w, h * (1 - f))
      }
      return
    }
    const r = items[0],
      label = r.other ? 'Other inputs' : name(r)
    const b = action(
      '',
      () => (r.other ? $('search').focus() : detail(r)),
      'tile' + (w < 115 || h < 84 ? ' compact' : ''),
    )
    Object.assign(b.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' })
    b.style.setProperty('--tone', r.other ? '#686783' : colors[kind(r)])
    b.title =
      (r.other ? label : r.path) +
      ' · ' +
      fmt(weight(r)) +
      (r.other ? '' : ' · ' + kind(r) + ' ' + signed(r.delta))
    b.setAttribute('aria-label', b.title)
    const inner = el('div')
    inner.append(el('b', label))
    if (h > 57) inner.append(el('span', mode === 2 && !r.other ? signed(r.delta) : fmt(weight(r))))
    if (!r.other && h > 125 && w > 112 && r.delta && mode !== 2)
      inner.append(el('code', kind(r) + '  ' + signed(r.delta)))
    b.append(inner)
    target.append(b)
  }
  pack(tiles, 0, 0, target.clientWidth, target.clientHeight)
}
new ResizeObserver(() => map()).observe($('tiles'))
Array.from($('mode').children).forEach(
  (b, i) =>
    (b.onclick = () => {
      mode = i
      for (const item of $('mode').children) item.setAttribute('aria-pressed', String(item === b))
      map()
    }),
)
function table() {
  const search = $('search').value.toLowerCase(),
    filter = $('filter').value
  const rows = diff.all.filter(
    (r) =>
      (r.id + ' ' + r.path).toLowerCase().includes(search) &&
      (filter === 'All modules' || (filter === 'Changed' && r.delta) || filter === kind(r)),
  )
  if (sort !== 'absolute') rows.sort((a, b) => direction * (a[sort] - b[sort]))
  text('number', rows.length)
  text('rows', '')
  for (const r of rows.slice(page * 12, page * 12 + 12)) {
    const tr = el('tr'),
      first = el('td'),
      status = el('td')
    const link = action(r.path, () => detail(r), '')
    first.append(el('code', r.id), link)
    first.title = r.path
    status.append(el('span', kind(r), 'badge ' + tone(r.delta)))
    tr.append(
      first,
      status,
      el('td', fmt(r.old)),
      el('td', fmt(r.size)),
      el('td', signed(r.delta), tone(r.delta)),
      el('td', '›'),
    )
    tr.onclick = (e) => {
      if (e.target !== link) detail(r)
    }
    $('rows').append(tr)
  }
  text(
    'range',
    rows.length
      ? 1 + page * 12 + '–' + Math.min(page * 12 + 12, rows.length) + ' of ' + rows.length
      : 'No matching modules',
  )
  $('prev').disabled = !page
  $('next').disabled = (page + 1) * 12 >= rows.length
}
$('search').oninput = $('filter').onchange = () => {
  page = 0
  table()
}
$('prev').onclick = () => {
  page--
  table()
}
$('next').onclick = () => {
  page++
  table()
}
for (const b of document.querySelectorAll('[data-sort]'))
  b.onclick = () => {
    direction = sort === b.dataset.sort ? -direction : -1
    sort = b.dataset.sort
    for (const s of document.querySelectorAll('[data-sort]'))
      s.textContent =
        (s.dataset.sort === 'delta' ? 'Change' : s.textContent.split(' ')[0]) +
        (b === s ? (direction > 0 ? ' ↑' : ' ↓') : '')
    page = 0
    table()
  }
function metric(id, n) {
  const [value, unit] = fmt(n).split(' ')
  $(id).replaceChildren(
    el('span', (id === 'diff' && n > 0 ? '+' : '') + value),
    el('em', ' ' + unit),
  )
}
function toggle(id) {
  if (selected.has(id)) selected.delete(id)
  else selected.add(id)
  project()
}
function project() {
  const { margin, projected } = scenario(diff, limit, selected)
  metric('budget', limit)
  const gap = diff.after - limit
  text('gap', fmt(Math.abs(gap)) + (gap > 0 ? ' over budget' : ' available'))
  $('gap').className = tone(gap)
  for (const box of $('choices').querySelectorAll('input')) box.checked = selected.has(box.value)
  $('clear').disabled = !selected.size
  text('projection', fmt(projected))
  $('projectbar').style.width = Math.min(100, (projected / limit) * 100) + '%'
  $('projectbar').style.background = margin < 0 ? '#ec7953' : '#08977a'
  text(
    'margin',
    fmt(Math.abs(margin)) + (margin < 0 ? ' over budget' : ' headroom') + ' · Estimate',
  )
  resetReview()
  invalidateAgent()
  renderStudio()
}
function load(pair) {
  resetStudio()
  builds = pair
  diff = compare(...pair)
  graph = indexGraph(pair[1], diff)
  selected.clear()
  $('search').value = ''
  $('filter').selectedIndex = 0
  page = 0
  metric('old', diff.before)
  metric('new', diff.after)
  metric('diff', diff.delta)
  const pct = (diff.delta / diff.before) * 100
  $('diff').append(
    ' ',
    el('span', (pct > 0 ? '+' : '') + pct.toFixed(1) + '%', 'badge ' + tone(pct)),
  )
  text('counts', diff.rows.length + ' of ' + diff.all.length + ' inputs changed')
  for (const [id, n] of [
    ['oldbar', diff.before],
    ['newbar', diff.after],
  ])
    $(id).style.width = (n / Math.max(diff.before, diff.after)) * 100 + '%'
  text('choices', '')
  for (const r of diff.rows.filter((r) => r.delta > 0)) {
    const label = el('label'),
      box = el('input')
    box.type = 'checkbox'
    box.value = r.id
    box.onchange = () => toggle(r.id)
    label.title = r.path
    label.append(box, el('span', name(r) + ' · ' + r.id), el('b', signed(-r.delta)))
    $('choices').append(label)
  }
  if (!$('choices').children.length) text('choices', 'No input increases to roll back.')
  project()
  map()
  table()
}
$('clear').onclick = () => {
  selected.clear()
  project()
}
$('sample').onchange = async () => {
  if ($('sample').value === '4') {
    if (!globalThis.lensBuilds) {
      $('sample').disabled = true
      try {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script')
          script.src = 'fixture.js'
          script.onload = resolve
          script.onerror = reject
          document.head.append(script)
        })
      } catch {
        open('Build data unavailable', el('p', 'Check your connection and retry.'))
        return
      } finally {
        $('sample').disabled = false
      }
      if ($('sample').value !== '4') return
    }
    limit = 150 * 1024
    load(globalThis.lensBuilds.map(measure))
  } else {
    limit = 260 * 1024
    load(sample(+$('sample').value))
  }
}
$('edit').onclick = () => {
  const input = el('input')
  input.type = 'number'
  input.min = '0.001'
  input.step = 'any'
  input.value = limit / 1024
  input.required = true
  input.max = '1000000000'
  input.setAttribute('aria-label', 'Limit in KiB')
  const save = () => {
    if (input.reportValidity()) {
      limit = Math.round(+input.value * 1024)
      project()
      close()
    }
  }
  input.onkeydown = (e) => {
    if (e.key === 'Enter') save()
  }
  open(
    'Size budget',
    el('p', 'Maximum raw JS + CSS size in KiB. This limit applies to the whole build.'),
    input,
    action('Apply budget', save),
  )
  input.select()
}
$('import').onclick = () => {
  const fields = ['Before', 'After'].map((title) => {
    const label = el('label', title),
      input = el('input')
    input.type = 'file'
    input.accept = '.json'
    input.required = true
    label.append(input)
    return label
  })
  const error = el('p', '', 'pos')
  open(
    'Import esbuild metafiles',
    el(
      'p',
      'Run esbuild on both revisions with the same flags. Choose two JSON files up to 10 MiB each. Files stay in this tab.',
    ),
    el('pre', 'esbuild src/index.ts --bundle --metafile=meta.json'),
    ...fields,
    error,
    action('Compare builds', async (e) => {
      const button = e.currentTarget
      const files = fields.map((l) => l.lastChild.files[0])
      if (files.some((f) => !f || f.size > 10485760)) {
        error.textContent = 'Choose both files, up to 10 MiB each.'
        return
      }
      button.disabled = true
      try {
        const pair = await Promise.all(files.map(async (f) => measure(JSON.parse(await f.text()))))
        if (!button.isConnected || !$('modal').open) return
        limit = pair[0].total
        $('sample').value = '3'
        load(pair)
        close()
      } catch {
        error.textContent = 'Invalid metafile. Check JS or CSS outputs and input byte counts.'
      } finally {
        button.disabled = false
      }
    }),
  )
}
function resetReview() {
  controller?.abort()
  controller = null
  log = []
  $('preview').disabled = false
  $('live').lastChild.textContent = 'AI Wallet'
  const lead = diff.rows[0]
  text(
    'insight',
    $('focus').selectedIndex
      ? questions[$('focus').selectedIndex]
      : lead
        ? name(lead) +
          ' ' +
          (lead.delta > 0 ? 'added ' : 'shed ') +
          fmt(Math.abs(lead.delta)) +
          '. The rest of the build ' +
          (diff.delta === lead.delta
            ? 'stayed flat.'
            : (diff.delta - lead.delta > 0 ? 'grew by ' : 'shrank by ') +
              fmt(Math.abs(diff.delta - lead.delta)) +
              '.')
        : 'No module size changes detected.',
  )
  $('trace').lastChild.textContent = 'Inspect tool data'
}
$('focus').onchange = resetReview
$('trace').onclick = () =>
  open(
    'AI Connect · Tool inspector',
    el(
      'p',
      log.length
        ? 'Completed calls in execution order.'
        : 'Available read-only tool results. The demo uses a local scripted session. AI Wallet sends the fixed question and requested results to your provider. Paths stay here.',
    ),
    el('p', questions[$('focus').selectedIndex]),
    el('pre', JSON.stringify(log.length ? log : evidence(diff, limit, selected), null, 2)),
  )
async function run(live) {
  if (!enabled.has('bundle_diff') || !enabled.has('check_budget')) return showTab(5)
  resetReview()
  controller = new AbortController()
  const signal = controller.signal
  $('preview').disabled = true
  $('live').lastChild.textContent = 'Cancel'
  text('insight', live ? 'Waiting for AI Wallet…' : 'Running local SDK session…')
  try {
    let session = demo
    if (live) {
      const { AiConnect } = await import('./sdk.js')
      signal.throwIfAborted()
      client ??= new AiConnect({ siteKey: globalThis.TENSORPASS_SITE_KEY || undefined })
      let state = await client.settledState(signal)
      if (state.status === 'noWallet')
        throw Error('AI Wallet was not detected. Install it and reload, or run the scripted demo.')
      if (state.status !== 'connected') {
        signal.throwIfAborted()
        await client.connect()
        state = await client.settledState(signal)
      }
      if (state.status !== 'connected') throw Error('Could not connect. Check your wallet account.')
      session = state.session
    }
    signal.throwIfAborted()
    const result = await review(
      diff,
      session,
      (tool, data) => {
        if (signal.aborted) return
        log.push({ tool, data })
        audit.push({ source: live ? 'Wallet review' : 'Scripted review', tool, data })
        $('trace').lastChild.textContent = 'View ' + log.length + ' tool calls'
      },
      signal,
      limit,
      new Set(selected),
      $('focus').selectedIndex,
    )
    signal.throwIfAborted()
    const output = $('insight')
    output.replaceChildren(el('small', live ? 'AI Wallet' : 'Scripted session'))
    for (const part of result.split(/(\bM\d+\b)/g)) {
      const row = diff.all.find((r) => r.id === part)
      if (row) output.append(action(row.id + ' · ' + name(row), () => detail(row), 'ref'))
      else output.append(part)
    }
  } catch (error) {
    if (!signal.aborted) text('insight', error.message || 'Review failed. Try again.')
  } finally {
    if (!signal.aborted) {
      controller = null
      $('preview').disabled = false
      $('live').lastChild.textContent = 'AI Wallet'
    }
  }
}
$('preview').onclick = () => run(false)
$('live').onclick = () => {
  if (controller) {
    resetReview()
    return
  }
  if (!enabled.has('bundle_diff') || !enabled.has('check_budget')) return showTab(5)
  const link = el('a', 'Get AI Wallet ↗')
  link.href = 'https://tensorpass.app'
  link.target = '_blank'
  link.rel = 'noopener'
  open(
    'Review with AI Wallet',
    el(
      'p',
      'Your provider receives the review question and anonymous measurements. This may count toward your plan. Module paths are excluded.',
    ),
    el('p', questions[$('focus').selectedIndex]),
    el('pre', JSON.stringify(evidence(diff, limit, selected), null, 2)),
    action('Connect & review', () => {
      close()
      run(true)
    }),
    link,
  )
}
$('method').onclick = () =>
  open(
    'How it works',
    el(
      'p',
      'Samples are synthetic. Real compares the baseline and current minified JS outputs including dynamic chunks, excluding fixture data and styles. Import esbuild metafiles to inspect real builds. Input paths match exactly. Repeated contributions count across all JS and CSS outputs. Source maps are excluded.',
    ),
    el(
      'p',
      'Map area represents input bytes before gutters. Change uses absolute differences. Click any named tile to see the shortest known import chain. Unattributed byte change in this build is ' +
        signed(diff.overhead) +
        '.',
    ),
    el(
      'p',
      'The simulator subtracts selected increases while holding other bytes constant. Only a rebuild can verify the savings. The budget defaults to the previous size for imported builds.',
    ),
  )
$('export').onclick = () => {
  function save(content, type, ext) {
    const a = el('a')
    a.href = URL.createObjectURL(new Blob([content], { type }))
    a.download = 'bundle-lens.' + ext
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    close()
  }
  const data = evidence(diff, limit, selected)
  const safe = (s) => s.replace(/[^\w./@ -]/g, '_')
  const md = [
    '## Bundle Lens',
    '',
    fmt(diff.before) + ' → ' + fmt(diff.after) + ' (' + signed(diff.delta) + ')',
    '',
    'Budget ' + fmt(limit) + ' · ' + (diff.after > limit ? 'FAIL' : 'PASS'),
    '',
    '| Input | Change |',
    '|---|---:|',
    ...diff.rows.slice(0, 20).map((r) => '| ' + safe(r.path) + ' | ' + signed(r.delta) + ' |'),
    '',
    'Projected after reversing ' +
      selected.size +
      ' increases: ' +
      fmt(data.check_budget.projected) +
      ' (estimate).',
  ].join('\n')
  open(
    'Export report',
    el('p', 'Markdown contains local paths. Anonymous JSON contains only the two tool results.'),
    el('pre', md),
    action('Markdown', () => save(md, 'text/markdown', 'md')),
    action(
      'Anonymous JSON',
      () => save(JSON.stringify(data, null, 2), 'application/json', 'json'),
      '',
    ),
  )
}

import {
  indexGraph,
  projectPlan,
  timing,
  toolData,
  descriptions,
  converse,
  localAgent,
} from './studio.js'
import { fetchPR, scanPR, examplePR } from './github.js'
let suggested = '',
  tab = 0,
  graph,
  focusPath,
  plan = new Map(),
  history = [],
  audit = [],
  agentRequest,
  network = 1,
  device = 1,
  ratio = 100,
  pr,
  prRequest
const enabled = new Set(Object.keys(descriptions))
const studio = $('studio')
const tabs = [...$('tabs').children]
const option = (items, index, change) => {
  const s = el('select')
  for (const label of items) s.add(new Option(label))
  s.selectedIndex = index
  s.onchange = () => change(s.selectedIndex)
  return s
}
const box = (...nodes) => {
  const div = el('section', null, 'panel')
  div.append(...nodes)
  return div
}
const row = (...nodes) => {
  const d = el('div', null, 'row')
  d.append(...nodes)
  return d
}
function resetStudio() {
  plan.clear()
  focusPath = null
  if (mode === 3) mode = 1
  Array.from($('mode').children).forEach((b, i) =>
    b.setAttribute('aria-pressed', String(i === mode)),
  )
  if (tab !== 0 && tab !== 4) showTab(0)
}
function invalidateAgent() {
  agentRequest?.abort()
  agentRequest = null
  history = []
}
function showTab(i) {
  tab = i
  studio.hidden = !i
  $('overview').hidden = !!i
  tabs.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)))
  $('sample').hidden = i === 4
  renderStudio()
}
function renderStudio() {
  if (!tab) {
    map()
    return
  }
  studio.replaceChildren()
  ;[null, drawGraph, optimize, performanceView, githubView, agentView][tab]()
}
tabs.forEach((b, i) => (b.onclick = () => showTab(i)))
$('chatlink').onclick = () => showTab(5)
const projectedTab = action('Plan', () => {}, '')
$('mode').append(projectedTab)
projectedTab.onclick = () => {
  mode = 3
  for (const item of $('mode').children)
    item.setAttribute('aria-pressed', String(item === projectedTab))
  map()
}
function drawGraph() {
  const paths = [
    ...new Set([...graph.rows.keys(), ...graph.children.keys(), ...graph.parents.keys()]),
  ]
  if (!paths.length) {
    studio.append(box(el('p', 'No input graph available.')))
    return
  }
  focusPath ??=
    chain(builds[1], graph.candidates[0]?.path).at(-2) ?? graph.candidates[0]?.path ?? paths[0]
  const path = focusPath,
    build = builds[1],
    r = graph.rows.get(path)
  const search = el('input')
  search.placeholder = 'Find a module…'
  search.type = 'search'
  const picker = option(paths, paths.indexOf(path), (i) => choose(paths[i]))
  function choose(p) {
    focusPath = p
    renderStudio()
  }
  search.oninput = () => {
    const matches = paths.filter((p) => p.toLowerCase().includes(search.value.toLowerCase()))
    picker.replaceChildren(...matches.map((p) => new Option(p, p)))
    picker.onchange = () => choose(picker.value)
  }
  search.onkeydown = (e) => {
    if (e.key === 'Enter' && picker.value) choose(picker.value)
  }
  const surface = el('div', null, 'surface'),
    canvas = el('div', null, 'canvas')
  surface.append(canvas)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  canvas.append(svg)
  const prior = [...(graph.parents.get(path) ?? [])],
    next = [...(graph.children.get(path) ?? [])]
  const trail = chain(build, path)
  const lanes = [prior, [path], next]
  const height = Math.max(360, ...lanes.map((l) => l.length * 76 + 20))
  canvas.style.height = height + 'px'
  const cy = height / 2
  function edge(x, y, x2, y2, highlight) {
    const line = document.createElementNS(svg.namespaceURI, 'path')
    line.setAttribute(
      'd',
      'M' +
        x +
        ' ' +
        y +
        ' C' +
        (x + 54) +
        ' ' +
        y +
        ' ' +
        (x2 - 54) +
        ' ' +
        y2 +
        ' ' +
        x2 +
        ' ' +
        y2,
    )
    line.setAttribute('stroke', highlight ? '#9875ff' : '#8c98c5')
    line.setAttribute('stroke-width', highlight ? '3' : '1.5')
    line.setAttribute('fill', 'none')
    svg.append(line)
  }
  lanes.forEach((lane, i) =>
    lane.forEach((p, j) => {
      const m = graph.rows.get(p)
      const b = action(
        '',
        () => (i === 1 && m ? detail(m) : choose(p)),
        'node' + (i === 1 ? ' center' : '') + (trail.includes(p) ? ' hot' : ''),
      )
      const x = 18 + 290 * i,
        y = cy + (j - (lane.length - 1) / 2) * 76
      b.append(
        el('b', m ? name(m) : p.split('/').pop()),
        el('small', m ? m.id + ' · ' + fmt(m.size) : 'Graph only'),
      )
      b.title = p
      b.style.left = x + 'px'
      b.style.top = y - 28 + 'px'
      canvas.append(b)
      if (i === 0) edge(x + 194, y, 308, cy, trail.at(-2) === p)
      if (i === 2) edge(502, cy, x, y, false)
    }),
  )
  let zoom = 1,
    dx = 0,
    dy = 0,
    start
  function move() {
    canvas.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + zoom + ')'
  }
  function fit() {
    zoom = Math.max(0.35, Math.min(1, surface.clientWidth / 810, 400 / height))
    dx = (surface.clientWidth - 810 * zoom) / 2
    dy = 200 - cy * zoom
    move()
  }
  function scale(f) {
    const prev = zoom
    zoom = Math.max(0.25, Math.min(2.5, zoom * f))
    dx = surface.clientWidth / 2 + ((dx - surface.clientWidth / 2) * zoom) / prev
    dy = 200 + ((dy - 200) * zoom) / prev
    move()
  }
  surface.onpointerdown = (e) => {
    if (e.target.closest('button')) return
    start = [e.clientX - dx, e.clientY - dy]
    surface.setPointerCapture(e.pointerId)
  }
  surface.onpointermove = (e) => {
    if (start) {
      dx = e.clientX - start[0]
      dy = e.clientY - start[1]
      move()
    }
  }
  surface.onpointerup = surface.onpointercancel = () => (start = null)
  surface.onwheel = (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      scale(e.deltaY > 0 ? 0.9 : 1.1)
    }
  }
  const crumbs = row(el('small', 'Shortest chain'))
  for (const p of trail) crumbs.append(action(p.split('/').pop(), () => choose(p), ''))
  const card = box(
    row(el('h2', 'Import graph'), el('div', null, 'grow'), search, picker),
    el(
      'p',
      prior.length +
        ' importers → selected module → ' +
        next.length +
        ' dependencies. Drag the grid to pan. Select a neighbor to explore.',
    ),
    surface,
    row(
      action('−', () => scale(0.8), ''),
      action('Fit', fit, ''),
      action('+', () => scale(1.25), ''),
      el('code', path),
    ),
    crumbs,
  )
  if (r)
    card.append(
      row(
        action('Inspect module', () => detail(r)),
        action(
          'Optimize this module',
          () => {
            focusPath = path
            showTab(2)
          },
          '',
        ),
      ),
    )
  studio.append(card)
  fit()
}
function optimize() {
  const items = [...graph.rows.values()].sort((a, b) => b.size - a.size)
  if (!items.length) {
    studio.append(box(el('p', 'No attributed modules.')))
    return
  }
  const r = graph.rows.get(focusPath) ?? graph.candidates[0] ?? items[0]
  const picker = option(
    items.map((m) => m.id + ' · ' + m.path + ' · ' + fmt(m.size)),
    items.indexOf(r),
    (i) => {
      focusPath = items[i].path
      renderStudio()
    },
  )
  const range = el('input')
  range.type = 'range'
  range.min = 0
  range.max = 100
  range.value = plan.get(r.id) ?? 100
  const label = el('p')
  range.oninput = () =>
    (label.textContent =
      'Assume ' +
      range.value +
      '% deferred or removed · ' +
      fmt(Math.round((r.size * range.value) / 100)) +
      ' less on first load')
  range.oninput()
  const owner = [...(graph.parents.get(r.path) ?? [])]
  const pkg = r.path.split('node_modules/').at(-1)
  const spec = r.path.includes('node_modules/')
    ? pkg
        .split('/')
        .slice(0, pkg.startsWith('@') ? 2 : 1)
        .join('/')
    : r.path
  const diffCode = el(
    'pre',
    r.path.endsWith('.css')
      ? '− Global stylesheet\n+ Load route styles with the owning page'
      : '− import * as feature from ' +
          JSON.stringify(spec) +
          '\n+ const loadFeature = () => import(' +
          JSON.stringify(spec) +
          ')\n+ // Inside the interaction handler\n+ const feature = await loadFeature()',
  )
  const apply = action('Simulate optimization', () => {
    if (+range.value) plan.set(r.id, +range.value)
    else plan.delete(r.id)
    invalidateAgent()
    renderStudio()
  })
  const p = projectPlan(diff, plan)
  const left = box(
    el('h2', 'Optimization playground'),
    picker,
    el('p', owner.length + ' direct importers · ' + (owner[0] ?? 'No known importer')),
    diffCode,
    el(
      'p',
      'Illustrative refactor. Verify import paths, async handling and side effects. Enable code splitting and measure again.',
    ),
    range,
    label,
    row(
      apply,
      action(
        'Ask agent for a refactor',
        () => {
          suggested =
            'Suggest a concrete code-splitting refactor for ' +
            r.id +
            ' (' +
            r.size +
            ' bytes, ' +
            owner.length +
            ' direct importers). Use module IDs, show an illustrative diff and explain how to validate the savings.'
          showTab(5)
        },
        '',
      ),
    ),
  )
  const right = box(
    el('h2', 'Initial payload estimate'),
    el('strong', fmt(diff.after) + ' → ' + fmt(p.projected)),
    el(
      'p',
      fmt(p.savings) +
        ' potential savings · Full emitted bytes may stay unchanged. Assumes all outputs loaded initially.',
    ),
  )
  for (const [id, n] of plan) {
    const m = items.find((r) => r.id === id)
    right.append(
      row(
        el('b', name(m) + ' · ' + n + '%'),
        action(
          'Remove',
          () => {
            plan.delete(id)
            invalidateAgent()
            renderStudio()
          },
          '',
        ),
      ),
    )
  }
  const area = el('div', null, 'mini')
  right.append(
    area,
    row(
      action('View projected map', () => {
        showTab(0)
        projectedTab.click()
      }),
      action('Test network', () => showTab(3), ''),
    ),
  )
  studio.append(left, right)
  const target = $('tiles')
  area.append(target.cloneNode(false))
  area.firstChild.id = 'planTiles'
  map(area.firstChild, 3)
}
function performanceView() {
  const nets = [
    ['Slow 3G', 0.4, 400],
    ['4G', 10, 70],
    ['Wi-Fi', 50, 20],
  ]
  const devices = [
    ['Budget Android', 230],
    ['iPhone', 80],
    ['Desktop', 35],
  ]
  const [, speed, rtt] = nets[network],
    cpu = devices[device][1]
  const controls = row(
    option(
      devices.map((a) => a[0]),
      device,
      (i) => {
        device = i
        renderStudio()
      },
    ),
    option(
      nets.map((a) => a[0]),
      network,
      (i) => {
        network = i
        renderStudio()
      },
    ),
    option(
      ['Raw bytes', '50% transferred', '30% transferred'],
      [100, 50, 30].indexOf(ratio),
      (i) => {
        ratio = [100, 50, 30][i]
        renderStudio()
      },
    ),
  )
  const data = [diff.before, diff.after, projectPlan(diff, plan).projected].map((n) =>
    timing(n, speed, rtt, cpu, ratio / 100),
  )
  const total = (a) => a.reduce((n, m) => n + m, 0),
    max = Math.max(...data.map(total))
  const card = box(
    el('h2', 'Performance simulator'),
    controls,
    el(
      'p',
      'Assumptions · ' +
        speed +
        ' Mbps · ' +
        rtt +
        ' ms round trip · ' +
        cpu +
        ' ms processing per raw MiB. One cold request, serial phases. These presets are estimates, not device benchmarks.',
    ),
  )
  data.forEach((a, i) => {
    const bar = el('div', null, 'waterfall')
    a.forEach((t, j) => {
      const segment = el('i')
      segment.style.width = (100 * t) / max + '%'
      segment.title = t.toFixed(1) + ' ms'
      bar.append(segment)
    })
    card.append(
      el(
        'h3',
        ['Before', 'After', 'Optimized initial payload'][i] + ' · ' + total(a).toFixed(1) + ' ms',
      ),
      bar,
      el(
        'p',
        a
          .map((t, j) => ['Latency', 'Transfer', 'Processing'][j] + ' ' + t.toFixed(1) + ' ms')
          .join('   ·   '),
      ),
    )
  })
  card.append(
    el('strong', (total(data[1]) - total(data[2])).toFixed(1) + ' ms estimated savings'),
    action('Adjust optimization plan', () => showTab(2)),
  )
  studio.append(card)
}
function githubView() {
  const input = el('input')
  input.type = 'url'
  input.placeholder = 'https://github.com/owner/repo/pull/42'
  input.value = pr?.meta.html_url ?? ''
  const status = el(
    'p',
    'Reads public patches from GitHub without a token. Nothing is posted. Up to 300 files.',
  )
  const run = action('Analyze PR', async () => {
    prRequest?.abort()
    prRequest = new AbortController()
    run.disabled = true
    status.textContent = 'Reading public changes…'
    try {
      const response = await fetchPR(input.value, prRequest.signal)
      pr = response
      if (tab === 4) renderStudio()
    } catch (e) {
      status.textContent = e.message
    } finally {
      run.disabled = false
    }
  })
  const example = action(
    'Load example',
    () => {
      prRequest?.abort()
      pr = examplePR
      renderStudio()
    },
    '',
  )
  input.onkeydown = (e) => {
    if (e.key === 'Enter') run.click()
  }
  studio.append(box(el('h2', 'GitHub pull request'), row(input, run, example), status))
  if (!pr) return
  const { meta, files } = pr,
    findings = scanPR(files)
  const missing = files.filter((f) => !f.patch).length
  const out = box(
    el('h2', (pr === examplePR ? 'Example · ' : '#' + meta.number + ' · ') + meta.title),
    el(
      'p',
      files.length +
        ' of ' +
        meta.changed_files +
        ' files checked · ' +
        missing +
        ' missing patches · ' +
        findings.length +
        ' review signals. Text matching may miss multiline, truncated or indirect imports.',
    ),
  )
  const draft = el('textarea')
  draft.readOnly = true
  draft.value = [
    '### Bundle review',
    ...findings
      .slice(0, 20)
      .map((f) => '- ' + f.file + ':' + f.n + ' · ' + f.pkg + ' — ' + f.reason),
    'Please compare production output and confirm which dependencies load before interaction.',
  ].join('\n')
  for (const f of findings.slice(0, 40)) {
    const heading = el('b', f.file + ' · L' + f.n)
    const item = row(heading, el('small', f.reason))
    if (meta.head?.sha) {
      const a = el('a', 'Open line ↗')
      a.href =
        'https://github.com/' +
        meta.base.repo.full_name +
        '/blob/' +
        meta.head.sha +
        '/' +
        f.file.split('/').map(encodeURIComponent).join('/') +
        '#L' +
        f.n
      a.target = '_blank'
      a.rel = 'noopener'
      item.append(a)
    }
    out.append(item, el('pre', f.code))
  }
  if (findings.length > 40) out.append(el('p', 'Showing first 40 findings.'))
  out.append(el('h3', 'Review draft · editable locally'), draft)
  draft.readOnly = false
  const copy = action('Copy draft', async () => {
    try {
      await navigator.clipboard.writeText(draft.value)
      copy.textContent = 'Copied'
    } catch {
      draft.select()
      copy.textContent = 'Press Ctrl/Cmd + C'
    }
  })
  out.append(
    copy,
    el(
      'p',
      'For exact sizes, download and unzip the base and head esbuild metafiles from CI. No size is inferred from patch text.',
    ),
  )
  const fields = ['Base', 'Head'].map((t) => {
    const b = el('label', t)
    const input = el('input')
    input.type = 'file'
    input.accept = '.json'
    b.append(input)
    return b
  })
  const err = el('p')
  const comparePR = action(
    'Attach measurements',
    async () => {
      try {
        const pair = await Promise.all(
          fields.map(async (field) => {
            const file = field.lastChild.files[0]
            if (!file || file.size > 10485760) throw Error()
            return measure(JSON.parse(await file.text()))
          }),
        )
        if (!out.isConnected) return
        const d = compare(...pair)
        draft.value +=
          '\n\nLocal esbuild comparison (user-supplied pair): ' +
          fmt(d.before) +
          ' → ' +
          fmt(d.after) +
          ' (' +
          signed(d.delta) +
          ').'
        comparePR.disabled = true
        out.append(
          action('Explore measured builds', () => {
            limit = d.before
            $('sample').value = '3'
            showTab(0)
            load(pair)
          }),
        )
        err.textContent = 'Measurements added to the draft. Confirm the files match this PR.'
      } catch {
        err.textContent = 'Select two valid esbuild metafiles, up to 10 MiB each.'
      }
    },
    '',
  )
  out.append(row(...fields), comparePR, err)
  studio.append(out)
}
function agentView() {
  const data = toolData(diff, builds[1], graph, limit, selected, plan)
  const chat = el('div', null, 'transcript')
  for (const m of history) {
    const item = el('div', null, 'bubble ' + m.role)
    item.append(el('small', m.role === 'user' ? 'You' : m.source))
    for (const part of m.content.split(/(\bM\d+\b)/g)) {
      const r = diff.all.find((v) => v.id === part)
      if (r && m.role === 'assistant')
        item.append(action(part + ' · ' + name(r), () => detail(r), ''))
      else item.append(part)
    }
    chat.append(item)
  }
  const question = el('textarea')
  question.value = suggested
  suggested = ''
  question.maxLength = 1200
  question.placeholder = 'Can I get under budget? Explain the import chain for M5.'
  const status = el(
    'p',
    agentRequest
      ? 'Waiting for the provider…'
      : 'Scripted mode uses local rules. AI Wallet uses your provider.',
  )
  const historyForModel = history.slice(-6).map(({ role, content }) => ({ role, content }))
  const send = async (live, prompt) => {
    if (agentRequest) return
    const request = new AbortController()
    agentRequest = request
    const signal = request.signal
    const source = live ? 'AI Wallet' : 'Scripted'
    const entry = { source, question: prompt, calls: [], state: 'Pending' }
    audit.push(entry)
    const allowed = new Set(enabled)
    status.textContent = 'Connecting…'
    buttons.replaceChildren(
      action('Cancel', () => {
        request.abort()
        agentRequest = null
        renderStudio()
      }),
    )
    try {
      let session = localAgent
      if (live) {
        const { AiConnect } = await import('./sdk.js')
        signal.throwIfAborted()
        client ??= new AiConnect({ siteKey: globalThis.TENSORPASS_SITE_KEY || undefined })
        let state = await client.settledState(signal)
        if (state.status === 'noWallet')
          throw Error('AI Wallet not detected. Install it and open on HTTPS or localhost.')
        if (state.status !== 'connected') {
          signal.throwIfAborted()
          await client.connect()
          state = await client.settledState(signal)
        }
        if (state.status !== 'connected') throw Error('Wallet unavailable.')
        session = state.session
      }
      signal.throwIfAborted()
      const answer = await converse({
        session,
        history: historyForModel,
        question: prompt,
        data,
        enabled: allowed,
        signal,
        trace: (tool, result) => {
          signal.throwIfAborted()
          entry.calls.push({ tool, arguments: {}, result })
          status.textContent = 'Read ' + tool + '…'
        },
      })
      signal.throwIfAborted()
      entry.state = 'Complete'
      history.push(
        { role: 'user', content: prompt },
        {
          role: 'assistant',
          content: answer,
          source: source + ' · ' + entry.calls.length + ' calls',
        },
      )
      agentRequest = null
      if (tab === 5) renderStudio()
    } catch (e) {
      entry.state = signal.aborted ? 'Cancelled' : 'Failed'
      if (!signal.aborted) {
        agentRequest = null
        status.textContent = e.message
        buttons.replaceChildren(local, wallet)
      }
    }
  }
  function start(live) {
    if (!enabled.size) {
      status.textContent = 'Enable at least one tool.'
      return
    }
    const prompt = question.value.trim() || 'Run a full performance review with all enabled tools.'
    if (!live) return send(false, prompt)
    const payload = {
      history: historyForModel,
      question: prompt,
      availableResults: Object.fromEntries([...enabled].map((k) => [k, data[k]])),
    }
    open(
      'Confirm AI Wallet request',
      el(
        'p',
        'Your text and recent conversation are shared as written. Check for private details. Tool data uses IDs only. Provider usage may count against your plan.',
      ),
      el('pre', JSON.stringify(payload, null, 2)),
      action('Send to my provider', () => {
        close()
        send(true, prompt)
      }),
    )
  }
  const local = action('Run scripted demo', () => start(false), '')
  const wallet = action('Ask AI Wallet', () => start(true))
  const buttons = row(local, wallet)
  if (agentRequest)
    buttons.replaceChildren(
      action('Cancel', () => {
        agentRequest?.abort()
        agentRequest = null
        renderStudio()
      }),
    )
  question.onkeydown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') start(true)
  }
  const clear = action(
    'Clear chat',
    () => {
      invalidateAgent()
      renderStudio()
    },
    '',
  )
  const left = box(
    row(el('h2', '✦ Performance agent'), el('div', null, 'grow'), clear),
    chat,
    question,
    buttons,
    status,
  )
  const right = box(
    el('h2', 'Privacy & tools'),
    el(
      'p',
      'Read-only access. Paths stay local. Changes to tool permissions clear chat context. The audit log remains in memory.',
    ),
  )
  for (const [key, desc] of Object.entries(descriptions)) {
    const label = el('label', null, 'permission'),
      check = el('input')
    check.type = 'checkbox'
    check.checked = enabled.has(key)
    check.onchange = () => {
      if (check.checked) enabled.add(key)
      else enabled.delete(key)
      invalidateAgent()
      resetReview()
      renderStudio()
    }
    label.append(check, el('code', key), el('small', desc))
    right.append(label)
  }
  right.append(
    row(
      action(
        'Request log (' + audit.length + ')',
        () =>
          open(
            'Session audit',
            el('pre', JSON.stringify(audit, null, 2)),
            action('Clear log', () => {
              audit = []
              close()
              renderStudio()
            }),
          ),
        '',
      ),
      action(
        'Preview tool data',
        () =>
          open(
            'Enabled tools',
            el(
              'pre',
              JSON.stringify(Object.fromEntries([...enabled].map((k) => [k, data[k]])), null, 2),
            ),
          ),
        '',
      ),
    ),
  )
  studio.append(left, right)
  chat.scrollTop = chat.scrollHeight
}
$('theme').onclick = () => {
  const dark = document.documentElement.classList.toggle('dark')
  text('theme', dark ? '☀' : '☾')
  try {
    localStorage.setItem('lens-theme', dark ? 'dark' : 'light')
  } catch {}
}
try {
  if (localStorage.getItem('lens-theme') === 'dark') $('theme').click()
} catch {}
$('commands').onclick = () => {
  const field = el('input')
  field.placeholder = 'Find a command…'
  const list = el('div', null, 'commands')
  const commands = [
    ...tabs.map((b, i) => [b.textContent + '   ' + (i + 1), () => showTab(i)]),
    ['Import builds', () => $('import').click()],
    ['Toggle theme', () => $('theme').click()],
    ['Export report', () => $('export').click()],
  ]
  field.oninput = () =>
    list.replaceChildren(
      ...commands
        .filter(([t]) => t.toLowerCase().includes(field.value.toLowerCase()))
        .map(([t, fn]) =>
          action(
            t,
            () => {
              close()
              fn()
            },
            '',
          ),
        ),
    )
  field.onkeydown = (e) => {
    if (e.key === 'Enter') list.firstChild?.click()
  }
  field.oninput()
  open('Commands', field, list)
  field.focus()
}
document.addEventListener('keydown', (e) => {
  if ($('modal').open) return
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    $('commands').click()
    return
  }
  if (e.target.matches('input,textarea,select') || e.metaKey || e.ctrlKey || e.altKey) return
  if (/^[1-6]$/.test(e.key)) showTab(+e.key - 1)
  if (e.key === '/') {
    e.preventDefault()
    showTab(0)
    $('search').focus()
  }
})
load(sample(0))
showTab(0)
