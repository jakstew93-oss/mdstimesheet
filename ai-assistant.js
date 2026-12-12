// AI Assistant: offline natural-language shift parser, timesheet Q&A, sanity checker,
// and optional Google Gemini API chat. Per-driver gated via MDS_CONFIG.features.aiAssistant.
(function(root){
 'use strict';

 const DEFAULT_USERS=['Jak Stewart'];
 const KEY_STORAGE='mds_ai_gemini_key_v1';
 const EMP_KEY='timesheet_employee';
 const AUTH_KEY='ts_auth_user';

 function accessList(cfg){
  const list=cfg?.features?.aiAssistant;
  return Array.isArray(list)?list:DEFAULT_USERS;
 }

 function hasAccess(userName,cfg){
  const u=String(userName||'').trim();
  if(!u)return false;
  return accessList(cfg||root.MDS_CONFIG).includes(u);
 }

 function dateISO(d){
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 }

 function normalizeTime(hStr,mStr,ampm){
  let h=Number(hStr);
  const m=mStr?Number(mStr):0;
  if(!Number.isFinite(h)||!Number.isFinite(m)||m<0||m>59)return null;
  const ap=String(ampm||'').toLowerCase();
  if(ap==='pm'&&h<12)h+=12;
  if(ap==='am'&&h===12)h=0;
  if(h<0||h>23)return null;
  return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');
 }

 // Parse natural-language shift descriptions like:
 // "Today, job 4512, van AB21 XYZ, start 6:30, on site 8, off site 4:15pm, finish 5:30pm, night away"
 function parseShiftPrompt(text,now){
  const s=String(text||'').trim();
  if(!s)return null;
  const lower=s.toLowerCase();
  const baseDate=now instanceof Date?new Date(now.getTime()):new Date();

  // Must look like a shift entry (mentions job/van/shift/start/on site/finish/holiday or a time range)
  const looksLikeShift=/\b(job|van|reg|start|left|on\s*site|off\s*site|finish|finished|end|night\s*away|food|holiday|hol)\b/i.test(s)
   ||/\b\d{1,2}(:\d{2})?\s*(am|pm)?\s*(to|til|till|-)\s*\d{1,2}(:\d{2})?\s*(am|pm)?\b/i.test(s);
  if(!looksLikeShift)return null;
  // Don't hijack Q&A questions like "how many hours" or "when was I last on job 4512"
  if(/^(how|when|what|which|why|check|summari|search|find|who|can|do i)\b/i.test(lower))return null;

  // Date
  let entryDate=dateISO(baseDate);
  if(/\byesterday\b/i.test(lower)){
   const d=new Date(baseDate.getTime());d.setDate(d.getDate()-1);entryDate=dateISO(d);
  }else if(/\btomorrow\b/i.test(lower)){
   const d=new Date(baseDate.getTime());d.setDate(d.getDate()+1);entryDate=dateISO(d);
  }else{
   const isoM=/\b(\d{4}-\d{2}-\d{2})\b/.exec(s);
   if(isoM)entryDate=isoM[1];
   else{
    const dmyM=/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(s);
    if(dmyM){
     const dd=String(dmyM[1]).padStart(2,'0');
     const mm=String(dmyM[2]).padStart(2,'0');
     const yyyy=dmyM[3]?(dmyM[3].length===2?'20'+dmyM[3]:dmyM[3]):String(baseDate.getFullYear());
     entryDate=`${yyyy}-${mm}-${dd}`;
    }
   }
  }

  // Job number
  let jobNumber='';
  const jobM=/\bjob\s*(?:no\.?|number|#)?\s*[:#-]?\s*([a-z0-9-]{2,14})\b/i.exec(s)
   ||/#([a-z0-9-]{2,14})\b/i.exec(s);
  if(jobM)jobNumber=jobM[1].toUpperCase();

  // Vehicle reg (UK format or after van/reg)
  let vehicleReg='';
  const regExplicit=/\b(?:van|reg|vehicle)\s*(?:no\.?|number)?\s*[:#-]?\s*([a-z]{2}\d{2}\s*[a-z]{3})\b/i.exec(s);
  const regUk=/\b([a-z]{2}\d{2}\s*[a-z]{3})\b/i.exec(s);
  const regHit=regExplicit||regUk;
  if(regHit){
   const compact=regHit[1].toUpperCase().replace(/\s+/g,'');
   vehicleReg=compact.slice(0,4)+' '+compact.slice(4);
  }

  // Flags
  const food=/\b(night\s*away|nights\s*away|food|overnight|staying\s*away)\b/i.test(lower);
  const hol=/\b(holiday|annual\s*leave|day\s*off)\b/i.test(lower);

  // Labeled times
  const timePat='(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)?';
  const pickLabeled=re=>{
   const m=re.exec(s);
   return m?normalizeTime(m[1],m[2],m[3]):null;
  };
  let startTime=pickLabeled(new RegExp('(?:start|started|left|leave|from)\\s*(?:at)?\\s*'+timePat,'i'));
  let timeOnSite=pickLabeled(new RegExp('(?:on\\s*site|arrived|site)\\s*(?:at)?\\s*'+timePat,'i'));
  let timeOffSite=pickLabeled(new RegExp('(?:off\\s*site|left\\s*site)\\s*(?:at)?\\s*'+timePat,'i'));
  let endTime=pickLabeled(new RegExp('(?:finish|finished|end|home|back)\\s*(?:at)?\\s*'+timePat,'i'));

  // Pair pattern like "on site 8 til 4:15" or "7:30 to 5pm"
  const onSitePair=new RegExp('on\\s*site\\s*'+timePat+'\\s*(?:to|til|till|until|-)\\s*'+timePat,'i').exec(s);
  if(onSitePair){
   timeOnSite=timeOnSite||normalizeTime(onSitePair[1],onSitePair[2],onSitePair[3]);
   timeOffSite=timeOffSite||normalizeTime(onSitePair[4],onSitePair[5],onSitePair[6]);
  }
  if(!startTime&&!endTime){
   const rangeM=new RegExp('\\b'+timePat+'\\s*(?:to|til|till|until|-)\\s*'+timePat,'i').exec(s);
   if(rangeM){
    let h1=Number(rangeM[1]),h2=Number(rangeM[4]);
    const ap1=rangeM[3],ap2=rangeM[6];
    // Heuristic: "8 til 4:15" with no am/pm -> 4:15 is 16:15
    const t1=normalizeTime(h1,rangeM[2],ap1);
    let t2=normalizeTime(h2,rangeM[5],ap2);
    if(!ap2&&h2<h1&&h2>=1&&h2<=11)t2=normalizeTime(h2+12,rangeM[5],null);
    startTime=t1;
    endTime=t2;
   }
  }

  // Heuristic for afternoon finish/off-site without am/pm when earlier than startTime
  const toMins=t=>{if(!t)return null;const [h,m]=t.split(':').map(Number);return h*60+m};
  const sm=toMins(startTime);
  if(sm!=null){
   if(timeOnSite&&toMins(timeOnSite)<sm){
    const h=Number(timeOnSite.slice(0,2));
    if(h>=1&&h<=11&&!/\bam\b/i.test(s))timeOnSite=normalizeTime(h+12,timeOnSite.slice(3),null);
   }
   if(timeOffSite&&toMins(timeOffSite)<(toMins(timeOnSite)||sm)){
    const h=Number(timeOffSite.slice(0,2));
    if(h>=1&&h<=11)timeOffSite=normalizeTime(h+12,timeOffSite.slice(3),null);
   }
   if(endTime&&toMins(endTime)<(toMins(timeOffSite)||toMins(timeOnSite)||sm)){
    const h=Number(endTime.slice(0,2));
    if(h>=1&&h<=11)endTime=normalizeTime(h+12,endTime.slice(3),null);
   }
  }

  if(!jobNumber&&!vehicleReg&&!startTime&&!endTime&&!hol)return null;
  return {
   date:entryDate,
   jobNumber,
   vehicleReg,
   startTime:startTime||'',
   timeOnSite:timeOnSite||'',
   timeOffSite:timeOffSite||'',
   endTime:endTime||'',
   food,
   hol
  };
 }

 function allEntriesFromWeeks(weeksMap){
  const list=[];
  Object.entries(weeksMap||{}).forEach(([week,bucket])=>{
   (Array.isArray(bucket?.entries)?bucket.entries:[]).forEach(e=>{
    if(e)list.push({...e,_week:week});
   });
  });
  return list.sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.startTime||'').localeCompare(a.startTime||''));
 }

 function hmToMins(t){
  const m=/^(\d{1,2}):(\d{2})$/.exec(String(t||'').trim());
  return m?Number(m[1])*60+Number(m[2]):null;
 }

 function entryMins(e){
  if(!e||e.hol)return 0;
  const a=hmToMins(e.startTime),b=hmToMins(e.endTime);
  if(a==null||b==null)return 0;
  const d=b-a;return d<0?d+1440:d;
 }

 function defaultBreakFor(m){return m>=720?60:(m>=360?30:0)}

 // Answer common timesheet queries locally without needing an API key.
 function answerLocalQuery(prompt,context){
  const text=String(prompt||'').trim();
  const lower=text.toLowerCase();
  const weeksMap=context?.weeksMap||{};
  const selectedWeek=context?.selectedWeek||'';
  const now=context?.now instanceof Date?context.now:new Date();
  const breakFor=typeof context?.breakFor==='function'?context.breakFor:defaultBreakFor;

  // 1. Shift parser
  const parsed=parseShiftPrompt(text,now);
  if(parsed){
   return {
    type:'shift',
    shift:parsed,
    text:'I parsed that shift for you — tap **Fill into Log Form** below to load it in.'
   };
  }

  const entries=allEntriesFromWeeks(weeksMap);

  // 2. Check / audit current week
  if(/\b(check|audit|sanity|errors?|problems?|mistakes?)\b/i.test(lower)){
   const weekEntries=(weeksMap[selectedWeek]?.entries)||[];
   if(!weekEntries.length){
    return {type:'text',text:`No entries logged yet for week ending ${selectedWeek||'this week'}.`};
   }
   const notes=[];
   if(typeof root.MDSTools?.checkEntries==='function'&&selectedWeek){
    const probs=root.MDSTools.checkEntries(weekEntries,selectedWeek);
    probs.forEach(p=>notes.push(`• ${p.label}: ${p.message}`));
   }
   weekEntries.forEach(e=>{
    const m=entryMins(e);
    if(!e.hol&&m>=780&&!e.food){
     notes.push(`• ${e.date||'Entry'} (Job ${e.jobNumber||'—'}): ${Math.round(m/60*10)/10}h shift with Night Away unticked — double check if you stayed out.`);
    }
   });
   if(!notes.length){
    return {type:'text',text:`✅ Week ending ${selectedWeek} looks clean (${weekEntries.length} entr${weekEntries.length===1?'y':'ies'}, no issues spotted).`};
   }
   return {type:'text',text:`Here’s what I spotted for week ending ${selectedWeek}:\n${notes.join('\n')}`};
  }

  // 3. Weekly summary for boss / WhatsApp
  if(/\b(summari[sz]e|summary|boss|whatsapp|report)\b/i.test(lower)){
   const weekEntries=(weeksMap[selectedWeek]?.entries)||[];
   if(!weekEntries.length){
    return {type:'text',text:`No entries logged for week ending ${selectedWeek||'this week'} yet.`};
   }
   let totalMins=0,nights=0,hols=0;
   const jobs=new Set();
   const days={};
   weekEntries.forEach(e=>{
    if(e.date){
     const d=days[e.date]||(days[e.date]={mins:0,food:false,hol:false});
     d.mins+=entryMins(e);
     if(e.food)d.food=true;
     if(e.hol)d.hol=true;
    }
    if(e.jobNumber)jobs.add(String(e.jobNumber).trim());
   });
   Object.values(days).forEach(d=>{
    totalMins+=Math.max(0,d.mins-(d.mins>0?breakFor(d.mins):0));
    if(d.food)nights++;
    if(d.hol&&!d.mins)hols++;
   });
   const hrs=Math.round((totalMins/60)*10)/10;
   const jobList=[...jobs].slice(0,6).join(', ')||'—';
   return {
    type:'text',
    text:`Week ending ${selectedWeek}: ${hrs}h paid across ${weekEntries.length} shift${weekEntries.length===1?'':'s'} (${nights} night${nights===1?'':'s'} away${hols?`, ${hols} hol`:''}). Jobs: ${jobList}.`
   };
  }

  // 4. Search by job number or van reg
  const jobSearch=/\bjob\s*(?:no\.?|number|#)?\s*[:#-]?\s*([a-z0-9-]{2,14})\b/i.exec(text)
   ||/#([a-z0-9-]{2,14})\b/i.exec(text);
  const regSearch=/\b([a-z]{2}\d{2}\s*[a-z]{3})\b/i.exec(text);
  if(jobSearch||regSearch||/\b(search|find|last\s+time|when\s+was)\b/i.test(lower)){
   let matches=[];
   let label='';
   if(jobSearch){
    const q=jobSearch[1].toLowerCase();
    label='Job '+jobSearch[1];
    matches=entries.filter(e=>String(e.jobNumber||'').toLowerCase().includes(q));
   }else if(regSearch){
    const q=regSearch[1].toLowerCase().replace(/\s+/g,'');
    label=regSearch[1].toUpperCase();
    matches=entries.filter(e=>String(e.vehicleReg||'').toLowerCase().replace(/\s+/g,'').includes(q));
   }
   if(label){
    if(!matches.length)return {type:'text',text:`I couldn’t find any logged entries matching ${label}.`};
    const top=matches.slice(0,5).map(e=>`• ${e.date} — Job ${e.jobNumber||'—'} (${e.vehicleReg||'no reg'}) ${e.startTime||'?'}–${e.endTime||'?'}${e.food?' · Night away':''}`);
    return {type:'text',text:`Found ${matches.length} entr${matches.length===1?'y':'ies'} for ${label}:\n${top.join('\n')}`};
   }
  }

  // 5. Hours / stats / nights away / holiday Q&A
  if(/\b(how many|total|hours|nights?\s*away|holiday|vans?|streak|average|avg)\b/i.test(lower)){
   let tf='all',tfLabel='All Time';
   if(/\bthis\s*month\b/i.test(lower)){tf='month';tfLabel='This Month'}
   else if(/\btax\s*year\b/i.test(lower)){tf='taxYear';tfLabel='This Tax Year'}
   else if(/\bthis\s*year\b/i.test(lower)){tf='year';tfLabel='This Year'}
   else if(/\bthis\s*week\b/i.test(lower)){
    const weekEntries=(weeksMap[selectedWeek]?.entries)||[];
    const wStats=root.MDSMilestones?.computeStats({[selectedWeek]:{entries:weekEntries}},{timeframe:'all',breakFor,now});
    if(wStats){
     return {type:'text',text:`This week (${selectedWeek}): **${Math.round(wStats.paidHours*10)/10}h** paid, **${wStats.shiftCount}** shifts, **${wStats.nightsAway}** nights away.`};
    }
   }
   if(root.MDSMilestones?.computeStats){
    const st=root.MDSMilestones.computeStats(weeksMap,{timeframe:tf,breakFor,now});
    const parts=[
     `${tfLabel}: ${Math.round(st.paidHours*10)/10}h paid across ${st.shiftCount} shifts (${st.weeksLogged} weeks)`,
     `${st.nightsAway} nights away · ${st.holidayDays} holiday days · ${st.uniqueVans} vans driven`
    ];
    if(st.topReg)parts.push(`Top van: ${st.topReg.reg} (${st.topReg.count} shifts)`);
    if(st.longestShift)parts.push(`Longest shift: ${Math.round(st.longestShift.mins/60*10)/10}h (${st.longestShift.date})`);
    return {type:'text',text:parts.join('\n')};
   }
  }

  // 6. Help
  if(/^(help|\?)$/i.test(lower)){
   return {
    type:'text',
    text:'Try asking me:\n• "Job 4512, van AB21 XYZ, start 6:30, on site 8 til 4:15, finish 5:30, night away"\n• "Check this week"\n• "Summarize my week"\n• "How many hours this tax year?"\n• "When was I last on job 4512?"\n\nAdd a free Gemini API key below to unlock full BS 7671 regs Q&A and general chat!'
   };
  }

  return null;
 }

 const api={DEFAULT_USERS,hasAccess,parseShiftPrompt,answerLocalQuery,KEY_STORAGE};
 if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
 root.MDSAiAssistant=api;
 if(!root.document)return;

 // ---------- UI ----------
 const doc=root.document;
 const $=id=>doc.getElementById(id);

 const messages=[
  {
   role:'bot',
   text:'Hi! I can log shifts from plain English (or voice), check your week for mistakes, search past jobs/vans, and summarize your hours offline.\n\nAdd a free Gemini API key below if you also want full AI chat & BS 7671 regs help.'
  }
 ];
 let busy=false;
 let recognition=null;
 let listening=false;

 function esc(s){
  return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 }

 function currentUser(){
  try{return localStorage.getItem(EMP_KEY)||localStorage.getItem(AUTH_KEY)||''}catch(_){return ''}
 }
 function authUser(){
  try{return localStorage.getItem(AUTH_KEY)||''}catch(_){return ''}
 }
 function signedIn(){return !!authUser()}
 function allowed(){return signedIn()&&hasAccess(authUser())}
 function empSuffix(){
  const emp=currentUser();
  return emp?'_'+emp.toLowerCase().replace(/\s+/g,'_'):'';
 }
 function readWeeksMap(){
  try{
   const raw=localStorage.getItem('timesheet_weeks_v1'+empSuffix());
   if(!raw)return {};
   const parsed=JSON.parse(raw);
   return parsed&&parsed.weeks&&typeof parsed.weeks==='object'?parsed.weeks:{};
  }catch(_){return {}}
 }
 function selectedWeek(){
  try{return localStorage.getItem('timesheet_week_ending'+empSuffix())||''}catch(_){return ''}
 }
 function getGeminiKey(){
  try{return localStorage.getItem(KEY_STORAGE)||''}catch(_){return ''}
 }
 function setGeminiKey(val){
  try{val?localStorage.setItem(KEY_STORAGE,val):localStorage.removeItem(KEY_STORAGE)}catch(_){}
 }

 function fillShiftIntoForm(shift){
  if(!shift)return;
  if(typeof root.switchSection==='function')root.switchSection('timesheet');
  const logBtn=doc.querySelector('.tab-btn[data-page="log"]');
  if(logBtn)logBtn.click();

  const setVal=(id,val)=>{
   const el=$(id);
   if(!el||val==null)return;
   el.value=val;
   el.dispatchEvent(new Event('input',{bubbles:true}));
   el.dispatchEvent(new Event('change',{bubbles:true}));
  };
  const setChk=(id,val)=>{
   const el=$(id);
   if(!el)return;
   el.checked=!!val;
   el.dispatchEvent(new Event('change',{bubbles:true}));
  };

  setVal('entryDate',shift.date||'');
  if(shift.jobNumber)setVal('jobNumber',shift.jobNumber);
  if(shift.vehicleReg)setVal('vehicleReg',shift.vehicleReg);
  if(shift.startTime)setVal('startTime',shift.startTime);
  if(shift.timeOnSite)setVal('timeOnSite',shift.timeOnSite);
  if(shift.timeOffSite)setVal('timeOffSite',shift.timeOffSite);
  if(shift.endTime)setVal('endTime',shift.endTime);
  setChk('foodAllowance',shift.food);
  setChk('holiday',shift.hol);

  if(typeof root.showToast==='function')root.showToast('Shift filled into Log form — check and tap Add Entry');
 }

 async function askGemini(userPrompt){
  const key=getGeminiKey();
  if(!key)return null;
  const weeksMap=readWeeksMap();
  const breakFn=typeof root.calcBreakMins==='function'?root.calcBreakMins:defaultBreakFor;
  const st=root.MDSMilestones?.computeStats(weeksMap,{timeframe:'all',breakFor:breakFn})||null;
  const ty=root.MDSMilestones?.computeStats(weeksMap,{timeframe:'taxYear',breakFor:breakFn})||null;
  const curWeek=selectedWeek();
  const curEntries=weeksMap[curWeek]?.entries||[];

  const sysContext=[
   `You are the built-in AI assistant inside the MDS Timesheet app for UK electrical / van driver ${currentUser()||'Driver'}.`,
   'Keep answers concise, practical, and mobile-friendly. Use UK English and BS 7671 (18th Edition) where electrical questions arise.',
   st?`All-time stats: ${Math.round(st.paidHours*10)/10}h paid, ${st.shiftCount} shifts, ${st.nightsAway} nights away, top van ${st.topReg?st.topReg.reg:'none'}.`:'',
   ty?`Current UK tax year: ${Math.round(ty.paidHours*10)/10}h paid, ${ty.holidayDays} holiday days, ${ty.nightsAway} nights away.`:'',
   curWeek?`Selected week (${curWeek}) has ${curEntries.length} entries: ${JSON.stringify(curEntries.slice(0,12))}`:''
  ].filter(Boolean).join('\n');

  const url='https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key='+encodeURIComponent(key);
  const res=await fetch(url,{
   method:'POST',
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({
    systemInstruction:{parts:[{text:sysContext}]},
    contents:[{role:'user',parts:[{text:userPrompt}]}],
    generationConfig:{temperature:0.4,maxOutputTokens:500}
   })
  });
  if(!res.ok){
   const err=await res.json().catch(()=>({}));
   throw new Error(err?.error?.message||('Gemini error '+res.status));
  }
  const data=await res.json();
  const reply=data?.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('').trim();
  return reply||'No response received.';
 }

 function renderMessages(){
  const list=$('ai-messages');
  if(!list)return;
  list.innerHTML=messages.map((m,idx)=>{
   const cls=m.role==='user'?'ai-msg--user':'ai-msg--bot';
   let shiftHtml='';
   if(m.shift){
    const s=m.shift;
    shiftHtml=
     `<div class="ai-shift-preview">
       <div class="ai-shift-grid">
        <div><span>Date:</span> <strong>${esc(s.date||'—')}</strong></div>
        <div><span>Job #:</span> <strong>${esc(s.jobNumber||'—')}</strong></div>
        <div><span>Van:</span> <strong>${esc(s.vehicleReg||'—')}</strong></div>
        <div><span>Night away:</span> <strong>${s.food?'Yes':'No'}</strong></div>
        <div><span>Start:</span> <strong>${esc(s.startTime||'—')}</strong></div>
        <div><span>On site:</span> <strong>${esc(s.timeOnSite||'—')}</strong></div>
        <div><span>Off site:</span> <strong>${esc(s.timeOffSite||'—')}</strong></div>
        <div><span>Finish:</span> <strong>${esc(s.endTime||'—')}</strong></div>
       </div>
       <button type="button" class="ai-fill-btn" data-ai-fill="${idx}">Fill into Log Form</button>
      </div>`;
   }
   return `<div class="ai-msg ${cls}"><div class="ai-msg-text">${esc(m.text)}</div>${shiftHtml}</div>`;
  }).join('');

  list.querySelectorAll('[data-ai-fill]').forEach(btn=>{
   btn.addEventListener('click',()=>{
    const idx=Number(btn.getAttribute('data-ai-fill'));
    const msg=messages[idx];
    if(msg&&msg.shift)fillShiftIntoForm(msg.shift);
   });
  });
  list.scrollTop=list.scrollHeight;
 }

 async function sendPrompt(rawText){
  const text=String(rawText||'').trim();
  if(!text||busy)return;
  messages.push({role:'user',text});
  renderMessages();

  const breakFn=typeof root.calcBreakMins==='function'?root.calcBreakMins:defaultBreakFor;
  const local=answerLocalQuery(text,{weeksMap:readWeeksMap(),selectedWeek:selectedWeek(),breakFor:breakFn,now:new Date()});
  if(local){
   messages.push({role:'bot',text:local.text,shift:local.shift||null});
   renderMessages();
   return;
  }

  const key=getGeminiKey();
  if(!key){
   messages.push({
    role:'bot',
    text:'I didn’t recognize that as a local command. Try "help" to see offline commands, or add a free Gemini API key below for full AI chat & BS 7671 questions.'
   });
   renderMessages();
   return;
  }

  busy=true;
  const sendBtn=$('ai-send-btn');
  if(sendBtn)sendBtn.disabled=true;
  messages.push({role:'bot',text:'Thinking…'});
  renderMessages();

  try{
   const reply=await askGemini(text);
   messages[messages.length-1]={role:'bot',text:reply};
  }catch(err){
   messages[messages.length-1]={role:'bot',text:'Gemini error: '+(err?.message||'Request failed')};
  }finally{
   busy=false;
   if(sendBtn)sendBtn.disabled=false;
   renderMessages();
  }
 }

 function toggleVoice(){
  const SR=root.SpeechRecognition||root.webkitSpeechRecognition;
  if(!SR){
   if(typeof root.showToast==='function')root.showToast('Voice input is not supported in this browser.');
   return;
  }
  const micBtn=$('ai-mic-btn');
  if(listening&&recognition){
   recognition.stop();
   return;
  }
  recognition=new SR();
  recognition.lang='en-GB';
  recognition.interimResults=false;
  recognition.maxAlternatives=1;
  listening=true;
  micBtn?.classList.add('is-listening');
  recognition.onresult=e=>{
   const transcript=e?.results?.[0]?.[0]?.transcript||'';
   const inp=$('ai-input');
   if(inp&&transcript){
    inp.value=transcript;
    sendPrompt(transcript);
    inp.value='';
   }
  };
  recognition.onerror=()=>{
   listening=false;
   micBtn?.classList.remove('is-listening');
  };
  recognition.onend=()=>{
   listening=false;
   micBtn?.classList.remove('is-listening');
  };
  recognition.start();
 }

 function renderPanel(){
  const panel=$('section-ai');
  if(!panel)return;
  const hasKey=!!getGeminiKey();
  const quickPrompts=[
   'Check this week',
   'Summarize my week',
   'How many hours this tax year?',
   'Job 4512, van AB21 XYZ, start 6:30, on site 8 til 4:15, finish 5:30, night away'
  ];

  panel.innerHTML=
   `<div class="ai-head">
     <div>
      <h2>AI Assistant</h2>
      <p>Log shifts in plain English, check your week, search history, or ask Gemini.</p>
     </div>
     <span class="ai-mode-pill ${hasKey?'is-gemini':''}">${hasKey?'Gemini Connected':'Offline Smart Mode'}</span>
    </div>

    <div class="ai-chips">
     ${quickPrompts.map(p=>`<button type="button" class="ai-chip" data-ai-chip="${esc(p)}">${esc(p.length>36?p.slice(0,34)+'…':p)}</button>`).join('')}
    </div>

    <div class="card ai-chat-card">
     <div class="ai-messages" id="ai-messages"></div>
     <form class="ai-composer" id="ai-form">
      <input type="text" class="ai-input" id="ai-input" placeholder="Ask or type a shift..." autocomplete="off">
      <button type="button" class="ai-mic-btn" id="ai-mic-btn" aria-label="Voice input">🎤</button>
      <button type="submit" class="ai-send-btn" id="ai-send-btn">Send</button>
     </form>
    </div>

    <div class="card ai-settings">
     <details>
      <summary>
       <span>Gemini API Key (Optional)</span>
       <span>${hasKey?'Saved ✓':'Not set'}</span>
      </summary>
      <div class="ai-key-body">
       <p style="margin:0">Paste a free Google Gemini API key from <strong>aistudio.google.com</strong> to unlock full AI chat and BS 7671 questions. Saved only on this phone.</p>
       <div class="ai-key-row">
        <input type="password" id="ai-key-input" placeholder="AIza..." value="${esc(getGeminiKey())}">
        <button type="button" class="btn btn-primary" id="ai-key-save" style="min-height:0;padding:8px 14px">Save Key</button>
        ${hasKey?'<button type="button" class="btn btn-outline" id="ai-key-clear" style="min-height:0;padding:8px 12px">Clear</button>':''}
       </div>
      </div>
     </details>
    </div>`;

  renderMessages();

  panel.querySelectorAll('[data-ai-chip]').forEach(btn=>{
   btn.addEventListener('click',()=>sendPrompt(btn.getAttribute('data-ai-chip')));
  });
  $('ai-form')?.addEventListener('submit',e=>{
   e.preventDefault();
   const inp=$('ai-input');
   if(!inp)return;
   const val=inp.value;
   inp.value='';
   sendPrompt(val);
  });
  $('ai-mic-btn')?.addEventListener('click',toggleVoice);
  $('ai-key-save')?.addEventListener('click',()=>{
   const val=$('ai-key-input')?.value.trim()||'';
   setGeminiKey(val);
   if(typeof root.showToast==='function')root.showToast(val?'Gemini API key saved':'Gemini API key cleared');
   renderPanel();
  });
  $('ai-key-clear')?.addEventListener('click',()=>{
   setGeminiKey('');
   if(typeof root.showToast==='function')root.showToast('Gemini API key removed');
   renderPanel();
  });
 }

 function syncAccess(){
  const sel=$('sectionSelect');
  const panel=$('section-ai');
  if(!sel||!panel)return;
  const ok=allowed();
  let opt=sel.querySelector('option[value="ai"]');
  if(ok&&!opt){
   opt=doc.createElement('option');
   opt.value='ai';
   opt.textContent='AI Assistant';
   const adminOpt=sel.querySelector('option[value="admin"]');
   adminOpt?adminOpt.before(opt):sel.append(opt);
  }else if(!ok&&opt){
   if(sel.value==='ai'&&typeof root.switchSection==='function')root.switchSection('timesheet');
   opt.remove();
   panel.hidden=true;
  }
  root.MDSUiOverhaul?.refresh?.();
 }

 function boot(){
  if(!$('sectionSelect')||typeof root.switchSection!=='function'||$('section-ai'))return;
  const panel=doc.createElement('section');
  panel.id='section-ai';
  panel.hidden=true;
  const anchor=$('section-milestones')||$('section-tools')||$('section-expenses')||$('section-holiday');
  if(anchor)anchor.after(panel);else doc.body.append(panel);

  syncAccess();

  const originalSwitch=root.switchSection;
  root.switchSection=function(section){
   originalSwitch(section);
   const show=section==='ai'&&allowed();
   panel.hidden=!show;
   if(show){
    renderPanel();
    scrollTo(0,0);
   }
  };

  const originalLogin=root.doLogin;
  if(typeof originalLogin==='function'){
   root.doLogin=function(){
    originalLogin();
    syncAccess();
    if(allowed()&&$('sectionSelect').value==='ai')root.switchSection('ai');
   };
  }

  const originalLogout=root.doLogout;
  if(typeof originalLogout==='function'){
   root.doLogout=function(){
    originalLogout();
    syncAccess();
   };
  }

  // Re-check access when Admin toggles AI rollout live
  if(root.MDS_CONFIG&&typeof root.MDS_CONFIG.applyConfig==='function'){
   const origApply=root.MDS_CONFIG.applyConfig;
   root.MDS_CONFIG.applyConfig=function(cfg){
    origApply(cfg);
    syncAccess();
   };
  }

  let saved=null;
  try{saved=localStorage.getItem('ts_section')}catch(_){}
  if(saved==='ai'&&allowed()){
   $('sectionSelect').value='ai';
   root.switchSection('ai');
  }
 }

 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',boot,{once:true});
 else boot();
})(typeof window==='undefined'?globalThis:window);
