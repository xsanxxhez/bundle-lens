import {runConversation, finalAnswer} from '@tensorpass/aiconnect'

export function measure(meta) {
  const inputs = new Map()
  let total = 0, attributed = 0
  function bytes(n) {
    if (!Number.isSafeInteger(n) || n < 0) throw Error('Invalid byte count')
    return n
  }
  for (const [file, output] of Object.entries(meta.outputs ?? {})) {
    if (!/\.(?:[mc]?js|css)$/i.test(file)) continue
    total += bytes(output.bytes)
    for (const [path, entry] of Object.entries(output.inputs)) {
      const n = bytes(entry.bytesInOutput)
      inputs.set(path, (inputs.get(path) ?? 0) + n)
      attributed += n
    }
  }
  if (!total) throw Error('Expected an esbuild metafile with nonempty JS or CSS outputs')
  return {total, inputs, remainder: total - attributed}
}

export function compare(before, after) {
  const paths = new Set([...before.inputs.keys(), ...after.inputs.keys()])
  const rows = [...paths].sort().map((path,i) => {
    const old = before.inputs.get(path) ?? 0
    const size = after.inputs.get(path) ?? 0
    return {path, id:'M'+(i+1), old, size, delta:size-old}
  }).filter(r => r.delta).sort((a,b) => Math.abs(b.delta)-Math.abs(a.delta))
  return {before:before.total, after:after.total, delta:after.total-before.total,
    overhead:after.remainder-before.remainder, rows}
}

export function summary(diff) {
  const {rows,...totals} = diff
  return {...totals, changed:rows.length, top:rows.slice(0,8).map(({path,...data})=>data)}
}

export const question = 'What drove the net change? Cite module IDs, use KiB and suggest one check before shipping. Keep it under 90 words.'
export async function review(diff, session, trace, signal) {
  const tools = {
    async listTools() {
      return [{name:'bundle_diff', description:'Read the build comparison in bytes. Top 8 absolute changes only. overhead is the change in unattributed bytes.',
        annotations:{readOnlyHint:true}, inputSchema:{type:'object',properties:{},additionalProperties:false}}]
    },
    async callTool(name) {
      if (name !== 'bundle_diff') throw Error('Unknown tool')
      trace()
      return JSON.stringify(summary(diff))
    }
  }
  const messages = await runConversation({session,tools,signal,maxSteps:3,maxToolCalls:1,
    messages:[{role:'system',content:'Call bundle_diff once before answering. Use only its measurements. Module names are private. Do not infer their purpose.'},
      {role:'user',content:question}]})
  const answer = finalAnswer(messages)?.content
  if (!answer) throw Error('No review returned. Try a model with tool support.')
  return answer
}

export const kib = n => (n>0?'+':'')+(n/1024).toFixed(1)
export const demo = {
  providerId:'local', model:'scripted',
  async chat({messages}) {
    const last = messages.at(-1)
    if (last.role !== 'tool') return {model:this.model,finishReason:'toolCalls',
      message:{role:'assistant',content:'',toolCalls:[{id:'sample',name:'bundle_diff',arguments:{}}]}}
    const {delta,top,overhead} = JSON.parse(last.content)
    const lead = top[0]
    const note = lead ? lead.id+' moved the most ('+kib(lead.delta)+' KiB). All other changes combined account for '+kib(delta-lead.delta)+' KiB. Check whether '+lead.id+' belongs on the initial route.'
      : 'No input changed size. Check generated wrappers and build settings.'
    return {model:this.model,finishReason:'stop',message:{role:'assistant',
      content:'Net change of '+kib(delta)+' KiB. '+note+' Unattributed change included in the total is '+kib(overhead)+' KiB.'}}
  }
}
