/* V9.5.58 Clean Audience Renderer
   Focus: stage 3/4 answers always visible, strict gradual reveal, adaptive results without overlapping names. */
'use strict';

const $ = (id) => document.getElementById(id);
const state = {
  teams: [],
  locks: {},
  activeStage3: null,
  stage3Turn: { team: null, teamName: null, turnDuration: 15 },
  stage3Control: { started: true, paused: false },
  stage3ControlLoaded: false,
  stage3Reveal: { active: false, rows: [] },
  stage4Live: { status: 'waiting', index: 0, duration: 15 },
  stage4Reveal: { active: false, rows: [] },
  mode: 'stage3',
  lastHtmlKey: '',
  lastRanks: new Map(),
  lastOrder: '',
  generalDataKey: '',
  generalStartedAt: 0,
  soundEnabled: true,
  audioReady: false,
  audioCtx: null,
  lastTick: {},
  revealCache: { stage3: null, stage4: null }
};

const modes = { live: true, general: true, stage3: true, stage4: true };
const stageNames = { stage1: 'اجمعوا الكنوز', stage2: 'فتشوا الكتب', stage3: 'على المحك', stage4: 'اثبتوا بالحق', final: 'النهائي' };

function esc(x){ return String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function num(v,d=0){ return Number.isFinite(Number(v)) ? Number(v) : d; }
function toMs(v){
  if(!v) return 0;
  if(typeof v === 'number') return v;
  if(v instanceof Date) return v.getTime();
  if(typeof v.toMillis === 'function') return v.toMillis();
  if(typeof v.seconds === 'number') return v.seconds * 1000;
  const n = Number(v); return Number.isFinite(n) ? n : 0;
}
function teamName(t){ return String(t?.name || t?.teamName || t?.id || 'فريق').trim(); }
function province(t){ return String(t?.governorate || t?.province || '').trim(); }
function currentStageKey(t){ const c=String(t?.current||''); if(c.includes('4'))return 'stage4'; if(c.includes('3'))return 'stage3'; if(c.includes('2'))return 'stage2'; return 'stage1'; }
function liveScore(t){ return num((t?.stageScores || {})[currentStageKey(t)],0); }
function totalScore(t){ return num(t?.score, num(t?.stageScores?.stage1)+num(t?.stageScores?.stage2)+num(t?.stageScores?.stage3)+num(t?.stageScores?.stage4)); }
function controlPaused(){ return state.stage3ControlLoaded && (!state.stage3Control?.started || !!state.stage3Control?.paused); }
function leftSeconds(meta,fallback=15){
  if(!meta) return fallback;
  const duration = num(meta.duration || meta.turnDuration || meta.choiceDuration, fallback) || fallback;
  if(controlPaused()) return Math.max(0,num(meta.pausedRemaining,duration));
  const status = String(meta.status || '');
  if(meta.paused || status === 'paused' || status === 'locked' || status === 'revealing') return Math.max(0,num(meta.pausedRemaining,duration));
  let started = toMs(meta.startedAtMs || meta.turnStartedAtMs || meta.choiceStartedAtMs);
  if(!started) started = toMs(meta.updatedAt);
  if(!started) return duration;
  return Math.max(0, duration - Math.floor((Date.now()-started)/1000));
}
function urlMode(){ try { return new URLSearchParams(location.search).get('mode') || ''; } catch(e){ return ''; } }

function unlockAudio(){ try{ state.audioCtx = state.audioCtx || new (window.AudioContext || window.webkitAudioContext)(); state.audioCtx.resume?.(); state.audioReady=true; updateSoundButton(); }catch(e){} }
function updateSoundButton(){ const b=$('soundToggle'); if(b) b.textContent = state.soundEnabled ? '🔊 الصوت' : '🔇 الصوت'; }
function toggleAudienceSound(){ state.soundEnabled = !state.soundEnabled; unlockAudio(); updateSoundButton(); }
window.toggleAudienceSound = toggleAudienceSound;
function beep(key,val){
  const v=num(val,NaN); if(!Number.isFinite(v)||!state.soundEnabled||!state.audioReady) return;
  if(state.lastTick[key]===v) return; state.lastTick[key]=v;
  try{
    const ctx=state.audioCtx||new (window.AudioContext||window.webkitAudioContext)(); state.audioCtx=ctx;
    const o=ctx.createOscillator(), g=ctx.createGain(), now=ctx.currentTime, final=v===0;
    o.type=final?'triangle':'sine'; o.frequency.setValueAtTime(final?780:520,now); if(final)o.frequency.exponentialRampToValueAtTime(1020,now+.18);
    g.gain.setValueAtTime(.0001,now); g.gain.exponentialRampToValueAtTime(final?.12:.045,now+.02); g.gain.exponentialRampToValueAtTime(.0001,now+(final?.28:.12));
    o.connect(g); g.connect(ctx.destination); o.start(now); o.stop(now+(final?.3:.14));
  }catch(e){}
}

function setDisplayMode(mode){ if(!modes[mode])return; if(state.mode!==mode){ state.mode=mode; state.lastHtmlKey=''; if(mode==='general') startGeneralPresentation(true); } render(true); }
window.setDisplayMode = setDisplayMode;
function toggleDisplayFullscreen(){ try{ if(document.fullscreenElement)document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.(); }catch(e){} }
window.toggleDisplayFullscreen = toggleDisplayFullscreen;
function requestFullscreenOnce(){
  const go=()=>{ try{ if(!document.fullscreenElement)document.documentElement.requestFullscreen?.().catch(()=>{}); }catch(e){} };
  setTimeout(go,250);
  document.addEventListener('click',()=>{ unlockAudio(); go(); },{once:true});
  document.addEventListener('keydown',unlockAudio,{once:true});
}
function syncControls(){ document.body.dataset.mode=state.mode; document.querySelectorAll('.audience-clean-controls button[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===state.mode)); updateSoundButton(); }

function countdownHtml(n,title,subtitle){
  return `<section class="aud-clean-countdown ${n<=5?'danger':''}"><div class="aud-count-ring"><div class="aud-count-core"><b>${n}</b></div></div><h2>${esc(title)}</h2>${subtitle?`<p>${esc(subtitle)}</p>`:''}</section>`;
}
function timerHtml(label,left,key){ beep(key,left); return `<div class="aud-mini-timer ${left<=5?'danger':''}"><span>${esc(label)}</span><b>${left}</b><small>ثانية</small></div>`; }
function pausedTimer(label='المؤقت'){ return `<div class="aud-mini-timer paused"><span>${esc(label)}</span><b>متوقف</b></div>`; }

function sortedLive(){ return [...state.teams].sort((a,b)=>(liveScore(b)-liveScore(a))||(totalScore(b)-totalScore(a))||teamName(a).localeCompare(teamName(b),'ar')); }
function sortedGeneralDesc(){ return [...state.teams].sort((a,b)=>(totalScore(b)-totalScore(a))||teamName(a).localeCompare(teamName(b),'ar')); }
function resultMetrics(count){
  count=Math.max(1,Number(count||1));
  const shell=$('audienceDisplayContent');
  const h=shell?.clientHeight || Math.floor((window.innerHeight||900)*.78);
  const gap=count<=6?10:(count<=10?7:5);
  const usable=Math.max(280,h-8);
  const rowH=Math.max(count>14?38:46, Math.min(count<=6?86:(count<=10?66:52), Math.floor((usable-((count-1)*gap))/count)));
  return {rowH,gap};
}
function adminLiveRow(t,i,max){
  const st=currentStageKey(t), pts=liveScore(t), rank=i+1, key=t.id||teamName(t), old=state.lastRanks.get(key), move=old&&old!==rank?(rank<old?'rank-up':'rank-down'):'';
  const gov=province(t), pct=Math.max(4,Math.round((pts/max)*100));
  return `<div class="live-row live-row-v8 compact-live-row adaptive-live-row live-row-v9541 audience-admin-row ${move} ${i===0?'first-place':''}">
    <div class="rank-badge">${i===0?'🏆':rank}</div>
    <div class="live-main"><h3>${i===0?'<span class="crown">👑</span> ':''}<span class="team-title-text">${esc(teamName(t))}</span>${gov?` <span class="province-chip">${esc(gov)}</span>`:''}</h3><p>${esc(stageNames[st]||'-')} — نقاط المرحلة الحالية</p><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div></div>
    <div class="score-number">${pts}<br><small>نقطة</small></div>
  </div>`;
}
function adminGeneralRow(t,i,max){
  const rank=i+1, pts=totalScore(t), pct=Math.max(4,Math.round((pts/max)*100)), gov=province(t);
  return `<div class="general-row-v9520 audience-admin-row ${i===0?'winner first-place':''}">
    <div class="rank-badge">${i===0?'🏆':rank}</div>
    <div class="general-main-v9520"><h3><span class="team-title-text">${esc(teamName(t))}</span>${gov?` <span class="province-chip">${esc(gov)}</span>`:''}</h3><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div></div>
    <div class="score-number">${pts}<br><small>مجموع</small></div>
  </div>`;
}
function renderLive(){
  const list=sortedLive(); if(!list.length)return `<div class="audience-clean-idle"><h2>لا توجد فرق بعد</h2></div>`;
  const max=Math.max(1,...list.map(liveScore));
  const ranks=new Map(list.map((t,i)=>[t.id||teamName(t),i+1]));
  const m=resultMetrics(list.length);
  const rows=list.map((t,i)=>adminLiveRow(t,i,max)).join(''); state.lastRanks=ranks;
  return `<section class="aud-admin-results live-list live-count-${Math.min(20,Math.max(1,list.length))}" style="--live-count:${Math.max(1,list.length)};--aud-row-h:${m.rowH}px;--aud-gap:${m.gap}px">${rows}</section>`;
}
function generalKey(){ return [...state.teams].sort((a,b)=>teamName(a).localeCompare(teamName(b),'ar')).map(t=>`${t.id}:${teamName(t)}:${totalScore(t)}`).join('|'); }
function startGeneralPresentation(force=false){ const key=generalKey(); if(force||key!==state.generalDataKey){ state.generalDataKey=key; state.generalStartedAt=Date.now(); state.lastTick['general-countdown']=undefined; } }
function renderGeneral(){
  const listAll=sortedGeneralDesc(); if(!listAll.length)return `<div class="audience-clean-idle"><h2>لا توجد فرق بعد</h2></div>`;
  startGeneralPresentation(false);
  const elapsed=(Date.now()-state.generalStartedAt)/1000;
  const c=Math.max(0,5-Math.floor(elapsed));
  if(c>0){ beep('general-countdown',c); return countdownHtml(c,'استعدوا لإعلان النتائج','سنبدأ من الأقل نقاطًا ثم نصعد تدريجيًا حتى المركز الأول'); }
  const asc=[...listAll].reverse();
  const visibleCount=Math.min(asc.length,Math.max(0,Math.floor((elapsed-5)/1.05)+1));
  const visibleDesc=[...asc.slice(0,visibleCount)].reverse();
  const max=Math.max(1,...listAll.map(totalScore));
  const m=resultMetrics(listAll.length);
  return `<section class="aud-admin-results general-results-list-v9520 general-results-list-v9541" style="--live-count:${Math.max(1,listAll.length)};--aud-row-h:${m.rowH}px;--aud-gap:${m.gap}px">${visibleDesc.map(t=>adminGeneralRow(t,listAll.findIndex(x=>(x.id||teamName(x))===(t.id||teamName(t))),max)).join('')}</section>`;
}

function stage3Info(){ if(!state.activeStage3?.id)return null; const [ci,i]=String(state.activeStage3.id).split('_').map(Number); const cat=DATA?.stage3?.[ci], q=cat?.qs?.[i]; return cat&&q?{ci,i,cat,q,level:q[0],text:q[1],correct:q[2],key:state.activeStage3.id}:null; }
function stage4Question(){ const idx=num(state.stage4Live?.index,0), q=DATA?.stage4?.[idx]; return q?{idx,q}:null; }
function normalizeRevealRows(reveal){
  if(Array.isArray(reveal?.rows)) return reveal.rows.filter(Boolean);
  if(Array.isArray(reveal?.answers)) return reveal.answers.filter(Boolean);
  if(Array.isArray(reveal?.results)) return reveal.results.filter(Boolean);
  if(reveal?.rows && typeof reveal.rows==='object') return Object.values(reveal.rows).filter(Boolean);
  return [];
}
function cacheReveal(reveal,type){
  const rows=normalizeRevealRows(reveal);
  const id=String(reveal?.revealId||reveal?.startedAtMs||reveal?.updatedAt?.seconds||reveal?.questionId||reveal?.questionIndex||'');
  if(rows.length){
    if(!state.revealCache[type] || state.revealCache[type].id!==id){
      state.revealCache[type]={id,startedAt:toMs(reveal.startedAtMs)||Date.now(),rows:rows.slice(),holdMs:num(reveal.holdMs,12000),title:reveal.title||''};
    }else{
      // Keep latest rows if Firebase sends them after the active flag.
      state.revealCache[type].rows=rows.slice();
    }
  }else if(reveal?.active && !state.revealCache[type]){
    state.revealCache[type]={id:'pending-'+Date.now(),startedAt:Date.now(),rows:[],holdMs:12000,title:reveal.title||''};
  }
  return state.revealCache[type];
}
function revealVisible(reveal,type){
  const snap=cacheReveal(reveal,type); if(!snap)return false;
  if(reveal?.active && !snap.rows.length) return true;
  const per=1500;
  return (Date.now()-snap.startedAt)<(3000+snap.rows.length*per+snap.holdMs);
}
function revealHtml(reveal,type){
  const snap=cacheReveal(reveal,type);
  if(!snap || !snap.rows.length) return countdownHtml(3,'تجهيز النتائج','يتم تحضير الإجابات للعرض');
  const elapsed=Date.now()-snap.startedAt;
  const c=Math.max(0,3-Math.floor(elapsed/1000));
  if(c>0){ beep(type+'-reveal-countdown',c); return countdownHtml(c,type==='stage3'?'إجابات المرحلة الثالثة':'إجابات المرحلة الرابعة','استعدوا لكشف النتائج'); }
  const per=1500;
  const visibleCount=Math.min(snap.rows.length, Math.max(0, Math.floor((elapsed-3000)/per)+1));
  const rows=snap.rows.slice(0,visibleCount);
  return `<div class="aud-reveal-list strict-one-by-one stable-reveal-v9558">${rows.map((r,i)=>{const pts=num(r.points,0), cls=pts>0?'plus':(pts<0?'minus':'zero'), status=r.ok===null||r.ok===undefined?'لم يجب':(r.ok?'صحيحة':'خاطئة');return `<article class="aud-reveal-row ${cls}"><div class="aud-reveal-index">${i+1}</div><h3>${esc(r.name||r.teamName||'فريق')}</h3><p>${esc(r.answer||'لم يجب')}</p><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></article>`;}).join('')}</div>`;
}
function stage3Board(){ const cats=(DATA?.stage3||[]).slice(0,5); return `<div class="aud-stage3-board">${cats.map((cat,ci)=>`<div class="aud-stage3-col"><h3>${esc(cat.cat)}</h3>${(cat.qs||[]).slice(0,6).map((q,i)=>{const key=ci+'_'+i, used=!!state.locks?.[key]?.answered, active=state.activeStage3?.id===key;return `<button disabled class="aud-stage3-btn ${used?'used':''} ${active?'active':''}">${used?'مستخدم':esc(q[0]+' '+(i+1))}</button>`;}).join('')}</div>`).join('')}</div>`; }
function renderStage3(){
  if(revealVisible(state.stage3Reveal,'stage3')) return `<section class="aud-reveal-screen"><h1>${esc(state.revealCache.stage3?.title || state.stage3Reveal?.title || 'إجابات المرحلة الثالثة')}</h1>${revealHtml(state.stage3Reveal,'stage3')}</section>`;
  const info=stage3Info(), choosing=!info;
  const activePaused=!!state.activeStage3?.paused||state.activeStage3?.status==='paused'||state.activeStage3?.status==='locked'||state.activeStage3?.status==='revealing';
  const paused=controlPaused()||activePaused||!!state.stage3Turn?.paused;
  const left=leftSeconds(choosing?state.stage3Turn:state.activeStage3,15);
  const timerPart=paused?pausedTimer(choosing?'اختيار السؤال':'وقت الإجابة'):timerHtml(choosing?'اختيار السؤال':'وقت الإجابة',left,choosing?'stage3-choice':'stage3-answer');
  const top=info?`<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`:`<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;
  return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
}
function renderStage4(){
  if(revealVisible(state.stage4Reveal,'stage4')) return `<section class="aud-reveal-screen"><h1>${esc(state.revealCache.stage4?.title || state.stage4Reveal?.title || 'إجابات المرحلة الرابعة')}</h1>${revealHtml(state.stage4Reveal,'stage4')}</section>`;
  const info=stage4Question(); const asking=state.stage4Live?.status==='asking'; const left=leftSeconds(state.stage4Live,15);
  return `<section class="aud-stage4"><div class="aud-stage-head stage4">${timerHtml('وقت السؤال',asking?left:0,'stage4-answer')}<h2>${asking&&info?esc(info.q.q):'بانتظار بدء سؤال المرحلة الرابعة'}</h2><p>${asking&&info?`سؤال ${info.idx+1} من ${(DATA.stage4||[]).length}`:'التحكم من لوحة الميسر'}</p></div></section>`;
}
function build(){ if(state.mode==='live')return renderLive(); if(state.mode==='general')return renderGeneral(); if(state.mode==='stage4')return renderStage4(); return renderStage3(); }
function render(force=false){ syncControls(); const c=$('audienceDisplayContent'); if(!c)return; const html=build(); const key=state.mode+'|'+html; if(force||key!==state.lastHtmlKey){ c.innerHTML=html; state.lastHtmlKey=key; } }
function scheduleTick(){ setInterval(()=>{ if(['general','stage3','stage4'].includes(state.mode))render(false); },500); }
function listen(){
  db.collection('teams').onSnapshot(snap=>{ state.teams=[]; snap.forEach(d=>state.teams.push({id:d.id,...(d.data()||{})})); state.teams.sort((a,b)=>teamName(a).localeCompare(teamName(b),'ar')); if(state.mode==='general')startGeneralPresentation(false); render(true); },console.error);
  db.collection('stage3Locks').onSnapshot(snap=>{ state.locks={}; snap.forEach(d=>state.locks[d.id]={id:d.id,...(d.data()||{})}); render(true); },console.error);
  db.collection('meta').doc('activeStage3').onSnapshot(d=>{ const x=d.data()||{}; state.activeStage3=x.id?Object.assign({duration:15,status:'asking'},x):null; render(true); },console.error);
  db.collection('meta').doc('stage3Turn').onSnapshot(d=>{ state.stage3Turn=Object.assign({team:null,teamName:null,turnDuration:15},d.data()||{}); render(true); },console.error);
  db.collection('meta').doc('stage3Control').onSnapshot(d=>{ state.stage3ControlLoaded=true; state.stage3Control=Object.assign({started:false,paused:true},d.data()||{}); render(true); },console.error);
  db.collection('meta').doc('stage3Reveal').onSnapshot(d=>{ state.stage3Reveal=Object.assign({active:false,rows:[]},d.data()||{}); render(true); },console.error);
  db.collection('meta').doc('stage4Live').onSnapshot(d=>{ state.stage4Live=Object.assign({status:'waiting',index:0,duration:15},d.data()||{}); render(true); },console.error);
  db.collection('meta').doc('stage4Reveal').onSnapshot(d=>{ state.stage4Reveal=Object.assign({active:false,rows:[]},d.data()||{}); render(true); },console.error);
  db.collection('meta').doc('questionBank').onSnapshot(d=>{ const data=d.data()?.data; if(data){ if(data.stage1)DATA.stage1=data.stage1; if(data.stage2)DATA.stage2=data.stage2; if(data.stage3)DATA.stage3=data.stage3; if(data.stage4)DATA.stage4=data.stage4; render(true); } },console.error);
}
document.addEventListener('DOMContentLoaded',()=>{ const m=urlMode(); if(modes[m])state.mode=m; requestFullscreenOnce(); syncControls(); listen(); scheduleTick(); render(true); });

/* ===== V9.5.60 FINAL: 14s reveal window, dynamic one-by-one reveal, no timer during reveal ===== */
(function(){
  'use strict';
  const REVEAL_TOTAL_MS = 14000;
  const COUNTDOWN_MS = 3000;
  function rowsOf(reveal){
    if(Array.isArray(reveal?.rows)) return reveal.rows.filter(Boolean);
    if(Array.isArray(reveal?.answers)) return reveal.answers.filter(Boolean);
    if(Array.isArray(reveal?.results)) return reveal.results.filter(Boolean);
    if(reveal?.rows && typeof reveal.rows==='object') return Object.values(reveal.rows).filter(Boolean);
    return [];
  }
  function ensureSnap(reveal,type){
    const rows=rowsOf(reveal);
    const id=String(reveal?.revealId||reveal?.startedAtMs||reveal?.updatedAt?.seconds||reveal?.questionId||reveal?.questionIndex||'');
    if(rows.length){
      if(!state.revealCache[type] || state.revealCache[type].id!==id){
        state.revealCache[type]={id,startedAt:toMs(reveal.startedAtMs)||Date.now(),rows:rows.slice(),durationMs:num(reveal.durationMs,REVEAL_TOTAL_MS)||REVEAL_TOTAL_MS,title:reveal.title||''};
      }else{
        state.revealCache[type].rows=rows.slice();
        state.revealCache[type].durationMs=num(reveal.durationMs,state.revealCache[type].durationMs||REVEAL_TOTAL_MS)||REVEAL_TOTAL_MS;
      }
    }else if(reveal?.active && !state.revealCache[type]){
      state.revealCache[type]={id:'pending-'+Date.now(),startedAt:Date.now(),rows:[],durationMs:REVEAL_TOTAL_MS,title:reveal.title||''};
    }
    return state.revealCache[type];
  }
  function isRevealVisible(reveal,type){
    const snap=ensureSnap(reveal,type); if(!snap) return false;
    return (Date.now()-snap.startedAt) < (snap.durationMs||REVEAL_TOTAL_MS);
  }
  function revealMetrics(count){
    count=Math.max(1,Number(count||1));
    const shell=document.querySelector('.audience-clean-content');
    const h=shell?.clientHeight || Math.floor((window.innerHeight||900)*.78);
    const titleReserve=60;
    const gap=count>14?4:(count>10?5:(count>6?7:9));
    const usable=Math.max(230,h-titleReserve-10);
    const rowH=Math.max(count>14?30:36, Math.min(count<=6?84:(count<=10?62:48), Math.floor((usable-((count-1)*gap))/count)));
    return {rowH,gap};
  }
  function revealHtmlFixed(reveal,type){
    const snap=ensureSnap(reveal,type);
    if(!snap || !snap.rows.length) return countdownHtml(3,'تجهيز النتائج','يتم تحضير الإجابات للعرض');
    const elapsed=Date.now()-snap.startedAt;
    const c=Math.max(0,3-Math.floor(elapsed/1000));
    if(c>0){ beep(type+'-reveal-countdown',c); return countdownHtml(c,type==='stage3'?'إجابات المرحلة الثالثة':'إجابات المرحلة الرابعة','استعدوا لكشف النتائج'); }
    const rowsTotal=snap.rows.length;
    const revealWindow=Math.max(3000,(snap.durationMs||REVEAL_TOTAL_MS)-COUNTDOWN_MS-800);
    const per=Math.max(250,Math.min(1200,Math.floor(revealWindow/Math.max(1,rowsTotal))));
    const visibleCount=Math.min(rowsTotal,Math.max(0,Math.floor((elapsed-COUNTDOWN_MS)/per)+1));
    const rows=snap.rows.slice(0,visibleCount);
    const m=revealMetrics(rowsTotal);
    return `<div class="aud-reveal-list stable-fit-v9560" style="--aud-reveal-row-h:${m.rowH}px;--aud-reveal-gap:${m.gap}px;--aud-reveal-count:${rowsTotal}">${rows.map((r,i)=>{const pts=num(r.points,0), cls=pts>0?'plus':(pts<0?'minus':'zero'), status=r.ok===null||r.ok===undefined?'لم يجب':(r.ok?'صحيحة':'خاطئة');return `<article class="aud-reveal-row ${cls}"><div class="aud-reveal-index">${i+1}</div><h3>${esc(r.name||r.teamName||'فريق')}</h3><p>${esc(r.answer||'لم يجب')}</p><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></article>`;}).join('')}</div>`;
  }
  const baseStage3Board = (typeof stage3Board==='function') ? stage3Board : function(){return ''};
  window.renderStage3 = function(){
    if(isRevealVisible(state.stage3Reveal,'stage3')) return `<section class="aud-reveal-screen reveal-v9560"><h1>${esc(state.revealCache.stage3?.title || state.stage3Reveal?.title || 'إجابات المرحلة الثالثة')}</h1>${revealHtmlFixed(state.stage3Reveal,'stage3')}</section>`;
    const info=stage3Info(), choosing=!info;
    const activePaused=!!state.activeStage3?.paused||state.activeStage3?.status==='paused'||state.activeStage3?.status==='locked'||state.activeStage3?.status==='revealing';
    const paused=controlPaused()||activePaused||!!state.stage3Turn?.paused||!!state.stage3Turn?.revealPaused;
    const left=leftSeconds(choosing?state.stage3Turn:state.activeStage3,15);
    const timerPart=paused?pausedTimer(choosing?'اختيار السؤال':'وقت الإجابة'):timerHtml(choosing?'اختيار السؤال':'وقت الإجابة',left,choosing?'stage3-choice':'stage3-answer');
    const top=info?`<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`:`<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;
    return `<section class="aud-stage3">${top}${baseStage3Board()}</section>`;
  };
  window.renderStage4 = function(){
    if(isRevealVisible(state.stage4Reveal,'stage4')) return `<section class="aud-reveal-screen reveal-v9560"><h1>${esc(state.revealCache.stage4?.title || state.stage4Reveal?.title || 'إجابات المرحلة الرابعة')}</h1>${revealHtmlFixed(state.stage4Reveal,'stage4')}</section>`;
    const info=stage4Question(); const asking=state.stage4Live?.status==='asking'; const left=leftSeconds(state.stage4Live,15);
    return `<section class="aud-stage4"><div class="aud-stage-head stage4">${timerHtml('وقت السؤال',asking?left:0,'stage4-answer')}<h2>${asking&&info?esc(info.q.q):'بانتظار بدء سؤال المرحلة الرابعة'}</h2><p>${asking&&info?`سؤال ${info.idx+1} من ${(DATA.stage4||[]).length}`:'التحكم من لوحة الميسر'}</p></div></section>`;
  };
})();

/* ===== V9.5.61 FINAL: stage3 pause truth + general reveal columns ===== */
(function(){
  'use strict';
  function ms(v){
    if(!v) return 0;
    if(typeof v==='number') return v;
    if(typeof v.toMillis==='function') return v.toMillis();
    if(typeof v.seconds==='number') return v.seconds*1000;
    const n=Number(v); return Number.isFinite(n)?n:0;
  }
  function isActuallyPaused(){
    const ctrl = state.stage3Control || {};
    // Treat stage3Control as a pause source only when it explicitly says the started stage is paused.
    // This avoids stale {started:false, paused:true} documents freezing the audience screen.
    const ctrlPaused = !!(state.stage3ControlLoaded && ctrl.started === true && ctrl.paused === true);
    const turnPaused = !!(state.stage3Turn?.paused || state.stage3Turn?.revealPaused);
    const activeStatus = String(state.activeStage3?.status || '');
    const activePaused = !!(state.activeStage3?.paused || activeStatus === 'paused' || activeStatus === 'locked' || activeStatus === 'revealing');
    return ctrlPaused || turnPaused || activePaused;
  }
  leftSeconds = function(meta,fallback=15){
    if(!meta) return fallback;
    const duration = num(meta.duration || meta.turnDuration || meta.choiceDuration, fallback) || fallback;
    if(isActuallyPaused()) return Math.max(0, num(meta.pausedRemaining, duration));
    let started = ms(meta.startedAtMs || meta.turnStartedAtMs || meta.choiceStartedAtMs);
    if(!started) started = ms(meta.updatedAt);
    if(!started) return duration;
    return Math.max(0, duration - Math.floor((Date.now() - started) / 1000));
  };
  function generalLayoutTeams(listDesc, visibleCount){
    const asc=[...listDesc].reverse();
    const visibleSet = new Set(asc.slice(0,visibleCount).map(t=>String(t.id||teamName(t))));
    const visibleDesc = listDesc.filter(t=>visibleSet.has(String(t.id||teamName(t))));
    return visibleDesc;
  }
  function rowGeneral(t, rank, max){
    const pts=totalScore(t), gov=province(t), pct=Math.max(4, Math.round(pts / Math.max(1,max) * 100));
    return `<div class="general-row-v9520 audience-admin-row reveal-general-row-v9561 ${rank===1?'winner first-place':''}">
      <div class="rank-badge">${rank===1?'🏆':rank}</div>
      <div class="general-main-v9520"><h3><span class="team-title-text">${esc(teamName(t))}</span>${gov?` <span class="province-chip">${esc(gov)}</span>`:''}</h3><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div></div>
      <div class="score-number">${pts}<br><small>مجموع</small></div>
    </div>`;
  }
  window.renderGeneral=function(){
    const listDesc=sortedGeneralDesc();
    if(!listDesc.length) return `<div class="audience-clean-idle"><h2>لا توجد فرق بعد</h2></div>`;
    startGeneralPresentation(false);
    const elapsed=(Date.now()-state.generalStartedAt)/1000;
    const c=Math.max(0,5-Math.floor(elapsed));
    if(c>0){ beep('general-countdown',c); return countdownHtml(c,'استعدوا لإعلان النتائج','سنبدأ من الأقل نقاطًا ثم نصعد تدريجيًا حتى المركز الأول'); }
    const per = listDesc.length > 10 ? .55 : .85;
    const visibleCount=Math.min(listDesc.length, Math.max(0, Math.floor((elapsed-5)/per)+1));
    const max=Math.max(1,...listDesc.map(totalScore));
    const visibleDesc=generalLayoutTeams(listDesc,visibleCount);
    const total=listDesc.length, twoCols=total>6;
    if(twoCols){
      const split=Math.ceil(total/2);
      const right=[]; const left=[];
      visibleDesc.forEach(t=>{
        const rank=listDesc.findIndex(x=>String(x.id||teamName(x))===String(t.id||teamName(t)))+1;
        if(rank<=split) right.push({t,rank}); else left.push({t,rank});
      });
      // right: 1,2,3 / left: 6,5,4 as requested.
      right.sort((a,b)=>a.rank-b.rank);
      left.sort((a,b)=>b.rank-a.rank);
      return `<section class="aud-general-columns-v9561"><div class="aud-general-col left">${left.map(x=>rowGeneral(x.t,x.rank,max)).join('')}</div><div class="aud-general-col right">${right.map(x=>rowGeneral(x.t,x.rank,max)).join('')}</div></section>`;
    }
    return `<section class="aud-admin-results general-results-list-v9520 general-results-list-v9541 general-results-v9561">${visibleDesc.map(t=>rowGeneral(t,listDesc.findIndex(x=>String(x.id||teamName(x))===String(t.id||teamName(t)))+1,max)).join('')}</section>`;
  };
  window.renderStage3=function(){
    if(typeof isRevealVisible==='function' && isRevealVisible(state.stage3Reveal,'stage3')) return `<section class="aud-reveal-screen reveal-v9560"><h1>${esc(state.revealCache.stage3?.title || state.stage3Reveal?.title || 'إجابات المرحلة الثالثة')}</h1>${revealHtmlFixed(state.stage3Reveal,'stage3')}</section>`;
    const info=stage3Info();
    const choosing=!info;
    const paused=isActuallyPaused();
    const left=leftSeconds(choosing?state.stage3Turn:state.activeStage3,15);
    const timerPart=paused?pausedTimer(choosing?'اختيار السؤال':'وقت الإجابة'):timerHtml(choosing?'اختيار السؤال':'وقت الإجابة',left,choosing?'stage3-choice':'stage3-answer');
    const top=info?`<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`:`<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;
    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };
})();

/* ===== V9.5.61b FINAL: self-contained stage3 reveal visibility for final renderer ===== */
(function(){
  'use strict';
  const LOCAL_REVEAL_MS=14000, COUNT_MS=3000;
  const localCache={stage3:null};
  function rowsOf(reveal){
    if(Array.isArray(reveal?.rows)) return reveal.rows.filter(Boolean);
    if(Array.isArray(reveal?.answers)) return reveal.answers.filter(Boolean);
    if(Array.isArray(reveal?.results)) return reveal.results.filter(Boolean);
    if(reveal?.rows && typeof reveal.rows==='object') return Object.values(reveal.rows).filter(Boolean);
    return [];
  }
  function snap(reveal,type){
    const rows=rowsOf(reveal);
    const id=String(reveal?.revealId||reveal?.startedAtMs||reveal?.updatedAt?.seconds||reveal?.questionId||'');
    if(rows.length){
      if(!localCache[type]||localCache[type].id!==id) localCache[type]={id,rows:rows.slice(),startedAt:toMs(reveal.startedAtMs)||Date.now(),durationMs:num(reveal.durationMs,LOCAL_REVEAL_MS)||LOCAL_REVEAL_MS,title:reveal.title||''};
      else localCache[type].rows=rows.slice();
    }else if(reveal?.active && !localCache[type]) localCache[type]={id:'pending-'+Date.now(),rows:[],startedAt:Date.now(),durationMs:LOCAL_REVEAL_MS,title:reveal.title||''};
    return localCache[type];
  }
  function showReveal(reveal,type){ const s=snap(reveal,type); return !!s && (Date.now()-s.startedAt)<(s.durationMs||LOCAL_REVEAL_MS); }
  function revealMarkup(reveal,type){
    const s=snap(reveal,type);
    if(!s||!s.rows.length) return countdownHtml(3,'تجهيز النتائج','يتم تحضير الإجابات للعرض');
    const elapsed=Date.now()-s.startedAt;
    const c=Math.max(0,3-Math.floor(elapsed/1000));
    if(c>0){beep(type+'-reveal-countdown',c); return countdownHtml(c,type==='stage3'?'إجابات المرحلة الثالثة':'إجابات المرحلة الرابعة','استعدوا لكشف النتائج');}
    const total=s.rows.length;
    const per=Math.max(350,Math.min(1100,Math.floor(((s.durationMs||LOCAL_REVEAL_MS)-COUNT_MS-900)/Math.max(1,total))));
    const visible=Math.min(total,Math.max(0,Math.floor((elapsed-COUNT_MS)/per)+1));
    const rows=s.rows.slice(0,visible);
    return `<div class="aud-reveal-list stable-fit-v9560" style="--aud-reveal-count:${total}">${rows.map((r,i)=>{const pts=num(r.points,0), cls=pts>0?'plus':(pts<0?'minus':'zero'), status=r.ok===null||r.ok===undefined?'لم يجب':(r.ok?'صحيحة':'خاطئة');return `<article class="aud-reveal-row ${cls}"><div class="aud-reveal-index">${i+1}</div><h3>${esc(r.name||r.teamName||'فريق')}</h3><p>${esc(r.answer||'لم يجب')}</p><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></article>`;}).join('')}</div>`;
  }
  window.renderStage3=function(){
    if(showReveal(state.stage3Reveal,'stage3')) return `<section class="aud-reveal-screen reveal-v9560"><h1>${esc(localCache.stage3?.title || state.stage3Reveal?.title || 'إجابات المرحلة الثالثة')}</h1>${revealMarkup(state.stage3Reveal,'stage3')}</section>`;
    const info=stage3Info(); const choosing=!info;
    const ctrl=state.stage3Control||{};
    const ctrlPaused=!!(state.stage3ControlLoaded && ctrl.started===true && ctrl.paused===true);
    const activeStatus=String(state.activeStage3?.status||'');
    const paused=ctrlPaused || !!state.stage3Turn?.paused || !!state.stage3Turn?.revealPaused || !!state.activeStage3?.paused || ['paused','locked','revealing'].includes(activeStatus);
    const left=leftSeconds(choosing?state.stage3Turn:state.activeStage3,15);
    const timerPart=paused?pausedTimer(choosing?'اختيار السؤال':'وقت الإجابة'):timerHtml(choosing?'اختيار السؤال':'وقت الإجابة',left,choosing?'stage3-choice':'stage3-answer');
    const top=info?`<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`:`<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;
    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };
})();


/* ===== V9.5.62 FINAL: two-column ranking layout + slower general reveal + correct stage3 running state ===== */
(function(){
  'use strict';

  function fitCount(count){
    count=Number(count||0);
    if(count<=4) return 'few';
    if(count<=8) return 'medium';
    if(count<=12) return 'large';
    return 'xlarge';
  }

  function resultMetrics(count){
    count=Math.max(1,Number(count||1));
    const shell=document.querySelector('.audience-clean-content');
    const h=shell?.clientHeight || Math.floor((window.innerHeight||900)*.78);
    const cols=count>3?2:1;
    const rows=Math.ceil(count/cols);
    const gap=count>12?7:(count>8?9:12);
    const rowH=Math.max(count>12?54:64, Math.min(count<=4?116:(count<=8?92:74), Math.floor((Math.max(280,h)-((rows-1)*gap))/Math.max(1,rows))));
    return {cols,rows,gap,rowH};
  }

  function rankOf(listDesc,t){
    const k=String(t.id||teamName(t));
    return listDesc.findIndex(x=>String(x.id||teamName(x))===k)+1;
  }

  function resultRow(t,rank,opts={}){
    const pts=opts.total?totalScore(t):liveScore(t);
    const max=Math.max(1,opts.max||pts||1);
    const pct=Math.max(4,Math.round(pts/max*100));
    const key=t.id||teamName(t);
    const old=state.lastRanks.get(key);
    const move=(!opts.total && old && old!==rank)?(rank<old?'rank-up':'rank-down'):'';
    return `<article class="aud-rank-row-v9562 ${rank===1?'leader':''} ${move} ${opts.reveal?'reveal':''}" style="--pct:${pct}%">
      <div class="aud-rank-score-v9562"><b>${pts}</b><small>${opts.total?'مجموع':'نقاط'}</small></div>
      <div class="aud-rank-main-v9562">
        <h3>${esc(teamName(t))}</h3>
        ${province(t)?`<p>${esc(province(t))}</p>`:''}
        <div class="aud-rank-bar-v9562"><span></span></div>
      </div>
      <div class="aud-rank-num-v9562">${rank===1?'🏆':rank}</div>
    </article>`;
  }

  function twoColumnSection(listDesc, visibleDesc, opts={}){
    const total=listDesc.length;
    const m=resultMetrics(total);
    if(total<=3){
      return `<section class="aud-results-v9562 one ${fitCount(total)}" style="--row-h:${m.rowH}px;--row-gap:${m.gap}px">${visibleDesc.map(t=>resultRow(t,rankOf(listDesc,t),opts)).join('')}</section>`;
    }
    const split=Math.ceil(total/2);
    const right=[], left=[];
    visibleDesc.forEach(t=>{
      const r=rankOf(listDesc,t);
      if(r<=split) right.push({t,rank:r}); else left.push({t,rank:r});
    });
    right.sort((a,b)=>a.rank-b.rank);
    left.sort((a,b)=>a.rank-b.rank);
    return `<section class="aud-results-v9562 two ${fitCount(total)}" style="--row-h:${m.rowH}px;--row-gap:${m.gap}px">
      <div class="aud-results-col-v9562 left">${left.map(x=>resultRow(x.t,x.rank,opts)).join('')}</div>
      <div class="aud-results-col-v9562 right">${right.map(x=>resultRow(x.t,x.rank,opts)).join('')}</div>
    </section>`;
  }

  function sortedLiveDesc(){
    return [...state.teams].sort((a,b)=>(liveScore(b)-liveScore(a))||(totalScore(b)-totalScore(a))||teamName(a).localeCompare(teamName(b),'ar'));
  }
  function sortedTotalDesc(){
    return [...state.teams].sort((a,b)=>(totalScore(b)-totalScore(a))||teamName(a).localeCompare(teamName(b),'ar'));
  }

  window.renderLive=function(){
    const list=sortedLiveDesc();
    if(!list.length) return `<div class="audience-clean-idle"><h2>لا توجد فرق بعد</h2></div>`;
    const max=Math.max(1,...list.map(liveScore));
    const ranks=new Map(list.map((t,i)=>[t.id||teamName(t),i+1]));
    const html=twoColumnSection(list,list,{total:false,max});
    state.lastRanks=ranks;
    return html;
  };

  window.renderGeneral=function(){
    const list=sortedTotalDesc();
    if(!list.length) return `<div class="audience-clean-idle"><h2>لا توجد فرق بعد</h2></div>`;
    startGeneralPresentation(false);
    const elapsed=(Date.now()-state.generalStartedAt)/1000;
    const count=Math.max(0,5-Math.floor(elapsed));
    if(count>0){ beep('general-countdown',count); return countdownHtml(count,'استعدوا لإعلان النتائج','سنبدأ من الأقل نقاطًا ثم نصعد تدريجيًا حتى المركز الأول'); }

    // Reveal from lowest rank to highest rank slowly, but final layout is always:
    // left column: 4,5,6 / right column: 1,2,3
    const asc=[...list].reverse();
    const per=1.25;
    const visibleCount=Math.min(list.length,Math.max(0,Math.floor((elapsed-5)/per)+1));
    const visibleKeys=new Set(asc.slice(0,visibleCount).map(t=>String(t.id||teamName(t))));
    const visibleDesc=list.filter(t=>visibleKeys.has(String(t.id||teamName(t))));
    const max=Math.max(1,...list.map(totalScore));
    return twoColumnSection(list,visibleDesc,{total:true,max,reveal:true});
  };

  function isStage3PausedForAudience(){
    const turn=state.stage3Turn||{};
    const active=state.activeStage3||{};
    const ctrl=state.stage3Control||{};
    // If a turn timer is running, the audience is not paused, even if an old paused flag survived.
    if(turn.turnStartedAtMs || turn.startedAtMs || active.startedAtMs) return false;
    // reveal state pauses timers implicitly only while visible
    const activeStatus=String(active.status||'');
    if(activeStatus==='asking') return false;
    if(activeStatus==='paused' || activeStatus==='locked') return true;
    if(turn.paused && !(turn.turnStartedAtMs || turn.startedAtMs)) return true;
    if(state.stage3ControlLoaded && ctrl.started===true && ctrl.paused===true && !(turn.turnStartedAtMs||active.startedAtMs)) return true;
    return false;
  }

  window.renderStage3=function(){
    const revealVisible = (typeof showReveal==='function' && showReveal(state.stage3Reveal,'stage3')) ||
      (typeof isRevealVisible==='function' && isRevealVisible(state.stage3Reveal,'stage3'));
    if(revealVisible){
      const title=state.revealCache?.stage3?.title || state.stage3Reveal?.title || 'إجابات المرحلة الثالثة';
      const markup = typeof revealMarkup==='function' ? revealMarkup(state.stage3Reveal,'stage3') :
        (typeof revealHtmlFixed==='function' ? revealHtmlFixed(state.stage3Reveal,'stage3') : '<div class="audience-clean-idle"><h2>جاري عرض النتائج...</h2></div>');
      return `<section class="aud-reveal-screen reveal-v9560"><h1>${esc(title)}</h1>${markup}</section>`;
    }

    const info=stage3Info();
    const choosing=!info;
    const paused=isStage3PausedForAudience();
    const left=leftSeconds(choosing?state.stage3Turn:state.activeStage3,15);
    const timerPart=paused?pausedTimer(choosing?'اختيار السؤال':'وقت الإجابة'):timerHtml(choosing?'اختيار السؤال':'وقت الإجابة',left,choosing?'stage3-choice':'stage3-answer');
    const top=info
      ? `<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`
      : `<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;
    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };
})();


/* ===== V9.5.63 FINAL: swap columns + hard sync stage3 audience with admin state ===== */
(function(){
  'use strict';

  function ms(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function fitCountV9563(count){
    count = Number(count || 0);
    if(count <= 4) return 'few';
    if(count <= 8) return 'medium';
    if(count <= 12) return 'large';
    return 'xlarge';
  }

  function resultMetricsV9563(count){
    count = Math.max(1, Number(count || 1));
    const shell = document.querySelector('.audience-clean-content');
    const h = shell?.clientHeight || Math.floor((window.innerHeight || 900) * .78);
    const cols = count > 3 ? 2 : 1;
    const rows = Math.ceil(count / cols);
    const gap = count > 12 ? 7 : (count > 8 ? 9 : 12);
    const rowH = Math.max(
      count > 12 ? 54 : 64,
      Math.min(count <= 4 ? 116 : (count <= 8 ? 92 : 74), Math.floor((Math.max(280, h) - ((rows - 1) * gap)) / Math.max(1, rows)))
    );
    return { cols, rows, gap, rowH };
  }

  function sortedLiveDescV9563(){
    return [...state.teams].sort((a,b)=>
      (liveScore(b)-liveScore(a)) ||
      (totalScore(b)-totalScore(a)) ||
      teamName(a).localeCompare(teamName(b),'ar')
    );
  }

  function sortedTotalDescV9563(){
    return [...state.teams].sort((a,b)=>
      (totalScore(b)-totalScore(a)) ||
      teamName(a).localeCompare(teamName(b),'ar')
    );
  }

  function rankOfV9563(listDesc, t){
    const k = String(t.id || teamName(t));
    return listDesc.findIndex(x => String(x.id || teamName(x)) === k) + 1;
  }

  function resultRowV9563(t, rank, opts={}){
    const pts = opts.total ? totalScore(t) : liveScore(t);
    const max = Math.max(1, opts.max || pts || 1);
    const pct = Math.max(4, Math.round(pts / max * 100));
    const key = t.id || teamName(t);
    const old = state.lastRanks.get(key);
    const move = (!opts.total && old && old !== rank) ? (rank < old ? 'rank-up' : 'rank-down') : '';
    return `<article class="aud-rank-row-v9562 ${rank===1?'leader':''} ${move} ${opts.reveal?'reveal':''}" style="--pct:${pct}%">
      <div class="aud-rank-score-v9562"><b>${pts}</b><small>${opts.total?'مجموع':'نقاط'}</small></div>
      <div class="aud-rank-main-v9562">
        <h3>${esc(teamName(t))}</h3>
        ${province(t)?`<p>${esc(province(t))}</p>`:''}
        <div class="aud-rank-bar-v9562"><span></span></div>
      </div>
      <div class="aud-rank-num-v9562">${rank===1?'🏆':rank}</div>
    </article>`;
  }

  function twoColumnSectionV9563(listDesc, visibleDesc, opts={}){
    const total = listDesc.length;
    const m = resultMetricsV9563(total);
    if(total <= 3){
      return `<section class="aud-results-v9562 one ${fitCountV9563(total)}" style="--row-h:${m.rowH}px;--row-gap:${m.gap}px">${visibleDesc.map(t=>resultRowV9563(t, rankOfV9563(listDesc,t), opts)).join('')}</section>`;
    }

    const split = Math.ceil(total / 2);
    const topRanks = [];
    const lowerRanks = [];

    visibleDesc.forEach(t => {
      const r = rankOfV9563(listDesc, t);
      if(r <= split) topRanks.push({t, rank:r});
      else lowerRanks.push({t, rank:r});
    });

    topRanks.sort((a,b)=>a.rank-b.rank);       // 1,2,3
    lowerRanks.sort((a,b)=>a.rank-b.rank);     // 4,5,6

    // Requested: LEFT = 1,2,3 / RIGHT = 4,5,6
    return `<section class="aud-results-v9562 two ${fitCountV9563(total)}" style="--row-h:${m.rowH}px;--row-gap:${m.gap}px">
      <div class="aud-results-col-v9562 left">${topRanks.map(x=>resultRowV9563(x.t,x.rank,opts)).join('')}</div>
      <div class="aud-results-col-v9562 right">${lowerRanks.map(x=>resultRowV9563(x.t,x.rank,opts)).join('')}</div>
    </section>`;
  }

  window.renderLive = function(){
    const list = sortedLiveDescV9563();
    if(!list.length) return `<div class="audience-clean-idle"><h2>لا توجد فرق بعد</h2></div>`;
    const max = Math.max(1, ...list.map(liveScore));
    const ranks = new Map(list.map((t,i)=>[t.id || teamName(t), i+1]));
    const html = twoColumnSectionV9563(list, list, { total:false, max });
    state.lastRanks = ranks;
    return html;
  };

  window.renderGeneral = function(){
    const list = sortedTotalDescV9563();
    if(!list.length) return `<div class="audience-clean-idle"><h2>لا توجد فرق بعد</h2></div>`;
    startGeneralPresentation(false);

    const elapsed = (Date.now() - state.generalStartedAt) / 1000;
    const count = Math.max(0, 5 - Math.floor(elapsed));
    if(count > 0){
      beep('general-countdown', count);
      return countdownHtml(count, 'استعدوا لإعلان النتائج', 'سنبدأ من الأقل نقاطًا ثم نصعد تدريجيًا حتى المركز الأول');
    }

    const asc = [...list].reverse();
    const per = 1.25;
    const visibleCount = Math.min(list.length, Math.max(0, Math.floor((elapsed - 5) / per) + 1));
    const visibleKeys = new Set(asc.slice(0, visibleCount).map(t => String(t.id || teamName(t))));
    const visibleDesc = list.filter(t => visibleKeys.has(String(t.id || teamName(t))));
    const max = Math.max(1, ...list.map(totalScore));

    return twoColumnSectionV9563(list, visibleDesc, { total:true, max, reveal:true });
  };

  function isStage3PausedForAudienceV9563(){
    const turn = state.stage3Turn || {};
    const active = state.activeStage3 || {};
    const ctrl = state.stage3Control || {};
    const activeStatus = String(active.status || '');

    // A live turn or live question is the source of truth: not paused.
    if(ms(turn.turnStartedAtMs || turn.startedAtMs || turn.choiceStartedAtMs) > 0) return false;
    if(ms(active.startedAtMs) > 0 && activeStatus === 'asking') return false;
    if(activeStatus === 'asking' && active.id) return false;

    // Pause is real only when explicitly paused AND there is no running turn/question.
    if(activeStatus === 'paused' || activeStatus === 'locked') return true;
    if(turn.paused === true || turn.revealPaused === true) return true;
    if(state.stage3ControlLoaded && ctrl.started === true && ctrl.paused === true) return true;

    return false;
  }

  function leftSecondsV9563(meta, fallback=15){
    if(!meta) return fallback;
    const duration = num(meta.duration || meta.turnDuration || meta.choiceDuration, fallback) || fallback;
    if(isStage3PausedForAudienceV9563()) return Math.max(0, num(meta.pausedRemaining, duration));
    let started = ms(meta.startedAtMs || meta.turnStartedAtMs || meta.choiceStartedAtMs);
    if(!started) started = ms(meta.updatedAt);
    if(!started) return duration;
    return Math.max(0, duration - Math.floor((Date.now() - started) / 1000));
  }

  window.renderStage3 = function(){
    const revealVisible =
      (typeof showReveal === 'function' && showReveal(state.stage3Reveal,'stage3')) ||
      (typeof isRevealVisible === 'function' && isRevealVisible(state.stage3Reveal,'stage3'));

    if(revealVisible){
      const title = state.revealCache?.stage3?.title || state.stage3Reveal?.title || 'إجابات المرحلة الثالثة';
      const markup = typeof revealMarkup === 'function'
        ? revealMarkup(state.stage3Reveal,'stage3')
        : (typeof revealHtmlFixed === 'function'
          ? revealHtmlFixed(state.stage3Reveal,'stage3')
          : '<div class="audience-clean-idle"><h2>جاري عرض النتائج...</h2></div>');
      return `<section class="aud-reveal-screen reveal-v9560"><h1>${esc(title)}</h1>${markup}</section>`;
    }

    const info = stage3Info();
    const choosing = !info;
    const paused = isStage3PausedForAudienceV9563();
    const left = leftSecondsV9563(choosing ? state.stage3Turn : state.activeStage3, 15);
    const timerPart = paused
      ? pausedTimer(choosing ? 'اختيار السؤال' : 'وقت الإجابة')
      : timerHtml(choosing ? 'اختيار السؤال' : 'وقت الإجابة', left, choosing ? 'stage3-choice' : 'stage3-answer');

    const top = info
      ? `<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`
      : `<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;

    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };
})();


/* ===== V9.5.64 FINAL: RIGHT column ranks 1-2-3 + self-contained Stage 3 reveal ===== */
(function(){
  'use strict';

  const stage3RevealCacheV9564 = { id: '', rows: [], startedAt: 0, durationMs: 14000, title: '' };

  function toMsV9564(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function revealRowsV9564(reveal){
    let rows = [];
    if(Array.isArray(reveal?.rows)) rows = reveal.rows;
    else if(Array.isArray(reveal?.answers)) rows = reveal.answers;
    else if(Array.isArray(reveal?.results)) rows = reveal.results;
    else if(reveal?.rows && typeof reveal.rows === 'object') rows = Object.values(reveal.rows);
    else if(reveal?.answers && typeof reveal.answers === 'object') rows = Object.values(reveal.answers);
    else if(reveal?.results && typeof reveal.results === 'object') rows = Object.values(reveal.results);
    return rows.filter(Boolean).map(r => ({
      name: r.name || r.teamName || r.team || 'فريق',
      answer: r.answer || r.selected || r.value || 'لم يجب',
      ok: r.ok,
      points: num(r.points,0),
      teamId: r.teamId || r.id || ''
    }));
  }

  function updateStage3RevealCacheV9564(){
    const reveal = state.stage3Reveal || {};
    const rows = revealRowsV9564(reveal);
    const id = String(reveal.revealId || reveal.startedAtMs || reveal.updatedAt?.seconds || reveal.questionId || '');
    if(rows.length){
      if(stage3RevealCacheV9564.id !== id){
        stage3RevealCacheV9564.id = id || ('stage3-'+Date.now());
        stage3RevealCacheV9564.rows = rows.slice();
        stage3RevealCacheV9564.startedAt = toMsV9564(reveal.startedAtMs) || Date.now();
        stage3RevealCacheV9564.durationMs = num(reveal.durationMs || reveal.holdMs, 14000) || 14000;
        stage3RevealCacheV9564.title = reveal.title || 'إجابات المرحلة الثالثة';
      }else{
        stage3RevealCacheV9564.rows = rows.slice();
      }
    }
    return stage3RevealCacheV9564;
  }

  function isStage3RevealVisibleV9564(){
    const snap = updateStage3RevealCacheV9564();
    if(!snap.rows.length) return false;
    const reveal = state.stage3Reveal || {};
    const elapsed = Date.now() - (snap.startedAt || Date.now());
    return reveal.active === true || elapsed < (snap.durationMs || 14000);
  }

  function stage3RevealHtmlV9564(){
    const snap = updateStage3RevealCacheV9564();
    if(!snap.rows.length) return `<div class="audience-clean-idle"><h2>بانتظار إرسال النتائج من لوحة الميسر</h2></div>`;
    const elapsed = Date.now() - (snap.startedAt || Date.now());
    const count = Math.max(0, 3 - Math.floor(elapsed / 1000));
    if(count > 0){
      beep('stage3-reveal-countdown', count);
      return countdownHtml(count, 'إجابات المرحلة الثالثة', 'استعدوا لكشف النتائج');
    }
    const total = snap.rows.length;
    const available = Math.max(4000, (snap.durationMs || 14000) - 3000 - 1000);
    const per = Math.max(650, Math.min(1300, Math.floor(available / Math.max(1,total))));
    const visible = Math.min(total, Math.max(0, Math.floor((elapsed - 3000) / per) + 1));
    const rows = snap.rows.slice(0, visible);
    return `<div class="aud-reveal-list stable-fit-v9560" style="--aud-reveal-count:${total}">${rows.map((r,i)=>{
      const pts = num(r.points,0);
      const cls = pts > 0 ? 'plus' : (pts < 0 ? 'minus' : 'zero');
      const status = r.ok === null || r.ok === undefined ? 'لم يجب' : (r.ok ? 'صحيحة' : 'خاطئة');
      return `<article class="aud-reveal-row ${cls}">
        <div class="aud-reveal-index">${i+1}</div>
        <h3>${esc(r.name || 'فريق')}</h3>
        <p>${esc(r.answer || 'لم يجب')}</p>
        <span>${status}</span>
        <strong>${pts>0?'+':''}${pts}</strong>
      </article>`;
    }).join('')}</div>`;
  }

  function fitCountV9564(count){
    count = Number(count || 0);
    if(count <= 4) return 'few';
    if(count <= 8) return 'medium';
    if(count <= 12) return 'large';
    return 'xlarge';
  }

  function resultMetricsV9564(count){
    count = Math.max(1, Number(count || 1));
    const shell = document.querySelector('.audience-clean-content');
    const h = shell?.clientHeight || Math.floor((window.innerHeight || 900) * .78);
    const cols = count > 3 ? 2 : 1;
    const rows = Math.ceil(count / cols);
    const gap = count > 12 ? 7 : (count > 8 ? 9 : 12);
    const rowH = Math.max(
      count > 12 ? 54 : 64,
      Math.min(count <= 4 ? 116 : (count <= 8 ? 92 : 74), Math.floor((Math.max(280, h) - ((rows - 1) * gap)) / Math.max(1, rows)))
    );
    return { gap, rowH };
  }

  function sortedLiveDescV9564(){
    return [...state.teams].sort((a,b)=>(liveScore(b)-liveScore(a))||(totalScore(b)-totalScore(a))||teamName(a).localeCompare(teamName(b),'ar'));
  }

  function sortedTotalDescV9564(){
    return [...state.teams].sort((a,b)=>(totalScore(b)-totalScore(a))||teamName(a).localeCompare(teamName(b),'ar'));
  }

  function rankOfV9564(listDesc,t){
    const k = String(t.id || teamName(t));
    return listDesc.findIndex(x => String(x.id || teamName(x)) === k) + 1;
  }

  function rowV9564(t,rank,opts={}){
    const pts = opts.total ? totalScore(t) : liveScore(t);
    const max = Math.max(1, opts.max || pts || 1);
    const pct = Math.max(4, Math.round(pts / max * 100));
    const key = t.id || teamName(t);
    const old = state.lastRanks.get(key);
    const move = (!opts.total && old && old !== rank) ? (rank < old ? 'rank-up' : 'rank-down') : '';
    return `<article class="aud-rank-row-v9562 ${rank===1?'leader':''} ${move} ${opts.reveal?'reveal':''}" style="--pct:${pct}%">
      <div class="aud-rank-score-v9562"><b>${pts}</b><small>${opts.total?'مجموع':'نقاط'}</small></div>
      <div class="aud-rank-main-v9562">
        <h3>${esc(teamName(t))}</h3>
        ${province(t)?`<p>${esc(province(t))}</p>`:''}
        <div class="aud-rank-bar-v9562"><span></span></div>
      </div>
      <div class="aud-rank-num-v9562">${rank===1?'🏆':rank}</div>
    </article>`;
  }

  function twoColumnSectionV9564(listDesc, visibleDesc, opts={}){
    const total = listDesc.length;
    const m = resultMetricsV9564(total);
    if(total <= 3){
      return `<section class="aud-results-v9562 one ${fitCountV9564(total)}" style="--row-h:${m.rowH}px;--row-gap:${m.gap}px">${visibleDesc.map(t=>rowV9564(t,rankOfV9564(listDesc,t),opts)).join('')}</section>`;
    }
    const split = Math.ceil(total / 2);
    const topRanks = [];
    const lowerRanks = [];
    visibleDesc.forEach(t=>{
      const r = rankOfV9564(listDesc,t);
      if(r <= split) topRanks.push({t,rank:r});
      else lowerRanks.push({t,rank:r});
    });
    topRanks.sort((a,b)=>a.rank-b.rank);       // 1,2,3
    lowerRanks.sort((a,b)=>a.rank-b.rank);     // 4,5,6

    // Requested final layout: RIGHT = 1,2,3 / LEFT = 4,5,6
    return `<section class="aud-results-v9562 two ${fitCountV9564(total)}" style="--row-h:${m.rowH}px;--row-gap:${m.gap}px">
      <div class="aud-results-col-v9562 left">${lowerRanks.map(x=>rowV9564(x.t,x.rank,opts)).join('')}</div>
      <div class="aud-results-col-v9562 right">${topRanks.map(x=>rowV9564(x.t,x.rank,opts)).join('')}</div>
    </section>`;
  }

  window.renderLive = function(){
    const list = sortedLiveDescV9564();
    if(!list.length) return `<div class="audience-clean-idle"><h2>لا توجد فرق بعد</h2></div>`;
    const max = Math.max(1, ...list.map(liveScore));
    state.lastRanks = new Map(list.map((t,i)=>[t.id || teamName(t), i+1]));
    return twoColumnSectionV9564(list, list, { total:false, max });
  };

  window.renderGeneral = function(){
    const list = sortedTotalDescV9564();
    if(!list.length) return `<div class="audience-clean-idle"><h2>لا توجد فرق بعد</h2></div>`;
    startGeneralPresentation(false);
    const elapsed = (Date.now() - state.generalStartedAt) / 1000;
    const count = Math.max(0, 5 - Math.floor(elapsed));
    if(count > 0){
      beep('general-countdown', count);
      return countdownHtml(count, 'استعدوا لإعلان النتائج', 'سنبدأ من الأقل نقاطًا ثم نصعد تدريجيًا حتى المركز الأول');
    }
    const asc = [...list].reverse();
    const per = 1.25;
    const visibleCount = Math.min(list.length, Math.max(0, Math.floor((elapsed - 5) / per) + 1));
    const visibleKeys = new Set(asc.slice(0, visibleCount).map(t => String(t.id || teamName(t))));
    const visibleDesc = list.filter(t => visibleKeys.has(String(t.id || teamName(t))));
    const max = Math.max(1, ...list.map(totalScore));
    return twoColumnSectionV9564(list, visibleDesc, { total:true, max, reveal:true });
  };

  function isStage3PausedV9564(){
    const turn = state.stage3Turn || {};
    const active = state.activeStage3 || {};
    const ctrl = state.stage3Control || {};
    const activeStatus = String(active.status || '');
    if(toMsV9564(turn.turnStartedAtMs || turn.startedAtMs || turn.choiceStartedAtMs) > 0) return false;
    if(toMsV9564(active.startedAtMs) > 0 && activeStatus === 'asking') return false;
    if(activeStatus === 'asking' && active.id) return false;
    if(activeStatus === 'paused' || activeStatus === 'locked') return true;
    if(turn.paused === true || turn.revealPaused === true) return true;
    if(state.stage3ControlLoaded && ctrl.started === true && ctrl.paused === true) return true;
    return false;
  }

  function leftV9564(meta,fallback=15){
    if(!meta) return fallback;
    const duration = num(meta.duration || meta.turnDuration || meta.choiceDuration, fallback) || fallback;
    if(isStage3PausedV9564()) return Math.max(0, num(meta.pausedRemaining, duration));
    let started = toMsV9564(meta.startedAtMs || meta.turnStartedAtMs || meta.choiceStartedAtMs);
    if(!started) started = toMsV9564(meta.updatedAt);
    if(!started) return duration;
    return Math.max(0, duration - Math.floor((Date.now() - started) / 1000));
  }

  window.renderStage3 = function(){
    if(isStage3RevealVisibleV9564()){
      return `<section class="aud-reveal-screen reveal-v9560"><h1>${esc(stage3RevealCacheV9564.title || 'إجابات المرحلة الثالثة')}</h1>${stage3RevealHtmlV9564()}</section>`;
    }
    const info = stage3Info();
    const choosing = !info;
    const paused = isStage3PausedV9564();
    const left = leftV9564(choosing ? state.stage3Turn : state.activeStage3, 15);
    const timerPart = paused
      ? pausedTimer(choosing?'اختيار السؤال':'وقت الإجابة')
      : timerHtml(choosing?'اختيار السؤال':'وقت الإجابة', left, choosing?'stage3-choice':'stage3-answer');

    const top = info
      ? `<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`
      : `<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;

    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };
})();


/* ===== V9.5.65 FINAL: white rank numbers, admin-matched stage3 timer, big reveal cards for stage3/4 ===== */
(function(){
  'use strict';

  const revealCacheV9565 = { stage3:null, stage4:null };

  function msV9565(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function rowsV9565(reveal){
    let rows=[];
    if(Array.isArray(reveal?.rows)) rows=reveal.rows;
    else if(Array.isArray(reveal?.answers)) rows=reveal.answers;
    else if(Array.isArray(reveal?.results)) rows=reveal.results;
    else if(reveal?.rows && typeof reveal.rows==='object') rows=Object.values(reveal.rows);
    else if(reveal?.answers && typeof reveal.answers==='object') rows=Object.values(reveal.answers);
    else if(reveal?.results && typeof reveal.results==='object') rows=Object.values(reveal.results);
    return rows.filter(Boolean).map(r=>({
      name:r.name||r.teamName||r.team||'فريق',
      answer:r.answer||r.selected||r.value||'لم يجب',
      ok:r.ok,
      points:num(r.points,0),
      teamId:r.teamId||r.id||''
    }));
  }

  function snapV9565(reveal,type){
    const rows=rowsV9565(reveal);
    const id=String(reveal?.revealId || reveal?.startedAtMs || reveal?.updatedAt?.seconds || reveal?.questionId || reveal?.questionIndex || '');
    if(rows.length){
      if(!revealCacheV9565[type] || revealCacheV9565[type].id!==id){
        revealCacheV9565[type]={
          id:id||(`${type}-`+Date.now()),
          rows:rows.slice(),
          startedAt:msV9565(reveal?.startedAtMs)||Date.now(),
          durationMs:num(reveal?.durationMs || reveal?.holdMs,14000)||14000,
          title:reveal?.title || (type==='stage3'?'إجابات المرحلة الثالثة':'إجابات المرحلة الرابعة')
        };
      }else{
        revealCacheV9565[type].rows=rows.slice();
      }
    }
    return revealCacheV9565[type];
  }

  function visibleRevealV9565(reveal,type){
    const s=snapV9565(reveal,type);
    if(!s || !s.rows.length) return false;
    return reveal?.active===true || (Date.now()-s.startedAt)<(s.durationMs||14000);
  }

  function revealCardsV9565(reveal,type){
    const s=snapV9565(reveal,type);
    if(!s || !s.rows.length) return `<div class="audience-clean-idle"><h2>بانتظار إرسال النتائج من لوحة الميسر</h2></div>`;
    const elapsed=Date.now()-s.startedAt;
    const count=Math.max(0,3-Math.floor(elapsed/1000));
    if(count>0){
      beep(type+'-reveal-countdown',count);
      return countdownHtml(count, type==='stage3'?'إجابات المرحلة الثالثة':'إجابات المرحلة الرابعة', 'استعدوا لكشف النتائج');
    }
    const total=s.rows.length;
    const available=Math.max(5000,(s.durationMs||14000)-3000-900);
    const per=Math.max(650,Math.min(1200,Math.floor(available/Math.max(1,total))));
    const visible=Math.min(total,Math.max(0,Math.floor((elapsed-3000)/per)+1));
    const rows=s.rows.slice(0,visible);
    return `<div class="aud-reveal-card-grid-v9565" style="--card-count:${total}">${rows.map((r,i)=>{
      const pts=num(r.points,0);
      const cls=pts>0?'plus':(pts<0?'minus':'zero');
      const status=r.ok===null||r.ok===undefined?'لم يجب':(r.ok?'صحيحة':'خاطئة');
      return `<article class="aud-reveal-card-v9565 ${cls}">
        <div class="card-order">${i+1}</div>
        <h3>${esc(r.name||'فريق')}</h3>
        <div class="answer-box"><span>الإجابة</span><b>${esc(r.answer||'لم يجب')}</b></div>
        <div class="mark-box"><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></div>
      </article>`;
    }).join('')}</div>`;
  }

  // Match admin stage3 choosing timer logic exactly:
  // if no turnStartedAtMs and turnDuration exists, show that remaining value;
  // if no turnStartedAtMs, show 15; otherwise turnDuration - elapsed.
  function stage3AdminLeftV9565(meta,fallback=15){
    const t=meta||{};
    const duration=num(t.turnDuration || t.duration || t.choiceDuration, fallback) || fallback;
    const started=msV9565(t.turnStartedAtMs || t.startedAtMs || t.choiceStartedAtMs);
    if(!started && Number.isFinite(Number(t.turnDuration || t.duration || t.choiceDuration))) return Math.max(0,duration);
    if(!started) return fallback;
    return Math.max(0,duration-Math.floor((Date.now()-started)/1000));
  }

  function isStage3PausedV9565(){
    const turn=state.stage3Turn||{};
    const active=state.activeStage3||{};
    const ctrl=state.stage3Control||{};
    const status=String(active.status||'');
    // Live timer/question is source of truth.
    if(msV9565(turn.turnStartedAtMs||turn.startedAtMs||turn.choiceStartedAtMs)>0) return false;
    if(msV9565(active.startedAtMs)>0 && status==='asking') return false;
    if(status==='asking' && active.id) return false;
    if(status==='paused'||status==='locked') return true;
    if(turn.paused===true || turn.revealPaused===true) return true;
    if(state.stage3ControlLoaded && ctrl.started===true && ctrl.paused===true) return true;
    return false;
  }

  window.renderStage3=function(){
    if(visibleRevealV9565(state.stage3Reveal,'stage3')){
      const s=snapV9565(state.stage3Reveal,'stage3');
      return `<section class="aud-reveal-screen reveal-v9560 reveal-cards-screen-v9565"><h1>${esc(s?.title||'إجابات المرحلة الثالثة')}</h1>${revealCardsV9565(state.stage3Reveal,'stage3')}</section>`;
    }
    const info=stage3Info();
    const choosing=!info;
    const paused=isStage3PausedV9565();
    const left=choosing ? stage3AdminLeftV9565(state.stage3Turn,15) : stage3AdminLeftV9565(state.activeStage3,15);
    const timerPart=paused ? pausedTimer(choosing?'اختيار السؤال':'وقت الإجابة') : timerHtml(choosing?'اختيار السؤال':'وقت الإجابة',left,choosing?'stage3-choice':'stage3-answer');
    const top=info
      ? `<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`
      : `<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;
    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };

  window.renderStage4=function(){
    if(visibleRevealV9565(state.stage4Reveal,'stage4')){
      const s=snapV9565(state.stage4Reveal,'stage4');
      return `<section class="aud-reveal-screen reveal-v9560 reveal-cards-screen-v9565"><h1>${esc(s?.title||'إجابات المرحلة الرابعة')}</h1>${revealCardsV9565(state.stage4Reveal,'stage4')}</section>`;
    }
    const info=stage4Question();
    const asking=state.stage4Live?.status==='asking';
    const left=leftSeconds(state.stage4Live,15);
    return `<section class="aud-stage4"><div class="aud-stage-head stage4">${timerHtml('وقت السؤال',asking?left:0,'stage4-answer')}<h2>${asking&&info?esc(info.q.q):'بانتظار بدء سؤال المرحلة الرابعة'}</h2><p>${asking&&info?`سؤال ${info.idx+1} من ${(DATA.stage4||[]).length}`:'التحكم من لوحة الميسر'}</p></div></section>`;
  };
})();


/* ===== V9.5.66 CRITICAL FIX: replace actual renderer bindings used by build() ===== */
(function(){
  'use strict';

  const revealCacheV9566 = { stage3:null, stage4:null };

  function ms66(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function rows66(reveal){
    let rows = [];
    if(Array.isArray(reveal?.rows)) rows = reveal.rows;
    else if(Array.isArray(reveal?.answers)) rows = reveal.answers;
    else if(Array.isArray(reveal?.results)) rows = reveal.results;
    else if(reveal?.rows && typeof reveal.rows === 'object') rows = Object.values(reveal.rows);
    else if(reveal?.answers && typeof reveal.answers === 'object') rows = Object.values(reveal.answers);
    else if(reveal?.results && typeof reveal.results === 'object') rows = Object.values(reveal.results);
    return rows.filter(Boolean).map(r => ({
      name: r.name || r.teamName || r.team || 'فريق',
      answer: r.answer || r.selected || r.value || 'لم يجب',
      ok: r.ok,
      points: num(r.points,0)
    }));
  }

  function snap66(reveal,type){
    const rows = rows66(reveal);
    const id = String(reveal?.revealId || reveal?.startedAtMs || reveal?.updatedAt?.seconds || reveal?.questionId || reveal?.questionIndex || '');
    if(rows.length){
      if(!revealCacheV9566[type] || revealCacheV9566[type].id !== id){
        revealCacheV9566[type] = {
          id: id || `${type}-${Date.now()}`,
          rows: rows.slice(),
          startedAt: ms66(reveal?.startedAtMs) || Date.now(),
          durationMs: num(reveal?.durationMs || reveal?.holdMs, 14000) || 14000,
          title: reveal?.title || (type === 'stage3' ? 'إجابات المرحلة الثالثة' : 'إجابات المرحلة الرابعة')
        };
      }else{
        revealCacheV9566[type].rows = rows.slice();
      }
    }
    return revealCacheV9566[type];
  }

  function revealVisible66(reveal,type){
    const s = snap66(reveal,type);
    if(!s || !s.rows.length) return false;
    return reveal?.active === true || (Date.now() - s.startedAt) < (s.durationMs || 14000);
  }

  function revealCards66(reveal,type){
    const s = snap66(reveal,type);
    if(!s || !s.rows.length) return `<div class="audience-clean-idle"><h2>بانتظار إرسال النتائج من لوحة الميسر</h2></div>`;
    const elapsed = Date.now() - s.startedAt;
    const count = Math.max(0, 3 - Math.floor(elapsed / 1000));
    if(count > 0){
      beep(type + '-reveal-countdown', count);
      return countdownHtml(count, type === 'stage3' ? 'إجابات المرحلة الثالثة' : 'إجابات المرحلة الرابعة', 'استعدوا لكشف النتائج');
    }

    const total = s.rows.length;
    const available = Math.max(5000, (s.durationMs || 14000) - 3000 - 900);
    const per = Math.max(650, Math.min(1200, Math.floor(available / Math.max(1,total))));
    const visible = Math.min(total, Math.max(0, Math.floor((elapsed - 3000) / per) + 1));
    const rows = s.rows.slice(0, visible);

    return `<div class="aud-reveal-square-grid-v9566" style="--card-count:${total}">${rows.map((r,i)=>{
      const pts = num(r.points,0);
      const cls = pts > 0 ? 'plus' : (pts < 0 ? 'minus' : 'zero');
      const status = r.ok === null || r.ok === undefined ? 'لم يجب' : (r.ok ? 'صحيحة' : 'خاطئة');
      return `<article class="aud-reveal-square-v9566 ${cls}">
        <div class="order">${i+1}</div>
        <h3>${esc(r.name)}</h3>
        <div class="answer"><span>إجابة الفريق</span><b>${esc(r.answer)}</b></div>
        <div class="mark"><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></div>
      </article>`;
    }).join('')}</div>`;
  }

  function stage3Paused66(){
    const ctrl = state.stage3Control || {};
    // When the moderator pauses from admin panel, audience must pause too.
    if(state.stage3ControlLoaded && ctrl.started === true && ctrl.paused === true) return true;
    const turn = state.stage3Turn || {};
    const active = state.activeStage3 || {};
    const status = String(active.status || '');
    if(status === 'paused' || status === 'locked') return true;
    if(turn.paused === true || turn.revealPaused === true) return true;
    return false;
  }

  function stage3Left66(meta,fallback=15){
    if(!meta) return fallback;
    const duration = num(meta.turnDuration || meta.duration || meta.choiceDuration, fallback) || fallback;
    if(stage3Paused66()) return Math.max(0, num(meta.pausedRemaining, duration));
    const started = ms66(meta.turnStartedAtMs || meta.startedAtMs || meta.choiceStartedAtMs);
    if(!started) return duration;
    return Math.max(0, duration - Math.floor((Date.now() - started) / 1000));
  }

  // IMPORTANT: assign the actual global bindings used inside build(), not only window properties.
  renderStage3 = window.renderStage3 = function(){
    if(revealVisible66(state.stage3Reveal,'stage3')){
      const s = snap66(state.stage3Reveal,'stage3');
      return `<section class="aud-reveal-screen reveal-square-screen-v9566"><h1>${esc(s?.title || 'إجابات المرحلة الثالثة')}</h1>${revealCards66(state.stage3Reveal,'stage3')}</section>`;
    }

    const info = stage3Info();
    const choosing = !info;
    const paused = stage3Paused66();
    const left = stage3Left66(choosing ? state.stage3Turn : state.activeStage3, 15);
    const timerPart = paused
      ? pausedTimer(choosing ? 'اختيار السؤال' : 'وقت الإجابة')
      : timerHtml(choosing ? 'اختيار السؤال' : 'وقت الإجابة', left, choosing ? 'stage3-choice' : 'stage3-answer');

    const top = info
      ? `<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`
      : `<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;

    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };

  renderStage4 = window.renderStage4 = function(){
    if(revealVisible66(state.stage4Reveal,'stage4')){
      const s = snap66(state.stage4Reveal,'stage4');
      return `<section class="aud-reveal-screen reveal-square-screen-v9566"><h1>${esc(s?.title || 'إجابات المرحلة الرابعة')}</h1>${revealCards66(state.stage4Reveal,'stage4')}</section>`;
    }
    const info = stage4Question();
    const asking = state.stage4Live?.status === 'asking';
    const left = leftSeconds(state.stage4Live,15);
    return `<section class="aud-stage4"><div class="aud-stage-head stage4">${timerHtml('وقت السؤال',asking?left:0,'stage4-answer')}<h2>${asking&&info?esc(info.q.q):'بانتظار بدء سؤال المرحلة الرابعة'}</h2><p>${asking&&info?`سؤال ${info.idx+1} من ${(DATA.stage4||[]).length}`:'التحكم من لوحة الميسر'}</p></div></section>`;
  };
})();


/* ===== V9.5.67 FINAL: force reveal cards visible + center stage4 question ===== */
(function(){
  'use strict';

  const finalRevealCacheV9567 = { stage3:null, stage4:null };

  function ms67(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const n=Number(v); return Number.isFinite(n)?n:0;
  }

  function normalizeRevealRows67(reveal){
    let rows = [];
    if(Array.isArray(reveal?.rows)) rows = reveal.rows;
    else if(Array.isArray(reveal?.answers)) rows = reveal.answers;
    else if(Array.isArray(reveal?.results)) rows = reveal.results;
    else if(Array.isArray(reveal?.data)) rows = reveal.data;
    else if(reveal?.rows && typeof reveal.rows === 'object') rows = Object.values(reveal.rows);
    else if(reveal?.answers && typeof reveal.answers === 'object') rows = Object.values(reveal.answers);
    else if(reveal?.results && typeof reveal.results === 'object') rows = Object.values(reveal.results);
    else if(reveal?.data && typeof reveal.data === 'object') rows = Object.values(reveal.data);

    // Fallback: if a single-row reveal was published as flat fields.
    if(!rows.length && (reveal?.name || reveal?.teamName || reveal?.answer || reveal?.points !== undefined)){
      rows = [reveal];
    }

    return rows.filter(Boolean).map((r,idx)=>({
      name: r.name || r.teamName || r.team || r.playerName || `فريق ${idx+1}`,
      answer: r.answer || r.selected || r.value || r.text || 'لم يجب',
      ok: r.ok,
      points: num(r.points ?? r.score ?? r.mark, 0)
    }));
  }

  function snap67(reveal,type){
    const rows=normalizeRevealRows67(reveal);
    const id=String(reveal?.revealId || reveal?.startedAtMs || reveal?.updatedAt?.seconds || reveal?.questionId || reveal?.questionIndex || reveal?.title || '');
    if(rows.length){
      if(!finalRevealCacheV9567[type] || finalRevealCacheV9567[type].id !== id){
        finalRevealCacheV9567[type] = {
          id:id || `${type}-${Date.now()}`,
          rows:rows.slice(),
          startedAt:ms67(reveal?.startedAtMs) || Date.now(),
          durationMs:num(reveal?.durationMs || reveal?.holdMs, 14000) || 14000,
          title:reveal?.title || (type==='stage3' ? 'إجابات المرحلة الثالثة' : 'إجابات المرحلة الرابعة')
        };
      }else{
        finalRevealCacheV9567[type].rows = rows.slice();
      }
    }
    return finalRevealCacheV9567[type];
  }

  function revealIsVisible67(reveal,type){
    const s=snap67(reveal,type);
    if(!s || !s.rows.length) return false;
    const elapsed=Date.now()-(s.startedAt||Date.now());
    return reveal?.active === true || elapsed < (s.durationMs || 14000);
  }

  function revealCards67(reveal,type){
    const s=snap67(reveal,type);
    if(!s || !s.rows.length){
      return `<div class="audience-clean-idle"><h2>لم تصل الإجابات بعد</h2><p>اضغط إظهار النتائج من لوحة الميسر مرة أخرى.</p></div>`;
    }

    const elapsed=Date.now()-(s.startedAt||Date.now());
    const count=Math.max(0,3-Math.floor(elapsed/1000));
    if(count>0){
      beep(type+'-reveal-countdown',count);
      return countdownHtml(count, type==='stage3'?'إجابات المرحلة الثالثة':'إجابات المرحلة الرابعة', 'استعدوا لكشف النتائج');
    }

    const total=s.rows.length;
    const per=850;
    const visible=Math.min(total, Math.max(1, Math.floor((elapsed-3000)/per)+1));
    const rows=s.rows.slice(0,visible);

    return `<div class="aud-final-card-grid-v9567">${rows.map((r,i)=>{
      const pts=num(r.points,0);
      const cls=pts>0?'plus':(pts<0?'minus':'zero');
      const status=r.ok===null||r.ok===undefined?'لم يجب':(r.ok?'صحيحة':'خاطئة');
      return `<article class="aud-final-card-v9567 ${cls}">
        <div class="idx">${i+1}</div>
        <h3>${esc(r.name)}</h3>
        <div class="ans"><span>إجابة الفريق</span><b>${esc(r.answer)}</b></div>
        <div class="mark"><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></div>
      </article>`;
    }).join('')}</div>`;
  }

  function stage3Paused67(){
    const ctrl=state.stage3Control||{};
    if(state.stage3ControlLoaded && ctrl.started===true && ctrl.paused===true) return true;
    const turn=state.stage3Turn||{};
    const active=state.activeStage3||{};
    const status=String(active.status||'');
    if(status==='paused'||status==='locked') return true;
    if(turn.paused===true || turn.revealPaused===true) return true;
    return false;
  }

  function stage3Left67(meta,fallback=15){
    if(!meta) return fallback;
    const duration=num(meta.turnDuration || meta.duration || meta.choiceDuration, fallback) || fallback;
    if(stage3Paused67()) return Math.max(0,num(meta.pausedRemaining,duration));
    const started=ms67(meta.turnStartedAtMs || meta.startedAtMs || meta.choiceStartedAtMs);
    if(!started) return duration;
    return Math.max(0,duration-Math.floor((Date.now()-started)/1000));
  }

  // Replace the real bindings used by build()
  renderStage3 = window.renderStage3 = function(){
    if(revealIsVisible67(state.stage3Reveal,'stage3')){
      const s=snap67(state.stage3Reveal,'stage3');
      return `<section class="aud-final-reveal-screen-v9567"><h1>${esc(s?.title || 'إجابات المرحلة الثالثة')}</h1>${revealCards67(state.stage3Reveal,'stage3')}</section>`;
    }
    const info=stage3Info();
    const choosing=!info;
    const paused=stage3Paused67();
    const left=stage3Left67(choosing?state.stage3Turn:state.activeStage3,15);
    const timerPart=paused?pausedTimer(choosing?'اختيار السؤال':'وقت الإجابة'):timerHtml(choosing?'اختيار السؤال':'وقت الإجابة',left,choosing?'stage3-choice':'stage3-answer');
    const top=info
      ? `<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`
      : `<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;
    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };

  renderStage4 = window.renderStage4 = function(){
    if(revealIsVisible67(state.stage4Reveal,'stage4')){
      const s=snap67(state.stage4Reveal,'stage4');
      return `<section class="aud-final-reveal-screen-v9567"><h1>${esc(s?.title || 'إجابات المرحلة الرابعة')}</h1>${revealCards67(state.stage4Reveal,'stage4')}</section>`;
    }
    const info=stage4Question();
    const asking=state.stage4Live?.status==='asking';
    const left=leftSeconds(state.stage4Live,15);
    return `<section class="aud-stage4 aud-stage4-centered-v9567">
      <div class="aud-stage-head stage4">
        ${timerHtml('وقت السؤال',asking?left:0,'stage4-answer')}
        <h2>${asking&&info?esc(info.q.q):'بانتظار بدء سؤال المرحلة الرابعة'}</h2>
        <p>${asking&&info?`سؤال ${info.idx+1} من ${(DATA.stage4||[]).length}`:'التحكم من لوحة الميسر'}</p>
      </div>
    </section>`;
  };
})();


/* ===== V9.5.68 CRITICAL: prioritize active reveal globally in build() ===== */
(function(){
  'use strict';
  function hasRows68(reveal){
    if(!reveal) return false;
    if(Array.isArray(reveal.rows) && reveal.rows.length) return true;
    if(Array.isArray(reveal.answers) && reveal.answers.length) return true;
    if(Array.isArray(reveal.results) && reveal.results.length) return true;
    if(reveal.rows && typeof reveal.rows==='object' && Object.keys(reveal.rows).length) return true;
    if(reveal.answers && typeof reveal.answers==='object' && Object.keys(reveal.answers).length) return true;
    if(reveal.results && typeof reveal.results==='object' && Object.keys(reveal.results).length) return true;
    return !!(reveal.active && (reveal.name || reveal.teamName || reveal.answer || reveal.points !== undefined));
  }
  function activeReveal68(reveal){
    if(!hasRows68(reveal)) return false;
    if(reveal.active === true) return true;
    const start = (typeof toMs === 'function' ? toMs(reveal.startedAtMs) : 0) || Date.now();
    const dur = Number(reveal.durationMs || reveal.holdMs || 14000) || 14000;
    return (Date.now() - start) < dur;
  }

  build = window.build = function(){
    // Any reveal sent by moderator must override the selected audience tab.
    if(activeReveal68(state.stage4Reveal)) return renderStage4();
    if(activeReveal68(state.stage3Reveal)) return renderStage3();
    if(state.mode==='live') return renderLive();
    if(state.mode==='general') return renderGeneral();
    if(state.mode==='stage4') return renderStage4();
    return renderStage3();
  };
})();


/* ===== V9.5.69 ROOT FIX: single audienceReveal source + stage4 timer from moderator ===== */
(function(){
  'use strict';

  state.audienceReveal = state.audienceReveal || {active:false, rows:[]};
  const unifiedRevealCache = { id:'', rows:[], startedAt:0, durationMs:14000, title:'', stage:'' };

  function msU(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function rowsU(reveal){
    let rows = [];
    if(Array.isArray(reveal?.rows)) rows = reveal.rows;
    else if(Array.isArray(reveal?.answers)) rows = reveal.answers;
    else if(Array.isArray(reveal?.results)) rows = reveal.results;
    else if(Array.isArray(reveal?.data)) rows = reveal.data;
    else if(reveal?.rows && typeof reveal.rows === 'object') rows = Object.values(reveal.rows);
    else if(reveal?.answers && typeof reveal.answers === 'object') rows = Object.values(reveal.answers);
    else if(reveal?.results && typeof reveal.results === 'object') rows = Object.values(reveal.results);
    else if(reveal?.data && typeof reveal.data === 'object') rows = Object.values(reveal.data);
    if(!rows.length && (reveal?.name || reveal?.teamName || reveal?.answer || reveal?.points !== undefined)) rows = [reveal];

    return rows.filter(Boolean).map((r,idx)=>({
      name: r.name || r.teamName || r.team || r.playerName || `فريق ${idx+1}`,
      answer: r.answer || r.selected || r.value || r.text || 'لم يجب',
      ok: r.ok,
      points: num(r.points ?? r.score ?? r.mark, 0)
    }));
  }

  function snapU(reveal){
    const rows = rowsU(reveal);
    const id = String(reveal?.revealId || reveal?.startedAtMs || reveal?.updatedAt?.seconds || reveal?.stage || reveal?.title || '');
    if(rows.length){
      if(unifiedRevealCache.id !== id){
        unifiedRevealCache.id = id || ('audienceReveal-' + Date.now());
        unifiedRevealCache.rows = rows.slice();
        unifiedRevealCache.startedAt = msU(reveal?.startedAtMs) || Date.now();
        unifiedRevealCache.durationMs = num(reveal?.durationMs || reveal?.holdMs, 14000) || 14000;
        unifiedRevealCache.title = reveal?.title || 'إجابات الفرق';
        unifiedRevealCache.stage = reveal?.stage || '';
      }else{
        unifiedRevealCache.rows = rows.slice();
      }
    }
    return unifiedRevealCache;
  }

  function audienceRevealVisible(){
    const reveal = state.audienceReveal || {};
    const s = snapU(reveal);
    if(!s.rows.length) return false;
    if(reveal.active === true) return true;
    return (Date.now() - s.startedAt) < (s.durationMs || 14000);
  }

  function audienceRevealCards(){
    const s = snapU(state.audienceReveal || {});
    if(!s.rows.length) return `<div class="audience-clean-idle"><h2>لم تصل الإجابات بعد</h2></div>`;

    const elapsed = Date.now() - (s.startedAt || Date.now());
    const count = Math.max(0, 3 - Math.floor(elapsed / 1000));
    if(count > 0){
      beep('audience-reveal-countdown', count);
      return countdownHtml(count, s.title || 'إجابات الفرق', 'استعدوا لكشف النتائج');
    }

    const total = s.rows.length;
    const per = 780;
    const visible = Math.min(total, Math.max(1, Math.floor((elapsed - 3000) / per) + 1));
    const rows = s.rows.slice(0, visible);

    return `<section class="aud-unified-reveal-screen-v9569">
      <h1>${esc(s.title || 'إجابات الفرق')}</h1>
      <div class="aud-unified-card-grid-v9569">
        ${rows.map((r,i)=>{
          const pts = num(r.points, 0);
          const cls = pts > 0 ? 'plus' : (pts < 0 ? 'minus' : 'zero');
          const status = r.ok === null || r.ok === undefined ? 'لم يجب' : (r.ok ? 'صحيحة' : 'خاطئة');
          return `<article class="aud-unified-card-v9569 ${cls}">
            <div class="idx">${i+1}</div>
            <h3>${esc(r.name)}</h3>
            <div class="answer"><span>إجابة الفريق</span><b>${esc(r.answer)}</b></div>
            <div class="mark"><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></div>
          </article>`;
        }).join('')}
      </div>
    </section>`;
  }

  function stage4LeftModerator(){
    const live = state.stage4Live || {};
    const duration = num(live.duration, 15) || 15;
    if(live.status !== 'asking') return 0;
    const started = msU(live.startedAtMs || live.roundStartedAtMs);
    if(!started) return duration;
    return Math.max(0, duration - Math.floor((Date.now() - started) / 1000));
  }

  function renderStage4FromModerator(){
    if(audienceRevealVisible()) return audienceRevealCards();
    const info = stage4Question();
    const asking = state.stage4Live?.status === 'asking';
    const left = stage4LeftModerator();
    return `<section class="aud-stage4 aud-stage4-centered-v9569">
      <div class="aud-stage-head stage4">
        ${timerHtml('وقت السؤال', asking ? left : 0, 'stage4-answer')}
        <h2>${asking && info ? esc(info.q.q) : 'بانتظار بدء سؤال المرحلة الرابعة'}</h2>
        <p>${asking && info ? `سؤال ${info.idx+1} من ${(DATA.stage4||[]).length}` : 'التحكم من لوحة الميسر'}</p>
      </div>
    </section>`;
  }

  // One build path only: audienceReveal overrides every tab.
  build = window.build = function(){
    if(audienceRevealVisible()) return audienceRevealCards();
    if(state.mode === 'live') return renderLive();
    if(state.mode === 'general') return renderGeneral();
    if(state.mode === 'stage4') return renderStage4FromModerator();
    return renderStage3();
  };

  renderStage4 = window.renderStage4 = renderStage4FromModerator;

  document.addEventListener('DOMContentLoaded', ()=>{
    try{
      db.collection('meta').doc('audienceReveal').onSnapshot(d=>{
        state.audienceReveal = Object.assign({active:false, rows:[]}, d.data() || {});
        render(true);
      }, console.error);
    }catch(e){ console.error('audienceReveal listener failed', e); }
  });
})();


/* ===== V9.5.69b SAFETY: immediate audienceReveal listener installer ===== */
(function(){
  'use strict';
  function installAudienceRevealListenerNow(){
    try{
      if(window.__audienceRevealListenerInstalled) return;
      if(typeof db === 'undefined' || !db?.collection) return;
      window.__audienceRevealListenerInstalled = true;
      db.collection('meta').doc('audienceReveal').onSnapshot(d=>{
        state.audienceReveal = Object.assign({active:false, rows:[]}, d.data() || {});
        render(true);
      }, console.error);
    }catch(e){
      console.error('audienceReveal immediate listener failed', e);
    }
  }
  installAudienceRevealListenerNow();
  document.addEventListener('DOMContentLoaded', installAudienceRevealListenerNow);
})();


/* ===== V9.5.71 RESTORE WORKING REVEAL FROM V9.5.59: stage3Reveal/stage4Reveal are source of truth ===== */
(function(){
  'use strict';

  const workingRevealCacheV9571 = {stage3:null, stage4:null};

  function ms71(v){
    if(!v) return 0;
    if(typeof v==='number') return v;
    if(typeof v.toMillis==='function') return v.toMillis();
    if(typeof v.seconds==='number') return v.seconds*1000;
    const n=Number(v);
    return Number.isFinite(n)?n:0;
  }

  function rows71(reveal){
    let rows=[];
    if(Array.isArray(reveal?.rows)) rows=reveal.rows;
    else if(Array.isArray(reveal?.answers)) rows=reveal.answers;
    else if(Array.isArray(reveal?.results)) rows=reveal.results;
    else if(reveal?.rows && typeof reveal.rows==='object') rows=Object.values(reveal.rows);
    else if(reveal?.answers && typeof reveal.answers==='object') rows=Object.values(reveal.answers);
    else if(reveal?.results && typeof reveal.results==='object') rows=Object.values(reveal.results);
    return rows.filter(Boolean).map((r,i)=>({
      name:r.name||r.teamName||r.team||`فريق ${i+1}`,
      answer:r.answer||r.selected||r.value||'لم يجب',
      ok:r.ok,
      points:num(r.points,0)
    }));
  }

  function snap71(reveal,type){
    const rows=rows71(reveal);
    const id=String(reveal?.revealId||reveal?.startedAtMs||reveal?.updatedAt?.seconds||reveal?.questionId||reveal?.questionIndex||'');
    if(rows.length){
      if(!workingRevealCacheV9571[type] || workingRevealCacheV9571[type].id!==id){
        workingRevealCacheV9571[type]={
          id:id||`${type}-${Date.now()}`,
          rows:rows.slice(),
          startedAt:ms71(reveal?.startedAtMs)||Date.now(),
          durationMs:num(reveal?.durationMs||reveal?.holdMs,14000)||14000,
          title:reveal?.title || (type==='stage3'?'إجابات المرحلة الثالثة':'إجابات المرحلة الرابعة')
        };
      }else{
        workingRevealCacheV9571[type].rows=rows.slice();
      }
    }
    return workingRevealCacheV9571[type];
  }

  function visible71(reveal,type){
    const s=snap71(reveal,type);
    if(!s || !s.rows.length) return false;
    const elapsed=Date.now()-s.startedAt;
    return reveal?.active===true || elapsed<(s.durationMs||14000);
  }

  function cards71(reveal,type){
    const s=snap71(reveal,type);
    if(!s || !s.rows.length) return `<div class="audience-clean-idle"><h2>بانتظار إرسال الإجابات من لوحة الميسر</h2></div>`;
    const elapsed=Date.now()-s.startedAt;
    const count=Math.max(0,3-Math.floor(elapsed/1000));
    if(count>0){
      beep(type+'-reveal-countdown',count);
      return countdownHtml(count,s.title||'إجابات الفرق','استعدوا لكشف النتائج');
    }
    const total=s.rows.length;
    const per=Math.max(700,Math.min(1300,Math.floor(((s.durationMs||14000)-3900)/Math.max(1,total))));
    const visible=Math.min(total,Math.max(1,Math.floor((elapsed-3000)/per)+1));
    const rows=s.rows.slice(0,visible);
    return `<section class="aud-v9571-reveal">
      <h1>${esc(s.title||'إجابات الفرق')}</h1>
      <div class="aud-v9571-grid">
        ${rows.map((r,i)=>{
          const pts=num(r.points,0);
          const cls=pts>0?'plus':(pts<0?'minus':'zero');
          const status=r.ok===null||r.ok===undefined?'لم يجب':(r.ok?'صحيحة':'خاطئة');
          return `<article class="aud-v9571-card ${cls}">
            <div class="idx">${i+1}</div>
            <h3>${esc(r.name)}</h3>
            <div class="ans"><span>إجابة الفريق</span><b>${esc(r.answer)}</b></div>
            <div class="mark"><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></div>
          </article>`;
        }).join('')}
      </div>
    </section>`;
  }

  function stage4Centered71(){
    if(visible71(state.stage4Reveal,'stage4')) return cards71(state.stage4Reveal,'stage4');
    const info=stage4Question();
    const asking=state.stage4Live?.status==='asking';
    const left=leftSeconds(state.stage4Live,15);
    return `<section class="aud-stage4 aud-stage4-centered-v9569">
      <div class="aud-stage-head stage4">
        ${timerHtml('وقت السؤال',asking?left:0,'stage4-answer')}
        <h2>${asking&&info?esc(info.q.q):'بانتظار بدء سؤال المرحلة الرابعة'}</h2>
        <p>${asking&&info?`سؤال ${info.idx+1} من ${(DATA.stage4||[]).length}`:'التحكم من لوحة الميسر'}</p>
      </div>
    </section>`;
  }

  renderStage3 = window.renderStage3 = function(){
    if(visible71(state.stage3Reveal,'stage3')) return cards71(state.stage3Reveal,'stage3');
    const info=stage3Info();
    const choosing=!info;
    const ctrl=state.stage3Control||{};
    const paused=!!(state.stage3ControlLoaded && ctrl.started===true && ctrl.paused===true) || !!state.stage3Turn?.paused || !!state.stage3Turn?.revealPaused || ['paused','locked'].includes(String(state.activeStage3?.status||''));
    const left=leftSeconds(choosing?state.stage3Turn:state.activeStage3,15);
    const timerPart=paused?pausedTimer(choosing?'اختيار السؤال':'وقت الإجابة'):timerHtml(choosing?'اختيار السؤال':'وقت الإجابة',left,choosing?'stage3-choice':'stage3-answer');
    const top=info
      ? `<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`
      : `<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;
    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };

  renderStage4 = window.renderStage4 = stage4Centered71;

  build = window.build = function(){
    if(visible71(state.stage4Reveal,'stage4')) return cards71(state.stage4Reveal,'stage4');
    if(visible71(state.stage3Reveal,'stage3')) return cards71(state.stage3Reveal,'stage3');
    if(state.mode==='live') return renderLive();
    if(state.mode==='general') return renderGeneral();
    if(state.mode==='stage4') return renderStage4();
    return renderStage3();
  };

  function installV9571(){
    try{
      if(typeof db==='undefined' || !db?.collection || window.__v9571RevealListeners) return;
      window.__v9571RevealListeners=true;
      db.collection('meta').doc('stage3Reveal').onSnapshot(d=>{
        state.stage3Reveal=Object.assign({active:false,rows:[]},d.data()||{});
        render(true);
      },console.error);
      db.collection('meta').doc('stage4Reveal').onSnapshot(d=>{
        state.stage4Reveal=Object.assign({active:false,rows:[]},d.data()||{});
        render(true);
      },console.error);
    }catch(e){console.error('v9571 reveal listener failed',e);}
  }
  installV9571();
  document.addEventListener('DOMContentLoaded',installV9571);
})();


/* ===== V9.5.72 FINAL REAL REVEAL DISPLAY: inline visible cards, no CSS dependency ===== */
(function(){
  'use strict';
  const cache={stage3:null,stage4:null};
  function ms(v){if(!v)return 0;if(typeof v==='number')return v;if(typeof v.toMillis==='function')return v.toMillis();if(typeof v.seconds==='number')return v.seconds*1000;const n=Number(v);return Number.isFinite(n)?n:0;}
  function rowsOf(reveal){
    let rows=[];
    if(Array.isArray(reveal?.rows))rows=reveal.rows;
    else if(Array.isArray(reveal?.answers))rows=reveal.answers;
    else if(Array.isArray(reveal?.results))rows=reveal.results;
    else if(reveal?.rows&&typeof reveal.rows==='object')rows=Object.values(reveal.rows);
    else if(reveal?.answers&&typeof reveal.answers==='object')rows=Object.values(reveal.answers);
    else if(reveal?.results&&typeof reveal.results==='object')rows=Object.values(reveal.results);
    if(!rows.length && (reveal?.name||reveal?.teamName||reveal?.answer||reveal?.points!==undefined)) rows=[reveal];
    return rows.filter(Boolean).map((r,i)=>({name:r.name||r.teamName||r.team||`فريق ${i+1}`,answer:r.answer||r.selected||r.value||'لم يجب',ok:r.ok,points:num(r.points??r.score??r.mark,0)}));
  }
  function snap(reveal,type){
    const rows=rowsOf(reveal);
    const id=String(reveal?.revealId||reveal?.startedAtMs||reveal?.updatedAt?.seconds||reveal?.questionId||reveal?.questionIndex||'');
    if(rows.length){
      if(!cache[type]||cache[type].id!==id){
        cache[type]={id:id||type+'-'+Date.now(),rows:rows.slice(),startedAt:ms(reveal?.startedAtMs)||Date.now(),durationMs:num(reveal?.durationMs||reveal?.holdMs,14000)||14000,title:reveal?.title||(type==='stage3'?'إجابات المرحلة الثالثة':'إجابات المرحلة الرابعة')};
      }else cache[type].rows=rows.slice();
    }
    return cache[type];
  }
  function visible(reveal,type){
    const s=snap(reveal,type);
    if(!s||!s.rows.length)return false;
    return reveal?.active===true || (Date.now()-s.startedAt)<(s.durationMs||14000);
  }
  function cardHtml(reveal,type){
    const s=snap(reveal,type);
    if(!s||!s.rows.length)return `<div style="height:100%;display:grid;place-items:center;text-align:center"><h2 style="color:#2388c4;font-size:3rem">بانتظار إرسال الإجابات</h2></div>`;
    const elapsed=Date.now()-s.startedAt;
    const c=Math.max(0,3-Math.floor(elapsed/1000));
    if(c>0){beep(type+'-reveal-countdown',c);return countdownHtml(c,s.title,'استعدوا لكشف النتائج');}
    const total=s.rows.length;
    const per=Math.max(650,Math.min(1100,Math.floor(((s.durationMs||14000)-3800)/Math.max(1,total))));
    const count=Math.min(total,Math.max(1,Math.floor((elapsed-3000)/per)+1));
    const rows=s.rows.slice(0,count);
    return `<section style="height:100%;width:100%;display:flex;flex-direction:column;gap:16px;overflow:hidden;box-sizing:border-box;padding:0 12px 12px">
      <h1 style="margin:0;text-align:center;color:#2388c4;font-size:clamp(2rem,3.2vw,3.8rem);font-weight:1000">${esc(s.title)}</h1>
      <div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:minmax(0,1fr);gap:18px;overflow:hidden;direction:rtl">
        ${rows.map((r,i)=>{
          const pts=num(r.points,0);
          const good=pts>0, bad=pts<0;
          const status=r.ok===null||r.ok===undefined?'لم يجب':(r.ok?'صحيحة':'خاطئة');
          return `<article style="position:relative;min-width:0;min-height:0;display:grid;grid-template-rows:auto 1fr auto;gap:12px;background:${good?'linear-gradient(135deg,#fbfff3,#fff)':bad?'linear-gradient(135deg,#fff7f7,#fff)':'linear-gradient(135deg,#fff,#f7fbff)'};border:2px solid ${good?'rgba(132,203,46,.45)':bad?'rgba(217,48,37,.35)':'rgba(44,140,194,.18)'};border-radius:30px;box-shadow:0 18px 42px rgba(18,50,74,.12);padding:22px;box-sizing:border-box;overflow:hidden;animation:audCardRealIn .5s ease both">
            <div style="position:absolute;top:12px;left:12px;width:46px;height:46px;border-radius:14px;background:#e9f6fc;color:#2388c4;display:grid;place-items:center;font-weight:1000">${i+1}</div>
            <h3 style="margin:0;padding-left:52px;color:#143047;font-size:clamp(1.15rem,1.9vw,2rem);font-weight:1000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:right">${esc(r.name)}</h3>
            <div style="display:grid;align-content:center;gap:8px;background:#edf8fd;border-radius:20px;padding:14px;text-align:center;overflow:hidden">
              <span style="color:#60798d;font-weight:900">إجابة الفريق</span>
              <b style="color:#143047;font-size:clamp(1rem,1.5vw,1.55rem);font-weight:1000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.answer)}</b>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;background:#fff;border-radius:18px;padding:10px 14px;border:1px solid rgba(44,140,194,.12)">
              <span style="color:#60798d;font-weight:900">${status}</span>
              <strong style="color:${good?'#5e9b12':bad?'#d93025':'#2388c4'};font-size:clamp(1.35rem,2.2vw,2.4rem);font-weight:1000">${pts>0?'+':''}${pts}</strong>
            </div>
          </article>`;
        }).join('')}
      </div>
    </section>`;
  }
  renderStage3=window.renderStage3=function(){
    if(visible(state.stage3Reveal,'stage3'))return cardHtml(state.stage3Reveal,'stage3');
    const info=stage3Info();const choosing=!info;
    const paused=!!(state.stage3ControlLoaded&&state.stage3Control?.started===true&&state.stage3Control?.paused===true)||!!state.stage3Turn?.paused||!!state.stage3Turn?.revealPaused||['paused','locked'].includes(String(state.activeStage3?.status||''));
    const left=leftSeconds(choosing?state.stage3Turn:state.activeStage3,15);
    const timerPart=paused?pausedTimer(choosing?'اختيار السؤال':'وقت الإجابة'):timerHtml(choosing?'اختيار السؤال':'وقت الإجابة',left,choosing?'stage3-choice':'stage3-answer');
    const top=info?`<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`:`<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;
    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };
  renderStage4=window.renderStage4=function(){
    if(visible(state.stage4Reveal,'stage4'))return cardHtml(state.stage4Reveal,'stage4');
    const info=stage4Question();const asking=state.stage4Live?.status==='asking';const left=leftSeconds(state.stage4Live,15);
    return `<section class="aud-stage4 aud-stage4-centered-v9569"><div class="aud-stage-head stage4">${timerHtml('وقت السؤال',asking?left:0,'stage4-answer')}<h2>${asking&&info?esc(info.q.q):'بانتظار بدء سؤال المرحلة الرابعة'}</h2><p>${asking&&info?`سؤال ${info.idx+1} من ${(DATA.stage4||[]).length}`:'التحكم من لوحة الميسر'}</p></div></section>`;
  };
  build=window.build=function(){
    if(visible(state.stage4Reveal,'stage4'))return cardHtml(state.stage4Reveal,'stage4');
    if(visible(state.stage3Reveal,'stage3'))return cardHtml(state.stage3Reveal,'stage3');
    if(state.mode==='live')return renderLive();
    if(state.mode==='general')return renderGeneral();
    if(state.mode==='stage4')return renderStage4();
    return renderStage3();
  };
})();


/* ===== V9.5.73 FINAL: stable fixed-size reveal cards, no resizing while appearing ===== */
(function(){
  'use strict';

  const stableCacheV9573 = {stage3:null, stage4:null};

  function ms(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  function rowsOf(reveal){
    let rows = [];
    if(Array.isArray(reveal?.rows)) rows = reveal.rows;
    else if(Array.isArray(reveal?.answers)) rows = reveal.answers;
    else if(Array.isArray(reveal?.results)) rows = reveal.results;
    else if(reveal?.rows && typeof reveal.rows === 'object') rows = Object.values(reveal.rows);
    else if(reveal?.answers && typeof reveal.answers === 'object') rows = Object.values(reveal.answers);
    else if(reveal?.results && typeof reveal.results === 'object') rows = Object.values(reveal.results);
    if(!rows.length && (reveal?.name || reveal?.teamName || reveal?.answer || reveal?.points !== undefined)) rows = [reveal];

    return rows.filter(Boolean).map((r,i)=>({
      name:r.name || r.teamName || r.team || `فريق ${i+1}`,
      answer:r.answer || r.selected || r.value || 'لم يجب',
      ok:r.ok,
      points:num(r.points ?? r.score ?? r.mark, 0)
    }));
  }
  function snap(reveal,type){
    const rows = rowsOf(reveal);
    const id = String(reveal?.revealId || reveal?.startedAtMs || reveal?.updatedAt?.seconds || reveal?.questionId || reveal?.questionIndex || '');
    if(rows.length){
      if(!stableCacheV9573[type] || stableCacheV9573[type].id !== id){
        stableCacheV9573[type] = {
          id:id || type+'-'+Date.now(),
          rows:rows.slice(),
          startedAt:ms(reveal?.startedAtMs) || Date.now(),
          durationMs:num(reveal?.durationMs || reveal?.holdMs, type === 'stage4' ? 13000 : 14000) || (type === 'stage4' ? 13000 : 14000),
          title:reveal?.title || (type === 'stage3' ? 'إجابات المرحلة الثالثة' : 'إجابات المرحلة الرابعة')
        };
      }else{
        stableCacheV9573[type].rows = rows.slice();
      }
    }
    return stableCacheV9573[type];
  }
  function visible(reveal,type){
    const s = snap(reveal,type);
    if(!s || !s.rows.length) return false;
    return reveal?.active === true || (Date.now() - s.startedAt) < (s.durationMs || 14000);
  }

  function columnsFor(total){
    if(total <= 2) return 2;
    if(total <= 6) return 3;
    return 4;
  }
  function cardMarkup(r,i,shown){
    const pts = num(r.points,0);
    const good = pts > 0, bad = pts < 0;
    const status = r.ok === null || r.ok === undefined ? 'لم يجب' : (r.ok ? 'صحيحة' : 'خاطئة');
    return `<article class="aud-stable-reveal-card-v9573 ${shown?'show':'hide'} ${good?'plus':bad?'minus':'zero'}">
      <div class="idx">${i+1}</div>
      <h3>${esc(r.name)}</h3>
      <div class="ans"><span>إجابة الفريق</span><b>${esc(r.answer)}</b></div>
      <div class="mark"><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></div>
    </article>`;
  }
  function stableCards(reveal,type){
    const s = snap(reveal,type);
    if(!s || !s.rows.length){
      return `<div class="audience-clean-idle"><h2>بانتظار إرسال الإجابات</h2></div>`;
    }

    const elapsed = Date.now() - s.startedAt;
    const c = Math.max(0,3 - Math.floor(elapsed / 1000));
    if(c > 0){
      beep(type+'-reveal-countdown', c);
      return countdownHtml(c, s.title, 'استعدوا لكشف النتائج');
    }

    const total = s.rows.length;
    const duration = s.durationMs || (type === 'stage4' ? 13000 : 14000);
    const available = Math.max(5000, duration - 3000 - 700);
    const per = Math.max(650, Math.min(1100, Math.floor(available / Math.max(1,total))));
    const shownCount = Math.min(total, Math.max(1, Math.floor((elapsed - 3000) / per) + 1));
    const cols = columnsFor(total);

    return `<section class="aud-stable-reveal-screen-v9573">
      <h1>${esc(s.title)}</h1>
      <div class="aud-stable-reveal-grid-v9573 cols-${cols}" style="--reveal-cols:${cols};--reveal-count:${total}">
        ${s.rows.map((r,i)=>cardMarkup(r,i,i < shownCount)).join('')}
      </div>
    </section>`;
  }

  renderStage3 = window.renderStage3 = function(){
    if(visible(state.stage3Reveal,'stage3')) return stableCards(state.stage3Reveal,'stage3');
    const info = stage3Info();
    const choosing = !info;
    const paused = !!(state.stage3ControlLoaded && state.stage3Control?.started === true && state.stage3Control?.paused === true) ||
      !!state.stage3Turn?.paused || !!state.stage3Turn?.revealPaused ||
      ['paused','locked'].includes(String(state.activeStage3?.status || ''));
    const left = leftSeconds(choosing ? state.stage3Turn : state.activeStage3, 15);
    const timerPart = paused ? pausedTimer(choosing ? 'اختيار السؤال' : 'وقت الإجابة') : timerHtml(choosing ? 'اختيار السؤال' : 'وقت الإجابة', left, choosing ? 'stage3-choice' : 'stage3-answer');
    const top = info
      ? `<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`
      : `<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;
    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };

  renderStage4 = window.renderStage4 = function(){
    if(visible(state.stage4Reveal,'stage4')) return stableCards(state.stage4Reveal,'stage4');
    const info = stage4Question();
    const asking = state.stage4Live?.status === 'asking';
    const left = leftSeconds(state.stage4Live,15);
    return `<section class="aud-stage4 aud-stage4-centered-v9569"><div class="aud-stage-head stage4">${timerHtml('وقت السؤال',asking?left:0,'stage4-answer')}<h2>${asking&&info?esc(info.q.q):'بانتظار بدء سؤال المرحلة الرابعة'}</h2><p>${asking&&info?`سؤال ${info.idx+1} من ${(DATA.stage4||[]).length}`:'التحكم من لوحة الميسر'}</p></div></section>`;
  };

  build = window.build = function(){
    if(visible(state.stage4Reveal,'stage4')) return stableCards(state.stage4Reveal,'stage4');
    if(visible(state.stage3Reveal,'stage3')) return stableCards(state.stage3Reveal,'stage3');
    if(state.mode === 'live') return renderLive();
    if(state.mode === 'general') return renderGeneral();
    if(state.mode === 'stage4') return renderStage4();
    return renderStage3();
  };
})();


/* ===== V9.5.74 FINAL READY: 18s reveal duration + stable non-blur cards ===== */
(function(){
  'use strict';
  const REVEAL_TOTAL_V9574=18000;
  const stableCacheV9574={stage3:null,stage4:null};
  function ms(v){if(!v)return 0;if(typeof v==='number')return v;if(typeof v.toMillis==='function')return v.toMillis();if(typeof v.seconds==='number')return v.seconds*1000;const n=Number(v);return Number.isFinite(n)?n:0;}
  function rowsOf(reveal){
    let rows=[];
    if(Array.isArray(reveal?.rows))rows=reveal.rows;
    else if(Array.isArray(reveal?.answers))rows=reveal.answers;
    else if(Array.isArray(reveal?.results))rows=reveal.results;
    else if(reveal?.rows&&typeof reveal.rows==='object')rows=Object.values(reveal.rows);
    else if(reveal?.answers&&typeof reveal.answers==='object')rows=Object.values(reveal.answers);
    else if(reveal?.results&&typeof reveal.results==='object')rows=Object.values(reveal.results);
    if(!rows.length&&(reveal?.name||reveal?.teamName||reveal?.answer||reveal?.points!==undefined))rows=[reveal];
    return rows.filter(Boolean).map((r,i)=>({name:r.name||r.teamName||r.team||`فريق ${i+1}`,answer:r.answer||r.selected||r.value||'لم يجب',ok:r.ok,points:num(r.points??r.score??r.mark,0)}));
  }
  function snap(reveal,type){
    const rows=rowsOf(reveal);
    const id=String(reveal?.revealId||reveal?.startedAtMs||reveal?.updatedAt?.seconds||reveal?.questionId||reveal?.questionIndex||'');
    if(rows.length){
      if(!stableCacheV9574[type]||stableCacheV9574[type].id!==id){
        stableCacheV9574[type]={id:id||type+'-'+Date.now(),rows:rows.slice(),startedAt:ms(reveal?.startedAtMs)||Date.now(),durationMs:num(reveal?.durationMs||reveal?.holdMs,REVEAL_TOTAL_V9574)||REVEAL_TOTAL_V9574,title:reveal?.title||(type==='stage3'?'إجابات المرحلة الثالثة':'إجابات المرحلة الرابعة')};
      }else stableCacheV9574[type].rows=rows.slice();
    }
    return stableCacheV9574[type];
  }
  function visible(reveal,type){
    const s=snap(reveal,type);
    if(!s||!s.rows.length)return false;
    return reveal?.active===true || (Date.now()-s.startedAt)<(s.durationMs||REVEAL_TOTAL_V9574);
  }
  function cols(total){if(total<=2)return 2;if(total<=6)return 3;return 4;}
  function card(r,i,shown){
    const pts=num(r.points,0), good=pts>0, bad=pts<0;
    const status=r.ok===null||r.ok===undefined?'لم يجب':(r.ok?'صحيحة':'خاطئة');
    return `<article class="aud-stable-reveal-card-v9573 ${shown?'show':'hide'} ${good?'plus':bad?'minus':'zero'}">
      <div class="idx">${i+1}</div>
      <h3>${esc(r.name)}</h3>
      <div class="ans"><span>إجابة الفريق</span><b>${esc(r.answer)}</b></div>
      <div class="mark"><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></div>
    </article>`;
  }
  function stableCards(reveal,type){
    const s=snap(reveal,type);
    if(!s||!s.rows.length)return `<div class="audience-clean-idle"><h2>بانتظار إرسال الإجابات</h2></div>`;
    const elapsed=Date.now()-s.startedAt;
    const c=Math.max(0,3-Math.floor(elapsed/1000));
    if(c>0){beep(type+'-reveal-countdown',c);return countdownHtml(c,s.title,'استعدوا لكشف النتائج');}
    const total=s.rows.length;
    const duration=s.durationMs||REVEAL_TOTAL_V9574;
    const available=Math.max(15000,duration-3000);
    const per=Math.max(750,Math.min(1500,Math.floor(available/Math.max(1,total))));
    const shown=Math.min(total,Math.max(1,Math.floor((elapsed-3000)/per)+1));
    const cnum=cols(total);
    return `<section class="aud-stable-reveal-screen-v9573">
      <h1>${esc(s.title)}</h1>
      <div class="aud-stable-reveal-grid-v9573 cols-${cnum}" style="--reveal-cols:${cnum};--reveal-count:${total}">
        ${s.rows.map((r,i)=>card(r,i,i<shown)).join('')}
      </div>
    </section>`;
  }
  renderStage3=window.renderStage3=function(){
    if(visible(state.stage3Reveal,'stage3'))return stableCards(state.stage3Reveal,'stage3');
    const info=stage3Info();const choosing=!info;
    const paused=!!(state.stage3ControlLoaded&&state.stage3Control?.started===true&&state.stage3Control?.paused===true)||!!state.stage3Turn?.paused||!!state.stage3Turn?.revealPaused||['paused','locked'].includes(String(state.activeStage3?.status||''));
    const left=leftSeconds(choosing?state.stage3Turn:state.activeStage3,15);
    const timerPart=paused?pausedTimer(choosing?'اختيار السؤال':'وقت الإجابة'):timerHtml(choosing?'اختيار السؤال':'وقت الإجابة',left,choosing?'stage3-choice':'stage3-answer');
    const top=info?`<div class="aud-stage-head">${timerPart}<h2>${esc(info.text)}</h2><p>${esc(info.cat.cat)} - ${esc(info.level)} | صاحب السؤال: <b>${esc(state.activeStage3?.teamName||'')}</b></p></div>`:`<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(state.stage3Turn?.teamName||'بانتظار فريق')}</b></p></div>`;
    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };
  renderStage4=window.renderStage4=function(){
    if(visible(state.stage4Reveal,'stage4'))return stableCards(state.stage4Reveal,'stage4');
    const info=stage4Question();const asking=state.stage4Live?.status==='asking';const left=leftSeconds(state.stage4Live,15);
    return `<section class="aud-stage4 aud-stage4-centered-v9569"><div class="aud-stage-head stage4">${timerHtml('وقت السؤال',asking?left:0,'stage4-answer')}<h2>${asking&&info?esc(info.q.q):'بانتظار بدء سؤال المرحلة الرابعة'}</h2><p>${asking&&info?`سؤال ${info.idx+1} من ${(DATA.stage4||[]).length}`:'التحكم من لوحة الميسر'}</p></div></section>`;
  };
  build=window.build=function(){
    if(visible(state.stage4Reveal,'stage4'))return stableCards(state.stage4Reveal,'stage4');
    if(visible(state.stage3Reveal,'stage3'))return stableCards(state.stage3Reveal,'stage3');
    if(state.mode==='live')return renderLive();
    if(state.mode==='general')return renderGeneral();
    if(state.mode==='stage4')return renderStage4();
    return renderStage3();
  };
})();


/* ===== V9.5.77 STAGE3 FINAL PATH: read dedicated stage3ResultScreen doc ===== */
(function(){
  'use strict';

  state.stage3ResultScreen = state.stage3ResultScreen || {active:false, rows:[]};
  const cache9577 = {id:'', rows:[], startedAt:0, durationMs:18000, title:''};

  function ms9577(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  function rows9577(reveal){
    let rows = [];
    if(Array.isArray(reveal?.rows)) rows = reveal.rows;
    else if(Array.isArray(reveal?.answers)) rows = reveal.answers;
    else if(Array.isArray(reveal?.results)) rows = reveal.results;
    else if(reveal?.rows && typeof reveal.rows === 'object') rows = Object.values(reveal.rows);
    else if(reveal?.answers && typeof reveal.answers === 'object') rows = Object.values(reveal.answers);
    else if(reveal?.results && typeof reveal.results === 'object') rows = Object.values(reveal.results);
    if(!rows.length && (reveal?.name || reveal?.teamName || reveal?.answer || reveal?.points !== undefined)) rows = [reveal];

    return rows.filter(Boolean).map((r,i)=>({
      name:r.name || r.teamName || r.team || `فريق ${i+1}`,
      answer:r.answer || r.selected || r.value || 'لم يجب',
      ok:r.ok,
      points:num(r.points ?? r.score ?? r.mark, 0)
    }));
  }
  function snap9577(){
    const reveal = state.stage3ResultScreen || {};
    const rows = rows9577(reveal);
    const id = String(reveal.revealId || reveal.startedAtMs || reveal.updatedAt?.seconds || reveal.questionId || '');
    if(rows.length){
      if(cache9577.id !== id){
        cache9577.id = id || 'stage3Result-' + Date.now();
        cache9577.rows = rows.slice();
        cache9577.startedAt = ms9577(reveal.startedAtMs) || Date.now();
        cache9577.durationMs = num(reveal.durationMs || reveal.holdMs, 18000) || 18000;
        cache9577.title = reveal.title || 'نتائج المرحلة الثالثة';
      }else{
        cache9577.rows = rows.slice();
      }
    }
    return cache9577;
  }
  function visible9577(){
    const s = snap9577();
    const reveal = state.stage3ResultScreen || {};
    if(!s.rows.length) return false;
    return reveal.active === true || (Date.now() - s.startedAt) < (s.durationMs || 18000);
  }
  function resultPage9577(){
    const s = snap9577();
    if(!s.rows.length) return `<div class="audience-clean-idle"><h2>بانتظار نتائج المرحلة الثالثة</h2></div>`;

    const elapsed = Date.now() - s.startedAt;
    const c = Math.max(0, 3 - Math.floor(elapsed / 1000));
    if(c > 0){
      beep('stage3-result-countdown', c);
      return countdownHtml(c, s.title, 'استعدوا لكشف النتائج');
    }

    const cols = s.rows.length <= 2 ? 2 : (s.rows.length <= 6 ? 3 : 4);
    return `<section class="stage3-final-result-v9577">
      <h1>${esc(s.title)}</h1>
      <div class="stage3-final-grid-v9577" style="--cols:${cols}">
        ${s.rows.map((r,i)=>{
          const pts = num(r.points,0);
          const good = pts > 0;
          const bad = pts < 0;
          const status = r.ok === null || r.ok === undefined ? 'لم يجب' : (r.ok ? 'صحيحة' : 'خاطئة');
          return `<article class="stage3-final-card-v9577 ${good?'plus':bad?'minus':'zero'}">
            <div class="idx">${i+1}</div>
            <h3>${esc(r.name)}</h3>
            <div class="answer"><span>النتيجة</span><b>${esc(r.answer)}</b></div>
            <div class="score"><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></div>
          </article>`;
        }).join('')}
      </div>
    </section>`;
  }

  const oldRenderStage3V9577 = renderStage3;
  renderStage3 = window.renderStage3 = function(){
    if(visible9577()) return resultPage9577();
    return oldRenderStage3V9577();
  };

  const oldBuildV9577 = build;
  build = window.build = function(){
    if(visible9577()) return resultPage9577();
    return oldBuildV9577();
  };

  function install9577(){
    try{
      if(window.__stage3ResultScreenListener9577) return;
      if(typeof db === 'undefined' || !db?.collection) return;
      window.__stage3ResultScreenListener9577 = true;
      db.collection('meta').doc('stage3ResultScreen').onSnapshot(d=>{
        state.stage3ResultScreen = Object.assign({active:false,rows:[]}, d.data() || {});
        render(true);
      }, console.error);
    }catch(e){ console.error('stage3ResultScreen listener failed', e); }
  }
  install9577();
  document.addEventListener('DOMContentLoaded', install9577);
})();


/* ===== V9.5.78 HARD FIX: audience starts/handles stage3 timeout if admin loop misses it ===== */
(function(){
  'use strict';

  let audienceTimeoutBusy9578 = false;

  function n(v,d=0){ return Number.isFinite(Number(v)) ? Number(v) : d; }
  function ms(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const x = Number(v);
    return Number.isFinite(x) ? x : 0;
  }
  function same(a,b){ return String(a||'') === String(b||''); }

  function stage3RevealVisibleNow(){
    const r = state.stage3ResultScreen || state.stage3Reveal || {};
    return !!(r.active || (Array.isArray(r.rows) && r.rows.length));
  }

  async function publishTimeoutFromAudience(){
    if(audienceTimeoutBusy9578) return;
    if(stage3RevealVisibleNow()) return;
    const turn = state.stage3Turn || {};
    if(!turn.team || turn.paused || turn.revealPaused) return;
    if(state.activeStage3?.id) return;

    const duration = n(turn.turnDuration, 15) || 15;

    if(!turn.turnStartedAtMs){
      audienceTimeoutBusy9578 = true;
      try{
        await db.collection('meta').doc('stage3Turn').set({
          paused:false,
          revealPaused:false,
          turnStartedAtMs:Date.now(),
          turnDuration:duration,
          updatedAt:Date.now()
        }, {merge:true});
      }finally{ audienceTimeoutBusy9578 = false; }
      return;
    }

    const left = Math.max(0, duration - Math.floor((Date.now() - ms(turn.turnStartedAtMs)) / 1000));
    if(left > 0) return;

    audienceTimeoutBusy9578 = true;
    try{
      const lockId = 'choice_timeout_' + String(turn.team || turn.teamName || 'team') + '_' + String(turn.turnStartedAtMs || '');
      const lockRef = db.collection('stage3TimeoutLocks').doc(lockId);
      let already = false;
      await db.runTransaction(async tx=>{
        const lockSnap = await tx.get(lockRef);
        if(lockSnap.exists){ already = true; return; }
        tx.set(lockRef, {done:true, team:turn.team || '', teamName:turn.teamName || '', at:Date.now()});
      });
      if(already){ audienceTimeoutBusy9578 = false; return; }

      let teamDoc = null;
      if(turn.team){
        const snap = await db.collection('teams').doc(String(turn.team)).get();
        if(snap.exists) teamDoc = {id:snap.id, ref:snap.ref, ...(snap.data()||{})};
      }
      if(!teamDoc){
        const snap = await db.collection('teams').get();
        snap.forEach(d=>{
          const data = d.data() || {};
          if(!teamDoc && (same(d.id,turn.team) || same(data.name,turn.teamName))) teamDoc = {id:d.id, ref:d.ref, ...data};
        });
      }

      const row = {
        name: turn.teamName || 'الفريق',
        answer: 'لم يختار سؤال',
        ok: false,
        points: -5,
        teamId: turn.team || ''
      };

      if(teamDoc){
        const stageScores = Object.assign({stage1:0,stage2:0,stage3:0,stage4:0}, teamDoc.stageScores || {});
        stageScores.stage3 = Math.max(0, n(stageScores.stage3,0) - 5);
        const score = Math.max(0, n(teamDoc.score,0) - 5);
        const log = {
          stage:'على المحك',
          question:'انتهى وقت اختيار السؤال',
          selected:'لم يختار سؤال',
          correct:'-',
          ok:false,
          points:-5,
          meta:'انتهى وقت اختيار السؤال',
          playerName:teamDoc.name || turn.teamName || '',
          time:new Date().toLocaleString('ar')
        };
        await teamDoc.ref.set({stageScores, score, answerLog:[...(teamDoc.answerLog||[]), log]}, {merge:true});
        row.name = teamDoc.name || row.name;
        row.teamId = teamDoc.id;
      }

      const payload = {
        active:true,
        title:'انتهى وقت اختيار السؤال',
        rows:[row],
        answers:[row],
        results:[row],
        revealId:'audience_timeout_'+Date.now()+'_'+Math.random().toString(36).slice(2),
        startedAtMs:Date.now(),
        durationMs:18000,
        holdMs:18000,
        questionId:'choice-timeout-'+Date.now(),
        questionText:'لم يختار سؤال',
        updatedAt:Date.now()
      };
      const batch = db.batch();
      batch.set(db.collection('meta').doc('stage3ResultScreen'), payload, {merge:true});
      batch.set(db.collection('meta').doc('stage3Reveal'), payload, {merge:true});
      batch.set(db.collection('meta').doc('stage3Turn'), {
        paused:true,
        revealPaused:true,
        turnStartedAtMs:null,
        turnDuration:0,
        updatedAt:Date.now()
      }, {merge:true});
      batch.set(db.collection('meta').doc('activeStage3'), {
        status:'revealing',
        revealDone:true,
        paused:true,
        startedAtMs:null,
        updatedAt:Date.now()
      }, {merge:true});
      await batch.commit();

      setTimeout(async()=>{
        try{
          await db.collection('meta').doc('stage3ResultScreen').set({active:false,updatedAt:Date.now()}, {merge:true});
          await db.collection('meta').doc('stage3Reveal').set({active:false,updatedAt:Date.now()}, {merge:true});
        }catch(e){ console.error(e); }
        finally{ audienceTimeoutBusy9578 = false; }
      }, 18000);
    }catch(e){
      console.error('audience stage3 timeout hard fix failed', e);
      audienceTimeoutBusy9578 = false;
    }
  }

  setInterval(()=>{
    try{
      if(state.mode === 'stage3') publishTimeoutFromAudience();
    }catch(e){ console.error(e); }
  }, 700);
})();


/* ===== V9.5.79 FINAL: audience stage3 timer mirrors moderator timer + single result card centered ===== */
(function(){
  'use strict';

  function ms79(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function moderatorStage3Left79(meta, fallback=15){
    meta = meta || {};
    const duration = num(meta.turnDuration || meta.duration || meta.choiceDuration, fallback) || fallback;
    if(meta.paused || meta.revealPaused || String(meta.status||'') === 'paused' || String(meta.status||'') === 'locked'){
      return Math.max(0, num(meta.pausedRemaining, duration));
    }
    const started = ms79(meta.turnStartedAtMs || meta.startedAtMs || meta.choiceStartedAtMs);
    if(!started) return duration;
    return Math.max(0, duration - Math.floor((Date.now() - started) / 1000));
  }

  // Make the stage3 audience timer use the same source as the moderator:
  // stage3Turn.turnStartedAtMs + stage3Turn.turnDuration for question selection.
  const previousRenderStage3V9579 = renderStage3;
  renderStage3 = window.renderStage3 = function(){
    const resultScreen = state.stage3ResultScreen || {};
    const hasResultRows = Array.isArray(resultScreen.rows) ? resultScreen.rows.length : (resultScreen.rows && typeof resultScreen.rows === 'object' ? Object.keys(resultScreen.rows).length : 0);
    if(resultScreen.active && hasResultRows && typeof build === 'function'){
      // Let the existing result screen renderer from v9.5.77/v9.5.78 take priority through build.
      try{
        const html = previousRenderStage3V9579();
        if(!/بانتظار اختيار سؤال/.test(html)) return html;
      }catch(e){}
    }

    const info = stage3Info();
    if(info) return previousRenderStage3V9579();

    const turn = state.stage3Turn || {};
    const ctrl = state.stage3Control || {};
    const paused = !!(state.stage3ControlLoaded && ctrl.started === true && ctrl.paused === true) ||
      !!turn.paused || !!turn.revealPaused;

    const left = moderatorStage3Left79(turn, 15);
    const timerPart = paused
      ? pausedTimer('اختيار السؤال')
      : timerHtml('اختيار السؤال', left, 'stage3-choice');

    const top = `<div class="aud-stage-head">${timerPart}<h2>${paused?'المرحلة الثالثة متوقفة':'بانتظار اختيار سؤال'}</h2><p>الفريق صاحب الدور: <b>${esc(turn.teamName||'بانتظار فريق')}</b></p></div>`;
    return `<section class="aud-stage3">${top}${stage3Board()}</section>`;
  };

  const previousBuildV9579 = build;
  build = window.build = function(){
    if(state.mode === 'stage3'){
      const info = stage3Info();
      // Result screens still handled by the previously installed build.
      try{
        const prev = previousBuildV9579();
        if(/stage3-final-result-v9577|stage3-results-page-v9576|aud-stable-reveal-screen-v9573/.test(prev)) return prev;
      }catch(e){}
      if(!info) return renderStage3();
    }
    return previousBuildV9579();
  };
})();


/* ===== V9.5.80 FINAL STAGE3 ZERO FIX: when choice timer reaches 0, show timeout card immediately ===== */
(function(){
  'use strict';

  function ms80(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  function left80(turn){
    turn = turn || {};
    const duration = num(turn.turnDuration || turn.duration || turn.choiceDuration, 15) || 15;
    if(turn.paused || turn.revealPaused) return Math.max(0, num(turn.pausedRemaining, duration));
    const started = ms80(turn.turnStartedAtMs || turn.startedAtMs || turn.choiceStartedAtMs);
    if(!started) return duration;
    return Math.max(0, duration - Math.floor((Date.now() - started) / 1000));
  }
  function timeoutCard80(){
    const turn = state.stage3Turn || {};
    const name = turn.teamName || 'الفريق صاحب الدور';
    return `<section class="stage3-final-result-v9577 stage3-timeout-direct-v9580">
      <h1>انتهى وقت اختيار السؤال</h1>
      <div class="stage3-final-grid-v9577" style="--cols:1">
        <article class="stage3-final-card-v9577 minus">
          <div class="idx">!</div>
          <h3>${esc(name)}</h3>
          <div class="answer"><span>النتيجة</span><b>لم يختار سؤال</b></div>
          <div class="score"><span>خصم وقت الاختيار</span><strong>-5</strong></div>
        </article>
      </div>
    </section>`;
  }

  async function publishTimeout80(){
    try{
      const turn = state.stage3Turn || {};
      if(!turn.team && !turn.teamName) return;
      const key = String(turn.team || turn.teamName || 'team') + '_' + String(turn.turnStartedAtMs || '');
      if(window.__stage3TimeoutPublished9580 === key) return;
      window.__stage3TimeoutPublished9580 = key;

      const row = {
        name: turn.teamName || 'الفريق صاحب الدور',
        answer: 'لم يختار سؤال',
        ok: false,
        points: -5,
        teamId: turn.team || ''
      };

      // Best-effort score deduction, guarded by a lock so it doesn't repeat.
      const lockRef = db.collection('stage3TimeoutLocks').doc('v9580_' + key.replace(/[^\w\u0600-\u06FF-]/g,'_'));
      let already = false;
      await db.runTransaction(async tx=>{
        const s = await tx.get(lockRef);
        if(s.exists){ already = true; return; }
        tx.set(lockRef, {done:true, team:turn.team||'', teamName:turn.teamName||'', at:Date.now()});
      });
      if(!already && turn.team){
        try{
          const ref = db.collection('teams').doc(String(turn.team));
          await db.runTransaction(async tx=>{
            const snap = await tx.get(ref);
            if(!snap.exists) return;
            const t = snap.data() || {};
            const stageScores = Object.assign({stage1:0,stage2:0,stage3:0,stage4:0}, t.stageScores || {});
            stageScores.stage3 = Math.max(0, num(stageScores.stage3,0) - 5);
            const score = Math.max(0, num(t.score,0) - 5);
            const log = {stage:'على المحك', question:'انتهى وقت اختيار السؤال', selected:'لم يختار سؤال', correct:'-', ok:false, points:-5, meta:'انتهى وقت اختيار السؤال', playerName:t.name||turn.teamName||'', time:new Date().toLocaleString('ar')};
            tx.set(ref, {stageScores, score, answerLog:[...(t.answerLog||[]), log]}, {merge:true});
          });
        }catch(e){ console.error('score deduction failed', e); }
      }

      const payload = {
        active:true,
        title:'انتهى وقت اختيار السؤال',
        rows:[row],
        answers:[row],
        results:[row],
        revealId:'stage3_zero_'+Date.now(),
        startedAtMs:Date.now(),
        durationMs:18000,
        holdMs:18000,
        questionId:'choice-timeout-'+Date.now(),
        questionText:'لم يختار سؤال',
        updatedAt:Date.now()
      };
      const batch = db.batch();
      batch.set(db.collection('meta').doc('stage3ResultScreen'), payload, {merge:true});
      batch.set(db.collection('meta').doc('stage3Reveal'), payload, {merge:true});
      batch.set(db.collection('meta').doc('stage3Turn'), {paused:true,revealPaused:true,turnStartedAtMs:null,turnDuration:0,updatedAt:Date.now()}, {merge:true});
      batch.set(db.collection('meta').doc('activeStage3'), {status:'revealing',revealDone:true,paused:true,startedAtMs:null,updatedAt:Date.now()}, {merge:true});
      await batch.commit();
    }catch(e){
      console.error('publishTimeout80 failed', e);
    }
  }

  const previousRenderStage3V9580 = renderStage3;
  renderStage3 = window.renderStage3 = function(){
    // Keep real reveal screens first if they exist.
    const sr = state.stage3ResultScreen || {};
    const srRows = Array.isArray(sr.rows) ? sr.rows.length : (sr.rows && typeof sr.rows==='object' ? Object.keys(sr.rows).length : 0);
    if(sr.active && srRows) return previousRenderStage3V9580();

    const info = stage3Info();
    if(info) return previousRenderStage3V9580();

    const turn = state.stage3Turn || {};
    const remaining = left80(turn);

    // This is the important fix: if the audience timer is 0, do not stay on "waiting".
    if((turn.team || turn.teamName) && remaining <= 0 && !turn.paused && !turn.revealPaused){
      publishTimeout80();
      return timeoutCard80();
    }

    return previousRenderStage3V9580();
  };

  const previousBuildV9580 = build;
  build = window.build = function(){
    if(state.mode === 'stage3'){
      const info = stage3Info();
      const turn = state.stage3Turn || {};
      const remaining = left80(turn);
      if(!info && (turn.team || turn.teamName) && remaining <= 0 && !turn.paused && !turn.revealPaused){
        publishTimeout80();
        return timeoutCard80();
      }
    }
    return previousBuildV9580();
  };
})();


/* ===== V9.5.81 FINAL: fixed stage4 reveal layout, no tall/narrow cards ===== */
(function(){
  'use strict';

  const stage4Cache9581 = { id:'', rows:[], startedAt:0, durationMs:18000, title:'إجابات المرحلة الرابعة' };

  function ms81(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function rows81(reveal){
    let rows = [];
    if(Array.isArray(reveal?.rows)) rows = reveal.rows;
    else if(Array.isArray(reveal?.answers)) rows = reveal.answers;
    else if(Array.isArray(reveal?.results)) rows = reveal.results;
    else if(reveal?.rows && typeof reveal.rows === 'object') rows = Object.values(reveal.rows);
    else if(reveal?.answers && typeof reveal.answers === 'object') rows = Object.values(reveal.answers);
    else if(reveal?.results && typeof reveal.results === 'object') rows = Object.values(reveal.results);
    if(!rows.length && (reveal?.name || reveal?.teamName || reveal?.answer || reveal?.points !== undefined)) rows = [reveal];

    return rows.filter(Boolean).map((r,i)=>({
      name:r.name || r.teamName || r.team || `فريق ${i+1}`,
      answer:r.answer || r.selected || r.value || 'لم يجب',
      ok:r.ok,
      points:num(r.points ?? r.score ?? r.mark, 0)
    }));
  }

  function snapStage4(){
    const reveal = state.stage4Reveal || {};
    const rows = rows81(reveal);
    const id = String(reveal.revealId || reveal.startedAtMs || reveal.updatedAt?.seconds || reveal.questionIndex || '');
    if(rows.length){
      if(stage4Cache9581.id !== id){
        stage4Cache9581.id = id || ('stage4-' + Date.now());
        stage4Cache9581.rows = rows.slice();
        stage4Cache9581.startedAt = ms81(reveal.startedAtMs) || Date.now();
        stage4Cache9581.durationMs = num(reveal.durationMs || reveal.holdMs, 18000) || 18000;
        stage4Cache9581.title = reveal.title || 'إجابات المرحلة الرابعة';
      }else{
        stage4Cache9581.rows = rows.slice();
      }
    }
    return stage4Cache9581;
  }

  function stage4Visible81(){
    const s = snapStage4();
    const reveal = state.stage4Reveal || {};
    if(!s.rows.length) return false;
    return reveal.active === true || (Date.now() - s.startedAt) < (s.durationMs || 18000);
  }

  function stage4Cards81(){
    const s = snapStage4();
    if(!s.rows.length) return `<div class="audience-clean-idle"><h2>بانتظار إجابات المرحلة الرابعة</h2></div>`;

    const elapsed = Date.now() - s.startedAt;
    const count = Math.max(0, 3 - Math.floor(elapsed / 1000));
    if(count > 0){
      beep('stage4-reveal-countdown', count);
      return countdownHtml(count, s.title, 'استعدوا لكشف النتائج');
    }

    const total = s.rows.length;
    const duration = s.durationMs || 18000;
    const per = Math.max(550, Math.min(1000, Math.floor((duration - 3000) / Math.max(1,total))));
    const shown = Math.min(total, Math.max(1, Math.floor((elapsed - 3000) / per) + 1));
    const cols = total <= 2 ? 2 : (total <= 6 ? 3 : 4);

    return `<section class="stage4-fixed-reveal-v9581">
      <h1>${esc(s.title)}</h1>
      <div class="stage4-fixed-grid-v9581" style="--cols:${cols};--count:${total}">
        ${s.rows.map((r,i)=>{
          const pts = num(r.points,0);
          const good = pts > 0;
          const bad = pts < 0;
          const status = r.ok === null || r.ok === undefined ? 'لم يجب' : (r.ok ? 'صحيحة' : 'خاطئة');
          return `<article class="stage4-fixed-card-v9581 ${i<shown?'show':'hide'} ${good?'plus':bad?'minus':'zero'}">
            <div class="idx">${i+1}</div>
            <h3>${esc(r.name)}</h3>
            <div class="answer"><span>إجابة الفريق</span><b>${esc(r.answer)}</b></div>
            <div class="score"><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></div>
          </article>`;
        }).join('')}
      </div>
    </section>`;
  }

  const oldRenderStage4V9581 = renderStage4;
  renderStage4 = window.renderStage4 = function(){
    if(stage4Visible81()) return stage4Cards81();
    return oldRenderStage4V9581();
  };

  const oldBuildV9581 = build;
  build = window.build = function(){
    if(stage4Visible81()) return stage4Cards81();
    return oldBuildV9581();
  };
})();


/* ===== V9.5.82 FINAL POLISH: return to stage3 board after timeout + robust stage4 reveal cards ===== */
(function(){
  'use strict';

  const REVEAL_MS_9582 = 18000;
  let stage3ReturnScheduled9582 = false;
  let stage4Cache9582 = {id:'', rows:[], startedAt:0, durationMs:REVEAL_MS_9582, title:'إجابات المرحلة الرابعة'};

  function ms82(v){
    if(!v) return 0;
    if(typeof v === 'number') return v;
    if(typeof v.toMillis === 'function') return v.toMillis();
    if(typeof v.seconds === 'number') return v.seconds * 1000;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  function rows82(reveal){
    let rows = [];
    if(Array.isArray(reveal?.rows)) rows = reveal.rows;
    else if(Array.isArray(reveal?.answers)) rows = reveal.answers;
    else if(Array.isArray(reveal?.results)) rows = reveal.results;
    else if(reveal?.rows && typeof reveal.rows === 'object') rows = Object.values(reveal.rows);
    else if(reveal?.answers && typeof reveal.answers === 'object') rows = Object.values(reveal.answers);
    else if(reveal?.results && typeof reveal.results === 'object') rows = Object.values(reveal.results);
    if(!rows.length && (reveal?.name || reveal?.teamName || reveal?.answer || reveal?.points !== undefined)) rows = [reveal];
    return rows.filter(Boolean).map((r,i)=>({
      name:r.name || r.teamName || r.team || `فريق ${i+1}`,
      answer:r.answer || r.selected || r.value || 'لم يجب',
      ok:r.ok,
      points:num(r.points ?? r.score ?? r.mark, 0)
    }));
  }

  function scheduleStage3Return9582(){
    if(stage3ReturnScheduled9582) return;
    const reveal = state.stage3ResultScreen || state.stage3Reveal || {};
    const start = ms82(reveal.startedAtMs) || Date.now();
    const duration = num(reveal.durationMs || reveal.holdMs, REVEAL_MS_9582) || REVEAL_MS_9582;
    const wait = Math.max(600, duration - (Date.now() - start) + 150);
    stage3ReturnScheduled9582 = true;
    setTimeout(async()=>{
      try{
        await db.collection('meta').doc('stage3ResultScreen').set({active:false, rows:[], answers:[], results:[], updatedAt:Date.now()}, {merge:true});
        await db.collection('meta').doc('stage3Reveal').set({active:false, rows:[], answers:[], results:[], updatedAt:Date.now()}, {merge:true});
        await db.collection('meta').doc('activeStage3').set({
          id:null, team:null, teamName:null, status:'waiting', revealDone:false, paused:false, startedAtMs:null, updatedAt:Date.now()
        }, {merge:true});
        const turn = state.stage3Turn || {};
        await db.collection('meta').doc('stage3Turn').set({
          paused:false,
          revealPaused:false,
          turnStartedAtMs:Date.now(),
          turnDuration:15,
          updatedAt:Date.now()
        }, {merge:true});
      }catch(e){ console.error('stage3 return after result failed', e); }
      finally{
        stage3ReturnScheduled9582 = false;
        try{ render(true); }catch(e){}
      }
    }, wait);
  }

  // Ensure stage3 result screen never sticks after the reveal time.
  const oldBuild9582 = build;
  build = window.build = function(){
    const s3 = state.stage3ResultScreen || {};
    const hasS3 = !!(s3.active && ((Array.isArray(s3.rows)&&s3.rows.length) || (s3.rows && typeof s3.rows==='object' && Object.keys(s3.rows).length)));
    if(hasS3){
      scheduleStage3Return9582();
      const start = ms82(s3.startedAtMs) || Date.now();
      const dur = num(s3.durationMs || s3.holdMs, REVEAL_MS_9582) || REVEAL_MS_9582;
      if(Date.now() - start > dur + 250){
        state.stage3ResultScreen = {active:false, rows:[]};
      }
    }
    if(stage4Visible9582()) return stage4Page9582();
    return oldBuild9582();
  };

  function snap4(){
    const reveal = state.stage4Reveal || {};
    const rows = rows82(reveal);
    const id = String(reveal.revealId || reveal.startedAtMs || reveal.updatedAt?.seconds || reveal.questionIndex || '');
    if(rows.length){
      if(stage4Cache9582.id !== id){
        stage4Cache9582 = {
          id:id || ('stage4-' + Date.now()),
          rows:rows.slice(),
          startedAt:ms82(reveal.startedAtMs) || Date.now(),
          durationMs:num(reveal.durationMs || reveal.holdMs, REVEAL_MS_9582) || REVEAL_MS_9582,
          title:reveal.title || 'إجابات المرحلة الرابعة'
        };
      }else{
        stage4Cache9582.rows = rows.slice();
      }
    }
    return stage4Cache9582;
  }
  function stage4Visible9582(){
    const s = snap4();
    const reveal = state.stage4Reveal || {};
    if(!s.rows.length) return false;
    return reveal.active === true || (Date.now() - s.startedAt) < (s.durationMs || REVEAL_MS_9582);
  }
  function stage4Page9582(){
    const s = snap4();
    const elapsed = Date.now() - s.startedAt;
    const count = Math.max(0, 3 - Math.floor(elapsed/1000));
    if(count > 0){
      beep('stage4-reveal-countdown', count);
      return countdownHtml(count, s.title || 'إجابات المرحلة الرابعة', 'استعدوا لكشف النتائج');
    }
    const total = s.rows.length;
    const cols = total <= 2 ? 2 : (total <= 6 ? 3 : 4);
    const duration = s.durationMs || REVEAL_MS_9582;
    const per = Math.max(520, Math.min(950, Math.floor((duration - 3000) / Math.max(1,total))));
    const shown = Math.min(total, Math.max(1, Math.floor((elapsed - 3000) / per) + 1));
    return `<section class="stage4-card-page-v9582">
      <h1>${esc(s.title || 'إجابات المرحلة الرابعة')}</h1>
      <div class="stage4-card-grid-v9582" style="--cols:${cols}">
        ${s.rows.map((r,i)=>{
          const pts = num(r.points,0);
          const good = pts > 0, bad = pts < 0;
          const status = r.ok === null || r.ok === undefined ? 'لم يجب' : (r.ok ? 'صحيحة' : 'خاطئة');
          return `<article class="stage4-card-v9582 ${i<shown?'show':'hide'} ${good?'plus':bad?'minus':'zero'}">
            <div class="idx">${i+1}</div>
            <h3>${esc(r.name)}</h3>
            <div class="answer"><span>إجابة الفريق</span><b>${esc(r.answer)}</b></div>
            <div class="score"><span>${status}</span><strong>${pts>0?'+':''}${pts}</strong></div>
          </article>`;
        }).join('')}
      </div>
    </section>`;
  }

  const oldRenderStage49582 = renderStage4;
  renderStage4 = window.renderStage4 = function(){
    if(stage4Visible9582()) return stage4Page9582();
    return oldRenderStage49582();
  };
})();
