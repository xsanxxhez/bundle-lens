import test from 'node:test'
import assert from 'node:assert/strict'
import {measure,compare,summary,review,demo} from './lens.js'
const chunk = n => ({bytes:n+1, inputs:{'private.ts':{bytesInOutput:n}}})
const a = measure({outputs:{'a.js':chunk(1024),'b.css':chunk(2),'a.js.map':chunk(999)}})
const b = measure({outputs:{'x.mjs':chunk(2050)}})
const diff = compare(a,b)
test('counts repeated contributions and excludes maps',()=>{
  assert.equal(a.total,1028)
  assert.equal(diff.rows[0].delta,1024)
  assert.equal(diff.delta,1023)
  assert.equal(diff.overhead,-1)
})
test('rejects invalid data',()=>{
  for (const meta of [{},{outputs:{'a.js':chunk(-1)}}]) assert.throws(()=>measure(meta))
})
test('redacts paths and runs the actual SDK tool loop',async()=>{
  assert.ok(!JSON.stringify(summary(diff)).includes('private'))
  let calls=0
  assert.match(await review(diff,demo,()=>calls++),/M1/)
  assert.equal(calls,1)
})
test('unchanged build',async()=>{
  assert.match(await review(compare(a,a),demo,()=>{}),/No input/)
})
