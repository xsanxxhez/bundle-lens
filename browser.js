import {AiConnect} from '@tensorpass/aiconnect'
import {compare,measure,summary,review,demo,question,kib} from './lens.js'
const $ = id => document.getElementById(id)
const show = (id,text) => { $(id).textContent=text }
let diff, client, pending, revision=0
show('prompt', question)
function sample(sizes) {
  const paths=['src/editor.ts','node_modules/charts/index.js','src/theme.css','src/legacy.ts','src/router.ts']
  const inputs=Object.fromEntries(paths.map((p,i)=>[p,{bytesInOutput:sizes[i]*1024}]))
  return measure({outputs:{'main.js':{bytes:sizes.reduce((a,b)=>a+b)*1024,inputs}}})
}
function render(data,label) {
  diff=data
  show('source',label+' / JS + CSS')
  show('total',kib(data.delta)+' KiB')
  show('range',(data.before/1024).toFixed(1)+' → '+(data.after/1024).toFixed(1)+' KiB emitted, uncompressed')
  show('rows',data.rows.length?'':'No module size changes.')
  for(const row of data.rows.slice(0,8)){
    const line=document.createElement('div')
    line.className='line'
    const name=document.createElement('span'), value=document.createElement('b')
    name.textContent=row.id+' · '+row.path
    value.textContent=kib(row.delta)+' KiB'
    line.append(name,value)
    const bar=document.createElement('div')
    bar.className='bar'
    bar.style.background=row.delta>0?'#ec805d':'#238779'
    bar.style.width=Math.abs(row.delta/data.rows[0].delta)*100+'%'
    $('rows').append(line,bar)
  }
  show('foot',data.rows.length+' changed inputs · '+kib(data.overhead)+' KiB unattributed change')
  show('payload',JSON.stringify(summary(data),null,2))
  $('preview').disabled=$('live').disabled=false
}
function clearReport(){
  revision++
  pending?.abort()
  diff=null
  $('preview').disabled=$('live').disabled=true
  for(const key of ['source','total','range','rows','foot','payload','answer','error']) show(key,'')
  show('status','Demo runs locally. Wallet mode shares the prompt and numeric summary with your provider.')
}
$('reset').onclick=()=>{
  clearReport()
  $('before').value=$('after').value=''
  render(compare(sample([48,0,20,36,14]),sample([56,78,24,0,12])),'SAMPLE')
}
$('before').onchange=$('after').onchange=async()=>{
  clearReport()
  const current=revision
  const files=['before','after'].map(key=>$(key).files[0])
  if(files.includes(undefined)) return show('range','Choose both metafiles to compare.')
  try{
    if(files.some(f=>f.size>10*1024*1024)) throw Error()
    const pair=await Promise.all(files.map(async f=>measure(JSON.parse(await f.text()))))
    if(current===revision) render(compare(...pair),'LOCAL FILES')
  }catch{
    if(current===revision) show('error','Choose two valid esbuild metafiles up to 10 MiB each.')
  }
}
async function run(live) {
  const current=revision
  pending=new AbortController()
  const {signal}=pending
  $('preview').disabled=$('live').disabled=true
  show('answer','')
  show('status',live?'Checking AI Wallet…':'Running local demo…')
  try {
    let session=demo
    if(live){
      client ??= new AiConnect({siteKey:globalThis.TENSORPASS_SITE_KEY || undefined})
      let state=await client.settledState(signal)
      if(state.status==='noWallet') throw Error('Install AI Wallet, then reload this tab.')
      if(state.status!=='connected'){
        await client.connect()
        state=await client.settledState(signal)
      }
      if(state.status!=='connected') throw Error('Wallet connection unavailable. Check your account and retry.')
      session=state.session
    }
    signal.throwIfAborted()
    let called=false
    const answer=await review(diff,session,()=>{called=true},signal)
    signal.throwIfAborted()
    if(!called) throw Error('No measurements requested. Try a model with tool support.')
    show('status',(live?'AI Wallet':'Scripted demo')+' · bundle_diff called')
    show('answer',answer)
  }catch(e){
    if(!signal.aborted) show('status',e.message || 'Review failed. Please retry.')
  }finally{
    if(current===revision) $('preview').disabled=$('live').disabled=false
  }
}
$('preview').onclick=()=>run(false)
$('live').onclick=()=>run(true)
$('reset').click()
