import { measure } from './lens.js'
const files = [
  ['src/main.ts', 8, 8],
  ['src/pages/analytics.tsx', 16, 24],
  ['node_modules/recharts/index.js', 0, 78, 1],
  ['node_modules/react-dom/client.js', 58, 58],
  ['src/editor.ts', 46, 46],
  ['src/theme.css', 20, 24],
  ['node_modules/date-fns/index.js', 18, 16, 1],
  ['node_modules/react/index.js', 14, 14],
  ['src/router.ts', 12, 12],
  ['src/search.ts', 10, 10],
  ['src/icons.ts', 6, 6],
  ['node_modules/legacy-plot/index.js', 36, 0, 1],
]
export function sample(index) {
  return [1, 2].map((side) => {
    const inputs = {},
      outputs = {}
    files.forEach(([path, b, a, p = 0], i) => {
      const n =
        side === 1
          ? b
          : index === 1
            ? [8, 20, 0, 58, 18, 16, 8, 14, 12, 10, 6, 0][i]
            : index === 2
              ? b
              : a
      if (!n) return
      const file = path.endsWith('.css') ? 'app.css' : 'app.js'
      const output = (outputs[file] ??= { bytes: 0, inputs: {}, entryPoint: files[0][0] })
      inputs[path] ??= { imports: [] }
      if (i) inputs[files[p][0]].imports.push({ path })
      output.bytes += n * 1024
      output.inputs[path] = { bytesInOutput: n * 1024 }
    })
    return measure({ inputs, outputs })
  })
}
