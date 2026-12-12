// Modern Refined UI Overhaul — per-driver gated via MDS_CONFIG.features.uiOverhaul
// Default enabled only for Jak Stewart; controllable for other drivers via Admin controls.
(function(root){
 'use strict';
 const DEFAULT_ON_USERS=['Jak Stewart'];
 const OMARCHY_OWNER='Jak Stewart';
 const PREF_KEY='mds_ui_overhaul'; // 'on' or 'off' personal toggle (only honoured when driver has Admin access)
 const STAGES=['startTime','timeOnSite','timeOffSite','endTime'];
 const STAGE_LABELS=['Start work','Arrived on site','Leaving site','Finish work'];
 const WEEKLY_TARGET_HOURS=40;

 function read(key){try{return typeof localStorage!=='undefined'?localStorage.getItem(key):null}catch(_){return null}}
 function write(key,val){try{if(typeof localStorage==='undefined')return;val==null?localStorage.removeItem(key):localStorage.setItem(key,val)}catch(_){}}

 function accessList(cfg){
  const list=cfg?.features?.uiOverhaul;
  return Array.isArray(list)?list:DEFAULT_ON_USERS;
 }

 function hasAccess(userName,cfg){
  const u=String(userName||'').trim();
  if(!u)return false;
  return accessList(cfg||root.MDS_CONFIG).includes(u);
 }

 function isEnabled(userName,cfg,prefOverride){
  if(!hasAccess(userName,cfg))return false;
  const pref=prefOverride!==undefined?prefOverride:read(PREF_KEY);
  if(pref==='off')return false;
  return true;
 }

 function parseHours(text){
  const s=String(text||'').trim();
  if(!s||s==='—'||s==='-')return 0;
  const hm=/(\d+)\s*h(?:r|rs?)?\s*(\d+)\s*m/i.exec(s);
  if(hm)return Number(hm[1])+Number(hm[2])/60;
  const dec=/(\d+(?:\.\d+)?)/.exec(s);
  return dec?Number(dec[1]):0;
 }

 function initials(name){
  const parts=String(name||'').trim().split(/\s+/).filter(Boolean);
  if(!parts.length)return 'MD';
  return (parts[0][0]+(parts.length>1?parts[parts.length-1][0]:'')).toUpperCase();
 }

 function canUseOmarchy(userName){
  return String(userName||'').trim()===OMARCHY_OWNER;
 }

 const api={DEFAULT_ON_USERS,OMARCHY_OWNER,PREF_KEY,hasAccess,isEnabled,canUseOmarchy,parseHours,initials,refresh:()=>{}};
 if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
 root.MDSUiOverhaul=api;
 if(!root.document)return;

 const doc=root.document;
 const html=doc.documentElement;

 const ICONS={
  timesheet:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  van:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17h4V5H2v12h3"/><path d="M14 9h4l4 4v4h-3"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>',
  holiday:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
  expenses:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8M8 11h8M8 15h5"/></svg>',
  admin:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  milestones:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>',
  ai:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 4.7L18.5 9.5l-4.6 1.8L12 16l-1.9-4.7L5.5 9.5l4.6-1.8L12 3z"/><path d="M5 17l.8 1.9L7.7 19.7l-1.9.8L5 22l-.8-1.5-1.9-.8 1.9-.8L5 17z"/><path d="M19 15l.7 1.5 1.5.7-1.5.7-.7 1.5-.7-1.5-1.5-.7 1.5-.7.7-1.5z"/></svg>',
  palette:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-5-4.5-8.6-10-8.6z"/></svg>',
  logout:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
  chev:'<svg class="uio-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
  arch:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5C10.9 5.2 10.1 7.1 8.8 9.8c.8.8 1.8 1.6 3.3 2.5-1.7-.7-2.8-1.4-3.7-2.1-1.6 3.3-3.4 6.8-5.4 10.8 2.6-1.5 4.8-2.4 6.8-2.7-.1-.5-.2-1-.2-1.6 0-1.9 1-3.4 2.4-3.4s2.4 1.5 2.4 3.4c0 .6-.1 1.1-.2 1.6 2 .3 4.2 1.2 6.8 2.7-1.1-2.2-2.1-4.1-3-6-1-.8-2-1.7-3.8-2.5 1.3.4 2.2.8 3 1.2C14.7 8.4 13.7 6.3 12 2.5Z"/></svg>',
 };

 const SHORT_LABELS={
  timesheet:'Timesheet',
  van:'Van Check',
  holiday:'Holiday',
  expenses:'Expenses',
  milestones:'Milestones',
  ai:'AI',
  admin:'Admin',
 };

 const THEME_DOTS=[
  ['forest','#70e39d','Forest'],
  ['paper','#245dcc','Paper'],
  ['navy','#95b8ff','Midnight'],
  ['sand','#486345','Sand'],
  ['arcade','#a8f06b','8-bit'],
  ['pacman','#ffe600','Pac-Man'],
  ['omarchy','linear-gradient(135deg,#7aa2f7,#bb9af7)','Omarchy'],
 ];

 function currentUser(){
  const auth=read('ts_auth_user')||'';
  if(auth)return auth;
  const loginSel=doc.getElementById('loginName');
  return loginSel&&loginSel.value?loginSel.value:'';
 }

 function sectionOptions(){
  const sel=doc.getElementById('sectionSelect');
  if(!sel)return [];
  return Array.from(sel.options).map(o=>({
   value:o.value,
   label:SHORT_LABELS[o.value]||o.textContent.trim(),
   fullLabel:o.textContent.trim(),
  }));
 }

 function selectSection(value){
  const sel=doc.getElementById('sectionSelect');
  if(!sel)return;
  if(sel.value!==value){
   sel.value=value;
   if(typeof root.switchSection==='function')root.switchSection(value);
   else sel.dispatchEvent(new Event('change',{bubbles:true}));
  }
  syncNavigation();
 }

 function buildAvatar(container,userName){
  container.replaceChildren();
  const slug=root.MDS_DRIVERS?.portraits?.[userName];
  if(slug){
   const img=doc.createElement('img');
   img.src='./driver-avatars/'+slug+'.png';
   img.alt='';
   img.onerror=()=>{container.textContent=initials(userName)};
   container.append(img);
  }else{
   container.textContent=initials(userName);
  }
 }

 function ensureHeaderUI(){
  const header=doc.querySelector('#mds-app > header');
  if(!header)return;

  // Brand lockup
  const brand=header.querySelector('.header-brand');
  if(brand&&!brand.querySelector('.uio-brand-lockup')){
   const company=brand.querySelector('.header-company');
   if(company){
    const lockup=doc.createElement('div');
    lockup.className='uio-brand-lockup';
    const mark=doc.createElement('div');
    mark.className='uio-brand-mark uio-only';
    mark.setAttribute('aria-hidden','true');
    mark.textContent='MD';
    const textWrap=doc.createElement('div');
    textWrap.className='uio-brand-text';
    const sub=doc.createElement('span');
    sub.className='uio-section-subtitle uio-only';
    sub.id='uio-section-subtitle';
    company.before(lockup);
    textWrap.append(company,sub);
    lockup.append(mark,textWrap);
   }
  }

  // Inline section pills (top bar on all screen sizes)
  let pills=header.querySelector('.uio-section-pills');
  if(!pills){
   pills=doc.createElement('nav');
   pills.className='uio-section-pills uio-only';
   pills.setAttribute('aria-label','Sections');
   brand?.after(pills);
  }

  // Omarchy Waybar live clock chip
  let wbClock=header.querySelector('.uio-waybar-clock');
  if(!wbClock){
   wbClock=doc.createElement('div');
   wbClock.className='uio-waybar-clock uio-only';
   wbClock.id='uio-waybar-clock';
   wbClock.innerHTML='<span class="uio-waybar-dot" aria-hidden="true"></span><span id="uio-wb-time">00:00:00</span>';
   pills?.after(wbClock);
  }

  // User profile pill + popover menu
  let menuWrap=header.querySelector('.uio-user-menu-wrap');
  if(!menuWrap){
   menuWrap=doc.createElement('div');
   menuWrap.className='uio-user-menu-wrap uio-only';
   menuWrap.innerHTML=
    '<button type="button" class="uio-user-trigger" id="uio-user-trigger" aria-haspopup="menu" aria-expanded="false">'
     +'<span class="uio-avatar" id="uio-hdr-avatar"></span>'
     +'<span class="uio-user-name" id="uio-hdr-name"></span>'
     +ICONS.chev
    +'</button>'
    +'<div class="uio-user-popover" id="uio-user-popover" role="menu" hidden>'
     +'<div class="uio-pop-head">'
      +'<span class="uio-avatar" id="uio-pop-avatar"></span>'
      +'<div class="uio-pop-meta"><strong id="uio-pop-name"></strong><span id="uio-pop-role">M D Smiths</span></div>'
     +'</div>'
     +'<div class="uio-quick-themes" id="uio-quick-themes" role="group" aria-label="Quick theme switcher"></div>'
     +'<button type="button" class="uio-pop-item" id="uio-pop-milestones" role="menuitem">'+ICONS.milestones+'<span>Milestones &amp; stats</span></button>'
     +'<button type="button" class="uio-pop-item" id="uio-pop-ai" role="menuitem" hidden>'+ICONS.ai+'<span>AI Assistant</span></button>'
     +'<button type="button" class="uio-pop-item" id="uio-pop-appearance" role="menuitem">'+ICONS.palette+'<span>Appearance &amp; layout</span></button>'
     +'<button type="button" class="uio-pop-item" id="uio-pop-admin" role="menuitem" hidden>'+ICONS.admin+'<span>Admin controls</span></button>'
     +'<button type="button" class="uio-pop-item uio-danger" id="uio-pop-logout" role="menuitem">'+ICONS.logout+'<span>Sign out</span></button>'
    +'</div>';
   header.append(menuWrap);

   const trigger=doc.getElementById('uio-user-trigger');
   const pop=doc.getElementById('uio-user-popover');
   const closePop=()=>{pop.hidden=true;trigger.setAttribute('aria-expanded','false')};

   trigger.addEventListener('click',e=>{
    e.stopPropagation();
    const open=pop.hidden;
    pop.hidden=!open;
    trigger.setAttribute('aria-expanded',String(open));
   });
   doc.addEventListener('click',e=>{if(!pop.hidden&&!menuWrap.contains(e.target))closePop()});
   doc.addEventListener('keydown',e=>{if(e.key==='Escape'&&!pop.hidden)closePop()});

   // Quick theme dots
   const dotsHost=doc.getElementById('uio-quick-themes');
   for(const [themeId,color,label] of THEME_DOTS){
    const dot=doc.createElement('button');
    dot.type='button';
    dot.className='uio-theme-dot';
    dot.dataset.uioTheme=themeId;
    dot.title=label;
    dot.setAttribute('aria-label',label+' theme');
    dot.style.background=color;
    dot.addEventListener('click',()=>{
     if(themeId==='omarchy'&&!canUseOmarchy(read('ts_auth_user')||''))return;
     const target=doc.querySelector('#app-theme-dialog [data-theme="'+themeId+'"]');
     if(target)target.click();
     else{
      html.dataset.appTheme=themeId;
      try{
       const saved=JSON.parse(read('mds_appearance_v1')||'{}')||{};
       saved.theme=themeId;
       write('mds_appearance_v1',JSON.stringify(saved));
      }catch(_){}
     }
     syncThemeDots();
     refresh();
    });
    dotsHost.append(dot);
   }

   doc.getElementById('uio-pop-milestones').addEventListener('click',()=>{
    closePop();
    selectSection('milestones');
   });
   doc.getElementById('uio-pop-ai').addEventListener('click',()=>{
    closePop();
    selectSection('ai');
   });
   doc.getElementById('uio-pop-appearance').addEventListener('click',()=>{
    closePop();
    const dlg=doc.getElementById('app-theme-dialog');
    if(dlg&&typeof dlg.showModal==='function')dlg.showModal();
    else doc.getElementById('app-theme-button')?.click();
   });
   doc.getElementById('uio-pop-admin').addEventListener('click',()=>{
    closePop();
    selectSection('admin');
   });
   doc.getElementById('uio-pop-logout').addEventListener('click',()=>{
    closePop();
    if(typeof root.doLogout==='function')root.doLogout();
    else doc.querySelector('.logout-btn')?.click();
   });
  }

  // Clean up any legacy bottom nav if present
  doc.getElementById('uio-bottom-nav')?.remove();

  html.dataset.uioNav='ready';
 }

 function syncThemeDots(){
  const cur=html.dataset.appTheme||'forest';
  const allowOmarchy=canUseOmarchy(read('ts_auth_user')||'');
  doc.querySelectorAll('.uio-theme-dot').forEach(dot=>{
   if(dot.dataset.uioTheme==='omarchy')dot.hidden=!allowOmarchy;
   dot.setAttribute('aria-pressed',String(dot.dataset.uioTheme===cur));
  });
 }

 let lastNavSig='';
 function syncNavigation(){
  if(html.dataset.uiOverhaul!=='on')return;
  ensureHeaderUI();
  const sel=doc.getElementById('sectionSelect');
  const opts=sectionOptions();
  const current=sel?sel.value:'timesheet';
  const authUser=read('ts_auth_user')||'';
  const isOmarchy=html.dataset.appTheme==='omarchy';

  // Brand mark & subtitle (Arch/Omarchy rice mode vs standard)
  const mark=doc.querySelector('.uio-brand-mark');
  if(mark){
   if(isOmarchy&&mark.dataset.mode!=='omarchy'){mark.dataset.mode='omarchy';mark.innerHTML=ICONS.arch}
   else if(!isOmarchy&&mark.dataset.mode!=='std'){mark.dataset.mode='std';mark.textContent='MD'}
  }
  const sub=doc.getElementById('uio-section-subtitle');
  const activeOpt=opts.find(o=>o.value===current);
  if(sub&&activeOpt){
   sub.textContent=isOmarchy?'~/'+current:activeOpt.fullLabel;
  }

  // Rebuild top section pills only when option list, selection, or theme mode changes
  const sig=JSON.stringify([opts.map(o=>o.value),current,isOmarchy]);
  if(sig!==lastNavSig){
   lastNavSig=sig;
   const pills=doc.querySelector('.uio-section-pills');
   if(pills){
    pills.replaceChildren();
    opts.forEach((opt,idx)=>{
     const btn=doc.createElement('button');
     btn.type='button';
     btn.className='uio-sec-pill';
     if(opt.value===current)btn.setAttribute('aria-current','page');
     btn.innerHTML=isOmarchy
      ?'<span class="uio-ws-num">'+(idx+1)+'</span><span>'+opt.label.toLowerCase()+'</span>'
      :(ICONS[opt.value]||ICONS.timesheet)+'<span>'+opt.label+'</span>';
     btn.addEventListener('click',()=>selectSection(opt.value));
     pills.append(btn);
    });
   }
  }

  // Sync user profile pill
  const firstName=authUser?authUser.split(/\s+/)[0]:'';
  const hdrName=doc.getElementById('uio-hdr-name');
  const popName=doc.getElementById('uio-pop-name');
  const popRole=doc.getElementById('uio-pop-role');
  const adminBtn=doc.getElementById('uio-pop-admin');
  const aiBtn=doc.getElementById('uio-pop-ai');
  if(hdrName&&hdrName.textContent!==firstName)hdrName.textContent=firstName;
  if(popName&&popName.textContent!==authUser)popName.textContent=authUser||'Not signed in';
  const isAdmin=opts.some(o=>o.value==='admin');
  if(popRole)popRole.textContent=isAdmin?'Admin · Modern UI':'Modern UI';
  if(adminBtn)adminBtn.hidden=!isAdmin;
  if(aiBtn)aiBtn.hidden=!opts.some(o=>o.value==='ai');

  const hdrAv=doc.getElementById('uio-hdr-avatar');
  const popAv=doc.getElementById('uio-pop-avatar');
  if(hdrAv&&hdrAv.dataset.user!==authUser){hdrAv.dataset.user=authUser;buildAvatar(hdrAv,authUser)}
  if(popAv&&popAv.dataset.user!==authUser){popAv.dataset.user=authUser;buildAvatar(popAv,authUser)}
  syncThemeDots();
 }

 // ── QUICK START STEPPER, DAY STRIP PROGRESS & TOTALS HERO PROGRESS ────────
 function syncQuickStart(){
  if(html.dataset.uiOverhaul!=='on')return;
  const quick=doc.querySelector('.quickstart');
  if(!quick)return;

  let prog=quick.querySelector('.uio-qs-progress');
  if(!prog){
   prog=doc.createElement('div');
   prog.className='uio-qs-progress uio-only';
   prog.innerHTML=
    '<div class="uio-qs-prog-head"><span id="uio-qs-step-label">Ready to start</span><strong id="uio-qs-step-count">0 / 4</strong></div>'
    +'<div class="uio-qs-track">'
     +'<div class="uio-qs-seg"></div><div class="uio-qs-seg"></div><div class="uio-qs-seg"></div><div class="uio-qs-seg"></div>'
    +'</div>';
   const anchor=quick.querySelector('.next-step-block')||quick.querySelector('.qs-stages');
   if(anchor)anchor.before(prog);
  }

  let draft={};
  try{draft=JSON.parse(read('mds_qs_draft')||'{}')||{}}catch(_){}
  let done=0;
  let nextIdx=-1;
  STAGES.forEach((field,i)=>{
   const stamped=!!draft[field];
   if(stamped)done++;
   else if(nextIdx===-1)nextIdx=i;
  });

  const lbl=doc.getElementById('uio-qs-step-label');
  const cnt=doc.getElementById('uio-qs-step-count');
  if(lbl)lbl.textContent=nextIdx===-1?'All 4 shift times recorded':'Next: '+STAGE_LABELS[nextIdx];
  if(cnt)cnt.textContent=done+' / 4';

  const segs=prog.querySelectorAll('.uio-qs-seg');
  segs.forEach((seg,i)=>{
   seg.classList.toggle('done',!!draft[STAGES[i]]);
   seg.classList.toggle('current',i===nextIdx);
  });

  STAGES.forEach((field,i)=>{
   const card=quick.querySelector('.qs-stage[data-field="'+field+'"]');
   if(card)card.classList.toggle('uio-stage-next',i===nextIdx);
  });
 }

 function syncDayStrip(){
  if(html.dataset.uiOverhaul!=='on')return;
  const pills=doc.querySelectorAll('#logStrip .day-pill');
  pills.forEach(pill=>{
   const hrsEl=pill.querySelector('.dp-hrs');
   const h=parseHours(hrsEl?hrsEl.textContent:'');
   const fill=h>0?Math.min(1,Math.max(0.18,h/8)):0;
   pill.style.setProperty('--uio-day-fill',fill.toFixed(2));
  });
 }

 function syncTotalsProgress(){
  if(html.dataset.uiOverhaul!=='on')return;
  const hero=doc.getElementById('logTotals');
  if(!hero||!hero.children.length)return;
  const netVal=hero.querySelector('.totals-hero-box.net .th-value');
  if(!netVal)return;
  const hrs=parseHours(netVal.textContent);
  const pct=Math.min(100,Math.round((hrs/WEEKLY_TARGET_HOURS)*100));

  let box=hero.querySelector('.uio-week-progress');
  if(!box){
   box=doc.createElement('div');
   box.className='uio-week-progress uio-only';
   box.innerHTML=
    '<div class="uio-wp-head"><span>Weekly progress ('+WEEKLY_TARGET_HOURS+'h target)</span><strong class="uio-wp-val"></strong></div>'
    +'<div class="uio-wp-bar"><div class="uio-wp-fill"></div></div>';
   hero.append(box);
  }
  const valEl=box.querySelector('.uio-wp-val');
  const fillEl=box.querySelector('.uio-wp-fill');
  const txt=hrs.toFixed(1).replace(/\.0$/,'')+'h · '+pct+'%';
  if(valEl&&valEl.textContent!==txt)valEl.textContent=txt;
  if(fillEl)fillEl.style.setProperty('--uio-wp-pct',pct+'%');
 }

 // ── OMARCHY TERMINAL WINDOW CHROME & WAYBAR CLOCK ─────────────────────────
 function ensureTermBar(el,title,tag){
  if(!el||el.querySelector(':scope > .uio-term-bar'))return;
  const bar=doc.createElement('div');
  bar.className='uio-term-bar uio-only';
  bar.setAttribute('aria-hidden','true');
  bar.innerHTML=
   '<span class="uio-term-dots"><i></i><i></i><i></i></span>'
   +'<span class="uio-term-title"><b>jak@omarchy</b>:~/'+title+'</span>'
   +'<span class="uio-term-tag">['+tag+']</span>';
  el.prepend(bar);
 }

 let wbTimer=null;
 function tickWaybarClock(){
  const el=doc.getElementById('uio-wb-time');
  if(!el)return;
  const d=new Date();
  const p=n=>String(n).padStart(2,'0');
  el.textContent=p(d.getHours())+':'+p(d.getMinutes())+':'+p(d.getSeconds());
 }

 function syncTerminalChrome(){
  const isOmarchy=html.dataset.uiOverhaul==='on'&&html.dataset.appTheme==='omarchy';
  if(!isOmarchy){
   if(wbTimer){clearInterval(wbTimer);wbTimer=null}
   return;
  }
  tickWaybarClock();
  if(!wbTimer)wbTimer=setInterval(tickWaybarClock,1000);

  const quick=doc.querySelector('.quickstart');
  if(quick){
   ensureTermBar(quick,'timesheet/quick-start','zsh');
   if(!quick.querySelector('.uio-term-prompt')){
    const pr=doc.createElement('div');
    pr.className='uio-term-prompt uio-only';
    pr.setAttribute('aria-hidden','true');
    pr.innerHTML='<span class="uio-tp-user">jak@omarchy</span><span class="uio-tp-path">~/timesheet</span><span class="uio-tp-sym">❯</span><span class="uio-tp-cmd">./shift</span><span class="uio-tp-flag">--live</span><span class="uio-tp-cursor"></span>';
    const hdr=quick.querySelector('.qs-header');
    if(hdr)hdr.before(pr);
   }
  }

  const hero=doc.getElementById('logTotals');
  if(hero&&hero.children.length)ensureTermBar(hero,'timesheet/weekly-totals','btop');

  doc.querySelectorAll('#mds-app .card').forEach(card=>{
   const h2=card.querySelector('h2');
   const slug=(h2?h2.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''):'panel')||'panel';
   ensureTermBar(card,'mds/'+slug,'tty1');
  });
 }

 // ── APPEARANCE DIALOG SEGMENTED CONTROLS + PERSONAL TOGGLE ────────────────
 function buildSegmentedControl(selectId,shortMap){
  const sel=doc.getElementById(selectId);
  if(!sel||sel.dataset.uioSeg==='1')return;
  sel.dataset.uioSeg='1';
  sel.classList.add('uio-hidden-select');

  const group=doc.createElement('div');
  group.className='uio-seg-group uio-only';
  group.setAttribute('role','group');

  const sync=()=>{
   group.querySelectorAll('.uio-seg-btn').forEach(b=>{
    b.setAttribute('aria-pressed',String(b.dataset.val===sel.value));
   });
  };

  Array.from(sel.options).forEach(opt=>{
   const btn=doc.createElement('button');
   btn.type='button';
   btn.className='uio-seg-btn';
   btn.dataset.val=opt.value;
   btn.textContent=shortMap[opt.value]||opt.textContent.trim();
   btn.addEventListener('click',()=>{
    sel.value=opt.value;
    sel.dispatchEvent(new Event('change',{bubbles:true}));
    sync();
   });
   group.append(btn);
  });

  sel.addEventListener('change',sync);
  sel.after(group);
  sync();
 }

 function syncAppearanceDialog(){
  const dialog=doc.getElementById('app-theme-dialog');
  if(!dialog)return;

  buildSegmentedControl('app-layout-select',{dashboard:'Dashboard',focus:'Focus',compact:'Compact'});
  buildSegmentedControl('app-view-select',{auto:'Auto',phone:'Phone',unfolded:'Fold',desktop:'Desktop'});

  const authUser=read('ts_auth_user')||'';
  const allowed=hasAccess(authUser);
  const omarchyAllowed=canUseOmarchy(authUser);

  // Exclusive Omarchy theme option (Jak Stewart only)
  const optsWrap=dialog.querySelector('.app-theme-options');
  if(optsWrap){
   let omBtn=optsWrap.querySelector('[data-theme="omarchy"]');
   if(!omBtn){
    omBtn=doc.createElement('button');
    omBtn.type='button';
    omBtn.dataset.theme='omarchy';
    omBtn.innerHTML='<span class="theme-colour" aria-hidden="true"></span>Omarchy';
    omBtn.addEventListener('click',()=>{
     if(!canUseOmarchy(read('ts_auth_user')||''))return;
     html.dataset.appTheme='omarchy';
     try{
      const saved=JSON.parse(read('mds_appearance_v1')||'{}')||{};
      saved.theme='omarchy';
      write('mds_appearance_v1',JSON.stringify(saved));
     }catch(_){}
     dialog.querySelectorAll('[data-theme]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.theme==='omarchy')));
     syncThemeDots();
     refresh();
    });
    optsWrap.append(omBtn);
   }
   omBtn.hidden=!omarchyAllowed;
   omBtn.setAttribute('aria-pressed',String(html.dataset.appTheme==='omarchy'));
  }

  let row=dialog.querySelector('.uio-pref');
  if(!row){
   row=doc.createElement('div');
   row.className='sd-pref uio-pref';
   row.innerHTML='<span>Modern UI overhaul<small>Sleek glass surfaces, navigation &amp; shift stepper</small></span><button type="button" class="sd-switch" role="switch" aria-label="Enable Modern UI overhaul"></button>';
   dialog.append(row);
   row.querySelector('.sd-switch').addEventListener('click',()=>{
    write(PREF_KEY,isEnabled(read('ts_auth_user')||'')?'off':'on');
    refresh();
   });
  }
  row.hidden=!allowed;
  const sw=row.querySelector('.sd-switch');
  if(sw)sw.setAttribute('aria-checked',String(isEnabled(authUser)));
 }

 // ── MAIN REFRESH LOOP ─────────────────────────────────────────────────────
 function refresh(){
  const u=currentUser();
  const on=isEnabled(u);
  if(on)html.dataset.uiOverhaul='on';
  else delete html.dataset.uiOverhaul;

  if(html.dataset.appTheme==='omarchy'&&!canUseOmarchy(u)){
   html.dataset.appTheme='forest';
  }

  syncAppearanceDialog();
  if(!on)return;
  syncNavigation();
  syncQuickStart();
  syncDayStrip();
  syncTotalsProgress();
  syncTerminalChrome();
 }

 api.refresh=refresh;

 let scheduled=false;
 function scheduleRefresh(){
  if(scheduled)return;
  scheduled=true;
  requestAnimationFrame(()=>{scheduled=false;refresh()});
 }

 function boot(){
  refresh();

  const secSel=doc.getElementById('sectionSelect');
  if(secSel)secSel.addEventListener('change',scheduleRefresh);

  const loginSel=doc.getElementById('loginName');
  if(loginSel)loginSel.addEventListener('change',scheduleRefresh);

  doc.addEventListener('click',e=>{
   if(e.target.closest?.('.qs-stage,#next-time-step,#qsResetBtn,#qsSaveBtn,#app-theme-dialog [data-theme]')){
    setTimeout(scheduleRefresh,30);
   }
  },true);
  doc.addEventListener('change',e=>{
   if(e.target.closest?.('.quickstart,#sectionSelect,#loginName')){
    setTimeout(scheduleRefresh,30);
   }
  },true);

  const obs=new MutationObserver(scheduleRefresh);
  const app=doc.getElementById('mds-app')||doc.body;
  obs.observe(app,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  const htmlObs=new MutationObserver(scheduleRefresh);
  htmlObs.observe(html,{attributes:true,attributeFilter:['data-app-theme','data-app-layout','data-app-view']});

  root.addEventListener('storage',scheduleRefresh);
  root.addEventListener('mds-entry-saved',scheduleRefresh);
 }

 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',boot,{once:true});
 else boot();
 root.addEventListener('load',scheduleRefresh);
})(typeof window==='undefined'?globalThis:window);
