(() => {
 'use strict';
 const [host,ga,clarityId]=["www.cheelyslawnandlandscape.com", "G-5HEW36Q7C3", "zvlrttmtv4"];
 if(location.protocol!=='https:' || location.hostname!==host || window.siteMetricsInstalled || navigator.globalPrivacyControl || navigator.doNotTrack==='1')return;
 const excluded=()=>/^\/(admin|account|login|register|signup|dashboard|saved|settings|auth|reset|checkout|preview|api|private|profile|match|invite|payment|application|forms?)(\/|$)/i.test(location.pathname);
 if(excluded())return;
 window.siteMetricsInstalled=true;
 const key='optional-metrics-v1', privacy='https://privacy.microsoft.com/privacystatement';
 let choice,loaded=false,seen='',widget,panel;
 try{choice=localStorage.getItem(key)}catch{}
 const allowed=()=>!excluded()&&choice==='yes'&&!navigator.globalPrivacyControl&&navigator.doNotTrack!=='1';
 function tag(){(window.dataLayer ||= []).push(arguments)}
 function insert(url){const s=document.createElement('script');s.src=url;s.async=true;s.referrerPolicy='no-referrer';document.head.appendChild(s)}
 const cleanPath=()=>/^\/(?:[a-zA-Z0-9_-]{1,64}\/?)*(?:\.html)?$/.test(location.pathname)&&!/[0-9]{7}/.test(location.pathname)?location.pathname:'/other';
 const context=()=>({page_location:location.origin+cleanPath(),page_referrer:'',page_title:host});
 function mask(){document.querySelectorAll('form:not([data-clarity-mask]),[contenteditable=true]:not([data-clarity-mask])').forEach(f=>f.setAttribute('data-clarity-mask','true'))}
 function start(){
  if(!allowed()||loaded)return;
  loaded=true;seen=location.pathname;
  window.gtag=tag;
  tag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
  tag('js',new Date());
  tag('set',context());
  tag('config',ga,{...context(),allow_google_signals:false,allow_ad_personalization_signals:false});
  insert('https://www.googletagmanager.com/gtag/js?id='+ga);
  if(clarityId&&!window.clarity&&!location.search&&!location.hash&&cleanPath()!=='/other'){
    mask();new MutationObserver(mask).observe(document.body,{childList:true,subtree:true});
    window.clarity=function(){(window.clarity.q ||= []).push(arguments)};
    window.clarity('consentv2',{analytics_Storage:'granted',ad_Storage:'denied'});
    insert('https://www.clarity.ms/tag/'+clarityId);
  }
 }
 function send(name,placement){
  if(!loaded||!allowed())return;
  try{tag('event',name,{send_to:ga,...context(),link_placement:placement});if(clarityId)window.clarity?.('event',name==='generate_lead'?'inquiry_accepted':name)}catch{}
 }
 function route(){
  if(excluded()){if(loaded)location.reload();return}
  if(allowed()&&loaded&&seen!==location.pathname){seen=location.pathname;tag('event','page_view',{...context(),send_to:ga})}
 }
 function choose(yes){
  choice=yes?'yes':'no';try{localStorage.setItem(key,choice)}catch{}
  panel.remove();
  if(yes){start();return}
  if(!loaded)return;
  window['ga-disable-'+ga]=true;
  tag('consent','update',{analytics_storage:'denied'});
  if(clarityId&&window.clarity){window.clarity('consentv2',{analytics_Storage:'denied',ad_Storage:'denied'});window.clarity('stop')}
  document.cookie.split(';').forEach(c=>{let n=c.split('=')[0].trim();if(/^(_ga($|_)|_clck$|_clsk$)/.test(n))for(let d of ['',host,host.replace(/^www\./,'')])document.cookie=n+'=;Max-Age=0;path=/'+(d?';domain='+d:'')});
  location.reload()
 }
 function show(){
  if(panel?.isConnected)return;
  panel=document.createElement('aside');panel.setAttribute('aria-label','Analytics preferences');
  Object.assign(panel.style,{position:'fixed',bottom:'16px',left:'14px',maxWidth:'min(395px, calc(100vw - 28px))',maxHeight:'65vh',overflowY:'auto',padding:'17px',boxSizing:'border-box',borderRadius:'12px',background:'#fff',color:'#192937',font:'14px/1.45 system-ui,sans-serif',zIndex:'2147483000',boxShadow:'0 4px 28px #14253633',border:'1px solid #cdd7e0',textAlign:'left'});
  panel.textContent='Allow Google Analytics'+(clarityId?' and Microsoft Clarity session recordings':'')+' to measure visits, link clicks and inquiries using cookies? You can change this in Analytics preferences.'+(clarityId?'':' This site also uses Microsoft Clarity with cookie storage disabled.');
  const links=document.createElement('div');panel.append(links);
  for(const [label,url] of [['Google privacy','https://policies.google.com/technologies/partner-sites'],['Microsoft privacy',privacy]]){
   const a=document.createElement('a');a.href=url;a.textContent=label;a.target='_blank';a.rel='noreferrer';Object.assign(a.style,{color:'#234f75',fontSize:'13px',textDecoration:'underline',marginRight:'14px'});links.append(a)
  }
  for(let yes of [true,false]){const b=document.createElement('button');b.type='button';b.textContent=yes?'Allow analytics':'Decline';b.onclick=()=>choose(yes);Object.assign(b.style,{background:yes?'#183b50':'#eef3f6',color:yes?'#fff':'#183b50',font:'600 14px system-ui',padding:'10px 16px',borderRadius:'6px',border:'none',margin:'12px 8px 0 0',cursor:'pointer'});panel.append(b)}
  document.body.append(panel)
 }
 function init(){
  widget=document.createElement('button');widget.type='button';widget.textContent='Analytics preferences';widget.onclick=show;
  Object.assign(widget.style,{background:'#f4f7f9',color:'#23465b',font:'13px system-ui',textDecoration:'underline',display:'block',border:0,cursor:'pointer',padding:'9px 14px',width:'100%',textAlign:'center'});
  document.body.append(widget);
  if(!choice)show();else start();
  document.addEventListener('click',ev=>{
    const a=ev.target?.closest?.('a[href]');if(!a)return;
    let name=({'tel:':'phone_click','mailto:':'email_click','sms:':'sms_click'})[a.protocol];
    if(!name&&a.origin===location.origin&&(a.hash==='#estimate'||/get estimate/i.test(a.textContent)))name='estimate_click';
    if(!name&&a.origin===location.origin&&(/\/contact(?:\.html)?\/?$/.test(a.pathname)||/^#(contact|estimate|quote|network-assessment|bid-invitations)$/.test(a.hash)))name='contact_click';
    if(name)send(name,a.closest('header,nav')?'header':a.closest('footer')?'footer':a.closest('#network-assessment')?'assessment':'body')
  },true);
  window.addEventListener('site:inquiry-accepted',()=>send('generate_lead','form'));
  window.addEventListener('popstate',route);
  for(let k of ['pushState','replaceState']){let fn=history[k];history[k]=function(){const result=fn.apply(this,arguments);route();return result}}
  window.addEventListener('storage',e=>{if(e.key===key&&e.newValue!=='yes'&&loaded)location.reload()})
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
