// Global Christmas mode for ALL accounts and ALL themes (Dec 1 – Jan 5, or ?christmas=on).
// Adds twinkling fairy lights, gentle falling snow, and a festive countdown banner with an easy Snow On/Off toggle.
(function(root){
 'use strict';

 const PREF_KEY='mds_christmas_fx'; // 'on' (default) or 'off'

 function isChristmasWindow(date,override){
  if(override==='on'||override==='1'||override==='true')return true;
  if(override==='off'||override==='0'||override==='false')return false;
  const d=date instanceof Date?date:new Date();
  const m=d.getMonth()+1,day=d.getDate();
  return m===12||(m===1&&day<=5);
 }

 function greetingFor(date,driverName){
  const d=date instanceof Date?date:new Date();
  const m=d.getMonth()+1,day=d.getDate();
  const first=String(driverName||'').trim().split(/\s+/)[0];
  const who=first?`, ${first}`:'';
  if(m===12&&day===25)return {title:`🎅 Merry Christmas${who}!`,badge:'Christmas Day'};
  if(m===12&&day===26)return {title:`🎁 Happy Boxing Day${who}!`,badge:'Festive Break'};
  if(m===1&&day<=5)return {title:`🥂 Happy New Year${who}!`,badge:`Welcome ${d.getFullYear()}`};
  if(m===12&&day<25){
   const left=25-day;
   return {
    title:`🎄 Merry Christmas from the MDS crew${who}!`,
    badge:left===1?'1 day to Christmas':`${left} days to Christmas`
   };
  }
  return {title:`🎄 Season’s Greetings from the MDS crew${who}!`,badge:'Festive Season'};
 }

 const api={isChristmasWindow,greetingFor,PREF_KEY};
 if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
 root.MDSChristmas=api;
 if(!root.document)return;

 const doc=root.document;
 const html=doc.documentElement;
 const $=id=>doc.getElementById(id);
 const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
 const override=new URLSearchParams(location.search).get('christmas');

 function fxEnabled(){
  try{return localStorage.getItem(PREF_KEY)!=='off'}catch(_){return true}
 }
 function setFxEnabled(on){
  try{localStorage.setItem(PREF_KEY,on?'on':'off')}catch(_){}
 }
 function currentUser(){
  try{return localStorage.getItem('timesheet_employee')||localStorage.getItem('ts_auth_user')||''}catch(_){return ''}
 }

 // ---------- Lights ----------
 function syncLights(active){
  let lights=$('xmas-lights');
  // Avoid duplicating if weather-season.js already rendered #mds-lights
  const hasLegacyLights=!!$('mds-lights');
  if(active&&fxEnabled()&&!hasLegacyLights){
   const header=doc.querySelector('#mds-app header')||doc.querySelector('#loginScreen');
   if(header&&!lights){
    lights=doc.createElement('div');
    lights.id='xmas-lights';
    lights.className='xmas-lights';
    lights.setAttribute('aria-hidden','true');
    const count=Math.max(10,Math.ceil(innerWidth/30));
    for(let i=0;i<count;i++){
     const b=doc.createElement('span');
     b.className='xmas-bulb xmas-bulb-'+(i%4);
     b.style.animationDelay=(-Math.random()*1.8).toFixed(2)+'s';
     lights.append(b);
    }
    const app=$('mds-app');
    if(app&&app.contains(header))header.before(lights);
    else doc.body.prepend(lights);
   }
  }else if(lights){
   lights.remove();
  }
 }

 // ---------- Banner ----------
 function syncBanner(active){
  const host=doc.querySelector('#page-log .week-ending-bar')||doc.querySelector('#page-log');
  let banner=$('xmas-banner');
  if(!active||!host){
   banner?.remove();
   return;
  }
  const g=greetingFor(new Date(),currentUser());
  const on=fxEnabled();
  if(!banner){
   banner=doc.createElement('div');
   banner.id='xmas-banner';
   banner.className='xmas-banner';
   if(host.classList.contains('week-ending-bar'))host.before(banner);
   else host.prepend(banner);
  }
  banner.innerHTML=
   `<div class="xmas-banner-copy">
     <strong>${g.title}</strong>
     <span class="xmas-countdown">${g.badge}</span>
    </div>
    <button type="button" class="xmas-toggle" id="xmas-fx-toggle">${on?'❄️ Snow: On':'❄️ Snow: Off'}</button>`;
  const btn=$('xmas-fx-toggle');
  if(btn){
   btn.addEventListener('click',()=>{
    setFxEnabled(!fxEnabled());
    apply();
   });
  }
 }

 // ---------- Falling Snow Canvas ----------
 const snow={canvas:null,ctx:null,raf:0,last:0,flakes:[],w:0,h:0};

 function resizeSnow(){
  if(!snow.canvas)return;
  const dpr=Math.min(2,devicePixelRatio||1);
  snow.w=innerWidth;
  snow.h=innerHeight;
  snow.canvas.width=snow.w*dpr;
  snow.canvas.height=snow.h*dpr;
  snow.ctx.setTransform(dpr,0,0,dpr,0,0);
 }

 function makeFlake(anywhere){
  return {
   x:Math.random()*snow.w,
   y:anywhere?Math.random()*snow.h:-10,
   r:1.3+Math.random()*2.6,
   v:22+Math.random()*38,
   drift:8+Math.random()*16,
   phase:Math.random()*Math.PI*2,
   alpha:0.4+Math.random()*0.5
  };
 }

 function seedFlakes(){
  const want=Math.min(65,Math.max(24,Math.round((snow.w/420)*30)));
  if(snow.flakes.length>want)snow.flakes.length=want;
  while(snow.flakes.length<want)snow.flakes.push(makeFlake(true));
 }

 function stopSnow(){
  if(snow.raf)cancelAnimationFrame(snow.raf);
  snow.raf=0;
  snow.canvas?.remove();
  snow.canvas=null;
  snow.ctx=null;
  snow.flakes=[];
 }

 function tickSnow(now){
  const dt=Math.max(0,Math.min(0.05,(now-snow.last)/1000));
  snow.last=now;
  const g=snow.ctx,W=snow.w,H=snow.h;
  if(!g)return;
  g.clearRect(0,0,W,H);
  const theme=html.dataset.appTheme||'';
  const isLight=theme==='paper'||theme==='sand';
  for(const f of snow.flakes){
   f.y+=f.v*dt;
   f.phase+=dt*1.2;
   f.x+=Math.sin(f.phase)*f.drift*dt;
   if(f.y>H+10||f.x<-15||f.x>W+15)Object.assign(f,makeFlake(false));
   g.beginPath();
   g.arc(f.x,f.y,f.r,0,Math.PI*2);
   g.fillStyle=isLight?`rgba(148,175,214,${f.alpha.toFixed(2)})`:`rgba(240,248,255,${f.alpha.toFixed(2)})`;
   g.fill();
  }
  snow.raf=requestAnimationFrame(tickSnow);
 }

 function syncSnow(active){
  // Don't double-render snow if weather-season.js already has an active .mds-fx canvas
  const hasWeatherFx=!!doc.querySelector('.mds-fx');
  const wanted=active&&fxEnabled()&&!reducedMotion.matches&&!doc.hidden&&!hasWeatherFx;
  if(!wanted){stopSnow();return}
  if(!snow.canvas){
   snow.canvas=doc.createElement('canvas');
   snow.canvas.className='xmas-snow-canvas';
   snow.canvas.setAttribute('aria-hidden','true');
   doc.body.append(snow.canvas);
   snow.ctx=snow.canvas.getContext('2d');
   resizeSnow();
   seedFlakes();
  }
  if(!snow.raf){
   snow.last=performance.now();
   snow.raf=requestAnimationFrame(tickSnow);
  }
 }

 function apply(){
  const active=isChristmasWindow(new Date(),override);
  html.dataset.xmasActive=active&&fxEnabled()?'on':'off';
  syncLights(active);
  syncBanner(active);
  syncSnow(active);
 }

 // Keep decorations synced on theme change, login/logout, and DOM rebuilds
 new MutationObserver(apply).observe(html,{attributes:true,attributeFilter:['data-app-theme','data-ui-overhaul','data-mds-season']});
 const login=$('loginScreen');
 if(login)new MutationObserver(apply).observe(login,{attributes:true,attributeFilter:['class']});
 const app=$('mds-app');
 if(app){
  new MutationObserver(()=>{
   if(isChristmasWindow(new Date(),override)){
    if(!$('xmas-banner')&&doc.querySelector('#page-log .week-ending-bar'))syncBanner(true);
    if(fxEnabled()&&!$('xmas-lights')&&!$('mds-lights'))syncLights(true);
   }
  }).observe(app,{childList:true,subtree:true});
 }

 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)stopSnow();else apply()});
 addEventListener('resize',()=>{if(snow.canvas){resizeSnow();seedFlakes()}});
 reducedMotion.addEventListener?.('change',apply);

 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',apply,{once:true});
 else apply();
 addEventListener('load',apply);
})(typeof window==='undefined'?globalThis:window);
