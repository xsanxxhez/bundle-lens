export function prEndpoint(url) {
  const match =
    /^https:\/\/github\.com\/([\w-]+)\/([\w.-]+)\/pull\/([1-9]\d*)(?:\/files)?\/?(?:[?#].*)?$/.exec(
      url.trim(),
    )
  if (!match || ['.', '..'].includes(match[2]))
    throw Error('Enter a public github.com/owner/repo/pull/123 URL.')
  return 'https://api.github.com/repos/' + match.slice(1, 3).join('/') + '/pulls/' + match[3]
}
export async function fetchPR(url, signal) {
  const endpoint = prEndpoint(url)
  async function get(suffix) {
    const response = await fetch(endpoint + suffix, {
      signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    })
    if (!response.ok)
      throw Error(
        response.status === 403 || response.status === 429
          ? 'GitHub rate limit or access restriction. Try later.'
          : 'GitHub returned ' + response.status + '. Check the public PR link.',
      )
    return response.json()
  }
  const meta = await get('')
  const files = []
  for (let page = 1; page <= 3; page++) {
    const more = await get('/files?per_page=100&page=' + page)
    files.push(...more)
    if (more.length < 100) break
  }
  return { meta, files }
}
export function scanPR(files) {
  const findings = []
  for (const file of files) {
    const manifest = /(^|\/)package\.json$/.test(file.filename)
    if (!file.patch || (!manifest && !/\.[cm]?[jt]sx?$/.test(file.filename))) continue
    let line = 0,
      section = ''
    const removed = new Set(
      file.patch
        .split('\n')
        .filter((l) => l.startsWith('-'))
        .map((l) => l.slice(1).trim()),
    )
    for (const raw of file.patch.split('\n')) {
      const h = raw.match(/^@@ .*?\+(\d+)/)
      if (h) {
        line = Number(h[1])
        section = ''
        continue
      }
      if (!/^[+ ]/.test(raw)) continue
      const n = line++,
        code = raw.slice(1).trim()
      const key = code.match(/^"([\w]+)"\s*:\s*\{/)
      if (key) section = key[1]
      if (code.startsWith('}')) section = ''
      if (!raw.startsWith('+') || removed.has(code)) continue
      const pkg = manifest ? code.match(/^"([^"]+)"\s*:\s*"([^"]+)"/) : null
      const imp =
        !manifest &&
        code.match(
          /^(?:import\s+(?!type\b)(?:.*?from\s*)?|export\s+.*?from\s*|(?:.*?=\s*)?require\s*\(\s*)['"]([^'"]+)/,
        )
      if (
        pkg &&
        (!section || /dependencies$/i.test(section)) &&
        /^(?:[@\w.-]+\/)?[\w.-]+$/.test(pkg[1]) &&
        !['version', 'name', 'description', 'type', 'license', 'main'].includes(pkg[1])
      )
        findings.push({
          file: file.filename,
          n,
          code,
          reason: section ? section + ' change' : 'Possible dependency change · verify section',
          pkg: pkg[1],
        })
      if (imp && !imp[1].startsWith('.') && !imp[1].startsWith('node:'))
        findings.push({
          file: file.filename,
          n,
          code,
          pkg: imp[1],
          reason: 'Static import · verify initial route cost',
        })
    }
  }
  return findings
}
export const examplePR = {
  meta: { title: 'Add dashboard charts', changed_files: 2 },
  files: [
    {
      filename: 'package.json',
      patch: '@@ -4,2 +4,3 @@\n "dependencies": {\n+  "recharts": "^3.0.0"\n }',
    },
    {
      filename: 'src/pages/analytics.tsx',
      patch: '@@ -1,1 +1,2 @@\n import React from "react"\n+import { LineChart } from "recharts"',
    },
  ],
}
