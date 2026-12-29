import { readFileSync } from 'node:fs'
import { compare, measure, summary } from './lens.js'
try {
  const [before, after, budget, ...rest] = process.argv.slice(2)
  const limit = Math.round(Number(budget) * 1024)
  if (!before || !after || !Number.isSafeInteger(limit) || limit <= 0 || rest.length)
    throw Error('Usage: node cli.js before.json after.json <budget-KiB>')
  const read = (file) => measure(JSON.parse(readFileSync(file, 'utf8')))
  const report = summary(compare(read(before), read(after)))
  const pass = report.after <= limit
  console.log(JSON.stringify({ ...report, limit, pass }, null, 2))
  if (!pass) process.exitCode = 1
} catch (e) {
  console.error(e.message)
  process.exitCode = 2
}
