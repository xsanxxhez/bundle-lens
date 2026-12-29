import { build } from 'esbuild'
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises'
const read = (path) => readFile(path, 'utf8')
await mkdir('dist', { recursive: true })
const common = { entryPoints: ['browser.js'], bundle: true, minify: true }
const { metafile } = await build({
  ...common,
  metafile: true,
  outdir: 'dist',
  entryNames: 'app',
  chunkNames: 'sdk-[hash]',
  splitting: true,
  format: 'esm',
})
// Walk static imports only. Dynamic chunks remain in the full report.
const initial = {}
function visit(path) {
  if (initial[path]) return
  const output = metafile.outputs[path]
  initial[path] = output
  for (const edge of output.imports)
    if (!edge.external && edge.kind !== 'dynamic-import') visit(edge.path)
}
visit('dist/app.js')
for (const [path, value] of Object.entries(metafile.inputs)) {
  if (path.includes('/Users/') || path.startsWith('/') || /^[a-z]:/i.test(path))
    throw Error('Use relative input paths')
  metafile.inputs[path] = {
    imports: value.imports.filter((i) => !i.external).map((i) => ({ path: i.path })),
  }
}
await writeFile('dist/current.json', JSON.stringify(metafile))
await writeFile('dist/initial.json', JSON.stringify({ outputs: initial }))
const pair = [JSON.parse(await read('baseline.json')), metafile]
const payload = 'globalThis.lensBuilds=' + JSON.stringify(pair).replaceAll('<', '\\u003c') + ';'
await writeFile('dist/fixture.js', payload)
await copyFile('style.css', 'dist/style.css')
const html = await read('index.html')
await writeFile(
  'dist/index.html',
  html
    .replace('<script src="fixture.js"></script>', '')
    .replace('<script src="app.js">', '<script type="module" src="app.js">'),
)
const { outputFiles } = await build({ ...common, write: false })
const css = await read('style.css'),
  js = outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')
await writeFile(
  'dist/standalone.html',
  html
    .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + css + '</style>')
    .replace('<script src="fixture.js"></script>', () => '<script>' + payload + '</script>')
    .replace('<script src="app.js"></script>', () => '<script>' + js + '</script>'),
)
