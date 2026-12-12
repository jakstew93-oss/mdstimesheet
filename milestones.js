// Milestones & Driver Stats: all-time & period stats, travel vs on-site split, weekly hours chart,
// YTD pay estimate, 19 unlockable/secret driver milestones, and shareable PNG stats card.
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

 // Split a 4-timestamp shift into travel (start->onSite + offSite->end) and on-site (onSite->offSite).
 function entryTravelSplit(e){
  if(!e||e.hol)return null;
  const raw=[e.startTime,e.timeOnSite,e.timeOffSite,e.endTime].map(hmToMins);
  if(raw.some(v=>v==null))return null;
  const pts=[raw[0]];
  let offset=0;
  for(let i=1;i<4;i++){
   let v=raw[i]+offset;
   if(v<pts[i-1]){offset+=1440;v+=1440}
   pts.push(v);
  }
  const total=pts[3]-pts[0];
  if(total<=0||total>=1440)return null;
  const onSite=Math.max(0,pts[2]-pts[1]);
  const travel=Math.max(0,(pts[1]-pts[0])+(pts[3]-pts[2]));
  return {travel,onSite,total};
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

 function formatWeekLabel(iso){
  if(!iso||!/^\d{4}-\d{2}-\d{2}$/.test(iso))return iso||'';
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const day=Number(iso.slice(8,10));
  const mon=months[Number(iso.slice(5,7))-1]||'';
  return `${day} ${mon}`;
 }

 function computeStats(weeksMap,options){
  const opts=options||{};
  const timeframe=opts.timeframe||'all';
  const now=opts.now instanceof Date?opts.now:new Date();
  const breakFor=typeof opts.breakFor==='function'?opts.breakFor:defaultBreakFor;

  const entries=[];
  const activeWeeks=[];
  const weeklySeries=[];
  let maxShiftsInWeek=0;
  let maxPaidMinsInWeek=0;
  let maxDaysWorkedInWeek=0;

  Object.entries(weeksMap||{}).sort(([a],[b])=>a.localeCompare(b)).forEach(([weekKey,bucket])=>{
   const list=Array.isArray(bucket?.entries)?bucket.entries:[];
   const filtered=list.filter(e=>e&&inTimeframe(e.date,timeframe,now));
   const workedInWeek=filtered.filter(e=>!e.hol&&entryMins(e)>0);
   if(workedInWeek.length){
    activeWeeks.push(weekKey);
    if(workedInWeek.length>maxShiftsInWeek)maxShiftsInWeek=workedInWeek.length;

    // Per-week paid hours & distinct days worked
    const weekDays={};
    workedInWeek.forEach(e=>{
     if(!e.date)return;
     weekDays[e.date]=(weekDays[e.date]||0)+entryMins(e);
    });
    const daysWorkedCount=Object.keys(weekDays).length;
    if(daysWorkedCount>maxDaysWorkedInWeek)maxDaysWorkedInWeek=daysWorkedCount;
    let weekPaidMins=0;
    Object.values(weekDays).forEach(m=>{weekPaidMins+=Math.max(0,m-(m>0?breakFor(m):0))});
    if(weekPaidMins>maxPaidMinsInWeek)maxPaidMinsInWeek=weekPaidMins;
    weeklySeries.push({week:weekKey,label:formatWeekLabel(weekKey),paidMins:weekPaidMins,paidHours:Math.round((weekPaidMins/60)*10)/10});
   }
   filtered.forEach(e=>entries.push(e));
  });

  const days={};
  const regCounts=new Map();
  const uniqueJobs=new Set();
  let shiftCount=0;
  let weekendShifts=0;
  let earlyStarts=0;
  let midnightFinishes=0;
  let totalTravelMins=0;
  let totalOnSiteMins=0;
  let longestShift=null;
  let earliestStart=null;
  let latestFinish=null;

  entries.forEach(e=>{
   const date=e.date||'';
   const mins=entryMins(e);
   if(date){
    const d=days[date]||(days[date]={mins:0,hol:false,food:false,jobs:0,travelMins:0});
    d.mins+=mins;
    if(e.hol)d.hol=true;
    if(e.food)d.food=true;
    if(!e.hol&&mins>0)d.jobs++;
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
     const crossesMidnight=endM<startM;
     const adjEnd=crossesMidnight?endM+1440:endM;
     if(crossesMidnight&&endM>0)midnightFinishes++; // Finished past 00:00
     if(!latestFinish||adjEnd>latestFinish.mins){
      latestFinish={mins:adjEnd,time:e.endTime,date};
     }
    }
    if(!longestShift||mins>longestShift.mins){
     longestShift={mins,date,jobNumber:String(e.jobNumber||'').trim()};
    }
    const split=entryTravelSplit(e);
    if(split){
     totalTravelMins+=split.travel;
     totalOnSiteMins+=split.onSite;
     if(date&&days[date])days[date].travelMins+=split.travel;
    }
   }
   const reg=String(e.vehicleReg||'').trim().toUpperCase().replace(/\s+/g,' ');
   if(reg)regCounts.set(reg,(regCounts.get(reg)||0)+1);
   const job=String(e.jobNumber||'').trim();
   if(job)uniqueJobs.add(job);
  });

  let paidMins=0,weekdayMins=0,weekendMins=0,nightsAway=0,holidayDays=0;
  let maxJobsInDay=0;
  let longestTravelDay=null;
  const dowTotals=Array.from({length:7},()=>({mins:0,days:0}));
  Object.entries(days).forEach(([date,d])=>{
   const paid=Math.max(0,d.mins-(d.mins>0?breakFor(d.mins):0));
   paidMins+=paid;
   const dow=new Date(date+'T12:00:00').getDay();
   if(dow===0||dow===6)weekendMins+=paid;else weekdayMins+=paid;
   if(paid>0){
    dowTotals[dow].mins+=paid;
    dowTotals[dow].days++;
   }
   if(d.hol&&!d.mins)holidayDays++;
   if(d.food)nightsAway++;
   if(d.jobs>maxJobsInDay)maxJobsInDay=d.jobs;
   if(d.travelMins>0&&(!longestTravelDay||d.travelMins>longestTravelDay.mins)){
    longestTravelDay={mins:d.travelMins,date};
   }
  });

  // Merge older cleared weeks saved in ts_payhist (skipping any week already present in timesheet_weeks_v1)
  const seenWeeks=new Set(activeWeeks);
  const payHistory=Array.isArray(opts.payHistory)?opts.payHistory:[];
  payHistory.forEach(h=>{
   const wk=String(h?.week||'').trim();
   if(!/^\d{4}-\d{2}-\d{2}$/.test(wk)||seenWeeks.has(wk))return;
   if(!inTimeframe(wk,timeframe,now))return;
   const mins=Number.isFinite(Number(h.afterMins))?Number(h.afterMins):Number(h.grossMins);
   if(!Number.isFinite(mins)||mins<=0)return;
   seenWeeks.add(wk);
   activeWeeks.push(wk);
   paidMins+=mins;
   weekdayMins+=mins;
   if(mins>maxPaidMinsInWeek)maxPaidMinsInWeek=mins;
   weeklySeries.push({week:wk,label:formatWeekLabel(wk),paidMins:mins,paidHours:Math.round((mins/60)*10)/10});
  });
  weeklySeries.sort((a,b)=>a.week.localeCompare(b.week));

  const dowOrder=[
   [1,'Mon'],[2,'Tue'],[3,'Wed'],[4,'Thu'],[5,'Fri'],[6,'Sat'],[0,'Sun']
  ];
  const dayOfWeekStats=dowOrder.map(([idx,label])=>{
   const b=dowTotals[idx];
   const avgMins=b.days?b.mins/b.days:0;
   return {
    day:label,
    daysWorked:b.days,
    totalMins:b.mins,
    avgHours:Math.round((avgMins/60)*10)/10
   };
  });
  let busiestDay=null;
  dayOfWeekStats.forEach(item=>{
   if(item.daysWorked>0&&(!busiestDay||item.avgHours>busiestDay.avgHours))busiestDay=item;
  });

  let topReg=null;
  regCounts.forEach((count,reg)=>{
   if(!topReg||count>topReg.count)topReg={reg,count};
  });

  const streaks=computeStreaks(activeWeeks);
  const avgWeeklyHours=activeWeeks.length?Math.round(((paidMins/60)/activeWeeks.length)*10)/10:0;

  return {
   timeframe,
   paidMins,
   paidHours:paidMins/60,
   avgWeeklyHours,
   weekdayMins,
   weekendMins,
   totalTravelMins,
   totalOnSiteMins,
   longestTravelDay,
   shiftCount,
   weekendShifts,
   uniqueJobs:uniqueJobs.size,
   uniqueVans:regCounts.size,
   topReg,
   nightsAway,
   holidayDays,
   earlyStarts,
   midnightFinishes,
   maxJobsInDay,
   maxDaysWorkedInWeek,
   maxPaidMinsInWeek,
   maxPaidHoursInWeek:maxPaidMinsInWeek/60,
   longestShift,
   earliestStart,
   latestFinish,
   weeksLogged:activeWeeks.length,
   maxShiftsInWeek,
   weeklySeries:weeklySeries.slice(-10),
   dayOfWeekStats,
   busiestDay,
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
  {id:'monster-week',icon:'🦾',title:'Monster Week',desc:'Clock 60+ paid hours in a single week.',target:60,value:s=>Math.floor(s.maxPaidHoursInWeek),unit:'hrs'},
  {id:'weekend-warrior',icon:'🛠️',title:'Weekend Warrior',desc:'Complete 5 Saturday or Sunday shifts.',target:5,value:s=>s.weekendShifts,unit:'shifts'},
  {id:'full-house',icon:'🃏',title:'Full House',desc:'Work all 7 days (Mon–Sun) in a single week.',target:7,value:s=>s.maxDaysWorkedInWeek,unit:'days'},
  {id:'night-owl',icon:'🌙',title:'Night Away Regular',desc:'Log 10 nights away.',target:10,value:s=>s.nightsAway,unit:'nights'},
  {id:'early-bird',icon:'🌅',title:'Early Riser',desc:'Start work at or before 04:30 on 5 shifts.',target:5,value:s=>s.earlyStarts,unit:'starts'},
  {id:'midnight-oil',icon:'🦉',title:'Midnight Oil',desc:'Finish past midnight on 3 shifts.',target:3,value:s=>s.midnightFinishes,unit:'shifts'},
  {id:'long-haul',icon:'💪',title:'Long Haul',desc:'Complete a shift of 12 hours or more.',target:12,value:s=>s.longestShift?Math.floor(s.longestShift.mins/60):0,unit:'hrs'},
  {id:'multi-jobber',icon:'🔀',title:'Multi-Jobber',desc:'Log 3 or more separate jobs in a single day.',target:3,value:s=>s.maxJobsInDay,unit:'jobs'},
  {id:'fleet-explorer',icon:'🚐',title:'Fleet Explorer',desc:'Drive 3 different company vans.',target:3,value:s=>s.uniqueVans,unit:'vans'},
  {id:'van-loyalist',icon:'🔑',title:'Van Loyalist',desc:'Log 50 shifts in the same vehicle reg.',target:50,value:s=>s.topReg?s.topReg.count:0,unit:'shifts'},
  {id:'streak-4',icon:'📆',title:'Month of Mondays',desc:'Log timesheets 4 weeks in a row.',target:4,value:s=>s.bestStreak,unit:'wks'},
  {id:'streak-12',icon:'🏆',title:'Unstoppable Quarter',desc:'Log timesheets 12 weeks in a row.',target:12,value:s=>s.bestStreak,unit:'wks'},
  {id:'secret-beast',icon:'🐉',title:'16-Hour Beast',desc:'Complete a single shift of 16 hours or more.',target:16,value:s=>s.longestShift?Math.floor(s.longestShift.mins/60):0,unit:'hrs',secret:true},
  {id:'secret-road-warrior',icon:'🛣️',title:'Road Warrior',desc:'Log 4 or more hours of travel in a single day.',target:240,value:s=>s.longestTravelDay?s.longestTravelDay.mins:0,unit:'mins',secret:true}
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
    unlocked,
    secret:!!m.secret
   };
  });
 }

 function driverRank(unlockedCount){
  if(unlockedCount>=15)return 'Site Legend';
  if(unlockedCount>=11)return 'Master Spark';
  if(unlockedCount>=7)return 'Road Veteran';
  if(unlockedCount>=3)return 'Steady Grafter';
  return 'Fresh on Site';
 }

 function computePeriodPay(weeksMap,timeframe,user,payApi,breakFor,now,payHistory){
  if(!payApi||!user)return null;
  let pref=null,savedText=null;
  try{
   pref=localStorage.getItem('mds_pay_estimate');
   savedText=localStorage.getItem(payApi.settingsKey(user));
  }catch(_){}
  if(pref==='off')return null;
  if(pref!=='on'){
   const allowed=Array.isArray(root.MDS_CONFIG?.features?.payEstimate)?root.MDS_CONFIG.features.payEstimate:payApi.ALLOWED_USERS;
   if(!Array.isArray(allowed)||!allowed.includes(user))return null;
  }
  if(payApi.needsRate(user,savedText))return null;
  let saved={};
  try{saved=JSON.parse(savedText||'{}')||{}}catch(_){}
  const settings=payApi.clean(saved);
  let gross=0,takeHome=0,weeksCounted=0;
  const countedWeeks=new Set();
  Object.entries(weeksMap||{}).forEach(([wk,bucket])=>{
   const list=(Array.isArray(bucket?.entries)?bucket.entries:[]).filter(e=>e&&inTimeframe(e.date,timeframe,now));
   if(!list.length)return;
   const est=payApi.estimate(list,settings,breakFor);
   if(est&&(est.total>0||est.gross>0||est.takeHome>0)){
    gross+=(Number(est.total)||Number(est.gross)||0);
    takeHome+=(Number(est.takeHome)||0);
    weeksCounted++;
    countedWeeks.add(wk);
   }
  });
  (Array.isArray(payHistory)?payHistory:[]).forEach(h=>{
   const wk=String(h?.week||'').trim();
   if(!/^\d{4}-\d{2}-\d{2}$/.test(wk)||countedWeeks.has(wk))return;
   if(!inTimeframe(wk,timeframe,now))return;
   const mins=Number.isFinite(Number(h.afterMins))?Number(h.afterMins):Number(h.grossMins);
   if(!Number.isFinite(mins)||mins<=0)return;
   countedWeeks.add(wk);
   const wkGross=Math.round(((mins/60)*settings.rate)*100)/100;
   const pension=typeof payApi.weeklyPension==='function'?payApi.weeklyPension(wkGross,settings):0;
   const tax=typeof payApi.weeklyTax==='function'?payApi.weeklyTax(wkGross-(settings.pensionBeforeTax?pension:0),settings.taxCode):0;
   const ni=typeof payApi.weeklyNI==='function'?payApi.weeklyNI(wkGross):0;
   gross+=wkGross;
   takeHome+=Math.max(0,wkGross-tax-ni-pension);
   weeksCounted++;
  });
  const avgWeeklyTakeHome=weeksCounted>0?takeHome/weeksCounted:0;
  const projectedAnnualTakeHome=weeksCounted>0?Math.round(avgWeeklyTakeHome*52):0;
  return {
   gross:Math.round(gross*100)/100,
   takeHome:Math.round(takeHome*100)/100,
   avgWeeklyTakeHome:Math.round(avgWeeklyTakeHome*100)/100,
   projectedAnnualTakeHome,
   weeksCounted
  };
 }

 // Estimate paid holiday hours per day using UK 52-week average (works for all drivers, no rate needed).
 function computeHolidayHoursEstimate(weeksMap,payHistory,breakFor){
  const baseDailyHours=Number(root.MDS_CONFIG?.rates?.holidayHours)||8;
  const breakFn=typeof breakFor==='function'?breakFor:defaultBreakFor;
  const weekHours=[];
  const seen=new Set();

  Object.entries(weeksMap||{}).sort(([a],[b])=>b.localeCompare(a)).forEach(([wk,bucket])=>{
   const list=(Array.isArray(bucket?.entries)?bucket.entries:[]).filter(e=>e&&!e.hol&&entryMins(e)>0);
   if(!list.length)return;
   const days={};
   list.forEach(e=>{if(e.date)days[e.date]=(days[e.date]||0)+entryMins(e)});
   let paidMins=0;
   Object.values(days).forEach(m=>{paidMins+=Math.max(0,m-(m>0?breakFn(m):0))});
   if(paidMins>0){
    weekHours.push({week:wk,hours:paidMins/60});
    seen.add(wk);
   }
  });
  (Array.isArray(payHistory)?payHistory:[]).forEach(h=>{
   const wk=String(h?.week||'').trim();
   if(!/^\d{4}-\d{2}-\d{2}$/.test(wk)||seen.has(wk))return;
   const mins=Number.isFinite(Number(h.afterMins))?Number(h.afterMins):Number(h.grossMins);
   if(!Number.isFinite(mins)||mins<=0)return;
   seen.add(wk);
   weekHours.push({week:wk,hours:mins/60});
  });

  weekHours.sort((a,b)=>b.week.localeCompare(a.week));
  const refWeeks=weekHours.slice(0,52);
  const weeksUsed=refWeeks.length;
  const avgWeeklyHours=weeksUsed?refWeeks.reduce((s,w)=>s+w.hours,0)/weeksUsed:baseDailyHours*5;
  const avgDailyHours=Math.round((avgWeeklyHours/5)*10)/10;
  const dailyHours=Math.max(baseDailyHours,avgDailyHours);
  const usingAverage=weeksUsed>0&&avgDailyHours>baseDailyHours;

  return {
   baseDailyHours,
   avgDailyHours,
   dailyHours,
   fullWeekHours:Math.round((dailyHours*5)*10)/10,
   weeksUsed,
   usingAverage,
   forDays:days=>Math.round((dailyHours*Math.max(0,Number(days)||0))*10)/10
  };
 }

 // Estimate holiday pay using UK 52-week average reference period (falling back to base holidayHours * rate).
 function computeHolidayPayEstimate(weeksMap,payHistory,user,payApi,breakFor){
  if(!payApi||!user)return null;
  let pref=null,savedText=null;
  try{
   pref=localStorage.getItem('mds_pay_estimate');
   savedText=localStorage.getItem(payApi.settingsKey(user));
  }catch(_){}
  if(pref==='off')return null;
  if(pref!=='on'){
   const allowed=Array.isArray(root.MDS_CONFIG?.features?.payEstimate)?root.MDS_CONFIG.features.payEstimate:payApi.ALLOWED_USERS;
   if(!Array.isArray(allowed)||!allowed.includes(user))return null;
  }
  if(payApi.needsRate(user,savedText))return null;
  let saved={};
  try{saved=JSON.parse(savedText||'{}')||{}}catch(_){}
  const settings=payApi.clean(saved);

  const baseDailyGross=Math.round((settings.holidayHours*settings.rate)*100)/100;
  const weekGrosses=[];
  const seen=new Set();

  Object.entries(weeksMap||{}).sort(([a],[b])=>b.localeCompare(a)).forEach(([wk,bucket])=>{
   const list=Array.isArray(bucket?.entries)?bucket.entries:[];
   if(!list.length)return;
   const est=payApi.estimate(list,settings,breakFor);
   if(est&&est.gross>0){
    weekGrosses.push({week:wk,gross:est.gross});
    seen.add(wk);
   }
  });
  (Array.isArray(payHistory)?payHistory:[]).forEach(h=>{
   const wk=String(h?.week||'').trim();
   if(!/^\d{4}-\d{2}-\d{2}$/.test(wk)||seen.has(wk))return;
   const mins=Number.isFinite(Number(h.afterMins))?Number(h.afterMins):Number(h.grossMins);
   if(!Number.isFinite(mins)||mins<=0)return;
   seen.add(wk);
   weekGrosses.push({week:wk,gross:Math.round(((mins/60)*settings.rate)*100)/100});
  });

  weekGrosses.sort((a,b)=>b.week.localeCompare(a.week));
  const refWeeks=weekGrosses.slice(0,52);
  const weeksUsed=refWeeks.length;
  const avgWeeklyGross=weeksUsed?refWeeks.reduce((s,w)=>s+w.gross,0)/weeksUsed:baseDailyGross*5;
  const avgDailyGross=Math.round((avgWeeklyGross/5)*100)/100;
  const dailyGross=Math.max(baseDailyGross,avgDailyGross);
  const usingAverage=weeksUsed>0&&avgDailyGross>baseDailyGross;

  function netForWeekGross(wkGross){
   const g=Math.max(0,Number(wkGross)||0);
   const pension=typeof payApi.weeklyPension==='function'?payApi.weeklyPension(g,settings):0;
   const tax=typeof payApi.weeklyTax==='function'?payApi.weeklyTax(g-(settings.pensionBeforeTax?pension:0),settings.taxCode):0;
   const ni=typeof payApi.weeklyNI==='function'?payApi.weeklyNI(g):0;
   return Math.max(0,Math.round((g-tax-ni-pension)*100)/100);
  }

  const fullWeekGross=Math.round((dailyGross*5)*100)/100;
  const fullWeekTakeHome=netForWeekGross(fullWeekGross);
  const dailyTakeHome=Math.round((fullWeekTakeHome/5)*100)/100;

  function forDays(days){
   const d=Math.max(0,Number(days)||0);
   return {
    days:d,
    gross:Math.round((dailyGross*d)*100)/100,
    takeHome:Math.round((dailyTakeHome*d)*100)/100
   };
  }

  return {
   baseDailyGross,
   dailyGross,
   dailyTakeHome,
   fullWeekGross,
   fullWeekTakeHome,
   weeksUsed,
   usingAverage,
   forDays
  };
 }

 const api={
  MILESTONES,
  computeStats,
  entryTravelSplit,
  evaluateMilestones,
  computePeriodPay,
  computeHolidayHoursEstimate,
  computeHolidayPayEstimate,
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
 let lastRenderState=null;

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

 function readPayHistory(){
  try{
   const raw=localStorage.getItem('ts_payhist'+empSuffix());
   const parsed=JSON.parse(raw||'[]');
   return Array.isArray(parsed)?parsed:[];
  }catch(_){return []}
 }

 function formatShortDate(iso){
  if(!iso||!/^\d{4}-\d{2}-\d{2}$/.test(iso))return '';
  try{
   return new Date(iso+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'2-digit'});
  }catch(_){return iso}
 }

 function formatGBP(n){
  return '£'+Math.round(Number(n)||0).toLocaleString('en-GB');
 }

 function checkNewUnlocks(badges){
  const user=currentUser();
  if(!user)return;
  const key=SEEN_PREFIX+empSuffix();
  const unlockedIds=badges.filter(b=>b.unlocked).map(b=>b.id);
  try{
   const prevRaw=localStorage.getItem(key);
   if(prevRaw==null){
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

 function buildWeeklyChartSvg(series){
  if(!series||!series.length){
   return '<div class="ms-chart-empty">Log a few weeks to see your weekly hours chart.</div>';
  }
  const w=360,h=140,padL=10,padR=28,padT=20,padB=24;
  const plotW=w-padL-padR,plotH=h-padT-padB;
  const maxVal=Math.max(45,...series.map(d=>d.paidHours));
  const step=plotW/series.length;
  const barW=Math.min(26,Math.max(10,step*0.62));
  const yFor=v=>padT+plotH-(v/maxVal)*plotH;
  const y40=yFor(40);

  const bars=series.map((d,i)=>{
   const x=padL+i*step+(step-barW)/2;
   const y=yFor(d.paidHours);
   const bh=Math.max(2,padT+plotH-y);
   const opacity=d.paidHours>=40?'1':'0.62';
   return `<g>
    <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="var(--accent)" opacity="${opacity}"></rect>
    <text x="${(x+barW/2).toFixed(1)}" y="${Math.max(11,y-4).toFixed(1)}" text-anchor="middle" font-size="9" fill="var(--text)" font-family="var(--mono, monospace)">${d.paidHours}</text>
    <text x="${(x+barW/2).toFixed(1)}" y="${(h-6).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="var(--subtext)">${esc(d.label)}</text>
   </g>`;
  }).join('');

  return `<svg class="ms-chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Weekly paid hours bar chart">
   <line x1="${padL}" y1="${y40.toFixed(1)}" x2="${w-padR}" y2="${y40.toFixed(1)}" stroke="var(--subtext)" stroke-dasharray="3 3" stroke-width="1" opacity="0.55"></line>
   <text x="${w-padR+4}" y="${(y40+3).toFixed(1)}" font-size="8.5" fill="var(--subtext)" font-family="var(--mono, monospace)">40h</text>
   ${bars}
  </svg>`;
 }

 // Render a crisp 1080x1350 PNG stats card and share/download it.
 async function shareStatsCard(){
  if(!lastRenderState)return;
  const {user,rank,timeframeLabel,periodStats,allStats,badges,payInfo}=lastRenderState;
  const canvas=document.createElement('canvas');
  canvas.width=1080;
  canvas.height=1350;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;

  // Background
  const bg=ctx.createLinearGradient(0,0,1080,1350);
  bg.addColorStop(0,'#0c111d');
  bg.addColorStop(1,'#141b2d');
  ctx.fillStyle=bg;
  ctx.fillRect(0,0,1080,1350);

  // Subtle ambient glow
  const glow=ctx.createRadialGradient(860,180,40,860,180,520);
  glow.addColorStop(0,'rgba(112,227,157,0.22)');
  glow.addColorStop(1,'rgba(112,227,157,0)');
  ctx.fillStyle=glow;
  ctx.fillRect(0,0,1080,1350);

  function roundRect(x,y,w,h,r){
   ctx.beginPath();
   ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);
   ctx.closePath();
  }

  // Top label
  ctx.fillStyle='#70e39d';
  ctx.font='700 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('M D SMITHS · DRIVER STATS',64,92);
  ctx.fillStyle='#94a3b8';
  ctx.font='600 24px system-ui, -apple-system, sans-serif';
  ctx.textAlign='right';
  ctx.fillText(timeframeLabel.toUpperCase(),1016,92);
  ctx.textAlign='left';

  // Avatar circle
  const avX=134,avY=215,avR=70;
  let drewAvatar=false;
  try{
   if(typeof root.MDSDriverAvatar==='function'){
    const el=root.MDSDriverAvatar(user);
    if(el&&el.tagName==='IMG'&&el.src){
     const img=await new Promise((res,rej)=>{
      const im=new Image();im.crossOrigin='anonymous';
      im.onload=()=>res(im);im.onerror=rej;im.src=el.src;
     });
     ctx.save();
     ctx.beginPath();ctx.arc(avX,avY,avR,0,Math.PI*2);ctx.clip();
     ctx.drawImage(img,avX-avR,avY-avR,avR*2,avR*2);
     ctx.restore();
     drewAvatar=true;
    }
   }
  }catch(_){}
  if(!drewAvatar){
   ctx.fillStyle='#1e293b';
   ctx.beginPath();ctx.arc(avX,avY,avR,0,Math.PI*2);ctx.fill();
   ctx.fillStyle='#70e39d';
   ctx.font='700 46px system-ui, -apple-system, sans-serif';
   ctx.textAlign='center';
   const inits=user.split(/\s+/).map(p=>p[0]||'').join('').slice(0,2).toUpperCase()||'MD';
   ctx.fillText(inits,avX,avY+16);
   ctx.textAlign='left';
  }
  ctx.strokeStyle='#70e39d';
  ctx.lineWidth=4;
  ctx.beginPath();ctx.arc(avX,avY,avR,0,Math.PI*2);ctx.stroke();

  // Driver name & rank
  const unlocked=badges.filter(b=>b.unlocked);
  ctx.fillStyle='#f8fafc';
  ctx.font='800 54px system-ui, -apple-system, sans-serif';
  ctx.fillText(user,234,205);
  ctx.fillStyle='#70e39d';
  ctx.font='700 30px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Rank: ${rank}  ·  ${unlocked.length}/${badges.length} Badges`,234,254);

  // 4 Stat cards (2x2)
  const statTiles=[
   ['PAID HOURS',`${formatHours(periodStats.paidMins)}h`,`${formatHours(periodStats.weekendMins)}h weekend`],
   ['SHIFTS LOGGED',String(periodStats.shiftCount),`${periodStats.uniqueJobs} unique jobs`],
   ['NIGHTS AWAY',String(periodStats.nightsAway),`${periodStats.holidayDays} holiday days`],
   payInfo&&payInfo.takeHome>0
    ?['EST. TAKE-HOME',formatGBP(payInfo.takeHome),`Gross ${formatGBP(payInfo.gross)} · ~${formatGBP(payInfo.projectedAnnualTakeHome)}/yr`]
    :['BEST STREAK',`${allStats.bestStreak} wks`,`Current: ${allStats.currentStreak}w`]
  ];
  statTiles.forEach(([label,val,sub],i)=>{
   const col=i%2,row=Math.floor(i/2);
   const x=64+col*488,y=336+row*218,w=464,h=194;
   roundRect(x,y,w,h,24);
   ctx.fillStyle='rgba(255,255,255,0.05)';
   ctx.fill();
   ctx.strokeStyle='rgba(255,255,255,0.12)';
   ctx.lineWidth=2;
   ctx.stroke();
   ctx.fillStyle='#94a3b8';
   ctx.font='700 22px system-ui, -apple-system, sans-serif';
   ctx.fillText(label,x+32,y+52);
   ctx.fillStyle='#f8fafc';
   ctx.font='800 62px monospace';
   ctx.fillText(val,x+32,y+128);
   ctx.fillStyle='#70e39d';
   ctx.font='600 22px system-ui, -apple-system, sans-serif';
   ctx.fillText(sub,x+32,y+166);
  });

  // Records & Travel Split box
  roundRect(64,790,952,226,24);
  ctx.fillStyle='rgba(255,255,255,0.04)';
  ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,0.1)';
  ctx.stroke();
  ctx.fillStyle='#70e39d';
  ctx.font='700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('HIGHLIGHTS',96,842);

  const splitTot=periodStats.totalOnSiteMins+periodStats.totalTravelMins;
  const onSitePct=splitTot?Math.round((periodStats.totalOnSiteMins/splitTot)*100):0;
  const travelPct=splitTot?100-onSitePct:0;
  const recLines=[
   `Most-driven van: ${periodStats.topReg?`${periodStats.topReg.reg} (${periodStats.topReg.count} shifts)`:'—'}`,
   `Longest shift: ${periodStats.longestShift?formatShiftDuration(periodStats.longestShift.mins):'—'}  ·  Earliest start: ${periodStats.earliestStart?periodStats.earliestStart.time:'—'}`,
   `On-site vs Travel: ${splitTot?`${formatHours(periodStats.totalOnSiteMins)}h (${onSitePct}%) on-site · ${formatHours(periodStats.totalTravelMins)}h (${travelPct}%) travel`:'—'}`
  ];
  ctx.fillStyle='#e2e8f0';
  ctx.font='600 25px system-ui, -apple-system, sans-serif';
  recLines.forEach((line,idx)=>ctx.fillText(line,96,894+idx*42));

  // Unlocked badges showcase
  roundRect(64,1046,952,216,24);
  ctx.fillStyle='rgba(112,227,157,0.07)';
  ctx.fill();
  ctx.strokeStyle='rgba(112,227,157,0.28)';
  ctx.stroke();
  ctx.fillStyle='#70e39d';
  ctx.font='700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(`UNLOCKED BADGES (${unlocked.length}/${badges.length})`,96,1098);
  ctx.font='44px system-ui, -apple-system, sans-serif';
  const icons=unlocked.length?unlocked.map(b=>b.icon).join('  '):'Log shifts to unlock your first badge!';
  ctx.fillStyle='#f8fafc';
  if(!unlocked.length)ctx.font='600 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(icons,96,1176);

  ctx.fillStyle='#64748b';
  ctx.font='600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('MDS Timesheet App',64,1310);

  const blob=await new Promise(res=>canvas.toBlob(res,'image/png'));
  if(!blob)return;
  const filename=`mds-stats-${user.toLowerCase().replace(/\s+/g,'-')}.png`;
  const file=new File([blob],filename,{type:'image/png'});
  if(navigator.canShare&&navigator.canShare({files:[file]})){
   try{
    await navigator.share({files:[file],title:`${user} — MDS Driver Stats`});
    return;
   }catch(e){
    if(e&&e.name==='AbortError')return;
   }
  }
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  if(typeof root.showToast==='function')root.showToast('Stats card saved as PNG');
 }

 const PREFS_PREFIX='mds_milestones_prefs_v1';
 let editingHoliday=false;
 let editingGoal=false;

 function readPrefs(){
  const defaults={holidayAllowance:28,holidayAdjustment:0,bookedHolidays:[],goalType:'weeklyHours',goalTarget:45};
  try{
   const raw=localStorage.getItem(PREFS_PREFIX+empSuffix());
   if(!raw)return defaults;
   const p=JSON.parse(raw)||{};
   return {
    holidayAllowance:Math.max(1,Number(p.holidayAllowance)||28),
    holidayAdjustment:Number.isFinite(Number(p.holidayAdjustment))?Number(p.holidayAdjustment):0,
    bookedHolidays:Array.isArray(p.bookedHolidays)?p.bookedHolidays.filter(h=>h&&h.from&&h.to):[],
    goalType:['weeklyHours','taxYearTakeHome','paidHours'].includes(p.goalType)?p.goalType:'weeklyHours',
    goalTarget:Math.max(1,Number(p.goalTarget)||45)
   };
  }catch(_){return defaults}
 }

 function writePrefs(next){
  try{localStorage.setItem(PREFS_PREFIX+empSuffix(),JSON.stringify(next))}catch(_){}
 }

 function expandWorkingDays(fromIso,toIso){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(fromIso||'')||!/^\d{4}-\d{2}-\d{2}$/.test(toIso||'')||fromIso>toIso)return [];
  const out=[];
  const cur=new Date(fromIso+'T12:00:00');
  const end=new Date(toIso+'T12:00:00');
  let guard=0;
  while(cur<=end&&guard<366){
   const dow=cur.getDay();
   if(dow!==0&&dow!==6){
    const iso=cur.getFullYear()+'-'+String(cur.getMonth()+1).padStart(2,'0')+'-'+String(cur.getDate()).padStart(2,'0');
    out.push(iso);
   }
   cur.setDate(cur.getDate()+1);
   guard++;
  }
  return out;
 }

 function computeHolidayBalance(weeksMap,prefs,now){
  const ty=ukTaxYearBounds(now);
  const autoDates=new Set();
  // Timesheet days marked as Holiday in current UK tax year
  Object.values(weeksMap||{}).forEach(bucket=>{
   (Array.isArray(bucket?.entries)?bucket.entries:[]).forEach(e=>{
    if(e&&e.hol&&e.date&&e.date>=ty.start&&e.date<=ty.end){
     autoDates.add(e.date);
    }
   });
  });
  // Holiday Form booked ranges in current UK tax year (deduplicated against timesheet dates)
  const activeBooked=[];
  (prefs.bookedHolidays||[]).forEach(h=>{
   const daysInTy=expandWorkingDays(h.from,h.to).filter(d=>d>=ty.start&&d<=ty.end);
   if(daysInTy.length){
    daysInTy.forEach(d=>autoDates.add(d));
    activeBooked.push({...h,tyDays:daysInTy.length});
   }
  });
  const autoUsed=autoDates.size;
  const used=Math.max(0,Math.round((autoUsed+(Number(prefs.holidayAdjustment)||0))*10)/10);
  const allowance=Math.max(1,Number(prefs.holidayAllowance)||28);
  const remaining=Math.max(0,Math.round((allowance-used)*10)/10);
  const pct=Math.min(100,Math.round((used/allowance)*100));
  return {ty,allowance,autoUsed,used,remaining,pct,activeBooked};
 }

 function buildDayOfWeekChartSvg(dowStats,busiestDay){
  if(!dowStats||!dowStats.some(d=>d.daysWorked>0)){
   return '<div class="ms-chart-empty">Log a few shifts to see your average hours by day of the week.</div>';
  }
  const w=360,h=132,padL=10,padR=10,padT=20,padB=24;
  const plotW=w-padL-padR,plotH=h-padT-padB;
  const maxVal=Math.max(10,...dowStats.map(d=>d.avgHours));
  const step=plotW/dowStats.length;
  const barW=Math.min(32,Math.max(14,step*0.58));
  const yFor=v=>padT+plotH-(v/maxVal)*plotH;

  const bars=dowStats.map((d,i)=>{
   const x=padL+i*step+(step-barW)/2;
   const y=yFor(d.avgHours);
   const bh=d.daysWorked?Math.max(3,padT+plotH-y):2;
   const isBest=busiestDay&&d.day===busiestDay.day&&d.daysWorked>0;
   const fill=isBest?'var(--success, var(--accent))':'var(--accent)';
   const opacity=d.daysWorked?(isBest?'1':'0.68'):'0.18';
   return `<g>
    <rect x="${x.toFixed(1)}" y="${(d.daysWorked?y:padT+plotH-2).toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${fill}" opacity="${opacity}"></rect>
    ${d.daysWorked?`<text x="${(x+barW/2).toFixed(1)}" y="${Math.max(11,y-4).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="${isBest?'700':'400'}" fill="var(--text)" font-family="var(--mono, monospace)">${d.avgHours}h</text>`:''}
    <text x="${(x+barW/2).toFixed(1)}" y="${(h-6).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="${isBest?'700':'400'}" fill="${isBest?'var(--text)':'var(--subtext)'}">${d.day}</text>
   </g>`;
  }).join('');

  return `<svg class="ms-chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Average hours by day of the week">${bars}</svg>`;
 }

 function render(){
  const panel=$('section-milestones');
  if(!panel)return;
  const user=currentUser()||'Driver';
  const weeksMap=readWeeksMap();
  const payHistory=readPayHistory();
  const breakFn=typeof root.calcBreakMins==='function'?root.calcBreakMins:defaultBreakFor;
  const now=new Date();
  const allStats=computeStats(weeksMap,{timeframe:'all',breakFor:breakFn,now,payHistory});
  const taxYearStats=computeStats(weeksMap,{timeframe:'taxYear',breakFor:breakFn,now,payHistory});
  const periodStats=activeTimeframe==='all'?allStats:(activeTimeframe==='taxYear'?taxYearStats:computeStats(weeksMap,{timeframe:activeTimeframe,breakFor:breakFn,now,payHistory}));
  const badges=evaluateMilestones(allStats);
  checkNewUnlocks(badges);

  let authUser=user;
  try{authUser=localStorage.getItem(AUTH_KEY)||user}catch(_){}
  const payInfo=computePeriodPay(weeksMap,activeTimeframe,authUser,root.MDSPay,breakFn,now,payHistory);
  const taxYearPay=activeTimeframe==='taxYear'?payInfo:computePeriodPay(weeksMap,'taxYear',authUser,root.MDSPay,breakFn,now,payHistory);

  const prefs=readPrefs();
  const unlockedCount=badges.filter(b=>b.unlocked).length;
  const totalBadges=badges.length;
  const overallPct=Math.round((unlockedCount/totalBadges)*100);
  const rank=driverRank(unlockedCount);
  const ty=ukTaxYearBounds(now);

  const filters=[
   ['all','All Time'],
   ['taxYear',`Tax Year ${ty.label}`],
   ['year',String(now.getFullYear())],
   ['month','This Month']
  ];
  const timeframeLabel=(filters.find(([id])=>id===activeTimeframe)||filters[0])[1];

  lastRenderState={user,rank,timeframeLabel,periodStats,allStats,badges,payInfo};

  // Holiday Allowance Tracker (for active Tax Year)
  const holAllowance=prefs.holidayAllowance;
  const holUsed=taxYearStats.holidayDays;
  const holRemaining=Math.max(0,holAllowance-holUsed);
  const holPct=Math.min(100,Math.round((holUsed/holAllowance)*100));
  const holBarClass=holPct>=90?'is-warn':'';

  // Personal Goal calculation
  let goalType=prefs.goalType;
  if(goalType==='taxYearTakeHome'&&!taxYearPay)goalType='weeklyHours';
  const goalTarget=prefs.goalTarget;
  let goalCurrent=0,goalCurrentLabel='',goalTargetLabel='',goalSub='';
  if(goalType==='weeklyHours'){
   goalCurrent=periodStats.avgWeeklyHours;
   goalCurrentLabel=`${goalCurrent}h / wk`;
   goalTargetLabel=`Target ${goalTarget}h/wk`;
   const diff=Math.max(0,Math.round((goalTarget-goalCurrent)*10)/10);
   goalSub=diff<=0?'Target hit! 🎉':`${diff}h/wk to go`;
  }else if(goalType==='taxYearTakeHome'){
   goalCurrent=taxYearPay?taxYearPay.takeHome:0;
   goalCurrentLabel=formatGBP(goalCurrent);
   goalTargetLabel=`Target ${formatGBP(goalTarget)}`;
   const diff=Math.max(0,Math.round(goalTarget-goalCurrent));
   goalSub=diff<=0?'Target hit! 🎉':`${formatGBP(diff)} to go (${ty.label})`;
  }else{
   goalCurrent=Math.round(periodStats.paidHours*10)/10;
   goalCurrentLabel=`${goalCurrent}h`;
   goalTargetLabel=`Target ${goalTarget}h`;
   const diff=Math.max(0,Math.round((goalTarget-goalCurrent)*10)/10);
   goalSub=diff<=0?'Target hit! 🎉':`${diff}h to go`;
  }
  const goalPct=Math.min(100,Math.round((goalCurrent/goalTarget)*100));

  // Sort: unlocked first, then normal in-progress by %, then locked secret badges at the end
  const sortedBadges=[...badges].sort((a,b)=>{
   if(a.unlocked!==b.unlocked)return a.unlocked?-1:1;
   const aHidden=a.secret&&!a.unlocked,bHidden=b.secret&&!b.unlocked;
   if(aHidden!==bHidden)return aHidden?1:-1;
   return b.pct-a.pct;
  });

  const splitTotal=periodStats.totalOnSiteMins+periodStats.totalTravelMins;
  const onSitePct=splitTotal?Math.round((periodStats.totalOnSiteMins/splitTotal)*100):0;
  const travelPct=splitTotal?100-onSitePct:0;

  const longestText=periodStats.longestShift
   ?`${formatShiftDuration(periodStats.longestShift.mins)} (${formatShortDate(periodStats.longestShift.date)})`
   :'—';
  const longestTravelText=periodStats.longestTravelDay
   ?`${formatShiftDuration(periodStats.longestTravelDay.mins)} (${formatShortDate(periodStats.longestTravelDay.date)})`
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

  const payCardHtml=payInfo
   ?`<div class="card ms-stat-card ms-stat-pay">
      <span class="ms-stat-label">Est. take-home (${esc(timeframeLabel)})</span>
      <strong class="ms-stat-value">${formatGBP(payInfo.takeHome)}</strong>
      <span class="ms-stat-sub">Gross ${formatGBP(payInfo.gross)}</span>
     </div>
     <div class="card ms-stat-card ms-stat-pay">
      <span class="ms-stat-label">Est. yearly take-home</span>
      <strong class="ms-stat-value">${formatGBP(payInfo.projectedAnnualTakeHome)}</strong>
      <span class="ms-stat-sub">~${formatGBP(payInfo.avgWeeklyTakeHome)}/wk pace</span>
     </div>`
   :'';

  const busiestLabel=periodStats.busiestDay
   ?`Busiest: ${periodStats.busiestDay.day} (${periodStats.busiestDay.avgHours}h avg)`
   :'No shifts yet';

  panel.innerHTML=
   `<div class="ms-head">
     <div>
      <h2>Milestones &amp; Stats</h2>
      <p>Your hours, travel split, weekly trends, goals, records, and driver badges.</p>
     </div>
     <button type="button" class="ms-share-btn" id="ms-share-card-btn">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
      <span>Share Card</span>
     </button>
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
      <span class="ms-stat-sub">${periodStats.avgWeeklyHours}h/wk avg</span>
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
     ${payCardHtml}
    </div>

    <div class="ms-tracker-grid">
     <div class="card ms-tracker-card">
      <div class="ms-tracker-head">
       <h3>Personal Goal</h3>
       <button type="button" class="ms-edit-btn" id="ms-goal-edit-btn">${editingGoal?'Close':'Edit'}</button>
      </div>
      <div class="ms-tracker-nums">
       <strong class="ms-tracker-big">${esc(goalCurrentLabel)}</strong>
       <span class="ms-tracker-sub">${esc(goalTargetLabel)} · ${goalPct}%</span>
      </div>
      <div class="ms-progress-track" role="progressbar" aria-valuenow="${goalPct}" aria-valuemin="0" aria-valuemax="100">
       <div class="ms-progress-fill ${goalPct>=100?'is-success':''}" style="width:${goalPct}%"></div>
      </div>
      <span class="ms-tracker-sub">${esc(goalSub)}</span>
      ${editingGoal?`<div class="ms-inline-form">
       <select id="ms-goal-type">
        <option value="weeklyHours"${goalType==='weeklyHours'?' selected':''}>Weekly hrs avg</option>
        ${taxYearPay?`<option value="taxYearTakeHome"${goalType==='taxYearTakeHome'?' selected':''}>Tax-year take-home (£)</option>`:''}
        <option value="paidHours"${goalType==='paidHours'?' selected':''}>Period paid hrs</option>
       </select>
       <input type="number" id="ms-goal-target" min="1" step="1" value="${goalTarget}">
       <button type="button" class="ms-save-btn" id="ms-goal-save-btn">Save</button>
      </div>`:''}
     </div>
    </div>

    <div class="ms-visual-grid">
     <div class="card ms-visual-card">
      <h3>On-Site vs. Travel Time</h3>
      ${splitTotal
       ?`<div class="ms-split-bar" aria-label="${onSitePct}% on-site, ${travelPct}% travel">
          <div class="ms-split-onsite" style="width:${onSitePct}%"></div>
          <div class="ms-split-travel" style="width:${travelPct}%"></div>
         </div>
         <div class="ms-split-legend">
          <span class="ms-split-item"><span class="ms-dot ms-dot--onsite"></span>On-site <strong>${formatHours(periodStats.totalOnSiteMins)}h (${onSitePct}%)</strong></span>
          <span class="ms-split-item"><span class="ms-dot ms-dot--travel"></span>Travel <strong>${formatHours(periodStats.totalTravelMins)}h (${travelPct}%)</strong></span>
         </div>`
       :'<div class="ms-chart-empty">Log all 4 shift times to see your travel vs. on-site split.</div>'}
     </div>
     <div class="card ms-visual-card">
      <h3>Weekly Hours (Last ${periodStats.weeklySeries.length||10} Weeks)</h3>
      <div class="ms-chart-wrap">${buildWeeklyChartSvg(periodStats.weeklySeries)}</div>
     </div>
    </div>

    <div class="card ms-dow-card">
     <div class="ms-dow-head">
      <h3>Average Hours by Day of Week</h3>
      <span class="ms-dow-sub">${esc(busiestLabel)}</span>
     </div>
     <div class="ms-chart-wrap">${buildDayOfWeekChartSvg(periodStats.dayOfWeekStats,periodStats.busiestDay)}</div>
    </div>

    <div class="card ms-records">
     <h3>Personal Records</h3>
     <div class="ms-rec-row"><span>Longest shift</span><strong>${esc(longestText)}</strong></div>
     <div class="ms-rec-row"><span>Longest travel day</span><strong>${esc(longestTravelText)}</strong></div>
     <div class="ms-rec-row"><span>Most-driven van</span><strong>${esc(topVanText)}</strong></div>
     <div class="ms-rec-row"><span>Earliest start</span><strong>${esc(earliestText)}</strong></div>
     <div class="ms-rec-row"><span>Best weekly streak</span><strong>${esc(streakText)}</strong></div>
    </div>

    <h3 class="ms-section-title">All-Time Milestones</h3>
    <div class="ms-badges-grid">
     ${sortedBadges.map(b=>{
      const hidden=b.secret&&!b.unlocked;
      const icon=hidden?'🔒':b.icon;
      const title=hidden?'Secret Milestone':b.title;
      const desc=hidden?'Keep logging shifts to discover this hidden badge.':b.desc;
      const metaLeft=hidden?'???':`${b.current} / ${b.target} ${b.unit}`;
      const metaRight=b.unlocked?'Unlocked ✓':(hidden?'Hidden':b.pct+'%');
      const barPct=hidden?0:b.pct;
      return `<div class="card ms-badge-card ${b.unlocked?'is-unlocked':'is-locked'}${hidden?' is-secret':''}">
       <div class="ms-badge-top">
        <div class="ms-badge-icon" aria-hidden="true">${icon}</div>
        <div>
         <div class="ms-badge-title">${esc(title)}${b.secret&&b.unlocked?'<span class="ms-secret-tag">Secret</span>':''}</div>
         <div class="ms-badge-desc">${esc(desc)}</div>
        </div>
       </div>
       <div class="ms-badge-meta">
        <span>${esc(metaLeft)}</span>
        <span class="ms-badge-status">${esc(metaRight)}</span>
       </div>
       <div class="ms-badge-bar"><span style="width:${barPct}%"></span></div>
      </div>`;
     }).join('')}
    </div>`;

  panel.querySelectorAll('[data-ms-tf]').forEach(btn=>{
   btn.addEventListener('click',()=>{
    activeTimeframe=btn.getAttribute('data-ms-tf')||'all';
    render();
   });
  });

  const shareBtn=$('ms-share-card-btn');
  if(shareBtn){
   shareBtn.addEventListener('click',()=>{
    shareStatsCard().catch(()=>{
     if(typeof root.showToast==='function')root.showToast('Could not generate stats card.');
    });
   });
  }

  const goalEditBtn=$('ms-goal-edit-btn');
  if(goalEditBtn){
   goalEditBtn.addEventListener('click',()=>{editingGoal=!editingGoal;render()});
  }
  const goalTypeSel=$('ms-goal-type');
  if(goalTypeSel){
   goalTypeSel.addEventListener('change',()=>{
    const inp=$('ms-goal-target');
    if(!inp)return;
    const t=goalTypeSel.value;
    if(t==='weeklyHours')inp.value='45';
    else if(t==='taxYearTakeHome')inp.value='35000';
    else inp.value='1500';
   });
  }
  const goalSaveBtn=$('ms-goal-save-btn');
  if(goalSaveBtn){
   goalSaveBtn.addEventListener('click',()=>{
    const t=$('ms-goal-type')?.value||'weeklyHours';
    const val=Number($('ms-goal-target')?.value);
    if(Number.isFinite(val)&&val>=1){
     writePrefs({...prefs,goalType:t,goalTarget:val});
     editingGoal=false;
     render();
    }
   });
  }
 }

 function renderHolidayTracker(){
  const sec=$('section-holiday');
  if(!sec)return;
  let card=$('ms-holiday-tracker');
  if(!card){
   card=document.createElement('div');
   card.className='card';
   card.id='ms-holiday-tracker';
   sec.prepend(card);
  }
  const weeksMap=readWeeksMap();
  const now=new Date();
  const prefs=readPrefs();
  const bal=computeHolidayBalance(weeksMap,prefs,now);
  const holBarClass=bal.pct>=90?'is-warn':'';

  const breakFn=typeof root.calcBreakMins==='function'?root.calcBreakMins:defaultBreakFor;
  const payHistory=readPayHistory();
  let authUser=currentUser();
  try{authUser=localStorage.getItem(AUTH_KEY)||authUser}catch(_){}
  const holHrs=computeHolidayHoursEstimate(weeksMap,payHistory,breakFn);
  const holPay=computeHolidayPayEstimate(weeksMap,payHistory,authUser,root.MDSPay,breakFn);

  // Live preview of dates currently typed in the Holiday Form
  const formFrom=$('holidayFrom')?.value||'';
  const formTo=$('holidayTo')?.value||'';
  const pendingDays=expandWorkingDays(formFrom,formTo).length;
  const reqHrs=pendingDays>0?holHrs.forDays(pendingDays):0;
  const reqPay=pendingDays>0&&holPay?holPay.forDays(pendingDays):null;
  const previewHtml=pendingDays>0
   ?`<div class="ms-hol-preview">This request: ${pendingDays} working day${pendingDays===1?'':'s'} &rarr; ${Math.max(0,Math.round((bal.remaining-pendingDays)*10)/10)} left after · ~${reqHrs}h paid${reqPay?` (~${formatGBP(reqPay.takeHome)} net)`:''}</div>`
   :'';

  const remHrs=holHrs.forDays(bal.remaining);
  const remPay=holPay?holPay.forDays(bal.remaining):null;
  const holPayHtml=
   `<div class="ms-hol-pay-box">
     <div class="ms-hol-pay-row"><span>Est. holiday hours / day</span><strong>~${holHrs.dailyHours} hrs / day${holPay?` (~${formatGBP(holPay.dailyTakeHome)} net)`:''}</strong></div>
     <div class="ms-hol-pay-row"><span>Est. 1 week off (5 days)</span><strong>~${holHrs.fullWeekHours} hrs${holPay?` (~${formatGBP(holPay.fullWeekTakeHome)} net)`:''}</strong></div>
     ${bal.remaining>0?`<div class="ms-hol-pay-row"><span>Remaining ${bal.remaining}d est.</span><strong>~${remHrs} hrs${remPay?` (~${formatGBP(remPay.takeHome)} net)`:''}</strong></div>`:''}
     <div class="ms-hol-pay-note">${holHrs.usingAverage?`Close guess using your ${holHrs.weeksUsed}-wk average (UK 52-wk rule; base ${holHrs.baseDailyHours}h/day).`:`Base ${holHrs.baseDailyHours}h/day (log more weeks to average overtime).`}</div>
    </div>`;

  const bookedHtml=bal.activeBooked.length
   ?`<div class="ms-hol-list">${bal.activeBooked.map(h=>`<span class="ms-hol-chip">${esc(formatShortDate(h.from))}–${esc(formatShortDate(h.to))} (${h.tyDays}d)<button type="button" class="ms-hol-del" data-hol-del="${esc(h.id)}" aria-label="Remove booked holiday">&times;</button></span>`).join('')}</div>`
   :'';

  card.innerHTML=
   `<div class="ms-tracker-head">
     <h3>Holiday Allowance (${esc(bal.ty.label)})</h3>
     <button type="button" class="ms-edit-btn" id="ms-hol-edit-btn">${editingHoliday?'Close':'Edit'}</button>
    </div>
    <div class="ms-tracker-nums">
     <strong class="ms-tracker-big">${bal.remaining} left</strong>
     <span class="ms-tracker-sub">${bal.used} / ${bal.allowance} days used</span>
    </div>
    <div class="ms-progress-track" role="progressbar" aria-valuenow="${bal.pct}" aria-valuemin="0" aria-valuemax="100">
     <div class="ms-progress-fill ${holBarClass}" style="width:${bal.pct}%"></div>
    </div>
    ${previewHtml}
    ${holPayHtml}
    ${bookedHtml}
    ${editingHoliday?`<div class="ms-inline-form">
     <div class="ms-hol-fields">
      <div class="ms-hol-field">
       <label for="ms-hol-total">Total / yr</label>
       <input type="number" id="ms-hol-total" min="1" max="60" step="0.5" value="${bal.allowance}">
      </div>
      <div class="ms-hol-field">
       <label for="ms-hol-used">Days used</label>
       <input type="number" id="ms-hol-used" min="0" max="60" step="0.5" value="${bal.used}">
      </div>
      <div class="ms-hol-field">
       <label for="ms-hol-left">Days left</label>
       <input type="number" id="ms-hol-left" min="0" max="60" step="0.5" value="${bal.remaining}">
      </div>
     </div>
     <button type="button" class="ms-save-btn" id="ms-hol-save-btn">Save</button>
    </div>`:''}`;

  const holEditBtn=$('ms-hol-edit-btn');
  if(holEditBtn){
   holEditBtn.addEventListener('click',()=>{editingHoliday=!editingHoliday;renderHolidayTracker()});
  }
  const totalInp=$('ms-hol-total');
  const usedInp=$('ms-hol-used');
  const leftInp=$('ms-hol-left');
  if(totalInp&&usedInp&&leftInp){
   totalInp.addEventListener('input',()=>{
    const t=Number(totalInp.value)||0,u=Number(usedInp.value)||0;
    leftInp.value=String(Math.max(0,Math.round((t-u)*10)/10));
   });
   usedInp.addEventListener('input',()=>{
    const t=Number(totalInp.value)||0,u=Number(usedInp.value)||0;
    leftInp.value=String(Math.max(0,Math.round((t-u)*10)/10));
   });
   leftInp.addEventListener('input',()=>{
    const t=Number(totalInp.value)||0,l=Number(leftInp.value)||0;
    usedInp.value=String(Math.max(0,Math.round((t-l)*10)/10));
   });
  }
  const holSaveBtn=$('ms-hol-save-btn');
  if(holSaveBtn){
   holSaveBtn.addEventListener('click',()=>{
    const newAllowance=Number(totalInp?.value);
    const newUsed=Number(usedInp?.value);
    if(Number.isFinite(newAllowance)&&newAllowance>=1&&newAllowance<=60&&Number.isFinite(newUsed)&&newUsed>=0){
     const newAdjustment=Math.round((newUsed-bal.autoUsed)*10)/10;
     writePrefs({...prefs,holidayAllowance:newAllowance,holidayAdjustment:newAdjustment});
     editingHoliday=false;
     renderHolidayTracker();
    }
   });
  }
  card.querySelectorAll('[data-hol-del]').forEach(btn=>{
   btn.addEventListener('click',()=>{
    const delId=btn.getAttribute('data-hol-del');
    const nextBooked=(prefs.bookedHolidays||[]).filter(h=>h.id!==delId);
    writePrefs({...prefs,bookedHolidays:nextBooked});
    renderHolidayTracker();
   });
  });
 }

 function recordBookedHoliday(from,to){
  const days=expandWorkingDays(from,to);
  if(!days.length)return;
  const prefs=readPrefs();
  const exists=(prefs.bookedHolidays||[]).some(h=>h.from===from&&h.to===to);
  if(exists)return;
  const nextBooked=[...(prefs.bookedHolidays||[]),{id:from+'_'+to+'_'+Date.now(),from,to,days:days.length}];
  writePrefs({...prefs,bookedHolidays:nextBooked});
  renderHolidayTracker();
 }

 api.refresh=()=>{render();renderHolidayTracker()};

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

  renderHolidayTracker();

  // Live preview when picking holiday dates
  ['holidayFrom','holidayTo'].forEach(id=>{
   const el=$(id);
   if(el){
    el.addEventListener('input',()=>renderHolidayTracker());
    el.addEventListener('change',()=>renderHolidayTracker());
   }
  });

  // Auto-deduct working days when generating a Holiday Request PDF
  const originalHolidayPdf=root.generateHolidayPDF;
  if(typeof originalHolidayPdf==='function'){
   root.generateHolidayPDF=async function(){
    const from=$('holidayFrom')?.value||'';
    const to=$('holidayTo')?.value||'';
    const res=await originalHolidayPdf.apply(this,arguments);
    if(from&&to&&from<=to&&expandWorkingDays(from,to).length){
     recordBookedHoliday(from,to);
    }
    return res;
   };
  }

  const originalSwitch=root.switchSection;
  root.switchSection=function(section){
   originalSwitch(section);
   panel.hidden=section!=='milestones';
   if(section==='milestones'){
    render();
    scrollTo(0,0);
   }else if(section==='holiday'){
    renderHolidayTracker();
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
     renderHolidayTracker();
     if($('sectionSelect').value==='milestones')root.switchSection('milestones');
     else{
      const weeksMap=readWeeksMap();
      checkNewUnlocks(evaluateMilestones(computeStats(weeksMap,{timeframe:'all',payHistory:readPayHistory()})));
     }
    }
   };
  }

  document.addEventListener('click',e=>{
   const id=e.target&&e.target.id;
   if(id==='addBtn'||id==='saveEditBtn'){
    setTimeout(()=>{
     const weeksMap=readWeeksMap();
     checkNewUnlocks(evaluateMilestones(computeStats(weeksMap,{timeframe:'all',payHistory:readPayHistory()})));
     renderHolidayTracker();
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
