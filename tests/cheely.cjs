const fs=require('fs'),{JSDOM}=require('jsdom'),assert=require('assert/strict'),root='./',read=f=>fs.readFileSync(root+f,'utf8'),handler=require('../api/inquiry.js');
const tick=()=>new Promise(r=>setImmediate(r)),host='www.cheelyslawnandlandscape.com',url='https://'+host;
const stats={pages:0,calls:0,forms:0,estimates:0,emails:0};
function setup(f,origin=url){
 const w=new JSDOM(read(f),{url:origin+'/'+f,runScripts:'outside-only',pretendToBeVisual:true}).window;
 w.matchMedia=()=>({matches:false,addEventListener(){}});w.HTMLElement.prototype.scrollIntoView=()=>{};
 w.document.addEventListener('click',e=>{if(e.target.closest('a'))e.preventDefault()});
 w.document.querySelectorAll('script').forEach(el=>el.remove());
 w.eval(read('site-metrics.js'));w.eval(read('site-metrics.js'));return w;
}
function ev(w,n){return (w.dataLayer||[]).filter(x=>x[1]===n).length}
async function run(){
for(const f of fs.readdirSync(root).filter(x=>x.endsWith('.html'))){
 const w=setup(f),d=w.document;await tick();stats.pages++;assert.equal(read(f).split('src="/site-metrics.js"').length,2);
 assert.equal(d.scripts.length,0);d.querySelector('aside button').click();assert.equal(d.scripts.length,2);assert(d.querySelector('[src*="G-5HEW36Q7C3"]'));assert(d.querySelector('[src*="zvlrttmtv4"]'));
 for(let [selector,e,key]of [['a[href^="tel:"]','phone_click','calls'],['a[href^="mailto:"]','email_click','emails']]){
  for(let a of d.querySelectorAll(selector)){if(key==='calls')assert.equal(a.href,'tel:+14783188185');let was=ev(w,e);(a.querySelector('svg')||a).dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true}));assert.equal(ev(w,e),was+1);stats[key]++}
 }
 for(let a of d.querySelectorAll('a'))if(/get estimate/i.test(a.textContent)){let was=ev(w,'estimate_click');a.click();assert.equal(ev(w,'estimate_click'),was+1);stats.estimates++}
 assert.equal(ev(w,'generate_lead'),0);for(let f of d.forms){assert(f.hasAttribute('data-clarity-mask'));stats.forms++}await tick()
}
for(let mode of ['on','decline','fail','off','preview','trap']){
 let origin=mode==='preview'?'https://cheelys-preview.vercel.app':url,w=setup('contact.html',origin),d=w.document;
 const env={VERCEL_ENV:'production',INQUIRY_DELIVERY:mode==='off'?'off':'on',INQUIRY_TO:'owner@example.com',SMTP_PASS:'local-test-only'};
 let sends=0,requests=0;
 const api=handler.createHandler({env,send:async()=>{sends++;if(mode==='fail')throw Error('test')},log:()=>{}});
 w.fetch=async(path,o={})=>{assert.equal(path,'/api/inquiry');let res={setHeader(){},end(t){this.payload=JSON.parse(t)}};if(o.method==='POST')requests++;
 await api({method:o.method||'GET',headers:{origin,host,'sec-fetch-site':'same-origin','content-type':'application/json'},body:o.body?JSON.parse(o.body):undefined},res);
 return {ok:res.statusCode===200,json:async()=>res.payload}};
 w.eval(read('assets/site.js'));await tick();
 if(mode==='preview'){assert.equal(d.scripts.length,0);assert(!d.querySelector('aside'))}
 else d.querySelectorAll('aside button')[mode==='decline'?1:0].click()
 let form=d.forms[0];for(let [k,v] of Object.entries({name:'QA Example',email:'test@example.com',phone:'4785550148',services:'trees'}))form.elements.namedItem(k).value=v;
 if(mode==='trap')form.elements.namedItem('cheely_ref').value='bot';
 form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick()
 assert.equal(ev(w,'generate_lead'),0);assert(!d.querySelector('.rv-mail').href.includes('test@example.com'));assert.equal(requests,0)
 let btn=d.querySelector('.rv-actions button:first-child');
 if(['off','preview'].includes(mode))assert(!btn);else{assert(btn);btn.click();btn.click();await tick();assert.equal(requests,1)}
 assert.equal(sends,['on','decline','fail'].includes(mode)?1:0);assert.equal(ev(w,'generate_lead'),mode==='on'?1:0);assert.equal((w.clarity?.q||[]).filter(x=>x[1]==='inquiry_accepted').length,mode==='on'?1:0)
 assert(!/478555|test@example|QA Example|trees/.test(JSON.stringify(w.dataLayer||[])));await tick();console.log('PASS',mode)
}
console.log(stats)
}
run().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})
