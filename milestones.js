// Milestones & Driver Stats: all-time and period stats + unlockable driver milestones.
// Added as a top-menu section (like Pocket Tools) and linked from the user profile popover.
(function(root){
 'use strict';

 const EMP_KEY='timesheet_employee';
 const AUTH_KEY='ts_auth_user';
 const SEEN_PREFIX='mds_milestones_seen_v1';

 function hmToMins(t){
  const m=/^(\d{1,2}):(\d{2})$/.exec(String(t||'').trim());
  return m?Number(m[1])*60+Number(m[2]):null;
 }

 function entryMins(e){
  if(!e||e.hol)return 0;
  const a=hmToMins(e.startTime),b=hmToMins(e.endTime);
  if(a==null||b==null)return 0;
  const d=b-a;
  return d<0?d+1440:d;
 }

 // Default M D Smiths daily break schedule if app's breakFor isn't passed.
 function defaultBreakFor(totalMins){
  if(totalMins>=720)return 60;
  if(totalMins>=360)return 30;
  return 0;
 }

 function ukTaxYearBounds(now){
  const d=now instanceof Date?now:new Date();
  const y=d.getFullYear();
  const startYear=(d.getMonth()>3||(d.getMonth()===3&&d.getDate()>=6))?y:y-1;
  return {start:startYear+'-04-06',end:(startYear+1)+'-04-05',label:startYear+'/'+String(startYear+1).slice(-2)};
 }

 function inTimeframe(dateStr,timeframe,now){
  if(!dateStr||!/^\d{4}-\d{2}-\d{2}$/.test(dateStr))return timeframe==='all';
  if(timeframe==='all')return true;
  const d=now instanceof Date?now:new Date();
  const y=d.getFullYear();
  const m=String(d.getMonth()+1).padStart(2,'0');
  if(timeframe==='month')return dateStr.startsWith(y+'-'+m+'-');
  if(timeframe==='year')return dateStr.startsWith(y+'-');
  if(timeframe==='taxYear'){
   const ty=ukTaxYearBounds(d);
   return dateStr>=ty.start&&dateStr<=ty.end;
  }
  return true;
 }

 function weekDiffDays(a,b){
  const da=new Date(a+'T12:00:00'),db=new Date(b+'T12:00:00');
  return Math.round((db-da)/86400000);
 }

 function computeStreaks(weekKeys){
  const valid=weekKeys.filter(k=>/^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
  if(!valid.length)return {current:0,best:0};
  let best=1,run=1;
  for(let i=1;i<valid.length;i++){
   if(weekDiffDays(valid[i-1],valid[i])===7){
    run++;
    if(run>best)best=run;
   }else if(valid[i]!==valid[i-1]){
    run=1;
   }
  }
  return {current:run,best};
 }

 function formatHours(mins){
  const hrs=Math.round((mins/60)*10)/10;
  return Number.isInteger(hrs)?String(hrs):hrs.toFixed(1);
 }

 function formatShiftDuration(mins){
  const h=Math.floor(mins/60),m=mins%60;
  return m?`${h}h ${m}m`:`${h}h`;
 }

 function computeStats(weeksMap,options){
  const opts=options||{};
  const timeframe=opts.timeframe||'all';
  const now=opts.now instanceof Date?opts.now:new Date();
  const breakFor=typeof opts.breakFor==='function'?opts.breakFor:defaultBreakFor;

  const entries=[];
  const activeWeeks=[];
  const maxShiftsInWeek={count:0,week:null};

  Object.entries(weeksMap||{}).forEach(([weekKey,bucket])=>{
   const list=Array.isArray(bucket?.entries)?bucket.entries:[];
   const filtered=list.filter(e=>e&&inTimeframe(e.date,timeframe,now));
   const workedInWeek=filtered.filter(e=>!e.hol&&entryMins(e)>0);
   if(workedInWeek.length){
    activeWeeks.push(weekKey);
    if(workedInWeek.length>maxShiftsInWeek.count){
     maxShiftsInWeek.count=workedInWeek.length;
     maxShiftsInWeek.week=weekKey;
    }
   }
   filtered.forEach(e=>entries.push(e));
  });

  const days={};
  const regCounts=new Map();
  const uniqueJobs=new Set();
  let shiftCount=0;
  let weekendShifts=0;
  let earlyStarts=0;
  let longestShift=null;
  let earliestStart=null;
  let latestFinish=null;

  entries.forEach(e=>{
   const date=e.date||'';
   const mins=entryMins(e);
   if(date){
    const d=days[date]||(days[date]={mins:0,hol:false,food:false});
    d.mins+=mins;
    if(e.hol)d.hol=true;
    if(e.food)d.food=true;
   }
   if(!e.hol&&mins>0){
    shiftCount++;
    if(date){
     const dow=new Date(date+'T12:00:00').getDay();
     if(dow===0||dow===6)weekendShifts++;
    }
    const startM=hmToMins(e.startTime);
    const endM=hmToMins(e.endTime);
    if(startM!=null){
     if(startM<=270)earlyStarts++; // 04:30 or earlier
     if(!earliestStart||startM<earliestStart.mins){
      earliestStart={mins:startM,time:e.startTime,date};
     }
    }
    if(endM!=null&&startM!=null){
     const adjEnd=endM<startM?endM+1440:endM;
     if(!latestFinish||adjEnd>latestFinish.mins){
      latestFinish={mins:adjEnd,time:e.endTime,date};
     }
    }
    if(!longestShift||mins>longestShift.mins){
     longestShift={mins,date,jobNumber:String(e.jobNumber||'').trim()};
    }
   }
   const reg=String(e.vehicleReg||'').trim().toUpperCase().replace(/\s+/g,' ');
   if(reg)regCounts.set(reg,(regCounts.get(reg)||0)+1);
   const job=String(e.jobNumber||'').trim();
   if(job)uniqueJobs.add(job);
  });

  let paidMins=0,weekdayMins=0,weekendMins=0,nightsAway=0,holidayDays=0;
  Object.entries(days).forEach(([date,d])=>{
   const paid=Math.max(0,d.mins-(d.mins>0?breakFor(d.mins):0));
   paidMins+=paid;
   const dow=new Date(date+'T12:00:00').getDay();
   if(dow===0||dow===6)weekendMins+=paid;else weekdayMins+=paid;
   if(d.hol&&!d.mins)holidayDays++;
   if(d.food)nightsAway++;
  });

  let topReg=null;
  regCounts.forEach((count,reg)=>{
   if(!topReg||count>topReg.count)topReg={reg,count};
  });

  const streaks=computeStreaks(activeWeeks);

  return {
   timeframe,
   paidMins,
   paidHours:paidMins/60,
   weekdayMins,
   weekendMins,
   shiftCount,
   weekendShifts,
   uniqueJobs:uniqueJobs.size,
   uniqueVans:regCounts.size,
   topReg,
   nightsAway,
   holidayDays,
   earlyStarts,
   longestShift,
   earliestStart,
   latestFinish,
   weeksLogged:activeWeeks.length,
   maxShiftsInWeek:maxShiftsInWeek.count,
   currentStreak:streaks.current,
   bestStreak:streaks.best
  };
 }

 const MILESTONES=[
  {id:'first-shift',icon:'🚀',title:'First Shift Logged',desc:'Log your very first shift in the app.',target:1,value:s=>s.shiftCount,unit:'shift'},
  {id:'full-week',icon:'📅',title:'Full Week Graft',desc:'Log 5 or more shifts in a single week.',target:5,value:s=>s.maxShiftsInWeek,unit:'shifts'},
  {id:'hours-100',icon:'⚡',title:'Century Club',desc:'Clock 100 paid hours.',target:100,value:s=>Math.floor(s.paidHours),unit:'hrs'},
  {id:'hours-500',icon:'🔥',title:'500-Hour Veteran',desc:'Clock 500 paid hours.',target:500,value:s=>Math.floor(s.paidHours),unit:'hrs'},
  {id:'hours-1000',icon:'👑',title:'1,000-Hour Legend',desc:'Clock 1,000 paid hours.',target:1000,value:s=>Math.floor(s.paidHours),unit:'hrs'},
  {id:'weekend-warrior',icon:'🛠️',title:'Weekend Warrior',desc:'Complete 5 Saturday or Sunday shifts.',target:5,value:s=>s.weekendShifts,unit:'shifts'},
  {id:'night-owl',icon:'🌙',title:'Night Away Regular',desc:'Log 10 nights away.',target:10,value:s=>s.nightsAway,unit:'nights'},
  {id:'early-bird',icon:'🌅',title:'Early Riser',desc:'Start work at or before 04:30 on 5 shifts.',target:5,value:s=>s.earlyStarts,unit:'starts'},
  {id:'long-haul',icon:'💪',title:'Long Haul',desc:'Complete a shift of 12 hours or more.',target:12,value:s=>s.longestShift?Math.floor(s.longestShift.mins/60):0,unit:'hrs'},
  {id:'fleet-explorer',icon:'🚐',title:'Fleet Explorer',desc:'Drive 3 different company vans.',target:3,value:s=>s.uniqueVans,unit:'vans'},
  {id:'streak-4',icon:'📆',title:'Month of Mondays',desc:'Log timesheets 4 weeks in a row.',target:4,value:s=>s.bestStreak,unit:'wks'},
  {id:'streak-12',icon:'🏆',title:'Unstoppable Quarter',desc:'Log timesheets 12 weeks in a row.',target:12,value:s=>s.bestStreak,unit:'wks'}
 ];

 function evaluateMilestones(stats){
  return MILESTONES.map(m=>{
   const raw=Math.max(0,Number(m.value(stats))||0);
   const unlocked=raw>=m.target;
   const pct=Math.min(100,Math.round((raw/m.target)*100));
   return {
    id:m.id,
    icon:m.icon,
    title:m.title,
    desc:m.desc,
    target:m.target,
    current:Math.min(raw,m.target),
    raw,
    unit:m.unit,
    pct,
    unlocked
   };
  });
 }

 function driverRank(unlockedCount){
  if(unlockedCount>=11)return 'Site Legend';
  if(unlockedCount>=8)return 'Master Spark';
  if(unlockedCount>=5)return 'Road Veteran';
  if(unlockedCount>=2)return 'Steady Grafter';
  return 'Fresh on Site';
 }

 const api={
  MILESTONES,
  computeStats,
  evaluateMilestones,
  driverRank,
  ukTaxYearBounds,
  formatHours,
  formatShiftDuration,
  refresh:()=>{}
 };

 if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
 root.MDSMilestones=api;
 if(!root.document)return;

 // ---------- UI ----------
 const $=id=>document.getElementById(id);
 let activeTimeframe='all';

 function esc(s){
  return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 }

 function currentUser(){
  try{return localStorage.getItem(EMP_KEY)||localStorage.getItem(AUTH_KEY)||''}catch(_){return ''}
 }

 function signedIn(){
  try{return !!localStorage.getItem(AUTH_KEY)}catch(_){return false}
 }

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

 function formatShortDate(iso){
  if(!iso||!/^\d{4}-\d{2}-\d{2}$/.test(iso))return '';
  try{
   return new Date(iso+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'2-digit'});
  }catch(_){return iso}
 }

 function checkNewUnlocks(badges){
  const user=currentUser();
  if(!user)return;
  const key=SEEN_PREFIX+empSuffix();
  const unlockedIds=badges.filter(b=>b.unlocked).map(b=>b.id);
  try{
   const prevRaw=localStorage.getItem(key);
   if(prevRaw==null){
    // First run: seed already-earned badges silently so we don't spam toasts on initial load.
    localStorage.setItem(key,JSON.stringify(unlockedIds));
    return;
   }
   const prev=new Set(JSON.parse(prevRaw)||[]);
   const newly=badges.filter(b=>b.unlocked&&!prev.has(b.id));
   if(newly.length){
    localStorage.setItem(key,JSON.stringify(unlockedIds));
    if(typeof root.showToast==='function'){
     const first=newly[0];
     root.showToast(`${first.icon} Milestone unlocked: ${first.title}`+(newly.length>1?` (+${newly.length-1} more)`:''));
    }
   }
  }catch(_){}
 }

 function render(){
  const panel=$('section-milestones');
  if(!panel)return;
  const user=currentUser()||'Driver';
  const weeksMap=readWeeksMap();
  const breakFn=typeof root.calcBreakMins==='function'?root.calcBreakMins:defaultBreakFor;
  const allStats=computeStats(weeksMap,{timeframe:'all',breakFor:breakFn});
  const periodStats=activeTimeframe==='all'?allStats:computeStats(weeksMap,{timeframe:activeTimeframe,breakFor:breakFn});
  const badges=evaluateMilestones(allStats);
  checkNewUnlocks(badges);

  const unlockedCount=badges.filter(b=>b.unlocked).length;
  const totalBadges=badges.length;
  const overallPct=Math.round((unlockedCount/totalBadges)*100);
  const rank=driverRank(unlockedCount);
  const ty=ukTaxYearBounds(new Date());

  const filters=[
   ['all','All Time'],
   ['taxYear',`Tax Year ${ty.label}`],
   ['year',String(new Date().getFullYear())],
   ['month','This Month']
  ];

  const sortedBadges=[...badges].sort((a,b)=>{
   if(a.unlocked!==b.unlocked)return a.unlocked?-1:1;
   return b.pct-a.pct;
  });

  const longestText=periodStats.longestShift
   ?`${formatShiftDuration(periodStats.longestShift.mins)} (${formatShortDate(periodStats.longestShift.date)})`
   :'—';
  const topVanText=periodStats.topReg
   ?`${periodStats.topReg.reg} (${periodStats.topReg.count} shift${periodStats.topReg.count===1?'':'s'})`
   :'—';
  const earliestText=periodStats.earliestStart
   ?`${periodStats.earliestStart.time} (${formatShortDate(periodStats.earliestStart.date)})`
   :'—';
  const streakText=allStats.bestStreak
   ?`${allStats.bestStreak} wk${allStats.bestStreak===1?'':'s'} (current: ${allStats.currentStreak})`
   :'—';

  panel.innerHTML=
   `<div class="ms-head">
     <div>
      <h2>Milestones &amp; Stats</h2>
      <p>Your personal hours, streaks, records, and driver badges across saved weeks.</p>
     </div>
    </div>

    <div class="card ms-banner">
     <div class="ms-banner-top">
      <div>
       <div class="ms-driver-name">${esc(user)}</div>
       <div class="ms-driver-rank">Rank: ${esc(rank)}</div>
      </div>
      <div class="ms-count-pill">${unlockedCount} / ${totalBadges} unlocked</div>
     </div>
     <div class="ms-progress-track" role="progressbar" aria-valuenow="${overallPct}" aria-valuemin="0" aria-valuemax="100">
      <div class="ms-progress-fill" style="width:${overallPct}%"></div>
     </div>
    </div>

    <div class="ms-filters" role="tablist" aria-label="Stats timeframe">
     ${filters.map(([id,label])=>`<button type="button" class="ms-filter-btn${activeTimeframe===id?' is-active':''}" data-ms-tf="${id}" role="tab" aria-selected="${activeTimeframe===id}">${esc(label)}</button>`).join('')}
    </div>

    <div class="ms-stats-grid">
     <div class="card ms-stat-card">
      <span class="ms-stat-label">Paid hours</span>
      <strong class="ms-stat-value">${formatHours(periodStats.paidMins)}h</strong>
      <span class="ms-stat-sub">${formatHours(periodStats.weekendMins)}h weekend</span>
     </div>
     <div class="card ms-stat-card">
      <span class="ms-stat-label">Shifts logged</span>
      <strong class="ms-stat-value">${periodStats.shiftCount}</strong>
      <span class="ms-stat-sub">${periodStats.uniqueJobs} unique job${periodStats.uniqueJobs===1?'':'s'}</span>
     </div>
     <div class="card ms-stat-card">
      <span class="ms-stat-label">Weeks logged</span>
      <strong class="ms-stat-value">${periodStats.weeksLogged}</strong>
      <span class="ms-stat-sub">Best streak: ${allStats.bestStreak}w</span>
     </div>
     <div class="card ms-stat-card">
      <span class="ms-stat-label">Nights away</span>
      <strong class="ms-stat-value">${periodStats.nightsAway}</strong>
      <span class="ms-stat-sub">Food allowance</span>
     </div>
     <div class="card ms-stat-card">
      <span class="ms-stat-label">Holiday days</span>
      <strong class="ms-stat-value">${periodStats.holidayDays}</strong>
      <span class="ms-stat-sub">Marked as hol</span>
     </div>
     <div class="card ms-stat-card">
      <span class="ms-stat-label">Vans driven</span>
      <strong class="ms-stat-value">${periodStats.uniqueVans}</strong>
      <span class="ms-stat-sub">Unique regs</span>
     </div>
    </div>

    <div class="card ms-records">
     <h3>Personal Records</h3>
     <div class="ms-rec-row"><span>Longest shift</span><strong>${esc(longestText)}</strong></div>
     <div class="ms-rec-row"><span>Most-driven van</span><strong>${esc(topVanText)}</strong></div>
     <div class="ms-rec-row"><span>Earliest start</span><strong>${esc(earliestText)}</strong></div>
     <div class="ms-rec-row"><span>Best weekly streak</span><strong>${esc(streakText)}</strong></div>
    </div>

    <h3 class="ms-section-title">All-Time Milestones</h3>
    <div class="ms-badges-grid">
     ${sortedBadges.map(b=>`
      <div class="card ms-badge-card ${b.unlocked?'is-unlocked':'is-locked'}">
       <div class="ms-badge-top">
        <div class="ms-badge-icon" aria-hidden="true">${b.icon}</div>
        <div>
         <div class="ms-badge-title">${esc(b.title)}</div>
         <div class="ms-badge-desc">${esc(b.desc)}</div>
        </div>
       </div>
       <div class="ms-badge-meta">
        <span>${b.current} / ${b.target} ${esc(b.unit)}</span>
        <span class="ms-badge-status">${b.unlocked?'Unlocked ✓':b.pct+'%'}</span>
       </div>
       <div class="ms-badge-bar"><span style="width:${b.pct}%"></span></div>
      </div>
     `).join('')}
    </div>`;

  panel.querySelectorAll('[data-ms-tf]').forEach(btn=>{
   btn.addEventListener('click',()=>{
    activeTimeframe=btn.getAttribute('data-ms-tf')||'all';
    render();
   });
  });
 }

 api.refresh=render;

 function boot(){
  if(!$('sectionSelect')||typeof root.switchSection!=='function'||$('section-milestones'))return;
  const option=document.createElement('option');
  option.value='milestones';
  option.textContent='Milestones & Stats';
  $('sectionSelect').append(option);

  const panel=document.createElement('section');
  panel.id='section-milestones';
  panel.hidden=true;
  const anchor=$('section-tools')||$('section-expenses')||$('section-holiday');
  if(anchor)anchor.after(panel);else document.body.append(panel);

  const originalSwitch=root.switchSection;
  root.switchSection=function(section){
   originalSwitch(section);
   panel.hidden=section!=='milestones';
   if(section==='milestones'){
    render();
    scrollTo(0,0);
   }
  };

  const originalLogout=root.doLogout;
  if(typeof originalLogout==='function'){
   root.doLogout=function(){
    originalLogout();
    if(!signedIn())panel.hidden=true;
   };
  }

  const originalLogin=root.doLogin;
  if(typeof originalLogin==='function'){
   root.doLogin=function(){
    originalLogin();
    if(signedIn()){
     if($('sectionSelect').value==='milestones')root.switchSection('milestones');
     else{
      // Silently seed/check unlocks for this driver on login
      const weeksMap=readWeeksMap();
      checkNewUnlocks(evaluateMilestones(computeStats(weeksMap,{timeframe:'all'})));
     }
    }
   };
  }

  // Re-check unlocks whenever localStorage changes or entries are saved
  document.addEventListener('click',e=>{
   const id=e.target&&e.target.id;
   if(id==='addBtn'||id==='saveEditBtn'){
    setTimeout(()=>{
     const weeksMap=readWeeksMap();
     checkNewUnlocks(evaluateMilestones(computeStats(weeksMap,{timeframe:'all'})));
     if(!panel.hidden)render();
    },120);
   }
  });

  let saved=null;
  try{saved=localStorage.getItem('ts_section')}catch(_){}
  if(saved==='milestones'&&signedIn()){
   $('sectionSelect').value='milestones';
   root.switchSection('milestones');
  }
 }

 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
 else boot();
})(typeof window==='undefined'?globalThis:window);
