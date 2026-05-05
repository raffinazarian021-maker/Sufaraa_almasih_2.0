// V9.4.8 Province Select + Editable History - cleaned flow
const TEAM_SESSION="sufaraaTeamSessionFirebaseV4";
const SYRIAN_GOVERNORATES=["دمشق", "ريف دمشق", "حلب", "حمص", "حماة", "اللاذقية", "طرطوس", "إدلب", "درعا", "السويداء", "القنيطرة", "دير الزور", "الحسكة", "الرقة"];
const stages=[
  {id:"intro1",title:"اجمعوا الكنوز",icon:"🥇",max:250,stage:"stage1"},
  {id:"intro2",title:"فتشوا الكتب",icon:"🥈",max:300,stage:"stage2"},
  {id:"intro3",title:"على المحك",icon:"🥉",max:380,stage:"stage3"},
  {id:"intro4",title:"اثبتوا بالحق",icon:"🏅",max:435,stage:"stage4"}
];
const stage2Types=["matching","complete","correct","truefalse"];
let session=JSON.parse(sessionStorage.getItem(TEAM_SESSION)||"{}");
let teamName=session.teamName||"";
let team=null, unsubTeam=null, unsubActive=null, unsubLocks=null, unsubTurn=null, activeStage3=null, stage3Locks={}, stage3Turn={team:null,index:0};
let timerInt=null;
let stage1Runtime={running:false,remaining:null,lastKey:null};
const $=id=>document.getElementById(id);
let isPaused=false, warningPlayed=false, lastCountdownAt=0;
let audioCtx=null;
let lastSeenScore=null;
function unlockAudio(){try{audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)(); if(audioCtx.state==='suspended')audioCtx.resume();}catch(e){}}
function tone(freq=660,duration=0.07,type='sine',gain=0.018){try{unlockAudio(); if(!audioCtx)return; const o=audioCtx.createOscillator(), g=audioCtx.createGain(); o.type=type; o.frequency.value=freq; g.gain.value=gain; o.connect(g); g.connect(audioCtx.destination); o.start(); g.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+duration); o.stop(audioCtx.currentTime+duration);}catch(e){}}
function sound(kind){
  if(kind==='hover') tone(520,.045,'sine',.010);
  if(kind==='click') tone(650,.055,'triangle',.020);
  if(kind==='congrats'){tone(520,.10,'sine',.035); setTimeout(()=>tone(720,.12,'triangle',.032),90); setTimeout(()=>tone(940,.16,'sine',.03),210)}
}
function bindUiSounds(){document.addEventListener('pointerover',e=>{if(e.target.closest('button,.btn,.stage,.answer,.match-left,.match-right'))sound('hover')},{passive:true});document.addEventListener('click',e=>{if(e.target.closest('button,.btn,.stage,.answer,.match-left,.match-right'))sound('click')},{passive:true});}
function ensureOverlay(id,html){let el=$(id); if(!el){el=document.createElement('div'); el.id=id; document.body.appendChild(el);} el.innerHTML=html; return el;}
function showPauseOverlay(show){let el=$('pauseOverlay'); if(show){el=ensureOverlay('pauseOverlay','<div class="pause-box"><div class="icon-3d big">⏸️</div><h2>المسابقة متوقفة مؤقتًا</h2><p>يرجى انتظار الميسر لاستئناف اللعب.</p></div>'); el.className='pause-overlay active';}else if(el){el.className='pause-overlay';}}
function showCountdown(stageId,done){done();}
function showAchievement(stageId,next){const title={stage1:'المرحلة الأولى',stage2:'المرحلة الثانية',stage3:'المرحلة الثالثة',stage4:'المرحلة الرابعة'}[stageId]||'المرحلة'; const pts=team?.stageScores?.[stageId]||0; const el=ensureOverlay('achievementOverlay',`<div class="achievement-card"><div class="icon-3d trophy">🏆</div><h2>أحسنتم!</h2><p>أنهيتم ${title} وجمعتم <b>${pts}</b> نقطة.</p><button class="btn" id="achContinue">متابعة</button></div>`); el.className='achievement-overlay active'; sound('congrats'); setTimeout(()=>{$('achContinue')?.focus()},50); $('achContinue').onclick=()=>{el.className='achievement-overlay'; page(next,false)};}
function launchConfetti(){const wrap=document.createElement('div');wrap.className='confetti-wrap';document.body.appendChild(wrap);for(let i=0;i<55;i++){const c=document.createElement('span');c.style.left=Math.random()*100+'%';c.style.animationDelay=(Math.random()*1.3)+'s';c.style.setProperty('--x',(Math.random()*120-60)+'px');wrap.appendChild(c);}setTimeout(()=>wrap.remove(),4200)}

const teamId=n=>encodeURIComponent((n||"").trim());
const safeDecode=x=>{try{return decodeURIComponent(String(x||""))}catch(e){return String(x||"")}};
const sameTeam=(a,b)=>{
  const A=String(a||""), B=String(b||"");
  if(!A||!B)return false;
  return A===B || safeDecode(A)===B || A===teamId(B) || safeDecode(A)===safeDecode(B);
};
const myTeamDocId=()=>teamId(teamName);
const teamRef=()=>db.collection("teams").doc(myTeamDocId());

function teamIdentityKeys(){
  const keys=new Set();
  [teamName,myTeamDocId(),team?.name,teamId(team?.name||''),safeDecode(myTeamDocId())].forEach(v=>{if(v)keys.add(String(v));});
  return [...keys];
}
function isMyTeamDeleted(controlData){
  const deleted=Array.isArray(controlData?.deletedTeams)?controlData.deletedTeams.map(String):[];
  if(!deleted.length)return false;
  const keys=teamIdentityKeys();
  return keys.some(k=>deleted.includes(String(k)));
}
function forceBackToLogin(message='تم حذف بيانات هذا الفريق من لوحة الميسر.'){
  try{clearInterval(timerInt);}catch(e){}
  try{sessionStorage.removeItem(TEAM_SESSION);}catch(e){}
  team=null; teamName=''; session={}; lastSeenScore=null;
  const app=$('appScreen'), login=$('loginScreen');
  if(app)app.classList.add('hidden');
  if(login)login.classList.remove('hidden');
  const tn=$('teamNameInput'); if(tn)tn.value=''; const gv=$('governorateInput'); if(gv)gv.value='';
  const old=document.getElementById('deletedTeamNotice'); if(old)old.remove();
  const notice=document.createElement('div');
  notice.id='deletedTeamNotice';
  notice.className='mini-card deleted-team-notice';
  notice.textContent=message;
  if(login)login.prepend(notice);
}

// V9.5.33: deterministic order. Do not randomize per team, so all contestants see the same order.
const shuffle=a=>[...a];
// V9.3.1: Stable shuffle for Stage 1 so answer buttons do not jump/reorder during timer/team updates.
function hashSeed(str){let h=2166136261;for(let i=0;i<String(str).length;i++){h^=String(str).charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function seededShuffle(arr,seedText){const out=[...arr];let seed=hashSeed(seedText);for(let i=out.length-1;i>0;i--){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const j=seed%(i+1);[out[i],out[j]]=[out[j],out[i]];}return out;}
const norm=x=>(x||"").trim().replace(/[ًٌٍَُِّْـ]/g,"").replace(/أ|إ|آ/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي").replace(/\s+/g," ");
function initTeamData(t){
  const base={name:teamName,governorate:"",score:0,stageScores:{stage1:0,stage2:0,stage3:0,stage4:0},current:"intro1",done:[],finished:false,progress:{stage1:{i:0,startedAt:0,remaining:420,ended:false},stage2:{answered:{},roles:{},matching:{}},stage3:{answered:{}},stage4:{i:0,streak:0,ended:false}},answerLog:[],players:[]};
  const out=Object.assign({},base,t||{});
  out.stageScores=Object.assign({},base.stageScores,(t||{}).stageScores||{});
  const pr=(t||{}).progress||{};
  out.progress={stage1:Object.assign({},base.progress.stage1,pr.stage1||{}),stage2:Object.assign({},base.progress.stage2,pr.stage2||{}),stage3:Object.assign({},base.progress.stage3,pr.stage3||{}),stage4:Object.assign({},base.progress.stage4,pr.stage4||{})};
  out.progress.stage2.answered=Object.assign({},base.progress.stage2.answered,(pr.stage2||{}).answered||{});
  out.progress.stage2.roles=Object.assign({},base.progress.stage2.roles,(pr.stage2||{}).roles||{});
  out.progress.stage3.answered=Object.assign({},base.progress.stage3.answered,(pr.stage3||{}).answered||{});
  return out;
}
function showApp(){ $("loginScreen").classList.add("hidden"); $("appScreen").classList.remove("hidden"); const old=document.getElementById("editTeamInfoBtn"); if(old)old.remove(); }
function ensurePlayerEditButton(){/* V9.4.4: تم إلغاء تعديل الاسم من طرف المتسابق فقط. التعديل متاح من لوحة الميسر. */}
async function editTeamInfo(){alert('تعديل الأسماء متاح من لوحة الميسر فقط.');}
function showScorePop(delta){if(!delta)return;const el=document.createElement('div');el.className='score-pop '+(delta>0?'plus':delta<0?'minus':'zero');el.textContent=(delta>0?'+':'')+delta+' نقطة';document.body.appendChild(el);setTimeout(()=>el.classList.add('show'),20);setTimeout(()=>el.remove(),1800);}
function makeLog(stage,question,selected,correct,ok,points,meta="",playerName="الفريق"){return {stage,question,selected,correct,ok,points,meta,playerName,time:new Date().toLocaleString('ar')}}
async function patchTeam(data){await teamRef().set(data,{merge:true})}
async function patchStage1Progress(fields){
  const payload={};
  Object.keys(fields||{}).forEach(k=>payload[`progress.stage1.${k}`]=fields[k]);
  if(Object.keys(payload).length) await teamRef().set(payload,{merge:true});
}
async function changeScore(delta,stage,log,extra={}){await db.runTransaction(async tx=>{const ref=teamRef(), snap=await tx.get(ref);let t=initTeamData(snap.data());t.score=Math.max(0,(t.score||0)+delta);t.stageScores=t.stageScores||{};t.stageScores[stage]=Math.max(0,(t.stageScores[stage]||0)+delta);t.answerLog=t.answerLog||[];if(log)t.answerLog.push(log);Object.assign(t,extra);tx.set(ref,t,{merge:true});});}
function renderNav(){if(!$('stageNav')||!team)return;$("stageNav").innerHTML=stages.map(s=>{let cls="stage ";if((team.done||[]).includes(s.stage))cls+="done";else if(team.current===s.id||team.current===s.stage)cls+="active";else cls+="locked";return `<button class="${cls}" data-id="${s.id}"><span class="icon-3d">${s.icon}</span> ${s.title}</button>`}).join("");document.querySelectorAll("#stageNav button").forEach(b=>b.onclick=()=>{if(b.classList.contains("locked")||b.classList.contains("done"))return;page(b.dataset.id,false)});$("homeCards").innerHTML=stages.map(s=>{let open=team.current===s.id||team.current===s.stage, done=(team.done||[]).includes(s.stage);return `<div class="mini-card"><h3><span class="icon-3d">${s.icon}</span> ${s.title}</h3><p>الحد الأقصى: ${s.max} نقطة</p><span class="badge ${done?'green':''}">${done?'منتهية':open?'مفتوحة':'مقفلة'}</span></div>`}).join("")}
function renderFinal(){if($("finalText")&&team)$("finalText").innerText=`مبارك لفريق ${team.name}! لقد أنهيتم المسابقة وجمعتم ${team.score||0} نقطة. شكرًا لمشاركتكم الرائعة.`}
function activatePage(id, animated = true) {
  const next = $(id);
  if (!next) return;
  const current = document.querySelector(".page.active");
  if (animated && current && current !== next) {
    current.classList.add("v93-exit");
    setTimeout(() => {
      current.classList.remove("active", "v93-exit");
      next.classList.add("active");
      renderCurrentPage(id);
    }, 160);
  } else {
    document.querySelectorAll(".page").forEach(p => p.classList.remove("active", "v93-exit"));
    next.classList.add("active");
    renderCurrentPage(id);
  }
}
function renderCurrentPage(id) {
  if (id === "stage1") render1();
  if (id === "stage2") render2();
  if (id === "stage3") render3();
  if (id === "stage4") render4();
  if (id === "final") renderFinal();
}
function updateUI(){
  if(!team)return;
  $("teamTitle").innerText=`فريق: ${team.name}`;
  $("score").innerText=team.score||0;
  renderNav();
  const cur=team.current||"intro1";
  if(cur&&$(cur))activatePage(cur,false);
}
function saveSession(){sessionStorage.setItem(TEAM_SESSION,JSON.stringify(session));}
function listenTeam(){
  if(unsubTeam)unsubTeam();
  unsubTeam=teamRef().onSnapshot(doc=>{
    if(!doc.exists){
      forceBackToLogin('تم حذف هذا الفريق أو تغيير بياناته من لوحة الميسر. يرجى مراجعة الميسر قبل التسجيل من جديد.');
      return;
    }
    const incoming=initTeamData(doc.data());
    if(lastSeenScore!==null && Number(incoming.score||0)!==Number(lastSeenScore||0)){showScorePop(Number(incoming.score||0)-Number(lastSeenScore||0));}
    lastSeenScore=Number(incoming.score||0);
    team=incoming;
    showApp();
    updateUI();
  },err=>{alert("تعذر الاتصال بقاعدة البيانات. تأكد من Firestore Rules.");console.error(err);});

  db.collection("meta").doc("control").onSnapshot(doc=>{
    const d=doc.data()||{}; const r=Number(d.resetAt||0); isPaused=!!d.paused; showPauseOverlay(isPaused); if(isMyTeamDeleted(d)){forceBackToLogin('تم حذف هذا الفريق وكل بياناته من لوحة الميسر.');return;}
    if(session.resetAt===undefined || session.resetAt===null){
      session.resetAt=r;
      saveSession();
      return;
    }
    if(r && r>Number(session.resetAt||0)){
      session.resetAt=r;
      saveSession();
      sessionStorage.removeItem(TEAM_SESSION);
      clearInterval(timerInt);
      location.reload();
    }
  },err=>console.error(err));
  listenActiveStage3();
}
function listenActiveStage3(){
  if(unsubActive)unsubActive();
  if(unsubLocks)unsubLocks();
  unsubActive=db.collection('meta').doc('activeStage3').onSnapshot(doc=>{
    const d=doc.data()||{};
    activeStage3=d.id?{id:d.id,team:d.team,teamName:d.teamName,answered:false}:null;
    if(team?.current==='stage3')render3();
  },e=>console.error(e));
  unsubLocks=db.collection('stage3Locks').onSnapshot(snap=>{
    stage3Locks={};
    snap.forEach(d=>stage3Locks[d.id]={id:d.id,...d.data()});
    if(activeStage3 && stage3Locks[activeStage3.id]?.answered) activeStage3=null;
    if(team?.current==='stage3')render3();
  },e=>console.error(e));
  if(unsubTurn)unsubTurn();
  unsubTurn=db.collection('meta').doc('stage3Turn').onSnapshot(doc=>{stage3Turn=Object.assign({team:null,index:0,turnStartedAtMs:0,turnDuration:15},doc.data()||{});if(team?.current==='stage3')render3();},e=>console.error(e));
}
function page(id,setCurrent=true){
  if(!$(id))return;
  activatePage(id,true);
  if(setCurrent)patchTeam({current:id});
}
async function finishStage(done,next){clearInterval(timerInt);try{clearInterval(stage2TimerInt)}catch(e){};let doneArr=Array.from(new Set([...(team.done||[]),done]));await patchTeam({done:doneArr,current:next});showAchievement(done,next)}
async function finishAll(){let doneArr=Array.from(new Set([...(team.done||[]),"stage4"]));await patchTeam({done:doneArr,finished:true,current:"final"});setTimeout(()=>{renderFinal(); launchConfetti();},300)}
function markOnly(btn,ok){btn.classList.add('answer-locked'); btn.closest('.answers')?.querySelectorAll('button,input').forEach(el=>el.disabled=true)}
function playerNames(){return (team.players||[]).map(p=>p.name).filter(Boolean)}
async function login(){
  const btn=$("loginBtn");
  const name=$("teamNameInput").value.trim();
  const governorate=($("governorateInput")?.value||"").trim();
  const players=[$("p1").value,$("p2").value,$("p3").value,$("p4").value].map(x=>x.trim());
  if(!name)return alert("اكتب اسم الفريق");
  if(!governorate)return alert("اختر المحافظة");
  if(!SYRIAN_GOVERNORATES.includes(governorate))return alert("اختر محافظة من القائمة فقط");
  if(players.some(x=>!x))return alert("اكتب أسماء اللاعبين الأربعة");
  try{
    if(btn){btn.disabled=true;btn.textContent="جاري الدخول...";}
    teamName=name;
    let currentResetAt=0;
    try{
      const controlDoc=await db.collection("meta").doc("control").get();
      currentResetAt=Number(controlDoc.data()?.resetAt||0);
    }catch(_){ currentResetAt=0; }
    const controlData=await db.collection("meta").doc("control").get().then(d=>d.data()||{}).catch(()=>({}));
    const deletedList=Array.isArray(controlData.deletedTeams)?controlData.deletedTeams.map(String):[];
    if(deletedList.includes(name)||deletedList.includes(teamId(name))){
      alert('هذا الفريق تم حذفه من لوحة الميسر. اطلب من الميسر إضافته من جديد قبل الدخول.');
      return;
    }
    session={teamName:name,resetAt:currentResetAt};
    saveSession();
    const ref=db.collection("teams").doc(teamId(name));
    const doc=await ref.get();
    let base=doc.exists?initTeamData(doc.data()):initTeamData({name,players:players.map((p,i)=>({name:p,order:i+1}))});
    base.name=name;
    base.governorate=governorate;
    base.players=players.map((p,i)=>({name:p,order:i+1}));
    if(!base.current)base.current="intro1";
    await ref.set(base,{merge:true});
    team=base;
    showApp();
    updateUI();
    listenTeam();
  }catch(e){
    console.error(e);
    alert("لم يتم الدخول. تأكد من تفعيل Firestore Rules ومن اتصال الإنترنت.");
  }finally{
    if(btn){btn.disabled=false;btn.textContent="البدء";}
  }
}
async function startStage(id){
  const intro={stage1:"intro1",stage2:"intro2",stage3:"intro3",stage4:"intro4"}[id];
  let doneArr=Array.from(new Set([...(team.done||[]),intro]));
  let extra={done:doneArr,current:id};
  if(id==='stage1'&&!team.progress?.stage1?.startedAt){
    const startedAt=Date.now();
    extra.progress=Object.assign({},team.progress,{stage1:{i:0,startedAt,remaining:420,ended:false,order:buildStage1Plan(startedAt)}});
  }
  if(id==='stage4'&&!team.progress?.stage4)extra.progress=Object.assign({},team.progress,{stage4:{i:0,streak:0,ended:false}});
  await patchTeam(extra);if(id==='stage3')ensureStage3Turn().catch(console.error);page(id,false);
}
// Stage 1
let stage1Busy=false;
let stage1PendingAdvance=false;
let stage1LocalI=null;
let stage1LocalKey=null;
let stage1TimerSaveBusy=false;
let stage1LastSavedRemaining=null;

function render1(){
  const p=team.progress?.stage1||{i:0,startedAt:Date.now(),remaining:420,ended:false};
  if(p.ended){clearInterval(timerInt);stage1Runtime.running=false;return finishStage('stage1','intro2');}
  const key=String(p.startedAt||'stage1');

  // V9.3.2: one timer only. Timer sync writes only remaining/ended,
  // so Firebase cannot roll the question index back and freeze Stage 1.
  if(!stage1Runtime.running || stage1Runtime.lastKey!==key){
    clearInterval(timerInt);
    stage1Runtime={running:true,remaining:Number.isFinite(Number(p.remaining))?Number(p.remaining):300,lastKey:key};
    stage1LastSavedRemaining=stage1Runtime.remaining;
    stage1LocalI=Number(p.i||0);
    stage1LocalKey=key;
    timerTick(stage1Runtime.remaining);
    timerInt=setInterval(()=>{
      if(isPaused)return;
      stage1Runtime.remaining=Math.max(0,(stage1Runtime.remaining??420)-1);
      timerTick(stage1Runtime.remaining);

      const shouldSave=(stage1Runtime.remaining%10===0 || stage1Runtime.remaining<=15) && stage1LastSavedRemaining!==stage1Runtime.remaining;
      if(shouldSave && !stage1TimerSaveBusy){
        stage1TimerSaveBusy=true;
        stage1LastSavedRemaining=stage1Runtime.remaining;
        patchStage1Progress({remaining:stage1Runtime.remaining}).catch(console.error).finally(()=>{stage1TimerSaveBusy=false;});
      }

      if(stage1Runtime.remaining<=0){
        clearInterval(timerInt);
        stage1Runtime.running=false;
        patchStage1Progress({remaining:0,ended:true}).then(()=>finishStage('stage1','intro2'));
      }
    },1000);
  }else{
    timerTick((stage1Runtime.remaining??Number(p.remaining)??420));
  }

  showQ1();
}

function timerTick(sec){const el=$("timer1"); if(!el)return; el.innerText=String(Math.floor(sec/60)).padStart(2,"0")+":"+String(sec%60).padStart(2,"0"); el.classList.toggle('timer-danger',sec<=30); if(sec<=30 && sec>0 && sec%5===0 && !warningPlayed){warningPlayed=true; setTimeout(()=>warningPlayed=false,1200)}}

const STAGE1_TYPES=['ماذا ينقص','اختر من متعدد','رتّب','فراغات'];

function buildStage1Plan(seed){
  // V9.5.33: fixed question order for every contestant.
  // The order follows the Excel/Firestore DATA.stage1 order exactly.
  const total=Math.min(50,DATA.stage1.length);
  return [...Array(total).keys()].map(idx=>({idx,type:stage1QuestionType(DATA.stage1[idx],idx)}));
}
function getStage1Plan(p){
  const total=Math.min(50,DATA.stage1.length);
  let order=Array.isArray(p?.order)?p.order:null;
  if(!order || order.length<total){
    order=buildStage1Plan(p?.startedAt||Date.now());
    patchStage1Progress({order}).catch(console.error);
  }
  return order.slice(0,total);
}
function stage1QuestionType(q,i){return q?.type||STAGE1_TYPES[i%STAGE1_TYPES.length]||'اختر من متعدد';}
function stage4QuestionType(q){
  const text=String(q?.q||'');
  if(text.includes('الرابط العجيب'))return 'الرابط العجيب';
  if(text.includes('من أنا'))return 'من أنا';
  if(text.includes('صورة')||text.includes('انظر')||text.includes('الصورة'))return 'صور';
  return 'صور';
}
function stage1ArrangePrompt(answer,seed){
  const raw=String(answer||'').trim();
  const parts=raw.includes(' ')?raw.split(/\s+/):raw.split('');
  const mixed=seededShuffle(parts,`arrange|${seed}|${raw}`);
  return mixed.map(x=>`<span class="stage1-chip">${x}</span>`).join('');
}
function renderStage1Input(q,i,type){
  const placeholder=type==='رتّب'?'اكتب الإجابة بعد الترتيب':'اكتب الإجابة هنا';
  const extra=type==='رتّب'?`<div class="stage1-arrange"><p class="muted">رتّب العناصر التالية لتحصل على الإجابة:</p><div class="stage1-chips">${stage1ArrangePrompt(q.answer,`${teamName}|${i}`)}</div></div>`:'';
  return `<div class="stage1-input-card">${extra}<input id="stage1Input" class="stage1-input" autocomplete="off" placeholder="${placeholder}"><button class="btn stage1-submit" id="stage1Submit" type="button">تسجيل الإجابة</button></div>`;
}
function renderStage1Question(q,i,type){
  if(type==='اختر من متعدد'){
    const stableOptions=[...(q.options||[])];
    return stableOptions.map(o=>`<button class="answer" data-a="${o}">${o}</button>`).join("");
  }
  return renderStage1Input(q,i,type);
}
function bindStage1Answers(i,q,p,type){
  if(type==='اختر من متعدد'){
    document.querySelectorAll('#a1 .answer').forEach(b=>b.onclick=()=>answerStage1(b,i,q,p,b.dataset.a));
    return;
  }
  const input=$('stage1Input'), submit=$('stage1Submit');
  if(input){
    input.onfocus=()=>{input.dataset.placeholder=input.dataset.placeholder||input.placeholder;input.placeholder='';};
    input.onblur=()=>{if(!input.value)input.placeholder=input.dataset.placeholder||'اكتب الإجابة هنا';};
    input.focus();
    input.onkeydown=e=>{if(e.key==='Enter')submit?.click();};
  }
  if(submit)submit.onclick=()=>answerStage1(submit,i,q,p,input?.value||'');
}
function showQ1(){
  const p=team.progress?.stage1||{i:0};
  const remoteI=Number(p.i||0);
  const currentKey=String((team.progress?.stage1||{}).startedAt||'stage1');
  if(stage1LocalKey!==currentKey){stage1LocalKey=currentKey;stage1LocalI=remoteI;}
  if(stage1LocalI===null || remoteI>stage1LocalI)stage1LocalI=remoteI;
  const i=Math.max(remoteI,Number(stage1LocalI||0));
  const plan=getStage1Plan(p);
  const total=plan.length||Math.min(50,DATA.stage1.length);
  if(i>=total)return patchStage1Progress({ended:true}).then(()=>finishStage('stage1','intro2'));
  const item=plan[i]||{idx:i,type:STAGE1_TYPES[i%STAGE1_TYPES.length]};
  const q=DATA.stage1[item.idx]||DATA.stage1[i%DATA.stage1.length];
  const type1=item.type||stage1QuestionType(q,i);
  $('count1').innerText=`سؤال ${i+1} من ${total}`;
  if($('stage1Type')) $('stage1Type').innerText=type1;
  $('q1').innerText=q.q;
  $('progress1').style.width=(i/total*100)+'%';

  const answersBox=$('a1');
  const qKey=`${i}|${item.idx}|${type1}`;
  if(answersBox.dataset.qIndex!==qKey){
    stage1Busy=false;
    stage1PendingAdvance=false;
    answersBox.dataset.qIndex=qKey;
    answersBox.innerHTML=renderStage1Question(q,i,type1);
    bindStage1Answers(i,q,p,type1);
  }
}

async function answerStage1(trigger,i,q,p,selected){
  if(stage1Busy || stage1PendingAdvance)return;
  const answer=String(selected||'').trim();
  if(!answer)return;
  stage1Busy=true;
  stage1PendingAdvance=true;
  const ok=norm(answer)===norm(q.answer);

  if(trigger)trigger.classList.add('stage1-selected');
  document.querySelectorAll('#a1 button,#a1 input').forEach(x=>x.disabled=true);
  const pts=ok?5:0;
  const remaining=stage1Runtime.remaining??(()=>{const secText=($('timer1')?.innerText||'07:00').split(':');return (Number(secText[0]||0)*60)+Number(secText[1]||0);})();
  const nextI=i+1;
  stage1LocalI=nextI;
  stage1LocalKey=String((team.progress?.stage1||{}).startedAt||'stage1');

  const latestStage1=Object.assign({},team.progress?.stage1||p,{i:nextI,remaining});
  if(team?.progress?.stage1)team.progress.stage1=latestStage1;
  stage1Busy=false;
  stage1PendingAdvance=false;
  showQ1();

  try{
    await changeScore(pts,'stage1',makeLog('اجمعوا الكنوز',q.q,answer,q.answer,ok,pts),{progress:Object.assign({},team.progress,{stage1:latestStage1})});
  }catch(e){
    console.error(e);
  }finally{
    stage1Busy=false;
    stage1PendingAdvance=false;
  }
}

// Stage 2
function roleTitle(type){return (DATA.stage2.groups.find(g=>g.type===type)||{}).title||type}
function stage2GroupDone(g,p){return g.questions.every((_,i)=>(p.answered||{})[`${g.type}_${i}`]);}
function firstIncompleteStage2Type(p){const g=DATA.stage2.groups.find(g=>!stage2GroupDone(g,p));return g?g.type:null;}
function render2(){
  const p=team.progress?.stage2||{answered:{},roles:{},matching:{}};
  $("passage").innerText=DATA.stage2.passage;
  const answeredCount=Object.keys(p.answered||{}).length;
  $("stage2Count").innerText=`${answeredCount} / 20`;
  renderStage2Roles(p);
  if(Object.keys(p.roles||{}).length<4){$("stage2List").innerHTML='<p class="muted">اختاروا لاعبًا لكل نوع أولًا، ثم تبدأ الأسئلة بالتتابع لاعبًا بعد لاعب.</p>';return}
  renderStage2Sequential(p);
}
function renderStage2Roles(p){
  const names=playerNames(); let roles=Object.assign({},p.roles||{});
  const validRoleCount=stage2Types.filter(t=>roles[t]&&names.includes(roles[t])).length;
  if(validRoleCount>=4){const cur=firstIncompleteStage2Type(p);$("stage2RoleBox").innerHTML=`<h3>توزيع اللاعبين</h3><div class="player-turns">${stage2Types.map(t=>`<span class="turn-chip ${t===cur?'current':''} ${stage2GroupDone(DATA.stage2.groups.find(g=>g.type===t),p)?'done':''}"><span class="icon-3d">${t===cur?'🎯':'👤'}</span> ${roleTitle(t)}: ${roles[t]}</span>`).join(' ')}</div>`;return}
  const next=stage2Types.find(t=>!roles[t]||!names.includes(roles[t]));
  const used=stage2Types.map(t=>roles[t]).filter(n=>names.includes(n));
  const available=names.filter(n=>!used.includes(n)||roles[next]===n);
  $("stage2RoleBox").innerHTML=`<h3>اختيار لاعب لنوع: ${roleTitle(next)}</h3><p>لا يمكن تكرار اللاعب داخل نفس الفريق. إذا تم تعديل الأسماء سيتم تصحيح الخيارات تلقائيًا.</p><select id="rolePlayerSelect"><option value="">اختر اللاعب</option>${available.map(n=>`<option value="${n}">${n}</option>`).join('')}</select><button class="btn role-btn" onclick="assignStage2Role('${next}')">تثبيت اللاعب</button>`;
}
async function assignStage2Role(type){
  const name=$("rolePlayerSelect").value;
  if(!name)return alert('اختر لاعبًا');
  const p=team.progress?.stage2||{answered:{},roles:{},matching:{},startedTurns:{}};
  const names=playerNames();
  const roles={};
  stage2Types.forEach(t=>{
    if(p.roles?.[t] && names.includes(p.roles[t])) roles[t]=p.roles[t];
  });
  roles[type]=name;
  await patchTeam({progress:Object.assign({},team.progress,{stage2:Object.assign({},p,{roles})})});
}
function renderStage2Sequential(p){
  const currentType=firstIncompleteStage2Type(p);
  if(!currentType){$("stage2List").innerHTML='<div class="handoff-card done"><h3>✅ انتهت كل أسئلة المرحلة الثانية</h3><p>يمكنكم الآن الضغط على إنهاء المرحلة الثانية.</p></div>';return}
  const currentIndex=stage2Types.indexOf(currentType); const g=DATA.stage2.groups.find(x=>x.type===currentType); const player=p.roles[currentType];
  const started=(p.startedTurns||{})[currentType];
  if(!started){
    const title=currentIndex===0?`دور ${player}`:`أعطِ الجهاز إلى ${player}`;
    const msg=currentIndex===0?`سيبدأ ${player} الآن نوع <b>${g.title}</b>.`:`انتهى دور اللاعب السابق. يرجى تمرير الجهاز الآن إلى <b>${player}</b> ليلعب نوع <b>${g.title}</b>.`;
    $("stage2List").innerHTML=`<div class="handoff-card handoff-focus"><div class="handoff-icon">🤝</div><h3>${title}</h3><p>${msg}</p><button class="btn handoff-start" onclick="startStage2Turn('${currentType}')">بدأ ${player}</button></div>`;
    return;
  }
  $("stage2List").innerHTML=`<div class="handoff-card mini-handoff"><h3>دور ${player}</h3><p>النوع الحالي: <b>${g.title}</b></p></div><div class="stage2-group active-type"><h3>${g.title} <span class="badge green">${player}</span></h3>${g.type==='matching'?renderMatchingGroup(g,p):g.questions.map((q,qi)=>renderStage2Item(g,q,`${g.type}_${qi}`,p)).join('')}</div>`;
  document.querySelectorAll('.s2-choice').forEach(b=>b.onclick=()=>answer2(b.dataset.key,b.dataset.answer,b.dataset.correct,b,Number(b.dataset.points),b.dataset.title));
  document.querySelectorAll('.s2-check').forEach(b=>b.onclick=()=>{const inp=document.querySelector(`input[data-key="${b.dataset.key}"]`);answer2(b.dataset.key,inp.value,b.dataset.correct,b,Number(b.dataset.points),b.dataset.title)});
  document.querySelectorAll('.match-left').forEach(b=>b.onclick=()=>selectMatchLeft(b));
  document.querySelectorAll('.match-right').forEach(b=>b.onclick=()=>answerMatch(b));
}
async function startStage2Turn(type){const p=team.progress?.stage2||{answered:{},roles:{},matching:{},startedTurns:{}};const startedTurns=Object.assign({},p.startedTurns||{},{[type]:true});await patchTeam({progress:Object.assign({},team.progress,{stage2:Object.assign({},p,{startedTurns})})});}
function renderStage2Item(g,q,key,p){
  const done=p.answered?.[key];
  if(q.type==='choice')return `<div class="stage2-item ${done?'done':''}"><b>${q.q}</b><div class="answers">${shuffle(q.options).map(o=>`<button class="answer s2-choice" data-key="${key}" data-answer="${o}" data-correct="${q.answer}" data-points="15" data-title="${g.title}" ${done?'disabled':''}>${o}</button>`).join('')}</div></div>`;
  return `<div class="stage2-item ${done?'done':''}"><b>${q.q}</b><input data-key="${key}" placeholder="اكتب الإجابة" ${done?'disabled':''}><button class="btn s2-check" data-key="${key}" data-correct="${q.answer}" data-points="15" data-title="${g.title}" ${done?'disabled':''}>تسجيل الإجابة</button></div>`;
}
function renderMatchingGroup(g,p){
  const left=g.questions.map((q,i)=>({i,text:q.q,answer:q.answer,done:(p.answered||{})[`matching_${i}`]})); const right=shuffle(g.questions.map(q=>q.answer));
  return `<div class="matching-help">اختر عبارة من العمود الأول ثم اختر الإجابة المطابقة من العمود الثاني.</div><div class="matching-wrap"><div class="match-col"><h4>العمود الأول</h4>${left.map(x=>`<button class="match-left ${x.done?'matched':''}" data-i="${x.i}" data-q="${x.text}" data-answer="${x.answer}" ${x.done?'disabled':''}>${x.text}</button>`).join('')}</div><div class="match-col"><h4>العمود الثاني</h4>${right.map(r=>`<button class="match-right" data-a="${r}">${r}</button>`).join('')}</div></div>`;
}
let selectedMatch=null;
function selectMatchLeft(b){if(b.disabled)return;document.querySelectorAll('.match-left').forEach(x=>x.classList.remove('selected'));b.classList.add('selected');selectedMatch=b}
async function answerMatch(b){if(!selectedMatch)return alert('اختر عبارة من العمود الأول أولًا');const key=`matching_${selectedMatch.dataset.i}`;if(team.progress?.stage2?.answered?.[key])return;const ok=b.dataset.a===selectedMatch.dataset.answer;b.classList.add('answer-locked');selectedMatch.classList.add('answer-locked');selectedMatch.disabled=true;const pts=ok?15:0;await markStage2Answered(key,pts,makeLog('فتشوا الكتب',selectedMatch.dataset.q,b.dataset.a,selectedMatch.dataset.answer,ok,pts,'توصيل',team.progress.stage2.roles.matching));selectedMatch=null;}
async function answer2(key,answer,correct,el,points,title){if(team.progress?.stage2?.answered?.[key])return;const ok=norm(answer)===norm(correct);if(el.tagName==='BUTTON')el.classList.add('answer-locked');el.disabled=true;const pts=ok?points:0;const group=DATA.stage2.groups.find(g=>g.title===title);await markStage2Answered(key,pts,makeLog('فتشوا الكتب',document.querySelector(`[data-key="${key}"]`)?.closest('.stage2-item')?.querySelector('b')?.innerText||key,answer,correct,ok,pts,title,team.progress.stage2.roles[group?.type]||''));}
async function markStage2Answered(key,pts,log){const p=team.progress?.stage2||{answered:{},roles:{},matching:{}};const answered=Object.assign({},p.answered,{[key]:true});await changeScore(pts,'stage2',log,{progress:Object.assign({},team.progress,{stage2:Object.assign({},p,{answered})})});}
// Stage 3
function setStage3ActiveState(active){
  const pageEl=$('stage3');
  if(pageEl) pageEl.classList.toggle('stage3-has-active', !!active);
}
function focusStage3Question(){
  const box=$('stage3Box');
  if(!box || box.classList.contains('hidden')) return;
  setTimeout(()=>{try{box.scrollIntoView({behavior:'smooth',block:'start'});}catch(e){box.scrollIntoView();}},80);
}
const stage3Points={"سهل":5,"متوسط":10,"صعب":15};
function teamDisplayName(id){
  if(sameTeam(id,teamName))return team?.name||teamName;
  return safeDecode(id)||'-';
}
async function getStage3TeamOrder(){
  const snap=await db.collection('teams').get();
  const list=[];
  snap.forEach(d=>{
    const data=d.data()||{};
    if(!data.finished)list.push({id:d.id,name:data.name||safeDecode(d.id),score:data.score||0});
  });
  return list.sort((a,b)=>String(a.name).localeCompare(String(b.name),'ar')||String(a.id).localeCompare(String(b.id)));
}
async function ensureStage3Turn(){
  if(activeStage3?.id)return;
  const order=await getStage3TeamOrder();
  if(!order.length)return;
  const current=stage3Turn?.team;
  const valid=current && order.some(t=>sameTeam(t.id,current));
  if(valid)return;
  await db.collection('meta').doc('stage3Turn').set({team:order[0].id,teamName:order[0].name,index:0,updatedAt:FieldValue.serverTimestamp()},{merge:true});
}
async function advanceStage3Turn(ownerId=null){
  const order=await getStage3TeamOrder();
  if(!order.length)return;
  const cur=ownerId||stage3Turn?.team||myTeamDocId();
  let idx=order.findIndex(t=>sameTeam(t.id,cur));
  if(idx<0)idx=0;
  const next=order[(idx+1)%order.length];
  await db.collection('meta').doc('stage3Turn').set({team:next.id,teamName:next.name,index:(idx+1)%order.length,updatedAt:FieldValue.serverTimestamp()},{merge:true});
}
function render3(){
  ensureStage3Turn().catch(console.error);
  renderActive3();
  renderBoard3();
  setStage3ActiveState(!!(activeStage3 && activeStage3.id && !stage3Locks[activeStage3.id]?.answered));
}
function renderActive3(){
  const box=$('stage3Box'), answers=$('a3'), meta=$('stage3Meta'), question=$('q3'), note=$('stage3OwnerNote');
  if(!box||!answers||!meta||!question||!note)return;
  if(!activeStage3||!activeStage3.id||stage3Locks[activeStage3.id]?.answered){box.classList.add('hidden');setStage3ActiveState(false);return}
  const [ci,i]=activeStage3.id.split('_').map(Number);
  const cat=DATA.stage3[ci], q=cat?.qs?.[i];
  if(!cat||!q){box.classList.add('hidden');return}
  const owner=activeStage3.team;
  const ownerDisplay=activeStage3.teamName||teamDisplayName(owner);
  const isOwner=sameTeam(owner,teamName);
  const answered=(team.progress?.stage3?.answered||{})[activeStage3.id];
  const value=stage3Points[q[0]]||0;
  box.classList.remove('hidden');
  setStage3ActiveState(true);
  box.classList.remove('stage3-pop');
  void box.offsetWidth;
  box.classList.add('stage3-pop');
  meta.innerText=cat.cat+' - '+q[0]+' | صاحب السؤال: '+ownerDisplay;
  question.innerText=q[1];
  note.innerText=isOwner?('هذا سؤالكم: لا يمكن التخطي. صح +'+value+' / خطأ -'+value+'.'):('يمكنكم الإجابة أو التخطي. صح +'+value+' / خطأ -'+value+' / تخطي 0.');
  if(answered){answers.innerHTML='<p class="badge green">تم تسجيل اختيار فريقكم لهذا السؤال.</p>';return}
  let opts=shuffle([q[2],"يسوع","موسى","داود","بطرس","بولس","نوح"].filter((v,i,a)=>a.indexOf(v)===i)).slice(0,4);
  if(!opts.includes(q[2]))opts[0]=q[2];
  answers.innerHTML=shuffle(opts).map(o=>`<button class="answer" data-a="${o}">${o}</button>`).join('')+(isOwner?'':"<button class='btn secondary skip-stage3' id='skip3Btn'>تخطي الإجابة 0</button>");
  const skipBtn=document.getElementById('skip3Btn');
  if(skipBtn)skipBtn.onclick=()=>skip3(activeStage3.id);
  document.querySelectorAll('#a3 .answer').forEach(b=>b.onclick=()=>answer3(activeStage3.id,b));
  focusStage3Question();
}
function renderBoard3(){
  const board=$('board');
  if(!board)return;
  const active=!!(activeStage3&&activeStage3.id);
  const turnTeam=stage3Turn?.team;
  const myTurn=!active&&(!turnTeam||sameTeam(turnTeam,teamName));
  const turnName=stage3Turn?.teamName||teamDisplayName(turnTeam);
  const note='<div class="stage3-turn-note '+(myTurn?'my-turn':'')+'">'+(active?'هناك سؤال مفتوح الآن — الإجابة تظهر في الصندوق أعلى لوحة الأسئلة.':(myTurn?'دوركم الآن: اختاروا سؤالًا.':'الدور الآن لفريق: '+turnName))+'</div>';
  board.innerHTML=note+DATA.stage3.map((cat,ci)=>'<div class="board-card"><h3>'+cat.cat+'</h3>'+cat.qs.map((q,i)=>{
    const key=ci+'_'+i;
    const used=!!stage3Locks[key]?.answered;
    const isActive=activeStage3?.id===key;
    const disabled=(active||used||!myTurn);
    return '<button class="btn small-board-btn '+(used?'used-question':'')+' '+(isActive?'active-question':'')+'" data-ci="'+ci+'" data-i="'+i+'" '+(disabled?'disabled':'')+'>'+(used?'':q[0]+' '+(i+1))+'</button>';
  }).join('')+'</div>').join('');
  document.querySelectorAll('#board button').forEach(b=>b.onclick=()=>choose3(+b.dataset.ci,+b.dataset.i));
}
async function choose3(ci,i){
  const key=ci+'_'+i, ref=db.collection('stage3Locks').doc(key);
  try{
    await ensureStage3Turn();
    await db.runTransaction(async tx=>{
      const activeRef=db.collection('meta').doc('activeStage3');
      const turnRef=db.collection('meta').doc('stage3Turn');
      const active=await tx.get(activeRef);
      const turn=await tx.get(turnRef);
      const lock=await tx.get(ref);
      const activeData=active.data()||{};
      const turnData=turn.data()||{};
      if(activeData.id)throw new Error('يوجد سؤال مفتوح الآن');
      if(turnData.turnStartedAtMs && (Date.now()-Number(turnData.turnStartedAtMs))>Number(turnData.turnDuration||15)*1000)throw new Error('انتهى وقت اختيار السؤال. انتظروا الدور التالي.');
      if(turnData.team&&!sameTeam(turnData.team,teamName))throw new Error('ليس دور فريقكم الآن');
      if(lock.exists&&lock.data().answered)throw new Error('تم استخدام السؤال');
      const ownerId=myTeamDocId();
      const ownerName=team?.name||teamName;
      tx.set(ref,{team:ownerId,teamName:ownerName,answered:false,createdAt:FieldValue.serverTimestamp()},{merge:true});
      tx.set(activeRef,{id:key,team:ownerId,teamName:ownerName},{merge:true});
    });
  }catch(e){alert(e.message||'لا يمكن اختيار السؤال الآن')}
}
async function answer3(key,b){
  const [ci,i]=key.split('_').map(Number);
  const q=DATA.stage3[ci].qs[i], cat=DATA.stage3[ci].cat, level=q[0];
  const ownerId=activeStage3?.team;
  const isOwner=sameTeam(ownerId,teamName);
  const ok=b.dataset.a===q[2];
  markOnly(b,ok);
  document.querySelectorAll('#a3 .answer,#skip3Btn').forEach(x=>x.disabled=true);
  const value=stage3Points[level]||0;
  const pts=ok?value:-value;
  try{
    await db.runTransaction(async tx=>{
      const ref=teamRef(), lockRef=db.collection('stage3Locks').doc(key), activeRef=db.collection('meta').doc('activeStage3');
      const snap=await tx.get(ref);
      let t=initTeamData(snap.data());
      if(t.progress?.stage3?.answered?.[key])throw new Error('تمت الإجابة');
      t.score=Math.max(0,(t.score||0)+pts);
      t.stageScores.stage3=Math.max(0,(t.stageScores.stage3||0)+pts);
      t.progress.stage3.answered[key]=true;
      t.answerLog=t.answerLog||[];
      t.answerLog.push(makeLog('على المحك',q[1],b.dataset.a,q[2],ok,pts,cat+' - '+level+(isOwner?' - صاحب الاختيار':' - فريق آخر')));
      tx.set(ref,t,{merge:true});
      if(isOwner){
        tx.set(lockRef,{answered:true,answeredAt:FieldValue.serverTimestamp()},{merge:true});
        tx.set(activeRef,{id:null,team:null,teamName:null},{merge:true});
      }
    });
    if(isOwner)await advanceStage3Turn(ownerId);
  }catch(e){alert(e.message||'تعذر تسجيل الإجابة')}
}
async function skip3(key){
  const skipBtn=document.getElementById('skip3Btn');
  if(skipBtn){skipBtn.disabled=true;skipBtn.textContent='تم التخطي...';}
  if(activeStage3?.team&&sameTeam(activeStage3.team,teamName))return alert('صاحب السؤال لا يستطيع التخطي');
  const [ci,i]=key.split('_').map(Number);
  const q=DATA.stage3[ci].qs[i], cat=DATA.stage3[ci].cat, level=q[0];
  try{
    await db.runTransaction(async tx=>{
      const ref=teamRef();
      let t=initTeamData((await tx.get(ref)).data());
      if(t.progress?.stage3?.answered?.[key])throw new Error('تم تسجيل اختياركم سابقًا');
      t.progress.stage3.answered[key]=true;
      t.answerLog=t.answerLog||[];
      t.answerLog.push(makeLog('على المحك',q[1],'تخطي',q[2],true,0,cat+' - '+level+' - تخطي',team?.name||'الفريق'));
      tx.set(ref,t,{merge:true});
    });
    showScorePop(0);
  }catch(e){alert(e.message||'تعذر التخطي')}
}
// Stage 4
function render4(){
  const p=team.progress?.stage4||{i:0,streak:0};
  if(p.ended||p.i>=DATA.stage4.length)return finishAll();
  const i=p.i||0, streak=p.streak||0, q=DATA.stage4[i];
  $("count4").innerText=`سؤال ${i+1} من ${DATA.stage4.length}`;
  if($("stage4Type")) $("stage4Type").innerText=stage4QuestionType(q);
  $("q4").innerText=q.q;
  $("streak").innerText="متتالية: "+streak;
  $("progress4").style.width=(i/DATA.stage4.length*100)+"%";
  const opts=[...(q.options||[])];
  $("a4").innerHTML=opts.map(o=>`<button class="answer" data-a="${o}">${o}</button>`).join('');
  document.querySelectorAll('#a4 .answer').forEach(b=>b.onclick=async()=>{
    if(b.disabled)return;
    const ok=b.dataset.a===q.answer;
    b.classList.add('answer-locked');
    document.querySelectorAll('#a4 .answer').forEach(x=>x.disabled=true);
    const newStreak=ok?streak+1:0;
    const pts=ok?15+((newStreak-1)*2):0;
    await changeScore(pts,'stage4',makeLog('اثبتوا بالحق',q.q,b.dataset.a,q.answer,ok,pts,`متتالية ${newStreak}`),{progress:Object.assign({},team.progress,{stage4:{i:i+1,streak:newStreak,ended:i+1>=DATA.stage4.length}})});
    if(i+1>=DATA.stage4.length)setTimeout(finishAll,500);
  });
}
document.addEventListener("click",unlockAudio,{once:true});
document.addEventListener("DOMContentLoaded",()=>{bindUiSounds();const lb=$("loginBtn");if(lb)lb.onclick=login;if(teamName)listenTeam();else $("loginScreen").classList.remove("hidden");});
window.login=login;


/* ===== V9.4.9 Final Timing + Stage 2 Timer Overrides ===== */
const STAGE2_TURN_SECONDS_V949 = 150;
let stage2TimerInt = null;

function markOnly(btn, ok){
  if(btn) btn.classList.add('answer-locked');
  btn?.closest('.answers')?.querySelectorAll('button,input').forEach(el=>el.disabled=true);
}

function stage2SecondsLeft(type, p){
  const startedAt = Number((p.stage2TurnStartedAt||{})[type] || 0);
  if(!startedAt) return STAGE2_TURN_SECONDS_V949;
  const elapsed = Math.floor((Date.now() - startedAt) / 1000);
  return Math.max(0, STAGE2_TURN_SECONDS_V949 - elapsed);
}

function stage2TimerText(sec){
  return String(Math.floor(sec/60)).padStart(2,'0') + ':' + String(sec%60).padStart(2,'0');
}

function renderStage2Timer(type, p){
  const el = document.getElementById('stage2TurnTimer');
  if(!el) return;
  const left = stage2SecondsLeft(type, p);
  el.textContent = stage2TimerText(left);
  el.classList.toggle('timer-danger', left <= 30);
}

function startStage2Timer(type){
  clearInterval(stage2TimerInt);
  stage2TimerInt = setInterval(()=>{
    if(team?.current !== 'stage2'){ clearInterval(stage2TimerInt); return; }
    const p = team.progress?.stage2 || {answered:{},roles:{},matching:{}};
    renderStage2Timer(type, p);
    if(stage2SecondsLeft(type, p) <= 0){
      clearInterval(stage2TimerInt);
      finishStage2TurnByTime(type).catch(console.error);
    }
  }, 1000);
}

async function finishStage2TurnByTime(type){
  const p = team.progress?.stage2 || {answered:{},roles:{},matching:{},startedTurns:{}};
  const g = DATA.stage2.groups.find(x=>x.type===type);
  if(!g || stage2GroupDone(g,p)) return;
  const answered = Object.assign({}, p.answered||{});
  const logs = [];
  g.questions.forEach((q,i)=>{
    const key = `${g.type}_${i}`;
    if(!answered[key]){
      answered[key] = true;
      logs.push(makeLog('فتشوا الكتب', q.q || q[0] || key, 'انتهى الوقت', q.answer || '', false, 0, g.title, p.roles?.[type] || ''));
    }
  });
  const nextProgress = Object.assign({}, team.progress, {stage2:Object.assign({}, p, {answered})});
  await db.runTransaction(async tx=>{
    const ref = teamRef();
    const snap = await tx.get(ref);
    let t = initTeamData(snap.data());
    t.progress = nextProgress;
    t.answerLog = t.answerLog || [];
    logs.forEach(l=>t.answerLog.push(l));
    tx.set(ref,t,{merge:true});
  });
}

const renderStage2SequentialBase_v949 = renderStage2Sequential;
function renderStage2Sequential(p){
  const currentType=firstIncompleteStage2Type(p);
  clearInterval(stage2TimerInt);
  if(!currentType){
    $('stage2List').innerHTML='<div class="handoff-card done"><h3>✅ انتهت كل أسئلة المرحلة الثانية</h3><p>يمكنكم الآن الضغط على إنهاء المرحلة الثانية.</p></div>';
    return;
  }
  const currentIndex=stage2Types.indexOf(currentType);
  const g=DATA.stage2.groups.find(x=>x.type===currentType);
  const player=p.roles[currentType];
  const started=(p.startedTurns||{})[currentType];
  if(!started){
    const title=currentIndex===0?`دور ${player}`:`أعطِ الجهاز إلى ${player}`;
    const msg=currentIndex===0?`سيبدأ ${player} الآن نوع <b>${g.title}</b>. المدة: دقيقتان ونصف.`:`انتهى دور اللاعب السابق. يرجى تمرير الجهاز الآن إلى <b>${player}</b> ليلعب نوع <b>${g.title}</b>. المدة: دقيقتان ونصف.`;
    $('stage2List').innerHTML=`<div class="handoff-card handoff-focus"><div class="handoff-icon">🤝</div><h3>${title}</h3><p>${msg}</p><button class="btn handoff-start" onclick="startStage2Turn('${currentType}')">بدأ ${player}</button></div>`;
    return;
  }
  const left = stage2SecondsLeft(currentType, p);
  $('stage2List').innerHTML=`<div class="handoff-card mini-handoff stage2-timer-card"><h3>دور ${player}</h3><p>النوع الحالي: <b>${g.title}</b></p><span class="timer" id="stage2TurnTimer">${stage2TimerText(left)}</span></div><div class="stage2-group active-type"><h3>${g.title} <span class="badge green">${player}</span></h3>${g.type==='matching'?renderMatchingGroup(g,p):g.questions.map((q,qi)=>renderStage2Item(g,q,`${g.type}_${qi}`,p)).join('')}</div>`;
  document.querySelectorAll('.s2-choice').forEach(b=>b.onclick=()=>answer2(b.dataset.key,b.dataset.answer,b.dataset.correct,b,Number(b.dataset.points),b.dataset.title));
  document.querySelectorAll('.s2-check').forEach(b=>b.onclick=()=>{const inp=document.querySelector(`input[data-key="${b.dataset.key}"]`);answer2(b.dataset.key,inp.value,b.dataset.correct,b,Number(b.dataset.points),b.dataset.title)});
  document.querySelectorAll('.match-left').forEach(b=>b.onclick=()=>selectMatchLeft(b));
  document.querySelectorAll('.match-right').forEach(b=>b.onclick=()=>answerMatch(b));
  renderStage2Timer(currentType, p);
  startStage2Timer(currentType);
}

async function startStage2Turn(type){
  const p=team.progress?.stage2||{answered:{},roles:{},matching:{},startedTurns:{},stage2TurnStartedAt:{}};
  const startedTurns=Object.assign({},p.startedTurns||{},{[type]:true});
  const stage2TurnStartedAt=Object.assign({},p.stage2TurnStartedAt||{},{[type]:Date.now()});
  await patchTeam({progress:Object.assign({},team.progress,{stage2:Object.assign({},p,{startedTurns,stage2TurnStartedAt})})});
}

/* ===== V9.4.10 Stage 1 compact + fixed Stage 2 roles + Stage 3 five categories ===== */
const STAGE3_VISIBLE_CATEGORY_COUNT_V9410 = 5;
const STAGE3_VISIBLE_CATEGORY_SEED_V9410 = 'sufaraa-stage3-visible-five-v9410';

function uniquePlayerNamesV9410(){
  const seen={};
  return (team?.players||[]).map(p=>String(p?.name||'').trim()).filter(Boolean).filter(n=>{
    if(seen[n]) return false;
    seen[n]=true;
    return true;
  });
}
function cleanStage2RolesV9410(p){
  const names=uniquePlayerNamesV9410();
  const used={};
  const roles={};
  stage2Types.forEach(t=>{
    const n=String((p.roles||{})[t]||'').trim();
    if(n && names.includes(n) && !used[n]){roles[t]=n; used[n]=true;}
  });
  return roles;
}
function validStage2RoleCountV9410(p){
  const roles=cleanStage2RolesV9410(p);
  return stage2Types.filter(t=>!!roles[t]).length;
}
function render2(){
  const p=team.progress?.stage2||{answered:{},roles:{},matching:{}};
  const cleanRoles=cleanStage2RolesV9410(p);
  if(JSON.stringify(cleanRoles)!==JSON.stringify(p.roles||{})){
    patchTeam({progress:Object.assign({},team.progress,{stage2:Object.assign({},p,{roles:cleanRoles})})}).catch(console.error);
  }
  $('passage').innerText=DATA.stage2.passage;
  const answeredCount=Object.keys(p.answered||{}).length;
  $('stage2Count').innerText=`${answeredCount} / 20`;
  const p2=Object.assign({},p,{roles:cleanRoles});
  renderStage2Roles(p2);
  if(validStage2RoleCountV9410(p2)<stage2Types.length){
    $('stage2List').innerHTML='<p class="muted stage2-role-help">اختاروا لاعبًا لكل نوع أولًا. بعد تثبيت كل لاعب ستظهر المرحلة تلقائيًا.</p>';
    clearInterval(stage2TimerInt);
    return;
  }
  renderStage2Sequential(p2);
}
function renderStage2Roles(p){
  const names=uniquePlayerNamesV9410();
  const roles=cleanStage2RolesV9410(p);
  const assignedCount=stage2Types.filter(t=>roles[t]).length;
  if(!names.length){
    $('stage2RoleBox').innerHTML='<p class="muted">لا توجد أسماء لاعبين مسجلة.</p>';
    return;
  }
  if(assignedCount>=stage2Types.length){
    const cur=firstIncompleteStage2Type(Object.assign({},p,{roles}));
    $('stage2RoleBox').innerHTML=`<h3>توزيع اللاعبين</h3><div class="player-turns">${stage2Types.map(t=>`<span class="turn-chip ${t===cur?'current':''} ${stage2GroupDone(DATA.stage2.groups.find(g=>g.type===t),p)?'done':''}"><span class="icon-3d">${t===cur?'🎯':'👤'}</span> ${roleTitle(t)}: ${roles[t]}</span>`).join(' ')}</div><button class="btn secondary stage2-reset-roles" onclick="resetStage2RolesV9410()">إعادة اختيار اللاعبين</button>`;
    return;
  }
  const next=stage2Types.find(t=>!roles[t]);
  const used=Object.values(roles);
  const available=names.filter(n=>!used.includes(n));
  $('stage2RoleBox').innerHTML=`<h3>اختيار لاعبي المرحلة الثانية</h3><p class="muted">اختر لاعبًا واحدًا لكل نوع. اللاعب المختار يختفي من خيارات الأنواع التالية فقط حتى لا يتكرر.</p><div class="stage2-role-grid">${stage2Types.map(t=>{
    const done=!!roles[t];
    return `<div class="stage2-role-card ${done?'done':''} ${t===next?'current':''}"><b>${roleTitle(t)}</b><span>${done?roles[t]:'بانتظار الاختيار'}</span></div>`;
  }).join('')}</div><div class="stage2-next-role"><label>النوع التالي: ${roleTitle(next)}</label><select id="rolePlayerSelect"><option value="">اختر اللاعب</option>${available.map(n=>`<option value="${n}">${n}</option>`).join('')}</select><button class="btn role-btn" onclick="assignStage2Role('${next}')">تثبيت اللاعب</button></div>`;
}
async function resetStage2RolesV9410(){
  if(!confirm('هل تريد إعادة اختيار لاعبي المرحلة الثانية؟ سيتم مسح توزيع اللاعبين فقط، وليس الإجابات المسجلة.'))return;
  const p=team.progress?.stage2||{answered:{},roles:{},matching:{}};
  await patchTeam({progress:Object.assign({},team.progress,{stage2:Object.assign({},p,{roles:{},startedTurns:{},stage2TurnStartedAt:{}})})});
}
async function assignStage2Role(type){
  const name=String($('rolePlayerSelect')?.value||'').trim();
  if(!name)return alert('اختر لاعبًا');
  const names=uniquePlayerNamesV9410();
  if(!names.includes(name))return alert('هذا اللاعب غير موجود ضمن أسماء الفريق.');
  const p=team.progress?.stage2||{answered:{},roles:{},matching:{},startedTurns:{},stage2TurnStartedAt:{}};
  const roles=cleanStage2RolesV9410(p);
  if(Object.values(roles).includes(name) && roles[type]!==name)return alert('هذا اللاعب تم اختياره لنوع آخر.');
  roles[type]=name;
  const startedTurns=Object.assign({},p.startedTurns||{});
  const stage2TurnStartedAt=Object.assign({},p.stage2TurnStartedAt||{});
  stage2Types.forEach(t=>{if(!roles[t]){delete startedTurns[t];delete stage2TurnStartedAt[t];}});
  await patchTeam({progress:Object.assign({},team.progress,{stage2:Object.assign({},p,{roles,startedTurns,stage2TurnStartedAt})})});
}
function visibleStage3CategoryEntriesV9410(){
  const indexes=[...Array(DATA.stage3.length).keys()];
  const picked=seededShuffle(indexes,STAGE3_VISIBLE_CATEGORY_SEED_V9410).slice(0,Math.min(STAGE3_VISIBLE_CATEGORY_COUNT_V9410,DATA.stage3.length));
  return picked.map(originalIndex=>({originalIndex,cat:DATA.stage3[originalIndex]}));
}
function renderBoard3(){
  const board=$('board');
  if(!board)return;
  const active=!!(activeStage3&&activeStage3.id);
  const turnTeam=stage3Turn?.team;
  const myTurn=!active&&(!turnTeam||sameTeam(turnTeam,teamName));
  const turnName=stage3Turn?.teamName||teamDisplayName(turnTeam);
  const visible=visibleStage3CategoryEntriesV9410();
  const note='<div class="stage3-turn-note '+(myTurn?'my-turn':'')+'">'+(active?'هناك سؤال مفتوح الآن — الإجابة تظهر في الصندوق أعلى لوحة الأسئلة.':(myTurn?'دوركم الآن: اختاروا سؤالًا من المجالات الظاهرة.':'الدور الآن لفريق: '+turnName))+'</div>';
  board.innerHTML=note+'<div class="stage3-visible-hint">تظهر في هذه الجولة 5 مجالات مختارة من أصل 10.</div>'+visible.map(entry=>{
    const ci=entry.originalIndex, cat=entry.cat;
    return '<div class="board-card"><h3>'+cat.cat+'</h3>'+cat.qs.map((q,i)=>{
      const key=ci+'_'+i;
      const used=!!stage3Locks[key]?.answered;
      const isActive=activeStage3?.id===key;
      const disabled=(active||used||!myTurn);
      return '<button class="btn small-board-btn '+(used?'used-question':'')+' '+(isActive?'active-question':'')+'" data-ci="'+ci+'" data-i="'+i+'" '+(disabled?'disabled':'')+'>'+(used?'':q[0]+' '+(i+1))+'</button>';
    }).join('')+'</div>';
  }).join('');
  document.querySelectorAll('#board button').forEach(b=>b.onclick=()=>choose3(+b.dataset.ci,+b.dataset.i));
}

/* ===== V9.4.11 Final Flow Stability Overrides =====
   - Prevent exact duplicate player names and exact duplicate team names on registration.
   - Force Stage 3 to use 5 selected categories only.
   - Keep Stage 1 rendering stable with fixed layout handled by CSS.
*/
const STAGE3_SELECTED_NAMES_V9411 = ['الشخصيات','المعجزات','الأمثال','الأماكن','من القائل'];
let STAGE3_FULL_DATA_V9411 = null;
function applyStage3FiveCategoriesV9411(){
  try{
    if(!window.DATA || !Array.isArray(DATA.stage3))return;
    if(!STAGE3_FULL_DATA_V9411)STAGE3_FULL_DATA_V9411=[...DATA.stage3];
    const selected=[];
    STAGE3_SELECTED_NAMES_V9411.forEach(name=>{
      const found=STAGE3_FULL_DATA_V9411.find(c=>String(c.cat||'').trim()===name);
      if(found)selected.push(found);
    });
    if(selected.length<5){
      STAGE3_FULL_DATA_V9411.forEach(c=>{if(selected.length<5 && !selected.includes(c))selected.push(c);});
    }
    DATA.stage3=selected.slice(0,5);
  }catch(e){console.error(e)}
}
applyStage3FiveCategoriesV9411();

function visibleStage3CategoryEntriesV9410(){
  applyStage3FiveCategoriesV9411();
  return DATA.stage3.map((cat,originalIndex)=>({originalIndex,cat}));
}
function renderBoard3(){
  applyStage3FiveCategoriesV9411();
  const board=$('board');
  if(!board)return;
  const active=!!(activeStage3&&activeStage3.id);
  const turnTeam=stage3Turn?.team;
  const myTurn=!active&&(!turnTeam||sameTeam(turnTeam,teamName));
  const turnName=stage3Turn?.teamName||teamDisplayName(turnTeam);
  const visible=visibleStage3CategoryEntriesV9410();
  const note='<div class="stage3-turn-note '+(myTurn?'my-turn':'')+'">'+(active?'هناك سؤال مفتوح الآن — الإجابة تظهر في الصندوق أعلى لوحة الأسئلة.':(myTurn?'دوركم الآن: اختاروا سؤالًا خلال '+stage3TurnLeftContestantV957()+' ثانية.':'الدور الآن لفريق: '+turnName+' — اختيار السؤال خلال '+stage3TurnLeftContestantV957()+' ثانية'))+'</div>';
  board.innerHTML=note+'<div class="stage3-visible-hint">مجالات هذه المرحلة: '+visible.map(x=>x.cat.cat).join('، ')+'</div>'+visible.map(entry=>{
    const ci=entry.originalIndex, cat=entry.cat;
    return '<div class="board-card"><h3>'+cat.cat+'</h3>'+cat.qs.map((q,i)=>{
      const key=ci+'_'+i;
      const used=!!stage3Locks[key]?.answered;
      const isActive=activeStage3?.id===key;
      const disabled=(active||used||!myTurn);
      return '<button class="btn small-board-btn '+(used?'used-question':'')+' '+(isActive?'active-question':'')+'" data-ci="'+ci+'" data-i="'+i+'" '+(disabled?'disabled':'')+'>'+(used?'':q[0]+' '+(i+1))+'</button>';
    }).join('')+'</div>';
  }).join('');
  document.querySelectorAll('#board button').forEach(b=>b.onclick=()=>choose3(+b.dataset.ci,+b.dataset.i));
}

function exactDuplicateItemsV9411(list){
  const seen=new Set();
  const dup=[];
  list.forEach(x=>{const v=String(x||'').trim(); if(!v)return; if(seen.has(v))dup.push(v); seen.add(v);});
  return dup;
}

async function login(){
  const btn=$('loginBtn');
  const name=($('teamNameInput')?.value||'').trim();
  const governorate=($('governorateInput')?.value||'').trim();
  const players=[$('p1')?.value,$('p2')?.value,$('p3')?.value,$('p4')?.value].map(x=>String(x||'').trim());
  if(!name)return alert('اكتب اسم الفريق');
  if(!governorate)return alert('اختر المحافظة');
  if(!SYRIAN_GOVERNORATES.includes(governorate))return alert('اختر محافظة من القائمة فقط');
  if(players.some(x=>!x))return alert('اكتب أسماء اللاعبين الأربعة');
  const duplicatedPlayers=exactDuplicateItemsV9411(players);
  if(duplicatedPlayers.length)return alert('لا يمكن تكرار اسم اللاعب نفسه داخل الفريق: '+duplicatedPlayers[0]);
  try{
    if(btn){btn.disabled=true;btn.textContent='جاري الدخول...';}
    teamName=name;
    let currentResetAt=0;
    try{
      const controlDoc=await db.collection('meta').doc('control').get();
      currentResetAt=Number(controlDoc.data()?.resetAt||0);
    }catch(_){currentResetAt=0;}
    const controlData=await db.collection('meta').doc('control').get().then(d=>d.data()||{}).catch(()=>({}));
    const deletedList=Array.isArray(controlData.deletedTeams)?controlData.deletedTeams.map(String):[];
    if(deletedList.includes(name)||deletedList.includes(teamId(name))){
      alert('هذا الفريق تم حذفه من لوحة الميسر. اطلب من الميسر إضافته من جديد قبل الدخول.');
      return;
    }
    const ref=db.collection('teams').doc(teamId(name));
    const doc=await ref.get();
    const sameSavedSession=session?.teamName===name;
    if(doc.exists && !sameSavedSession){
      alert('اسم الفريق مستخدم بالفعل. اختر اسم فريق مختلف حتى لا تختلط النتائج.');
      return;
    }
    session={teamName:name,resetAt:currentResetAt};
    saveSession();
    let base=doc.exists?initTeamData(doc.data()):initTeamData({name,governorate,players:players.map((p,i)=>({name:p,order:i+1}))});
    base.name=name;
    base.governorate=governorate;
    base.players=players.map((p,i)=>({name:p,order:i+1}));
    if(!base.current)base.current='intro1';
    await ref.set(base,{merge:true});
    team=base;
    showApp();
    updateUI();
    listenTeam();
  }catch(e){
    console.error(e);
    alert('لم يتم الدخول. تأكد من تفعيل Firestore Rules ومن اتصال الإنترنت.');
  }finally{
    if(btn){btn.disabled=false;btn.textContent='البدء';}
  }
}

/* V9.4.11b exact team-name validation including renamed teams */
async function login(){
  const btn=$('loginBtn');
  const name=($('teamNameInput')?.value||'').trim();
  const governorate=($('governorateInput')?.value||'').trim();
  const players=[$('p1')?.value,$('p2')?.value,$('p3')?.value,$('p4')?.value].map(x=>String(x||'').trim());
  if(!name)return alert('اكتب اسم الفريق');
  if(!governorate)return alert('اختر المحافظة');
  if(!SYRIAN_GOVERNORATES.includes(governorate))return alert('اختر محافظة من القائمة فقط');
  if(players.some(x=>!x))return alert('اكتب أسماء اللاعبين الأربعة');
  const duplicatedPlayers=exactDuplicateItemsV9411(players);
  if(duplicatedPlayers.length)return alert('لا يمكن تكرار اسم اللاعب نفسه داخل الفريق: '+duplicatedPlayers[0]);
  try{
    if(btn){btn.disabled=true;btn.textContent='جاري الدخول...';}
    teamName=name;
    let currentResetAt=0;
    const controlSnap=await db.collection('meta').doc('control').get().catch(()=>null);
    const controlData=controlSnap?.data?.()||{};
    currentResetAt=Number(controlData.resetAt||0);
    const deletedList=Array.isArray(controlData.deletedTeams)?controlData.deletedTeams.map(String):[];
    if(deletedList.includes(name)||deletedList.includes(teamId(name))){
      alert('هذا الفريق تم حذفه من لوحة الميسر. اطلب من الميسر إضافته من جديد قبل الدخول.');
      return;
    }
    const myId=teamId(name);
    const ref=db.collection('teams').doc(myId);
    const doc=await ref.get();
    const exactNameSnap=await db.collection('teams').where('name','==',name).limit(1).get().catch(()=>null);
    const existingOther=exactNameSnap && !exactNameSnap.empty && exactNameSnap.docs.some(d=>d.id!==myId);
    const sameSavedSession=session?.teamName===name;
    if((doc.exists || existingOther) && !sameSavedSession){
      alert('اسم الفريق مستخدم بالفعل. اختر اسم فريق مختلف حتى لا تختلط النتائج.');
      return;
    }
    session={teamName:name,resetAt:currentResetAt};
    saveSession();
    let base=doc.exists?initTeamData(doc.data()):initTeamData({name,governorate,players:players.map((p,i)=>({name:p,order:i+1}))});
    base.name=name;
    base.governorate=governorate;
    base.players=players.map((p,i)=>({name:p,order:i+1}));
    if(!base.current)base.current='intro1';
    await ref.set(base,{merge:true});
    team=base;
    showApp();
    updateUI();
    listenTeam();
  }catch(e){
    console.error(e);
    alert('لم يتم الدخول. تأكد من تفعيل Firestore Rules ومن اتصال الإنترنت.');
  }finally{
    if(btn){btn.disabled=false;btn.textContent='البدء';}
  }
}

/* ===== V9.4.12 Final Stage & Contestant Layout Polish =====
   - Stage 3 categories are fixed to exactly the requested five.
   - Keeps the original question selection flow unchanged.
*/
const STAGE3_SELECTED_NAMES_V9412 = ['الشخصيات','المعجزات','الأمثال','أحداث','الأماكن'];
function applyStage3FiveCategoriesV9412(){
  try{
    if(!window.DATA || !Array.isArray(DATA.stage3))return;
    const source = STAGE3_FULL_DATA_V9411 || DATA.stage3;
    if(!STAGE3_FULL_DATA_V9411)STAGE3_FULL_DATA_V9411 = [...DATA.stage3];
    const selected=[];
    STAGE3_SELECTED_NAMES_V9412.forEach(name=>{
      const found=source.find(c=>String(c.cat||'').trim()===name);
      if(found)selected.push(found);
    });
    DATA.stage3=selected.slice(0,5);
  }catch(e){console.error(e)}
}
applyStage3FiveCategoriesV9412();

function visibleStage3CategoryEntriesV9410(){
  applyStage3FiveCategoriesV9412();
  return DATA.stage3.map((cat,originalIndex)=>({originalIndex,cat}));
}
function renderBoard3(){
  applyStage3FiveCategoriesV9412();
  const board=$('board');
  if(!board)return;
  const active=!!(activeStage3&&activeStage3.id);
  const turnTeam=stage3Turn?.team;
  const myTurn=!active&&(!turnTeam||sameTeam(turnTeam,teamName));
  const turnName=stage3Turn?.teamName||teamDisplayName(turnTeam);
  const visible=visibleStage3CategoryEntriesV9410();
  const note='<div class="stage3-turn-note '+(myTurn?'my-turn':'')+'">'+(active?'هناك سؤال مفتوح الآن — الإجابة تظهر في الصندوق أعلى لوحة الأسئلة.':(myTurn?'دوركم الآن: اختاروا سؤالًا خلال '+stage3TurnLeftContestantV957()+' ثانية.':'الدور الآن لفريق: '+turnName+' — اختيار السؤال خلال '+stage3TurnLeftContestantV957()+' ثانية'))+'</div>';
  board.innerHTML=note+'<div class="stage3-visible-hint">مجالات هذه المرحلة: '+visible.map(x=>x.cat.cat).join('، ')+'</div>'+visible.map(entry=>{
    const ci=entry.originalIndex, cat=entry.cat;
    return '<div class="board-card"><h3>'+cat.cat+'</h3>'+cat.qs.map((q,i)=>{
      const key=ci+'_'+i;
      const used=!!stage3Locks[key]?.answered;
      const isActive=activeStage3?.id===key;
      const disabled=(active||used||!myTurn);
      return '<button class="btn small-board-btn '+(used?'used-question':'')+' '+(isActive?'active-question':'')+'" data-ci="'+ci+'" data-i="'+i+'" '+(disabled?'disabled':'')+'>'+(used?'':q[0]+' '+(i+1))+'</button>';
    }).join('')+'</div>';
  }).join('');
  document.querySelectorAll('#board button').forEach(b=>b.onclick=()=>choose3(+b.dataset.ci,+b.dataset.i));
}

/* ===== V9.4.13 Final requested fixes =====
   - Stage 1: correct "رتّب" wording and centered answer entry.
   - Stage 2: smoother answer registration without visual flashing.
   - Stage 3: only the five requested categories with refreshed questions.
*/

function applyStage3FinalCategoriesV9413(){
  if(!window.DATA) return;
  DATA.stage3 = [
    {cat:'الشخصيات',qs:[
      ['سهل','من بنى الفلك؟','نوح'],
      ['سهل','من هزم جليات؟','داود'],
      ['متوسط','من فسر أحلام فرعون؟','يوسف'],
      ['متوسط','من كانت زوجة إبراهيم؟','سارة'],
      ['صعب','من صعد إلى السماء في مركبة نارية؟','إيليا'],
      ['صعب','من صار رسولًا بعد أن اضطهد الكنيسة؟','بولس']
    ]},
    {cat:'المعجزات',qs:[
      ['سهل','ما أول معجزة صنعها يسوع؟','تحويل الماء إلى خمر'],
      ['سهل','من أقامه يسوع بعد أربعة أيام؟','لعازر'],
      ['متوسط','أي بحر انشق أمام موسى؟','البحر الأحمر'],
      ['متوسط','من مشى على الماء؟','يسوع'],
      ['صعب','كم سلة امتلأت بعد إشباع الخمسة آلاف؟','12'],
      ['صعب','بماذا شفى يسوع الأعمى منذ ولادته؟','بالطين']
    ]},
    {cat:'الأمثال',qs:[
      ['سهل','في مثل السامري الصالح، من ساعد الرجل المجروح؟','السامري الصالح'],
      ['سهل','في مثل الخروف الضال، ماذا بحث الراعي عنه؟','الخروف الضال'],
      ['متوسط','في مثل الزارع، أين أعطت البذار ثمرًا؟','الأرض الجيدة'],
      ['متوسط','في مثل الابن الضال، إلى من عاد الابن؟','أبيه'],
      ['صعب','بماذا شُبّه ملكوت السماوات وهو صغير ثم يكبر؟','حبة الخردل'],
      ['صعب','في مثل العشر عذارى، ماذا كان ينقص الجاهلات؟','الزيت']
    ]},
    {cat:'أحداث',qs:[
      ['سهل','ما الحدث الذي يرمز إليه القبر الفارغ؟','قيامة يسوع'],
      ['سهل','ما الحدث الذي خرج فيه شعب إسرائيل من مصر؟','الخروج'],
      ['متوسط','ماذا حدث بعد دوران الشعب حول أريحا؟','سقطت الأسوار'],
      ['متوسط','ماذا حدث في يوم الخمسين؟','حل الروح القدس'],
      ['صعب','ماذا حدث عندما صلى إيليا على جبل الكرمل؟','نزلت نار من السماء'],
      ['صعب','ماذا حدث ليونان بعد أن هرب من دعوة الرب؟','ابتلعه الحوت']
    ]},
    {cat:'الأماكن',qs:[
      ['سهل','أين وُلد يسوع؟','بيت لحم'],
      ['سهل','أين نشأ يسوع؟','الناصرة'],
      ['متوسط','أين أخذ موسى الوصايا؟','سيناء'],
      ['متوسط','إلى أين أُرسل يونان؟','نينوى'],
      ['صعب','أين دُعي التلاميذ مسيحيين أولًا؟','أنطاكية'],
      ['صعب','أين صلى يسوع قبل القبض عليه؟','جثسيماني']
    ]}
  ];
}
applyStage3FinalCategoriesV9413();

function visibleStage3CategoryEntriesV9410(){
  applyStage3FinalCategoriesV9413();
  return DATA.stage3.map((cat, originalIndex)=>({originalIndex, cat}));
}

function renderBoard3(){
  applyStage3FinalCategoriesV9413();
  const board=$('board');
  if(!board)return;
  const active=!!(activeStage3&&activeStage3.id);
  const turnTeam=stage3Turn?.team;
  const myTurn=!active&&(!turnTeam||sameTeam(turnTeam,teamName));
  const turnName=stage3Turn?.teamName||teamDisplayName(turnTeam);
  const visible=visibleStage3CategoryEntriesV9410();
  const note='<div class="stage3-turn-note '+(myTurn?'my-turn':'')+'">'+(active?'هناك سؤال مفتوح الآن — الإجابة تظهر في الصندوق أعلى لوحة الأسئلة.':(myTurn?'دوركم الآن: اختاروا سؤالًا خلال '+stage3TurnLeftContestantV957()+' ثانية.':'الدور الآن لفريق: '+turnName+' — اختيار السؤال خلال '+stage3TurnLeftContestantV957()+' ثانية'))+'</div>';
  board.innerHTML=note+'<div class="stage3-visible-hint">المجالات: '+visible.map(x=>x.cat.cat).join('، ')+'</div>'+visible.map(entry=>{
    const ci=entry.originalIndex, cat=entry.cat;
    return '<div class="board-card"><h3>'+cat.cat+'</h3>'+cat.qs.map((q,i)=>{
      const key=ci+'_'+i;
      const used=!!stage3Locks[key]?.answered;
      const isActive=activeStage3?.id===key;
      const disabled=(active||used||!myTurn);
      return '<button class="btn small-board-btn '+(used?'used-question':'')+' '+(isActive?'active-question':'')+'" data-ci="'+ci+'" data-i="'+i+'" '+(disabled?'disabled':'')+'>'+(used?'':q[0]+' '+(i+1))+'</button>';
    }).join('')+'</div>';
  }).join('');
  document.querySelectorAll('#board button').forEach(b=>b.onclick=()=>choose3(+b.dataset.ci,+b.dataset.i));
}

function renderStage1Input(q,i,type){
  const isArrange = type==='رتّب';
  const placeholder = isArrange ? 'اكتب الترتيب الصحيح هنا' : 'اكتب الإجابة هنا';
  const extra = isArrange
    ? `<div class="stage1-arrange"><p class="muted">رتّب العناصر التالية حسب المطلوب في السؤال، ثم اكتب الإجابة بالترتيب الصحيح.</p><div class="stage1-chips">${stage1ArrangePrompt(q.answer,`${teamName}|${i}`)}</div></div>`
    : '';
  return `<div class="stage1-input-card">${extra}<input id="stage1Input" class="stage1-input" autocomplete="off" placeholder="${placeholder}"><button class="btn stage1-submit" id="stage1Submit" type="button">تسجيل الإجابة</button></div>`;
}

let stage2SuppressRenderUntilV9413 = 0;
let stage2SuppressTypeV9413 = null;
function stage2CurrentTypeV9413(p){return firstIncompleteStage2Type(p||team?.progress?.stage2||{});}
function markStage2ItemLocallyV9413(key, el){
  const item = el?.closest?.('.stage2-item') || el?.closest?.('.matching-wrap') || null;
  if(item) item.classList.add('done','stage2-local-done');
  if(item){
    item.querySelectorAll('button,input').forEach(x=>{x.disabled=true; x.classList.add('answer-locked');});
  }else if(el){
    el.disabled=true; el.classList.add('answer-locked');
  }
}

async function answer2(key,answer,correct,el,points,title){
  if(team.progress?.stage2?.answered?.[key])return;
  const cleanAnswer=String(answer||'').trim();
  if(!cleanAnswer)return alert('اكتب الإجابة أولًا');
  const ok=norm(cleanAnswer)===norm(correct);
  markStage2ItemLocallyV9413(key,el);
  const p=team.progress?.stage2||{answered:{},roles:{},matching:{}};
  const currentType=stage2CurrentTypeV9413(p);
  const answered=Object.assign({},p.answered||{},{[key]:true});
  if(team?.progress?.stage2) team.progress.stage2=Object.assign({},p,{answered});
  const group=DATA.stage2.groups.find(g=>g.title===title);
  const pts=ok?points:0;
  stage2SuppressRenderUntilV9413=Date.now()+650;
  stage2SuppressTypeV9413=currentType;
  await markStage2Answered(key,pts,makeLog('فتشوا الكتب',document.querySelector(`[data-key="${key}"]`)?.closest('.stage2-item')?.querySelector('b')?.innerText||key,cleanAnswer,correct,ok,pts,title,team.progress.stage2.roles[group?.type]||''));
}

async function answerMatch(b){
  if(!selectedMatch)return alert('اختر عبارة من العمود الأول أولًا');
  const key=`matching_${selectedMatch.dataset.i}`;
  if(team.progress?.stage2?.answered?.[key])return;
  const ok=b.dataset.a===selectedMatch.dataset.answer;
  const p=team.progress?.stage2||{answered:{},roles:{},matching:{}};
  const currentType=stage2CurrentTypeV9413(p);
  selectedMatch.classList.add('answer-locked');
  b.classList.add('answer-locked');
  selectedMatch.disabled=true; b.disabled=true;
  const answered=Object.assign({},p.answered||{},{[key]:true});
  if(team?.progress?.stage2) team.progress.stage2=Object.assign({},p,{answered});
  const pts=ok?15:0;
  stage2SuppressRenderUntilV9413=Date.now()+650;
  stage2SuppressTypeV9413=currentType;
  await markStage2Answered(key,pts,makeLog('فتشوا الكتب',selectedMatch.dataset.q,b.dataset.a,selectedMatch.dataset.answer,ok,pts,'توصيل',team.progress.stage2.roles.matching));
  selectedMatch=null;
}

const render2_v9413_original = render2;
function render2(){
  const p=team.progress?.stage2||{answered:{},roles:{},matching:{}};
  const cur=stage2CurrentTypeV9413(p);
  if(Date.now()<stage2SuppressRenderUntilV9413 && cur===stage2SuppressTypeV9413){
    if($('stage2Count')) $('stage2Count').innerText=`${Object.keys(p.answered||{}).length} / 20`;
    if(cur && !stage2GroupDone(DATA.stage2.groups.find(g=>g.type===cur),p)){
      renderStage2Timer(cur,p);
      return;
    }
  }
  return render2_v9413_original();
}

/* ===== V9.4.14 Contest Flow Polish =====
   Focused on contestant side only:
   - Stage 1: nicer fixed answer/input area.
   - Stage 2: restored stable role selection and smooth answering.
   - Stage 3: force exactly 5 columns/categories.
*/
const STAGE3_FINAL_CATEGORIES_V9414 = [
  {cat:'الشخصيات',qs:[
    ['سهل','من بنى الفلك؟','نوح'],
    ['سهل','من هزم جليات؟','داود'],
    ['متوسط','من فسر أحلام فرعون؟','يوسف'],
    ['متوسط','من كانت زوجة إبراهيم؟','سارة'],
    ['صعب','من صعد إلى السماء في مركبة نارية؟','إيليا'],
    ['صعب','من صار رسولًا بعد أن اضطهد الكنيسة؟','بولس']
  ]},
  {cat:'المعجزات',qs:[
    ['سهل','ما أول معجزة صنعها يسوع؟','تحويل الماء إلى خمر'],
    ['سهل','من أقامه يسوع بعد أربعة أيام؟','لعازر'],
    ['متوسط','أي بحر انشق أمام موسى؟','البحر الأحمر'],
    ['متوسط','من مشى على الماء؟','يسوع'],
    ['صعب','كم سلة امتلأت بعد إشباع الخمسة آلاف؟','12'],
    ['صعب','بماذا شفى يسوع الأعمى منذ ولادته؟','بالطين']
  ]},
  {cat:'الأمثال',qs:[
    ['سهل','في مثل السامري الصالح، من ساعد الرجل المجروح؟','السامري الصالح'],
    ['سهل','في مثل الخروف الضال، ماذا بحث الراعي عنه؟','الخروف الضال'],
    ['متوسط','في مثل الزارع، أين أعطت البذار ثمرًا؟','الأرض الجيدة'],
    ['متوسط','في مثل الابن الضال، إلى من عاد الابن؟','أبيه'],
    ['صعب','بماذا شُبّه ملكوت السماوات وهو صغير ثم يكبر؟','حبة الخردل'],
    ['صعب','في مثل العشر عذارى، ماذا كان ينقص الجاهلات؟','الزيت']
  ]},
  {cat:'أحداث',qs:[
    ['سهل','ما الحدث الذي يرمز إليه القبر الفارغ؟','قيامة يسوع'],
    ['سهل','ما الحدث الذي خرج فيه شعب إسرائيل من مصر؟','الخروج'],
    ['متوسط','ماذا حدث بعد دوران الشعب حول أريحا؟','سقطت الأسوار'],
    ['متوسط','ماذا حدث في يوم الخمسين؟','حل الروح القدس'],
    ['صعب','ماذا حدث عندما صلى إيليا على جبل الكرمل؟','نزلت نار من السماء'],
    ['صعب','ماذا حدث ليونان بعد أن هرب من دعوة الرب؟','ابتلعه الحوت']
  ]},
  {cat:'الأماكن',qs:[
    ['سهل','أين وُلد يسوع؟','بيت لحم'],
    ['سهل','أين نشأ يسوع؟','الناصرة'],
    ['متوسط','أين أخذ موسى الوصايا؟','سيناء'],
    ['متوسط','إلى أين أُرسل يونان؟','نينوى'],
    ['صعب','أين دُعي التلاميذ مسيحيين أولًا؟','أنطاكية'],
    ['صعب','أين صلى يسوع قبل القبض عليه؟','جثسيماني']
  ]}
];
function applyStage3FiveCategoriesV9414(){
  try{
    if(typeof DATA==='undefined')return;
    DATA.stage3 = STAGE3_FINAL_CATEGORIES_V9414.map(cat=>({cat:cat.cat, qs:cat.qs.map(q=>[...q])}));
  }catch(e){console.error(e)}
}
applyStage3FiveCategoriesV9414();
function visibleStage3CategoryEntriesV9410(){
  applyStage3FiveCategoriesV9414();
  return DATA.stage3.map((cat, originalIndex)=>({originalIndex, cat}));
}
function renderBoard3(){
  applyStage3FiveCategoriesV9414();
  const board=$('board');
  if(!board)return;
  const active=!!(activeStage3&&activeStage3.id);
  const turnTeam=stage3Turn?.team;
  const myTurn=!active&&(!turnTeam||sameTeam(turnTeam,teamName));
  const turnName=stage3Turn?.teamName||teamDisplayName(turnTeam);
  const visible=visibleStage3CategoryEntriesV9410();
  const note='<div class="stage3-turn-note '+(myTurn?'my-turn':'')+'">'+(active?'هناك سؤال مفتوح الآن — الإجابة تظهر في الصندوق أعلى لوحة الأسئلة.':(myTurn?'دوركم الآن: اختاروا سؤالًا خلال '+stage3TurnLeftContestantV957()+' ثانية.':'الدور الآن لفريق: '+turnName+' — اختيار السؤال خلال '+stage3TurnLeftContestantV957()+' ثانية'))+'</div>';
  board.innerHTML=note+'<div class="stage3-visible-hint">المجالات: '+visible.map(x=>x.cat.cat).join('، ')+'</div>'+visible.map(entry=>{
    const ci=entry.originalIndex, cat=entry.cat;
    return '<div class="board-card stage3-five-card"><h3>'+cat.cat+'</h3>'+cat.qs.map((q,i)=>{
      const key=ci+'_'+i;
      const used=!!stage3Locks[key]?.answered;
      const isActive=activeStage3?.id===key;
      const disabled=(active||used||!myTurn);
      return '<button class="btn small-board-btn '+(used?'used-question':'')+' '+(isActive?'active-question':'')+'" data-ci="'+ci+'" data-i="'+i+'" '+(disabled?'disabled':'')+'>'+(used?'':q[0]+' '+(i+1))+'</button>';
    }).join('')+'</div>';
  }).join('');
  document.querySelectorAll('#board button').forEach(b=>b.onclick=()=>choose3(+b.dataset.ci,+b.dataset.i));
}

function renderStage1Input(q,i,type){
  const isArrange = type==='رتّب';
  const placeholder = isArrange ? 'اكتب الترتيب الصحيح' : 'اكتب الإجابة هنا';
  const extra = isArrange
    ? `<div class="stage1-arrange"><p class="muted">رتّب العناصر حسب المطلوب في السؤال</p><div class="stage1-chips">${stage1ArrangePrompt(q.answer,`${teamName}|${i}`)}</div></div>`
    : '';
  return `<div class="stage1-input-card stage1-input-card-v9414">${extra}<div class="stage1-answer-entry"><input id="stage1Input" class="stage1-input" autocomplete="off" placeholder="${placeholder}"><button class="btn stage1-submit" id="stage1Submit" type="button">تسجيل الإجابة</button></div></div>`;
}

function uniquePlayerNamesV9414(){
  const seen=new Set();
  return (team?.players||[]).map(p=>String(p?.name||'').trim()).filter(Boolean).filter(n=>{if(seen.has(n))return false;seen.add(n);return true;});
}
function cleanStage2RolesV9414(p){
  const names=uniquePlayerNamesV9414();
  const used=new Set();
  const roles={};
  stage2Types.forEach(t=>{
    const n=String((p.roles||{})[t]||'').trim();
    if(n && names.includes(n) && !used.has(n)){roles[t]=n;used.add(n);}
  });
  return roles;
}
function render2(){
  const p=team.progress?.stage2||{answered:{},roles:{},matching:{},startedTurns:{},stage2TurnStartedAt:{}};
  const roles=cleanStage2RolesV9414(p);
  if(JSON.stringify(roles)!==JSON.stringify(p.roles||{})){
    patchTeam({progress:Object.assign({},team.progress,{stage2:Object.assign({},p,{roles})})}).catch(console.error);
  }
  if($('passage')) $('passage').innerText=DATA.stage2.passage;
  if($('stage2Count')) $('stage2Count').innerText=`${Object.keys(p.answered||{}).length} / 20`;
  const p2=Object.assign({},p,{roles});
  renderStage2Roles(p2);
  if(stage2Types.some(t=>!roles[t])){
    $('stage2List').innerHTML='<div class="mini-card stage2-role-help"><b>اختاروا لاعبًا لكل نوع.</b><p class="muted">بعد اكتمال توزيع اللاعبين ستبدأ الأسئلة تلقائيًا وبشكل سلس.</p></div>';
    clearInterval(stage2TimerInt);
    return;
  }
  renderStage2Sequential(p2);
}
function renderStage2Roles(p){
  const names=uniquePlayerNamesV9414();
  const roles=cleanStage2RolesV9414(p);
  const complete=stage2Types.every(t=>roles[t]);
  if(!names.length){$('stage2RoleBox').innerHTML='<p class="muted">لا توجد أسماء لاعبين مسجلة.</p>';return;}
  const usedAll=Object.values(roles);
  $('stage2RoleBox').innerHTML=`<h3>توزيع لاعبي المرحلة الثانية</h3><p class="muted">اختر لاعبًا واحدًا لكل نوع. يمكنك تعديل الاختيار قبل بدء اللعب.</p><div class="stage2-role-grid v9414-role-grid">${stage2Types.map(t=>{
    const current=roles[t]||'';
    const opts=names.filter(n=>!usedAll.includes(n)||n===current);
    return `<div class="stage2-role-card ${current?'done':''}"><b>${roleTitle(t)}</b><select data-stage2-role="${t}" ${complete?'disabled':''}><option value="">اختر اللاعب</option>${opts.map(n=>`<option value="${n}" ${n===current?'selected':''}>${n}</option>`).join('')}</select></div>`;
  }).join('')}</div>${complete?'<button class="btn secondary stage2-reset-roles" onclick="resetStage2RolesV9410()">إعادة اختيار اللاعبين</button>':'<p class="muted stage2-role-note">المتبقي: '+stage2Types.filter(t=>!roles[t]).map(roleTitle).join('، ')+'</p>'}`;
  document.querySelectorAll('[data-stage2-role]').forEach(sel=>{
    sel.onchange=()=>assignStage2RoleV9414(sel.dataset.stage2Role, sel.value);
  });
}
async function assignStage2RoleV9414(type,name){
  name=String(name||'').trim();
  if(!name)return;
  const names=uniquePlayerNamesV9414();
  if(!names.includes(name))return alert('هذا اللاعب غير موجود ضمن أسماء الفريق.');
  const p=team.progress?.stage2||{answered:{},roles:{},matching:{},startedTurns:{},stage2TurnStartedAt:{}};
  const roles=cleanStage2RolesV9414(p);
  Object.keys(roles).forEach(t=>{if(roles[t]===name && t!==type)delete roles[t];});
  roles[type]=name;
  await patchTeam({progress:Object.assign({},team.progress,{stage2:Object.assign({},p,{roles})})});
}
async function assignStage2Role(type){
  const name=String($('rolePlayerSelect')?.value||'').trim();
  return assignStage2RoleV9414(type,name);
}
async function answer2(key,answer,correct,el,points,title){
  if(team.progress?.stage2?.answered?.[key])return;
  const cleanAnswer=String(answer||'').trim();
  if(!cleanAnswer)return alert('اكتب الإجابة أولًا');
  const ok=norm(cleanAnswer)===norm(correct);
  if(el){el.classList.add('answer-locked');el.disabled=true;}
  const item=el?.closest?.('.stage2-item');
  if(item)item.querySelectorAll('button,input').forEach(x=>{x.disabled=true;x.classList.add('answer-locked')});
  const pts=ok?points:0;
  const group=DATA.stage2.groups.find(g=>g.title===title);
  await markStage2Answered(key,pts,makeLog('فتشوا الكتب',document.querySelector(`[data-key="${key}"]`)?.closest('.stage2-item')?.querySelector('b')?.innerText||key,cleanAnswer,correct,ok,pts,title,team.progress.stage2.roles[group?.type]||''));
}
async function answerMatch(b){
  if(!selectedMatch)return alert('اختر عبارة من العمود الأول أولًا');
  const key=`matching_${selectedMatch.dataset.i}`;
  if(team.progress?.stage2?.answered?.[key])return;
  const ok=b.dataset.a===selectedMatch.dataset.answer;
  selectedMatch.classList.add('answer-locked');
  b.classList.add('answer-locked');
  selectedMatch.disabled=true;b.disabled=true;
  const pts=ok?15:0;
  await markStage2Answered(key,pts,makeLog('فتشوا الكتب',selectedMatch.dataset.q,b.dataset.a,selectedMatch.dataset.answer,ok,pts,'توصيل',team.progress.stage2.roles.matching));
  selectedMatch=null;
}

/* ===== V9.4.18 - Stage 1 arrange layout: show given items beside the question ===== */
function stage1EscV9418(x){
  return String(x ?? '').replace(/[&<>\"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]));
}

function renderStage1ArrangeQuestionV9418(q, i){
  return `
    <div class="stage1-question-row stage1-arrange-question-row">
      <div class="stage1-question-main">${stage1EscV9418(q.q)}</div>
      <div class="stage1-question-side">
        <div class="stage1-chips stage1-question-chips">${stage1ArrangePrompt(q.answer, `${teamName}|${i}`)}</div>
      </div>
    </div>
  `;
}

function renderStage1Input(q, i, type){
  const isArrange = type === 'رتّب';
  const placeholder = isArrange ? 'اكتب الترتيب الصحيح' : 'اكتب الإجابة هنا';
  return `<div class="stage1-input-card stage1-input-card-v9414 ${isArrange ? 'stage1-arrange-entry-card' : ''}"><div class="stage1-answer-entry"><input id="stage1Input" class="stage1-input" autocomplete="off" placeholder="${placeholder}"><button class="btn stage1-submit" id="stage1Submit" type="button">تسجيل الإجابة</button></div></div>`;
}

function showQ1(){
  const p = team.progress?.stage1 || {i:0};
  const remoteI = Number(p.i || 0);
  const currentKey = String((team.progress?.stage1 || {}).startedAt || 'stage1');
  if(stage1LocalKey !== currentKey){stage1LocalKey = currentKey; stage1LocalI = remoteI;}
  if(stage1LocalI === null || remoteI > stage1LocalI) stage1LocalI = remoteI;
  const i = Math.max(remoteI, Number(stage1LocalI || 0));
  const plan = getStage1Plan(p);
  const total = plan.length || Math.min(50, DATA.stage1.length);
  if(i >= total) return patchStage1Progress({ended:true}).then(() => finishStage('stage1','intro2'));
  const item = plan[i] || {idx:i, type:STAGE1_TYPES[i % STAGE1_TYPES.length]};
  const q = DATA.stage1[item.idx] || DATA.stage1[i % DATA.stage1.length];
  const type1 = item.type || stage1QuestionType(q, i);
  $('count1').innerText = `سؤال ${i+1} من ${total}`;
  if($('stage1Type')) $('stage1Type').innerText = type1;

  if(type1 === 'رتّب'){
    $('q1').innerHTML = renderStage1ArrangeQuestionV9418(q, i);
    $('q1').classList.add('stage1-arrange-question');
  }else{
    $('q1').textContent = q.q;
    $('q1').classList.remove('stage1-arrange-question');
  }

  $('progress1').style.width = (i / total * 100) + '%';
  const answersBox = $('a1');
  const qKey = `${i}|${item.idx}|${type1}`;
  if(answersBox.dataset.qIndex !== qKey){
    stage1Busy = false;
    stage1PendingAdvance = false;
    answersBox.dataset.qIndex = qKey;
    answersBox.innerHTML = renderStage1Question(q, i, type1);
    bindStage1Answers(i, q, p, type1);
  }
}

/* ===== V9.5 Audience Stage 3 + Stage 4 Rewrite from safe V9.4.24 ===== */
let stage4LiveV95 = null;
let stage4LiveTimerV95 = null;
let stage3AudienceTimerV95 = null;

function audienceNowMs(){return Date.now();}
function liveTimeLeftSeconds(live){
  if(!live || !live.startedAtMs) return 0;
  const dur = Number(live.duration || 15);
  const elapsed = Math.floor((audienceNowMs() - Number(live.startedAtMs||0))/1000);
  return Math.max(0, dur - elapsed);
}

function stage3TurnLeftContestantV957(){
  if(!stage3Turn?.team)return 0;
  if(!stage3Turn.turnStartedAtMs)return 15;
  const elapsed=Math.floor((Date.now()-Number(stage3Turn.turnStartedAtMs||0))/1000);
  return Math.max(0,Number(stage3Turn.turnDuration||15)-elapsed);
}
function liveRoundId(prefix, index){return prefix+'_'+String(index||0)+'_'+String((stage4LiveV95?.startedAtMs)||'');}
function activeStage3RoundId(){return activeStage3?.id ? 'stage3_'+activeStage3.id+'_'+String(activeStage3.startedAtMs||'') : '';}
function stage3BasePoints(level){return ({'سهل':5,'متوسط':10,'صعب':15})[level]||5;}
function stage3OwnerCorrectPoints(level){return ({'سهل':15,'متوسط':30,'صعب':45})[level]||15;}
function stage3CurrentQuestion(){
  if(!activeStage3?.id) return null;
  const [ci,i]=String(activeStage3.id).split('_').map(Number);
  const cat=DATA.stage3?.[ci], q=cat?.qs?.[i];
  if(!cat||!q) return null;
  return {ci,i,cat,q,level:q[0],text:q[1],correct:q[2],key:activeStage3.id};
}
function normalizeLiveAnswer(v){return norm(v||'');}
function teamLiveAnswer(stage, roundId){
  const pr=team?.progress?.[stage]||{};
  return (pr.liveAnswers||{})[roundId] || null;
}

// Rebind Stage 3 live listener with full metadata (startedAtMs, duration, status).
function listenActiveStage3(){
  if(unsubActive)unsubActive();
  if(unsubLocks)unsubLocks();
  if(unsubTurn)unsubTurn();
  unsubActive=db.collection('meta').doc('activeStage3').onSnapshot(doc=>{
    const d=doc.data()||{};
    activeStage3=d.id?Object.assign({answered:false,duration:15,status:'asking'},d):null;
    if(team?.current==='stage3')render3();
  },e=>console.error(e));
  unsubLocks=db.collection('stage3Locks').onSnapshot(snap=>{
    stage3Locks={};
    snap.forEach(d=>stage3Locks[d.id]={id:d.id,...d.data()});
    if(team?.current==='stage3')render3();
  },e=>console.error(e));
  unsubTurn=db.collection('meta').doc('stage3Turn').onSnapshot(doc=>{
    stage3Turn=Object.assign({team:null,index:0,turnStartedAtMs:0,turnDuration:15},doc.data()||{});
    if(team?.current==='stage3')render3();
  },e=>console.error(e));
}

function listenStage4LiveV95(){
  db.collection('meta').doc('stage4Live').onSnapshot(doc=>{
    stage4LiveV95=Object.assign({status:'waiting',index:0,duration:15},doc.data()||{});
    if(team?.current==='stage4') render4();
  },console.error);
}
setTimeout(listenStage4LiveV95,0);

async function choose3(ci,i){
  const key=ci+'_'+i, ref=db.collection('stage3Locks').doc(key);
  try{
    await ensureStage3Turn();
    await db.runTransaction(async tx=>{
      const activeRef=db.collection('meta').doc('activeStage3');
      const turnRef=db.collection('meta').doc('stage3Turn');
      const active=await tx.get(activeRef);
      const turn=await tx.get(turnRef);
      const lock=await tx.get(ref);
      const activeData=active.data()||{};
      const turnData=turn.data()||{};
      if(activeData.id)throw new Error('يوجد سؤال مفتوح الآن');
      if(turnData.turnStartedAtMs && (Date.now()-Number(turnData.turnStartedAtMs))>Number(turnData.turnDuration||15)*1000)throw new Error('انتهى وقت اختيار السؤال. انتظروا الدور التالي.');
      if(turnData.team&&!sameTeam(turnData.team,teamName))throw new Error('ليس دور فريقكم الآن');
      if(lock.exists&&lock.data().answered)throw new Error('تم استخدام السؤال');
      const ownerId=myTeamDocId();
      const ownerName=team?.name||teamName;
      const startedAtMs=Date.now();
      tx.set(ref,{team:ownerId,teamName:ownerName,answered:false,createdAt:FieldValue.serverTimestamp(),startedAtMs},{merge:true});
      tx.set(activeRef,{id:key,team:ownerId,teamName:ownerName,status:'asking',duration:15,startedAtMs,revealDone:false},{merge:true});
    });
  }catch(e){alert(e.message||'لا يمكن اختيار السؤال الآن')}
}

function renderActive3(){
  const box=$('stage3Box'), answers=$('a3'), meta=$('stage3Meta'), question=$('q3'), note=$('stage3OwnerNote');
  if(!box||!answers||!meta||!question||!note)return;
  const info=stage3CurrentQuestion();
  if(!activeStage3||!activeStage3.id||!info||stage3Locks[activeStage3.id]?.answered){box.classList.add('hidden');setStage3ActiveState(false);return;}
  const owner=activeStage3.team;
  const ownerDisplay=activeStage3.teamName||teamDisplayName(owner);
  const isOwner=sameTeam(owner,teamName);
  const base=stage3BasePoints(info.level);
  const ownerGood=stage3OwnerCorrectPoints(info.level);
  const roundId=activeStage3RoundId();
  const answered=teamLiveAnswer('stage3',roundId);
  const left=liveTimeLeftSeconds(activeStage3);
  const locked=left<=0 || activeStage3.status==='locked' || activeStage3.status==='revealing';
  box.classList.remove('hidden');
  setStage3ActiveState(true);
  meta.innerText=`${info.cat.cat} - ${info.level} | صاحب السؤال: ${ownerDisplay}`;
  question.innerText=info.text;
  note.innerHTML=`<span class="timer ${left<=5?'timer-danger':''}" id="stage3LiveTimer">${left}s</span> ` + (isOwner?`هذا سؤالكم: لا يمكن التخطي. صح +${ownerGood} / خطأ أو عدم إجابة -${base}.`:`أجيبوا خلال 15 ثانية. صح +${base} / خطأ -${base} / تخطي 0.`);
  clearInterval(stage3AudienceTimerV95);
  stage3AudienceTimerV95=setInterval(()=>{if(team?.current!=='stage3'){clearInterval(stage3AudienceTimerV95);return;} const el=$('stage3LiveTimer'); if(el&&activeStage3){const l=liveTimeLeftSeconds(activeStage3); el.textContent=l+'s'; el.classList.toggle('timer-danger',l<=5); if(l<=0)renderActive3();}},500);
  if(answered){answers.innerHTML=`<p class="badge green">تم تسجيل إجابة فريقكم: ${answered.answer||'تخطي'} (${answered.points>0?'+':''}${answered.points})</p>`;return;}
  if(locked){answers.innerHTML='<p class="badge">انتهى وقت الإجابة. انتظروا عرض النتائج على شاشة الجمهور.</p>';return;}
  let opts=[info.correct,'يسوع','موسى','داود','بطرس','بولس','نوح'].filter((v,i,a)=>a.indexOf(v)===i).slice(0,4);
  if(!opts.includes(info.correct))opts[0]=info.correct;
  answers.innerHTML=seededShuffle(opts,`${roundId}|opts`).map(o=>`<button class="answer" data-a="${o}">${o}</button>`).join('')+(isOwner?'':"<button class='btn secondary skip-stage3' id='skip3Btn'>تخطي الإجابة 0</button>");
  const skipBtn=document.getElementById('skip3Btn');
  if(skipBtn)skipBtn.onclick=()=>skip3(info.key);
  document.querySelectorAll('#a3 .answer').forEach(b=>b.onclick=()=>answer3(info.key,b));
}

async function answer3(key,b){
  const info=stage3CurrentQuestion();
  if(!info || key!==info.key)return alert('لا يوجد سؤال مفتوح الآن');
  if(liveTimeLeftSeconds(activeStage3)<=0)return alert('انتهى وقت الإجابة');
  const roundId=activeStage3RoundId();
  const ownerId=activeStage3?.team;
  const isOwner=sameTeam(ownerId,teamName);
  const ok=String(b.dataset.a||'')===String(info.correct||'');
  const base=stage3BasePoints(info.level);
  const pts=ok?(isOwner?stage3OwnerCorrectPoints(info.level):base):-base;
  document.querySelectorAll('#a3 .answer,#skip3Btn').forEach(x=>x.disabled=true);
  b.classList.add('answer-locked');
  try{
    await db.runTransaction(async tx=>{
      const ref=teamRef();
      const snap=await tx.get(ref);
      let t=initTeamData(snap.data());
      t.progress.stage3.liveAnswers=t.progress.stage3.liveAnswers||{};
      if(t.progress.stage3.liveAnswers[roundId])throw new Error('تمت الإجابة');
      t.progress.stage3.liveAnswers[roundId]={answer:b.dataset.a,ok,points:pts,skipped:false,teamName:t.name||teamName,time:Date.now(),isOwner};
      t.progress.stage3.answered=t.progress.stage3.answered||{};
      t.progress.stage3.answered[key]=true;
      t.score=Math.max(0,(t.score||0)+pts);
      t.stageScores.stage3=Math.max(0,(t.stageScores.stage3||0)+pts);
      t.answerLog=t.answerLog||[];
      t.answerLog.push(makeLog('على المحك',info.text,b.dataset.a,info.correct,ok,pts,info.cat.cat+' - '+info.level+(isOwner?' - صاحب الاختيار':' - فريق آخر')));
      tx.set(ref,t,{merge:true});
    });
    showScorePop(pts);
  }catch(e){alert(e.message||'تعذر تسجيل الإجابة')}
}

async function skip3(key){
  const info=stage3CurrentQuestion();
  if(!info || key!==info.key)return alert('لا يوجد سؤال مفتوح الآن');
  if(activeStage3?.team&&sameTeam(activeStage3.team,teamName))return alert('صاحب السؤال لا يستطيع التخطي');
  if(liveTimeLeftSeconds(activeStage3)<=0)return alert('انتهى وقت الإجابة');
  const roundId=activeStage3RoundId();
  const btn=document.getElementById('skip3Btn'); if(btn){btn.disabled=true;btn.textContent='تم التخطي';}
  try{
    await db.runTransaction(async tx=>{
      const ref=teamRef();
      let t=initTeamData((await tx.get(ref)).data());
      t.progress.stage3.liveAnswers=t.progress.stage3.liveAnswers||{};
      if(t.progress.stage3.liveAnswers[roundId])throw new Error('تم تسجيل اختياركم سابقًا');
      t.progress.stage3.liveAnswers[roundId]={answer:'تخطي',ok:null,points:0,skipped:true,teamName:t.name||teamName,time:Date.now(),isOwner:false};
      t.progress.stage3.answered[key]=true;
      t.answerLog=t.answerLog||[];
      t.answerLog.push(makeLog('على المحك',info.text,'تخطي',info.correct,true,0,info.cat.cat+' - '+info.level+' - تخطي',team?.name||'الفريق'));
      tx.set(ref,t,{merge:true});
    });
  }catch(e){alert(e.message||'تعذر التخطي')}
}

function render4(){
  const live=stage4LiveV95 || {status:'waiting',index:team?.progress?.stage4?.i||0};
  const idx=Number(live.index||0);
  const q=DATA.stage4?.[idx];
  const p=team.progress?.stage4||{i:0,streak:0};
  if(!q){return finishAll();}
  $('count4').innerText=`سؤال ${idx+1} من ${DATA.stage4.length}`;
  if($('stage4Type')) $('stage4Type').innerText=stage4QuestionType(q);
  $('streak').innerText='متتالية: '+(p.streak||0);
  $('progress4').style.width=(idx/DATA.stage4.length*100)+'%';
  const left=liveTimeLeftSeconds(live);
  const asking=live.status==='asking' && left>0;
  const roundId='stage4_'+idx+'_'+String(live.startedAtMs||'manual');
  const answered=teamLiveAnswer('stage4',roundId);
  $('q4').innerHTML=`${q.q}<div class="stage4-live-meta"><span class="timer ${left<=5?'timer-danger':''}" id="stage4LiveTimer">${asking?left:0}s</span></div>`;
  clearInterval(stage4LiveTimerV95);
  stage4LiveTimerV95=setInterval(()=>{if(team?.current!=='stage4'){clearInterval(stage4LiveTimerV95);return;} const el=$('stage4LiveTimer'); if(el&&stage4LiveV95){const l=liveTimeLeftSeconds(stage4LiveV95); el.textContent=(stage4LiveV95.status==='asking'?l:0)+'s'; el.classList.toggle('timer-danger',l<=5); if(l<=0)render4();}},500);
  if(!live.startedAtMs || live.status==='waiting'){
    $('a4').innerHTML='<div class="stage4-wait-card"><h3>انتظروا ظهور سؤال المرحلة الرابعة على شاشة الميسر.</h3><p>عندما يبدأ الميسر السؤال ستظهر خانة الإجابة والوقت هنا.</p></div>';return;
  }
  if(answered){$('a4').innerHTML=`<div class="stage4-wait-card"><h3>تم تسجيل إجابتكم</h3><p>إجابتكم: <b>${answered.answer}</b></p><span class="badge green">انتظروا عرض النتائج</span></div>`;return;}
  if(!asking){$('a4').innerHTML='<div class="stage4-wait-card"><h3>انتهى وقت الإجابة</h3><p>انتظروا عرض الإجابات على شاشة الجمهور.</p></div>';return;}
  $('a4').innerHTML=`<div class="stage4-input-card"><input id="stage4LiveAnswer" placeholder="اكتب إجابتك هنا"><button class="btn" id="stage4SendBtn">إرسال الإجابة</button><button class="btn secondary" id="stage4SkipBtn">تخطي</button></div>`;
  $('stage4SendBtn').onclick=()=>submitStage4LiveAnswer(false);
  $('stage4SkipBtn').onclick=()=>submitStage4LiveAnswer(true);
}

async function submitStage4LiveAnswer(skip=false){
  const live=stage4LiveV95;
  if(!live||live.status!=='asking'||liveTimeLeftSeconds(live)<=0)return alert('انتهى وقت الإجابة');
  const idx=Number(live.index||0), q=DATA.stage4?.[idx];
  if(!q)return;
  const answer=skip?'تخطي':String($('stage4LiveAnswer')?.value||'').trim();
  if(!skip&&!answer)return alert('اكتب الإجابة أو اختر تخطي');
  const roundId='stage4_'+idx+'_'+String(live.startedAtMs||'manual');
  const ok=!skip && normalizeLiveAnswer(answer)===normalizeLiveAnswer(q.answer);
  const p=team.progress?.stage4||{i:idx,streak:0,liveAnswers:{}};
  const newStreak=ok?(Number(p.streak||0)+1):0;
  const pts=ok?15+((newStreak-1)*2):0;
  ['stage4SendBtn','stage4SkipBtn','stage4LiveAnswer'].forEach(id=>{const el=$(id); if(el)el.disabled=true;});
  try{
    await db.runTransaction(async tx=>{
      const ref=teamRef();
      const snap=await tx.get(ref);
      let t=initTeamData(snap.data());
      const pr=Object.assign({i:idx,streak:0,liveAnswers:{}},t.progress.stage4||{});
      pr.liveAnswers=Object.assign({},pr.liveAnswers||{});
      if(pr.liveAnswers[roundId])throw new Error('تم إرسال إجابة فريقكم');
      pr.liveAnswers[roundId]={answer,ok,points:pts,skipped:skip,teamName:t.name||teamName,time:Date.now()};
      pr.streak=newStreak;
      pr.i=Math.max(Number(pr.i||0),idx);
      t.progress.stage4=pr;
      t.score=Math.max(0,(t.score||0)+pts);
      t.stageScores.stage4=Math.max(0,(t.stageScores.stage4||0)+pts);
      t.answerLog=t.answerLog||[];
      t.answerLog.push(makeLog('اثبتوا بالحق',q.q,answer,q.answer,ok,pts,`سؤال ${idx+1} - متتالية ${newStreak}`));
      tx.set(ref,t,{merge:true});
    });
    showScorePop(pts);
    render4();
  }catch(e){alert(e.message||'تعذر تسجيل الإجابة')}
}

/* ===== V9.5.18 Contestant pause compatibility for Stage 3 ===== */
function liveTimeLeftSeconds(live){
  if(!live || !live.startedAtMs) return live?.pausedRemaining ? Number(live.pausedRemaining) : 0;
  if(live.paused || live.status==='locked') return Math.max(0, Number(live.pausedRemaining ?? live.duration ?? 15));
  const dur = Number(live.duration || 15);
  const elapsed = Math.floor((Date.now() - Number(live.startedAtMs||0))/1000);
  return Math.max(0, dur - elapsed);
}
function stage3TurnLeftContestantV957(){
  if(!stage3Turn?.team)return 0;
  if(stage3Turn.paused) return Math.max(0, Number(stage3Turn.pausedRemaining ?? stage3Turn.turnDuration ?? 15));
  if(!stage3Turn.turnStartedAtMs)return 15;
  const elapsed=Math.floor((Date.now()-Number(stage3Turn.turnStartedAtMs||0))/1000);
  return Math.max(0,Number(stage3Turn.turnDuration||15)-elapsed);
}
const choose3BeforeV9518 = choose3;
async function choose3(ci,i){
  if(!stage3Turn?.phaseStarted) return alert('لم تبدأ المرحلة الثالثة بعد. انتظروا الميسر.');
  if(stage3Turn?.paused) return alert('المرحلة الثالثة متوقفة مؤقتًا. انتظروا استكمال الميسر.');
  return choose3BeforeV9518(ci,i);
}

/* ===== V9.5.19 Contestant Stage 3 Timer Visibility Fix ===== */
(function(){
  window.liveTimeLeftSeconds = function(live){
    if(!live) return 0;
    if(live.paused || live.status==='locked') return Math.max(0, Number(live.pausedRemaining ?? live.duration ?? 15));
    if(!live.startedAtMs) return 0;
    const elapsed=Math.floor((Date.now()-Number(live.startedAtMs||0))/1000);
    return Math.max(0, Number(live.duration||15)-elapsed);
  };
  window.stage3TurnLeftContestantV957 = function(){
    if(!stage3Turn?.team || !stage3Turn?.phaseStarted) return 0;
    if(stage3Turn.paused) return Math.max(0, Number(stage3Turn.pausedRemaining ?? stage3Turn.turnDuration ?? 15));
    if(!stage3Turn.turnStartedAtMs) return 0;
    const elapsed=Math.floor((Date.now()-Number(stage3Turn.turnStartedAtMs||0))/1000);
    return Math.max(0, Number(stage3Turn.turnDuration||15)-elapsed);
  };
  if(typeof renderBoard3==='function'){
    const previousRenderBoard3=renderBoard3;
    window.renderBoard3 = renderBoard3 = function(){
      applyStage3FiveCategoriesV9414?.();
      const board=$('board');
      if(!board)return;
      const active=!!(activeStage3&&activeStage3.id);
      const phaseStarted=!!stage3Turn?.phaseStarted;
      const paused=!!stage3Turn?.paused || activeStage3?.paused || activeStage3?.status==='locked';
      const turnTeam=stage3Turn?.team;
      const myTurn=phaseStarted&&!paused&&!active&&(!turnTeam||sameTeam(turnTeam,teamName));
      const turnName=stage3Turn?.teamName||teamDisplayName(turnTeam);
      const visible=visibleStage3CategoryEntriesV9410();
      let msg='انتظروا بداية المرحلة الثالثة من الميسر.';
      if(phaseStarted && paused) msg='المرحلة الثالثة متوقفة مؤقتًا.';
      else if(active) msg='هناك سؤال مفتوح الآن — الإجابة تظهر في الصندوق أعلى لوحة الأسئلة.';
      else if(myTurn) msg='دوركم الآن: اختاروا سؤالًا خلال '+stage3TurnLeftContestantV957()+' ثانية.';
      else if(phaseStarted) msg='الدور الآن لفريق: '+turnName+' — اختيار السؤال خلال '+stage3TurnLeftContestantV957()+' ثانية';
      const note='<div class="stage3-turn-note '+(myTurn?'my-turn':'')+'">'+msg+'</div>';
      board.innerHTML=note+'<div class="stage3-visible-hint">المجالات: '+visible.map(x=>x.cat.cat).join('، ')+'</div>'+visible.map(entry=>{
        const ci=entry.originalIndex, cat=entry.cat;
        return '<div class="board-card stage3-five-card"><h3>'+cat.cat+'</h3>'+cat.qs.map((q,i)=>{
          const key=ci+'_'+i;
          const used=!!stage3Locks[key]?.answered;
          const isActive=activeStage3?.id===key;
          const disabled=(active||used||!myTurn);
          return '<button class="btn small-board-btn '+(used?'used-question':'')+' '+(isActive?'active-question':'')+'" data-ci="'+ci+'" data-i="'+i+'" '+(disabled?'disabled':'')+'>'+(used?'':q[0]+' '+(i+1))+'</button>';
        }).join('')+'</div>';
      }).join('');
      document.querySelectorAll('#board button').forEach(b=>b.onclick=()=>choose3(+b.dataset.ci,+b.dataset.i));
    };
  }
})();

/* ===== V9.5.24 Stage 3 contestant turn selection fix ===== */
(function(){
  function sameTeamStrongV9524(a,b){
    try{
      const valsA=[a, safeDecode(a), teamId(a)].filter(Boolean).map(String);
      const valsB=[b, safeDecode(b), teamId(b), teamName, team?.name, myTeamDocId()].filter(Boolean).map(String);
      return valsA.some(x=>valsB.some(y=>x===y || safeDecode(x)===safeDecode(y) || x===teamId(y)));
    }catch(e){return sameTeam(a,b)}
  }
  window.renderBoard3 = function(){
    if(typeof applyStage3FiveCategoriesV9414==='function') applyStage3FiveCategoriesV9414();
    const board=$('board');
    if(!board)return;
    const active=!!(activeStage3&&activeStage3.id);
    const turnTeam=stage3Turn?.team;
    const myTurn=!active&&(!turnTeam||sameTeamStrongV9524(turnTeam,teamName)||sameTeamStrongV9524(stage3Turn?.teamName,teamName));
    const turnName=stage3Turn?.teamName||teamDisplayName(turnTeam);
    const visible=(typeof visibleStage3CategoryEntriesV9410==='function')?visibleStage3CategoryEntriesV9410():DATA.stage3.map((cat,originalIndex)=>({originalIndex,cat}));
    const left=(typeof stage3TurnLeftContestantV957==='function')?stage3TurnLeftContestantV957():0;
    const choiceText=left>0 ? (' خلال '+left+' ثانية') : '';
    const note='<div class="stage3-turn-note '+(myTurn?'my-turn':'')+'">'+(active?'هناك سؤال مفتوح الآن — الإجابة تظهر في الصندوق أعلى لوحة الأسئلة.':(myTurn?'دوركم الآن: اختاروا سؤالًا'+choiceText+'.':'الدور الآن لفريق: '+turnName+(left>0?' — اختيار السؤال خلال '+left+' ثانية':'')))+'</div>';
    board.innerHTML=note+'<div class="stage3-visible-hint">المجالات: '+visible.map(x=>x.cat.cat).join('، ')+'</div>'+visible.map(entry=>{
      const ci=entry.originalIndex, cat=entry.cat;
      return '<div class="board-card stage3-five-card"><h3>'+cat.cat+'</h3>'+cat.qs.map((q,i)=>{
        const key=ci+'_'+i;
        const used=!!stage3Locks[key]?.answered;
        const isActive=activeStage3?.id===key;
        const disabled=(active||used||!myTurn);
        return '<button class="btn small-board-btn '+(used?'used-question':'')+' '+(isActive?'active-question':'')+'" data-ci="'+ci+'" data-i="'+i+'" '+(disabled?'disabled':'')+'>'+(used?'':q[0]+' '+(i+1))+'</button>';
      }).join('')+'</div>';
    }).join('');
    document.querySelectorAll('#board button').forEach(b=>b.onclick=()=>choose3(+b.dataset.ci,+b.dataset.i));
  };
  window.choose3 = async function(ci,i){
    const key=ci+'_'+i, ref=db.collection('stage3Locks').doc(key);
    try{
      await ensureStage3Turn();
      await db.runTransaction(async tx=>{
        const activeRef=db.collection('meta').doc('activeStage3');
        const turnRef=db.collection('meta').doc('stage3Turn');
        const active=await tx.get(activeRef);
        const turn=await tx.get(turnRef);
        const lock=await tx.get(ref);
        const activeData=active.data()||{};
        const turnData=turn.data()||{};
        if(activeData.id)throw new Error('يوجد سؤال مفتوح الآن');
        const isMyTurn=!turnData.team || sameTeamStrongV9524(turnData.team,teamName) || sameTeamStrongV9524(turnData.teamName,teamName);
        if(!isMyTurn)throw new Error('ليس دور فريقكم الآن');
        if(lock.exists&&lock.data().answered)throw new Error('تم استخدام السؤال');
        const ownerId=myTeamDocId();
        const ownerName=team?.name||teamName;
        const startedAtMs=Date.now();
        tx.set(ref,{team:ownerId,teamName:ownerName,answered:false,createdAt:FieldValue.serverTimestamp(),startedAtMs},{merge:true});
        tx.set(activeRef,{id:key,team:ownerId,teamName:ownerName,status:'asking',duration:15,startedAtMs,revealDone:false},{merge:true});
      });
    }catch(e){alert(e.message||'لا يمكن اختيار السؤال الآن')}
  };
})();

/* ===== V9.5.32 Load imported Excel question bank from Firestore ===== */
function applyQuestionBankDataContestantV9532(data){
  if(!data || typeof DATA==='undefined') return;
  if(data.stage1) DATA.stage1=data.stage1;
  if(data.stage2) DATA.stage2=data.stage2;
  if(data.stage3) DATA.stage3=data.stage3;
  if(data.stage4) DATA.stage4=data.stage4;
}
function listenQuestionBankContestantV9532(){
  try{
    db.collection('questionBanks').doc('active').onSnapshot(doc=>{
      if(doc.exists){
        applyQuestionBankDataContestantV9532((doc.data()||{}).data);
        if(team) updateUI();
      }
    },console.error);
  }catch(e){console.error('question bank listener failed',e);}
}
function acceptedListV9532(q){
  const arr=[];
  if(q?.answer) arr.push(q.answer);
  if(q?.correct) arr.push(q.correct);
  if(Array.isArray(q?.acceptedAnswers)) arr.push(...q.acceptedAnswers);
  return arr.filter(Boolean);
}
function isAcceptedAnswerV9532(answer,q){
  const a=norm(answer||'');
  return acceptedListV9532(q).some(x=>norm(x)===a);
}
function stage1QuestionTypeV9532(q,i){
  return q?.type || (typeof stage1QuestionType==='function'?stage1QuestionType(q,i):'اختر من متعدد');
}
if(typeof getStage1Plan==='function'){
  getStage1Plan=function(p){
    const total=Math.min(50,DATA.stage1.length);
    return [...Array(total).keys()].map(idx=>({idx,type:stage1QuestionTypeV9532(DATA.stage1[idx],idx)}));
  };
}
if(typeof answerStage1==='function'){
  const oldAnswerStage1V9532=answerStage1;
  answerStage1=async function(trigger,i,q,p,selected){
    if(stage1Busy || stage1PendingAdvance)return;
    const answer=String(selected||'').trim();
    if(!answer)return;
    // inline copy with accepted-answer support
    stage1Busy=true; stage1PendingAdvance=true;
    const ok=isAcceptedAnswerV9532(answer,q);
    if(trigger)trigger.classList.add('stage1-selected');
    document.querySelectorAll('#a1 button,#a1 input').forEach(x=>x.disabled=true);
    const pts=ok?5:0;
    const remaining=stage1Runtime.remaining??(()=>{const secText=($('timer1')?.innerText||'07:00').split(':');return (Number(secText[0]||0)*60)+Number(secText[1]||0);})();
    const nextI=i+1;
    stage1LocalI=nextI;
    stage1LocalKey=String((team.progress?.stage1||{}).startedAt||'stage1');
    const latestStage1=Object.assign({},team.progress?.stage1||p,{i:nextI,remaining});
    if(team?.progress?.stage1)team.progress.stage1=latestStage1;
    stage1Busy=false; stage1PendingAdvance=false; showQ1();
    try{ await changeScore(pts,'stage1',makeLog('اجمعوا الكنوز',q.q,answer,q.answer||q.correct,ok,pts),{progress:Object.assign({},team.progress,{stage1:latestStage1})}); }
    catch(e){ console.error(e); }
    finally{ stage1Busy=false; stage1PendingAdvance=false; }
  };
}
document.addEventListener('DOMContentLoaded',()=>setTimeout(listenQuestionBankContestantV9532,300));

/* ===== V9.5.34 Hard fix: Excel imported choice types render correctly ===== */
(function(){
  function normalizeStage1TypeV9534(t){
    const raw=String(t||'').trim().toLowerCase();
    const compact=raw.replace(/[\sـ]+/g,'');
    if(['choice','multiple','select','mcq','اختيار','اخترمنمتعدد','اخترمنمتعدّد','اختر من متعدد'].includes(raw) || compact==='اخترمنمتعدد' || compact==='اخترمنمتعدّد') return 'اختر من متعدد';
    if(['missing','ماذا ينقص','ماذا ينقص؟'].includes(raw) || compact==='ماذايَنْقص' || compact==='ماذاينقص') return 'ماذا ينقص';
    if(['arrange','رتب','رتّب'].includes(raw) || compact==='رتب' || compact==='رتّب') return 'رتّب';
    if(['fill','blank','فراغات','أكمل الفراغات','اكمل الفراغات'].includes(raw) || compact==='أكملالفراغات' || compact==='اكملالفراغات') return 'فراغات';
    if(t==='اختر من متعدد' || t==='ماذا ينقص' || t==='رتّب' || t==='فراغات') return t;
    return t || 'اختر من متعدد';
  }
  function normalizeStage1QuestionV9534(q){
    if(!q) return q;
    const out=Object.assign({},q);
    out.type=normalizeStage1TypeV9534(out.type || out.typeName);
    out.q=out.q || out.question || '';
    out.answer=out.answer || out.correct || '';
    if(!Array.isArray(out.options)){
      out.options=[out.option1,out.option2,out.option3,out.option4].filter(Boolean);
    }
    if(out.type==='اختر من متعدد' && out.answer && !out.options.includes(out.answer)){
      out.options=[out.answer,...out.options].filter(Boolean).slice(0,4);
    }
    return out;
  }
  const oldApplyQB=typeof applyQuestionBankDataContestantV9532==='function' ? applyQuestionBankDataContestantV9532 : null;
  window.applyQuestionBankDataContestantV9532 = applyQuestionBankDataContestantV9532 = function(data){
    if(!data || typeof DATA==='undefined') return;
    if(data.stage1) DATA.stage1=data.stage1.map(normalizeStage1QuestionV9534);
    if(data.stage2) DATA.stage2=data.stage2;
    if(data.stage3) DATA.stage3=data.stage3;
    if(data.stage4) DATA.stage4=data.stage4;
  };
  window.stage1QuestionTypeV9532 = stage1QuestionTypeV9532 = function(q,i){
    return normalizeStage1TypeV9534(q?.type || q?.typeName || (typeof stage1QuestionType==='function'?stage1QuestionType(q,i):'اختر من متعدد'));
  };
  if(typeof stage1QuestionType==='function'){
    window.stage1QuestionType = stage1QuestionType = function(q,i){ return stage1QuestionTypeV9532(q,i); };
  }
  if(typeof getStage1Plan==='function'){
    window.getStage1Plan = getStage1Plan = function(p){
      const total=Math.min(50,DATA.stage1.length);
      return [...Array(total).keys()].map(idx=>({idx,type:stage1QuestionTypeV9532(DATA.stage1[idx],idx)}));
    };
  }
  if(typeof renderStage1Question==='function'){
    window.renderStage1Question = renderStage1Question = function(q,i,type){
      q=normalizeStage1QuestionV9534(q);
      type=normalizeStage1TypeV9534(type || q.type);
      if(type==='اختر من متعدد'){
        const stableOptions=[...(q.options||[])].filter(Boolean);
        return stableOptions.map(o=>`<button class="answer" data-a="${String(o).replace(/"/g,'&quot;')}">${o}</button>`).join('');
      }
      return renderStage1Input(q,i,type);
    };
  }
  if(typeof bindStage1Answers==='function'){
    window.bindStage1Answers = bindStage1Answers = function(i,q,p,type){
      q=normalizeStage1QuestionV9534(q);
      type=normalizeStage1TypeV9534(type || q.type);
      if(type==='اختر من متعدد'){
        document.querySelectorAll('#a1 .answer').forEach(b=>b.onclick=()=>answerStage1(b,i,q,p,b.dataset.a));
        return;
      }
      const input=$('stage1Input'), submit=$('stage1Submit');
      if(input){
        input.onfocus=()=>{input.dataset.placeholder=input.dataset.placeholder||input.placeholder;input.placeholder='';};
        input.onblur=()=>{if(!input.value)input.placeholder=input.dataset.placeholder||'اكتب الإجابة هنا';};
        input.focus();
        input.onkeydown=e=>{if(e.key==='Enter')submit?.click();};
      }
      if(submit)submit.onclick=()=>answerStage1(submit,i,q,p,input?.value||'');
    };
  }
})();

/* ===== V9.5.35 Hotfix: Stage 1 start button + robust Excel bank arrays ===== */
(function(){
  function asQuestionArrayV9535(value){
    if(Array.isArray(value)) return value;
    if(!value) return [];
    if(Array.isArray(value.questions)) return value.questions;
    if(Array.isArray(value.items)) return value.items;
    if(typeof value === 'object'){
      return Object.keys(value)
        .sort((a,b)=>String(a).localeCompare(String(b), undefined, {numeric:true}))
        .map(k=>value[k])
        .filter(v=>v && typeof v === 'object');
    }
    return [];
  }
  function normTypeV9535(t){
    const raw=String(t||'').trim();
    const low=raw.toLowerCase();
    const compact=raw.replace(/[\sـ]+/g,'');
    if(['choice','multiple','select','mcq'].includes(low) || compact==='اخترمنمتعدد' || compact==='اخترمنمتعدّد' || raw==='اختر من متعدد') return 'اختر من متعدد';
    if(['missing'].includes(low) || compact==='ماذاينقص' || raw==='ماذا ينقص؟') return 'ماذا ينقص';
    if(['arrange'].includes(low) || compact==='رتب' || compact==='رتّب') return 'رتّب';
    if(['fill','blank'].includes(low) || compact==='فراغات' || compact==='أكملالفراغات' || compact==='اكملالفراغات') return 'فراغات';
    return raw || 'اختر من متعدد';
  }
  function normalizeQuestionV9535(q){
    if(!q) return q;
    const out=Object.assign({},q);
    out.type=normTypeV9535(out.type || out.typeName || out.kind);
    out.q=out.q || out.question || out.text || '';
    out.answer=out.answer || out.correct || out.correctAnswer || '';
    if(!Array.isArray(out.options)){
      out.options=[out.option1,out.option2,out.option3,out.option4,out.A,out.B,out.C,out.D].filter(v=>v!==undefined && v!==null && String(v).trim()!=='').map(String);
    }
    if(out.type==='اختر من متعدد'){
      out.options=[...out.options].filter(Boolean);
      if(out.answer && !out.options.some(o=>norm(o)===norm(out.answer))) out.options.unshift(out.answer);
      out.options=out.options.slice(0,4);
    }
    return out;
  }
  function normalizeBankV9535(data){
    if(!data) return null;
    return {
      stage1: asQuestionArrayV9535(data.stage1).map(normalizeQuestionV9535),
      stage2: asQuestionArrayV9535(data.stage2),
      stage3: asQuestionArrayV9535(data.stage3),
      stage4: asQuestionArrayV9535(data.stage4).map(normalizeQuestionV9535)
    };
  }
  window.applyQuestionBankDataContestantV9532 = applyQuestionBankDataContestantV9532 = function(data){
    if(!data || typeof DATA==='undefined') return;
    const bank=normalizeBankV9535(data);
    if(bank.stage1.length) DATA.stage1=bank.stage1;
    if(bank.stage2.length) DATA.stage2=bank.stage2;
    if(bank.stage3.length) DATA.stage3=bank.stage3;
    if(bank.stage4.length) DATA.stage4=bank.stage4;
  };
  window.stage1QuestionType = stage1QuestionType = function(q,i){ return normTypeV9535(q?.type || q?.typeName || STAGE1_TYPES[i%STAGE1_TYPES.length]); };
  window.stage1QuestionTypeV9532 = stage1QuestionTypeV9532 = function(q,i){ return stage1QuestionType(q,i); };
  window.buildStage1Plan = buildStage1Plan = function(seed){
    const list=Array.isArray(DATA?.stage1)?DATA.stage1:[];
    const total=Math.min(50,list.length);
    return [...Array(total).keys()].map(idx=>({idx,type:stage1QuestionType(list[idx],idx)}));
  };
  window.getStage1Plan = getStage1Plan = function(p){
    const list=Array.isArray(DATA?.stage1)?DATA.stage1:[];
    const total=Math.min(50,list.length);
    return [...Array(total).keys()].map(idx=>({idx,type:stage1QuestionType(list[idx],idx)}));
  };
  const oldStartStageV9535 = window.startStage || startStage;
  window.startStage = startStage = async function(id){
    try{
      if(!team) return alert('يجب تسجيل الدخول أولًا.');
      if(id==='stage1'){
        if(!Array.isArray(DATA?.stage1) || DATA.stage1.length===0){
          return alert('لا توجد أسئلة للمرحلة الأولى. تحقق من بنك الأسئلة أو ملف Excel.');
        }
        DATA.stage1=DATA.stage1.map(normalizeQuestionV9535);
      }
      const intro={stage1:'intro1',stage2:'intro2',stage3:'intro3',stage4:'intro4'}[id];
      const doneArr=Array.from(new Set([...(team.done||[]),intro].filter(Boolean)));
      const progress=Object.assign({
        stage1:{i:0,startedAt:0,remaining:420,ended:false},
        stage2:{answered:{},roles:{},matching:{}},
        stage3:{answered:{}},
        stage4:{i:0,streak:0,ended:false}
      }, team.progress||{});
      const extra={done:doneArr,current:id,progress};
      if(id==='stage1'){
        const startedAt=Date.now();
        extra.progress=Object.assign({},progress,{stage1:{i:0,startedAt,remaining:420,ended:false,order:buildStage1Plan(startedAt)}});
        if(team) team.progress=extra.progress;
      }
      if(id==='stage4'&&!progress.stage4){
        extra.progress=Object.assign({},progress,{stage4:{i:0,streak:0,ended:false}});
      }
      await patchTeam(extra);
      if(id==='stage3') ensureStage3Turn().catch(console.error);
      if(team){team.current=id;team.done=doneArr;team.progress=extra.progress;}
      page(id,false);
    }catch(e){
      console.error('startStage failed',e);
      alert('تعذر بدء المرحلة. تم إصلاح السبب غالبًا، جرّب تحديث الصفحة ثم البدء مرة أخرى.\n' + (e.message||''));
    }
  };
})();

/* ===== V9.5.36 Excel Live Sync hard fix =====
   Ensures contestant pages always load the active Firestore question bank before starting stages,
   while preserving stage2/stage3 object structures. */
(function(){
  const QB_COLLECTION_V9536='questionBanks';
  const QB_DOC_V9536='active';
  let qbLoadedOnceV9536=false;
  let qbLoadingPromiseV9536=null;

  function arrV9536(v){
    if(Array.isArray(v)) return v;
    if(!v) return [];
    if(Array.isArray(v.questions)) return v.questions;
    if(Array.isArray(v.items)) return v.items;
    if(typeof v==='object'){
      return Object.keys(v).sort((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true})).map(k=>v[k]).filter(x=>x&&typeof x==='object');
    }
    return [];
  }
  function typeV9536(t){
    const raw=String(t||'').trim(); const low=raw.toLowerCase(); const compact=raw.replace(/[\sـ]+/g,'');
    if(['choice','multiple','select','mcq'].includes(low)||compact==='اخترمنمتعدد'||compact==='اخترمنمتعدّد'||raw==='اختر من متعدد') return 'اختر من متعدد';
    if(['missing'].includes(low)||compact==='ماذاينقص'||raw==='ماذا ينقص'||raw==='ماذا ينقص؟') return 'ماذا ينقص';
    if(['arrange'].includes(low)||compact==='رتب'||compact==='رتّب') return 'رتّب';
    if(['fill','blank'].includes(low)||compact==='فراغات'||compact==='أكملالفراغات'||compact==='اكملالفراغات') return 'فراغات';
    return raw || 'اختر من متعدد';
  }
  function normalizeQuestionV9536(q){
    const out=Object.assign({},q||{});
    out.type=typeV9536(out.type||out.typeName||out.kind);
    out.q=out.q||out.question||out.text||'';
    out.answer=out.answer||out.correct||out.correctAnswer||'';
    if(!Array.isArray(out.options)){
      out.options=[out.option1,out.option2,out.option3,out.option4,out.A,out.B,out.C,out.D]
        .filter(v=>v!==undefined&&v!==null&&String(v).trim()!=='').map(String);
    }
    if(out.type==='اختر من متعدد'){
      out.options=[...out.options].filter(Boolean);
      if(out.answer && !out.options.some(o=>norm(o)===norm(out.answer))) out.options.unshift(out.answer);
      out.options=out.options.slice(0,4);
    }
    if(Array.isArray(out.acceptedAnswers)) out.acceptedAnswers=out.acceptedAnswers.filter(Boolean);
    return out;
  }
  function normalizeStage2V9536(stage2){
    if(stage2 && Array.isArray(stage2.groups)) return stage2;
    const rows=arrV9536(stage2);
    if(!rows.length) return null;
    const titles={matching:'توصيل',complete:'أكمل الآيات',correct:'صحح الخطأ',truefalse:'صح أو خطأ'};
    const groupsMap={};
    rows.forEach(r=>{
      const type=String(r.type||r.kind||'complete').trim().toLowerCase();
      const key=['matching','complete','correct','truefalse'].includes(type)?type:'complete';
      groupsMap[key]=groupsMap[key]||{type:key,title:r.category||titles[key]||key,points:Number(r.points||15),questions:[]};
      groupsMap[key].questions.push({q:r.q||r.question||'',answer:r.answer||r.correct||'',options:[r.option1,r.option2,r.option3,r.option4].filter(Boolean),type:key==='truefalse'?'choice':(r.inputType||'text')});
    });
    const groups=['matching','complete','correct','truefalse'].map(k=>groupsMap[k]).filter(Boolean);
    return {passage:(DATA.stage2&&DATA.stage2.passage)||'',groups};
  }
  function normalizeBankV9536(data){
    if(!data) return null;
    return {
      stage1: arrV9536(data.stage1).map(normalizeQuestionV9536),
      stage2: normalizeStage2V9536(data.stage2),
      stage3: (data.stage3 && Array.isArray(data.stage3) ? data.stage3 : null),
      stage4: arrV9536(data.stage4).map(normalizeQuestionV9536)
    };
  }
  window.applyQuestionBankDataContestantV9532 = applyQuestionBankDataContestantV9532 = function(data){
    if(!data || typeof DATA==='undefined') return;
    const bank=normalizeBankV9536(data);
    if(bank.stage1 && bank.stage1.length) DATA.stage1=bank.stage1;
    if(bank.stage2 && Array.isArray(bank.stage2.groups) && bank.stage2.groups.length) DATA.stage2=bank.stage2;
    if(bank.stage3 && bank.stage3.length) DATA.stage3=bank.stage3;
    if(bank.stage4 && bank.stage4.length) DATA.stage4=bank.stage4;
  };
  window.loadActiveQuestionBankOnceV9536 = async function(){
    if(qbLoadingPromiseV9536) return qbLoadingPromiseV9536;
    qbLoadingPromiseV9536=(async()=>{
      try{
        const doc=await db.collection(QB_COLLECTION_V9536).doc(QB_DOC_V9536).get();
        if(doc.exists) applyQuestionBankDataContestantV9532((doc.data()||{}).data);
      }catch(e){console.warn('Active question bank could not be loaded; using bundled questions.',e);}
      qbLoadedOnceV9536=true;
    })();
    return qbLoadingPromiseV9536;
  };
  try{
    db.collection(QB_COLLECTION_V9536).doc(QB_DOC_V9536).onSnapshot(doc=>{
      if(doc.exists){ applyQuestionBankDataContestantV9532((doc.data()||{}).data); qbLoadedOnceV9536=true; if(team) updateUI(); }
      else { qbLoadedOnceV9536=true; }
    },e=>{console.warn('question bank live listener failed',e); qbLoadedOnceV9536=true;});
  }catch(e){console.warn('question bank listener setup failed',e); qbLoadedOnceV9536=true;}

  window.stage1QuestionType = stage1QuestionType = function(q,i){ return typeV9536(q?.type||q?.typeName||STAGE1_TYPES[i%STAGE1_TYPES.length]); };
  window.stage1QuestionTypeV9532 = stage1QuestionTypeV9532 = function(q,i){ return stage1QuestionType(q,i); };
  window.buildStage1Plan = buildStage1Plan = function(seed){
    const list=Array.isArray(DATA?.stage1)?DATA.stage1:[];
    const total=Math.min(50,list.length);
    return [...Array(total).keys()].map(idx=>({idx,type:stage1QuestionType(list[idx],idx)}));
  };
  window.getStage1Plan = getStage1Plan = function(p){
    const list=Array.isArray(DATA?.stage1)?DATA.stage1:[];
    const total=Math.min(50,list.length);
    return [...Array(total).keys()].map(idx=>({idx,type:stage1QuestionType(list[idx],idx)}));
  };

  const previousStartStageV9536 = window.startStage || startStage;
  window.startStage = startStage = async function(id){
    if(id==='stage1' || id==='stage2' || id==='stage3' || id==='stage4'){
      await window.loadActiveQuestionBankOnceV9536();
      if(id==='stage1' && Array.isArray(DATA.stage1)) DATA.stage1=DATA.stage1.map(normalizeQuestionV9536);
    }
    return previousStartStageV9536(id);
  };
  document.addEventListener('DOMContentLoaded',()=>{ setTimeout(()=>window.loadActiveQuestionBankOnceV9536(),100); });
})();

/* ===== V9.5.37 Real Excel Live Sync Fix =====
   Contestant pages read imported questions from meta/questionBank first, then fallback to questionBanks/active. */
(function(){
  const QB_META_DOC='questionBank';
  const QB_COLLECTION='questionBanks';
  const QB_DOC='active';
  let activeBankAppliedV9537=false;

  function cloneV9537(x){try{return JSON.parse(JSON.stringify(x));}catch(e){return x;}}
  function asArrV9537(v){
    if(Array.isArray(v)) return v;
    if(!v) return [];
    if(Array.isArray(v.questions)) return v.questions;
    if(Array.isArray(v.items)) return v.items;
    if(typeof v==='object') return Object.keys(v).sort((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true})).map(k=>v[k]).filter(x=>x&&typeof x==='object');
    return [];
  }
  function typeV9537(t){
    const raw=String(t||'').trim(); const low=raw.toLowerCase(); const compact=raw.replace(/[\sـ]+/g,'');
    if(['choice','multiple','select','mcq'].includes(low)||compact==='اخترمنمتعدد'||compact==='اخترمنمتعدّد'||raw==='اختر من متعدد') return 'اختر من متعدد';
    if(['missing'].includes(low)||compact==='ماذاينقص'||raw==='ماذا ينقص'||raw==='ماذا ينقص؟') return 'ماذا ينقص';
    if(['arrange'].includes(low)||compact==='رتب'||compact==='رتّب') return 'رتّب';
    if(['fill','blank'].includes(low)||compact==='فراغات'||compact==='أكملالفراغات'||compact==='اكملالفراغات') return 'فراغات';
    return raw || 'اختر من متعدد';
  }
  function normalizeQ9537(q){
    const out=Object.assign({},q||{});
    out.type=typeV9537(out.type||out.typeName||out.kind);
    out.q=out.q||out.question||out.text||'';
    out.answer=out.answer||out.correct||out.correctAnswer||'';
    if(!Array.isArray(out.options)) out.options=[out.option1,out.option2,out.option3,out.option4,out.A,out.B,out.C,out.D].filter(v=>v!==undefined&&v!==null&&String(v).trim()!=='').map(String);
    out.options=(out.options||[]).map(x=>String(x||'').trim()).filter(Boolean);
    if(out.type==='اختر من متعدد'){
      if(out.answer && !out.options.some(o=>norm(o)===norm(out.answer))) out.options.unshift(out.answer);
      out.options=out.options.slice(0,4);
    }
    return out;
  }
  function normalizeStage2V9537(stage2){
    if(stage2 && Array.isArray(stage2.groups)) return stage2;
    const rows=asArrV9537(stage2); if(!rows.length) return null;
    const titles={matching:'توصيل',complete:'أكمل الآيات',correct:'صحح الخطأ',truefalse:'صح أو خطأ'};
    const groupsMap={};
    rows.forEach(r=>{
      const type=String(r.type||r.kind||'complete').trim().toLowerCase();
      const key=['matching','complete','correct','truefalse'].includes(type)?type:'complete';
      groupsMap[key]=groupsMap[key]||{type:key,title:r.category||titles[key]||key,points:Number(r.points||15),questions:[]};
      groupsMap[key].questions.push({q:r.q||r.question||'',answer:r.answer||r.correct||'',options:[r.option1,r.option2,r.option3,r.option4].filter(Boolean),type:key==='truefalse'?'choice':(r.inputType||'text'),targetPart:r.targetPart||''});
    });
    return {passage:(DATA.stage2&&DATA.stage2.passage)||'',groups:['matching','complete','correct','truefalse'].map(k=>groupsMap[k]).filter(Boolean)};
  }
  function applyBankV9537(data){
    if(!data || typeof DATA==='undefined') return false;
    const d=cloneV9537(data);
    const s1=asArrV9537(d.stage1).map(normalizeQ9537).filter(q=>q.q&&q.answer);
    const s2=normalizeStage2V9537(d.stage2);
    const s3=Array.isArray(d.stage3)?d.stage3:null;
    const s4=asArrV9537(d.stage4).map(normalizeQ9537).filter(q=>q.q&&q.answer);
    if(s1.length) DATA.stage1=s1;
    if(s2 && Array.isArray(s2.groups) && s2.groups.length) DATA.stage2=s2;
    if(s3 && s3.length) DATA.stage3=s3;
    if(s4.length) DATA.stage4=s4;
    activeBankAppliedV9537=true;
    return true;
  }
  window.applyQuestionBankDataContestantV9532 = applyQuestionBankDataContestantV9532 = applyBankV9537;

  async function fetchBankV9537(){
    try{
      const metaDoc=await db.collection('meta').doc(QB_META_DOC).get();
      if(metaDoc.exists && applyBankV9537((metaDoc.data()||{}).data)) return true;
    }catch(e){console.warn('meta/questionBank read failed',e);}
    try{
      const qbDoc=await db.collection(QB_COLLECTION).doc(QB_DOC).get();
      if(qbDoc.exists && applyBankV9537((qbDoc.data()||{}).data)) return true;
    }catch(e){console.warn('questionBanks/active read failed',e);}
    return false;
  }
  window.loadActiveQuestionBankOnceV9536 = async function(){ return fetchBankV9537(); };
  try{
    db.collection('meta').doc(QB_META_DOC).onSnapshot(doc=>{
      if(doc.exists){ applyBankV9537((doc.data()||{}).data); if(team) updateUI(); }
    },e=>console.warn('meta/questionBank live listener failed',e));
  }catch(e){console.warn('meta/questionBank listener setup failed',e);}

  window.stage1QuestionType = stage1QuestionType = function(q,i){ return typeV9537(q?.type||q?.typeName||STAGE1_TYPES[i%STAGE1_TYPES.length]); };
  window.stage1QuestionTypeV9532 = stage1QuestionTypeV9532 = function(q,i){ return stage1QuestionType(q,i); };
  window.buildStage1Plan = buildStage1Plan = function(seed){
    const list=Array.isArray(DATA?.stage1)?DATA.stage1:[];
    return [...Array(Math.min(50,list.length)).keys()].map(idx=>({idx,type:stage1QuestionType(list[idx],idx)}));
  };
  window.getStage1Plan = getStage1Plan = function(p){
    const list=Array.isArray(DATA?.stage1)?DATA.stage1:[];
    return [...Array(Math.min(50,list.length)).keys()].map(idx=>({idx,type:stage1QuestionType(list[idx],idx)}));
  };
  const prevStartV9537=window.startStage || startStage;
  window.startStage = startStage = async function(id){
    if(['stage1','stage2','stage3','stage4'].includes(id)) await fetchBankV9537();
    return prevStartV9537(id);
  };
  document.addEventListener('DOMContentLoaded',()=>setTimeout(fetchBankV9537,50));
})();


/* ===== V9.5.38 Contestant Firestore-safe question bank reader ===== */
(function(){
  function parseBankPayloadV9538(docData){
    if(!docData) return null;
    if(docData.dataJson){
      try{return JSON.parse(docData.dataJson);}catch(e){console.warn('Failed to parse question bank JSON',e);}
    }
    return docData.data || null;
  }
  const oldApplyV9538 = window.applyQuestionBankDataContestantV9532 || applyQuestionBankDataContestantV9532;
  function applyBankV9538(data){
    return oldApplyV9538 ? oldApplyV9538(data) : false;
  }
  window.loadActiveQuestionBankOnceV9536 = async function(){
    try{
      const metaDoc=await db.collection('meta').doc('questionBank').get();
      if(metaDoc.exists && applyBankV9538(parseBankPayloadV9538(metaDoc.data()||{}))) return true;
    }catch(e){console.warn('meta/questionBank read failed',e);}
    try{
      const qbDoc=await db.collection('questionBanks').doc('active').get();
      if(qbDoc.exists && applyBankV9538(parseBankPayloadV9538(qbDoc.data()||{}))) return true;
    }catch(e){console.warn('questionBanks/active read failed',e);}
    return false;
  };
  try{
    db.collection('meta').doc('questionBank').onSnapshot(doc=>{
      if(doc.exists){
        const data=parseBankPayloadV9538(doc.data()||{});
        if(applyBankV9538(data) && team) updateUI();
      }
    },e=>console.warn('meta/questionBank live listener failed',e));
  }catch(e){console.warn('meta/questionBank listener setup failed',e);}
})();

/* ===== V9.5.39 Final Gameplay Tools: arrange click ordering + stable imported types ===== */
function normalizeStageQuestionTypeV9539(t){
  const s=String(t||'').trim().toLowerCase();
  if(['choice','choose','multiple','mcq','اختر من متعدد'].includes(s))return 'اختر من متعدد';
  if(['arrange','order','sort','رتب','رتّب'].includes(s))return 'رتّب';
  if(['missing','ماذا ينقص'].includes(s))return 'ماذا ينقص';
  if(['fill','blank','فراغات','أكمل الفراغات','اكمل الفراغات'].includes(s))return 'فراغات';
  return t||'اختر من متعدد';
}
function stage1QuestionType(q,i){return normalizeStageQuestionTypeV9539(q?.type||STAGE1_TYPES[i%STAGE1_TYPES.length]||'اختر من متعدد');}
function getArrangeItemsV9539(q){
  const opts=(q?.options||[]).filter(Boolean).map(x=>String(x).trim()).filter(Boolean);
  if(opts.length>=2)return opts.slice(0,6);
  const raw=String(q?.answer||q?.data||'').trim();
  if(raw.includes('|'))return raw.split('|').map(x=>x.trim()).filter(Boolean);
  if(raw.includes('،'))return raw.split('،').map(x=>x.trim()).filter(Boolean);
  if(raw.includes(','))return raw.split(',').map(x=>x.trim()).filter(Boolean);
  return raw.split(/\s+/).map(x=>x.trim()).filter(Boolean);
}
function getArrangeCorrectV9539(q){
  const raw=String(q?.answer||'').trim();
  if(raw.includes('|'))return raw.split('|').map(x=>x.trim()).filter(Boolean);
  if(raw.includes('،'))return raw.split('،').map(x=>x.trim()).filter(Boolean);
  if(raw.includes(','))return raw.split(',').map(x=>x.trim()).filter(Boolean);
  return raw.split(/\s+/).map(x=>x.trim()).filter(Boolean);
}
function renderStage1ArrangeClickV9539(q,i){
  const items=seededShuffle(getArrangeItemsV9539(q),`stage1-arrange-click|${i}|${q.q||''}`);
  return `<div class="stage1-arrange-click-card" data-arrange-question="${i}">
    <p class="muted">اضغط الخيارات بالترتيب الصحيح، ثم اضغط تأكيد الترتيب.</p>
    <div class="arrange-click-options">${items.map((x,idx)=>`<button type="button" class="answer arrange-option" data-value="${stage1EscV9418(x)}" data-idx="${idx}">${stage1EscV9418(x)}</button>`).join('')}</div>
    <div class="arrange-selected-wrap"><b>ترتيبك:</b><div id="arrangeSelectedV9539" class="arrange-selected-list"><span class="muted">لم تختر بعد</span></div></div>
    <div class="arrange-actions"><button type="button" class="btn secondary" id="arrangeResetV9539">إعادة الترتيب</button><button type="button" class="btn" id="arrangeSubmitV9539" disabled>تأكيد الترتيب</button></div>
  </div>`;
}
function renderStage1Question(q,i,type){
  type=normalizeStageQuestionTypeV9539(type);
  if(type==='اختر من متعدد'){
    const stableOptions=[...(q.options||[])].filter(Boolean);
    return stableOptions.map(o=>`<button class="answer" data-a="${stage1EscV9418(o)}">${stage1EscV9418(o)}</button>`).join("");
  }
  if(type==='رتّب') return renderStage1ArrangeClickV9539(q,i);
  return renderStage1Input(q,i,type);
}
function bindStage1Answers(i,q,p,type){
  type=normalizeStageQuestionTypeV9539(type);
  if(type==='اختر من متعدد'){
    document.querySelectorAll('#a1 .answer').forEach(b=>b.onclick=()=>answerStage1(b,i,q,p,b.dataset.a));
    return;
  }
  if(type==='رتّب'){
    const selected=[];
    const renderSel=()=>{
      const box=$('arrangeSelectedV9539');
      if(!box)return;
      box.innerHTML=selected.length?selected.map((x,idx)=>`<span class="arrange-selected-chip"><b>${idx+1}</b> ${stage1EscV9418(x)}</span>`).join(''):'<span class="muted">لم تختر بعد</span>';
      const submit=$('arrangeSubmitV9539'); if(submit)submit.disabled=selected.length!==getArrangeCorrectV9539(q).length;
    };
    document.querySelectorAll('#a1 .arrange-option').forEach(btn=>{
      btn.onclick=()=>{ if(btn.disabled)return; selected.push(btn.dataset.value||btn.textContent.trim()); btn.disabled=true; btn.classList.add('picked'); renderSel(); };
    });
    const reset=$('arrangeResetV9539'); if(reset)reset.onclick=()=>{selected.length=0;document.querySelectorAll('#a1 .arrange-option').forEach(b=>{b.disabled=false;b.classList.remove('picked')});renderSel();};
    const submit=$('arrangeSubmitV9539'); if(submit)submit.onclick=()=>answerStage1(submit,i,q,p,selected.join(' | '));
    renderSel();
    return;
  }
  const input=$('stage1Input'), submit=$('stage1Submit');
  if(input){input.onfocus=()=>{input.dataset.placeholder=input.dataset.placeholder||input.placeholder;input.placeholder='';};input.onblur=()=>{if(!input.value)input.placeholder=input.dataset.placeholder||'اكتب الإجابة هنا';};input.focus();input.onkeydown=e=>{if(e.key==='Enter')submit?.click();};}
  if(submit)submit.onclick=()=>answerStage1(submit,i,q,p,input?.value||'');
}
async function answerStage1(trigger,i,q,p,selected){
  if(stage1Busy || stage1PendingAdvance)return;
  const answer=String(selected||'').trim();
  if(!answer)return;
  stage1Busy=true; stage1PendingAdvance=true;
  const qtype=stage1QuestionType(q,i);
  let ok=false;
  if(qtype==='رتّب'){
    const expected=getArrangeCorrectV9539(q).join('|');
    const got=answer.split('|').map(x=>x.trim()).filter(Boolean).join('|');
    ok=norm(got)===norm(expected);
  }else ok=norm(answer)===norm(q.answer);
  if(trigger)trigger.classList.add('stage1-selected');
  document.querySelectorAll('#a1 button,#a1 input').forEach(x=>x.disabled=true);
  const pts=ok?5:0;
  const remaining=stage1Runtime.remaining??(()=>{const secText=($('timer1')?.innerText||'07:00').split(':');return (Number(secText[0]||0)*60)+Number(secText[1]||0);})();
  const nextI=i+1; stage1LocalI=nextI; stage1LocalKey=String((team.progress?.stage1||{}).startedAt||'stage1');
  const latestStage1=Object.assign({},team.progress?.stage1||p,{i:nextI,remaining});
  if(team?.progress?.stage1)team.progress.stage1=latestStage1;
  stage1Busy=false; stage1PendingAdvance=false; showQ1();
  try{await changeScore(pts,'stage1',makeLog('اجمعوا الكنوز',q.q,answer,q.answer,ok,pts),{progress:Object.assign({},team.progress,{stage1:latestStage1})});}
  catch(e){console.error(e);} finally{stage1Busy=false;stage1PendingAdvance=false;}
}

/* ===== V9.5.40 Final requested fix: real click-to-order Stage 1 arrange ===== */
function stage1ArrangeItemsV9540(q,i){
  const raw=String(q?.answer||'').trim();
  let parts=[];
  if(Array.isArray(q?.arrangeOptions) && q.arrangeOptions.length>=4) parts=q.arrangeOptions.slice(0,4).map(String);
  else if(String(q?.arrange||'').trim()) parts=String(q.arrange).split(/\s*[|،,؛;]\s*/).filter(Boolean).slice(0,4);
  else{
    const words=raw.split(/\s+/).filter(Boolean);
    if(words.length===4) parts=words;
    else if(words.length>4){
      const size=Math.ceil(words.length/4);
      for(let x=0;x<4;x++) parts.push(words.slice(x*size,(x+1)*size).join(' '));
    }else{
      const chars=[...raw.replace(/\s+/g,'')];
      const size=Math.ceil(Math.max(chars.length,1)/4);
      for(let x=0;x<4;x++) parts.push(chars.slice(x*size,(x+1)*size).join(''));
    }
  }
  while(parts.length<4) parts.push('—');
  return parts.slice(0,4).map(x=>String(x||'—'));
}
function renderStage1ArrangeV9540(q,i){
  const items=seededShuffle(stage1ArrangeItemsV9540(q,i),`arrange-v9540|${teamName}|${i}|${q?.q||''}`);
  return `<div class="stage1-arrange-click" data-answer=""><p class="muted">اضغط الخيارات بالترتيب الصحيح، ثم اضغط تأكيد الترتيب.</p><div class="arrange-options-v9540">${items.map((x,n)=>`<button class="answer arrange-option-v9540" type="button" data-value="${String(x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}">${String(x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}</button>`).join('')}</div><div class="arrange-picked-v9540"><b>الترتيب المختار:</b><div id="arrangePickedListV9540" class="arrange-picked-list-v9540">لم يتم اختيار شيء بعد</div></div><div class="arrange-actions-v9540"><button class="btn secondary" id="arrangeResetV9540" type="button">إعادة الترتيب</button><button class="btn stage1-submit" id="stage1Submit" type="button" disabled>تأكيد الترتيب</button></div></div>`;
}
function renderStage1Input(q,i,type){
  if(type==='رتّب') return renderStage1ArrangeV9540(q,i);
  return `<div class="stage1-input-card"><input id="stage1Input" class="stage1-input" autocomplete="off" placeholder="اكتب الإجابة هنا"><button class="btn stage1-submit" id="stage1Submit" type="button">تسجيل الإجابة</button></div>`;
}
function bindStage1Answers(i,q,p,type){
  if(type==='اختر من متعدد'){
    document.querySelectorAll('#a1 .answer').forEach(b=>b.onclick=()=>answerStage1(b,i,q,p,b.dataset.a));
    return;
  }
  if(type==='رتّب'){
    const picked=[];
    const list=$('arrangePickedListV9540'), submit=$('stage1Submit'), reset=$('arrangeResetV9540');
    const refresh=()=>{
      if(list) list.innerHTML=picked.length?picked.map((x,n)=>`<span>${n+1}. ${x}</span>`).join(''):'لم يتم اختيار شيء بعد';
      if(submit) submit.disabled=picked.length!==4;
    };
    document.querySelectorAll('#a1 .arrange-option-v9540').forEach(btn=>{
      btn.onclick=()=>{
        if(btn.disabled || picked.length>=4)return;
        picked.push(btn.dataset.value||btn.textContent.trim());
        btn.disabled=true; btn.classList.add('stage1-selected');
        refresh();
      };
    });
    if(reset) reset.onclick=()=>{picked.length=0;document.querySelectorAll('#a1 .arrange-option-v9540').forEach(b=>{b.disabled=false;b.classList.remove('stage1-selected')});refresh();};
    if(submit) submit.onclick=()=>answerStage1(submit,i,q,p,picked.join(' '));
    refresh();
    return;
  }
  const input=$('stage1Input'), submit=$('stage1Submit');
  if(input){
    input.onfocus=()=>{input.dataset.placeholder=input.dataset.placeholder||input.placeholder;input.placeholder='';};
    input.onblur=()=>{if(!input.value)input.placeholder=input.dataset.placeholder||'اكتب الإجابة هنا';};
    input.focus();
    input.onkeydown=e=>{if(e.key==='Enter')submit?.click();};
  }
  if(submit)submit.onclick=()=>answerStage1(submit,i,q,p,input?.value||'');
}

/* ===== V9.5.40 enforce 15s Stage 3 choice timer on contestant selection ===== */
window.choose3 = async function(ci,i){
  const key=ci+'_'+i, ref=db.collection('stage3Locks').doc(key);
  try{
    await ensureStage3Turn();
    await db.runTransaction(async tx=>{
      const activeRef=db.collection('meta').doc('activeStage3');
      const turnRef=db.collection('meta').doc('stage3Turn');
      const active=await tx.get(activeRef);
      const turn=await tx.get(turnRef);
      const lock=await tx.get(ref);
      const activeData=active.data()||{};
      const turnData=turn.data()||{};
      if(activeData.id)throw new Error('يوجد سؤال مفتوح الآن');
      if(turnData.turnStartedAtMs && (Date.now()-Number(turnData.turnStartedAtMs))>Number(turnData.turnDuration||15)*1000)throw new Error('انتهى وقت اختيار السؤال. انتظروا الدور التالي.');
      const isMyTurn=!turnData.team || sameTeam(turnData.team,teamName) || sameTeam(turnData.teamName,teamName) || sameTeam(turnData.team,myTeamDocId());
      if(!isMyTurn)throw new Error('ليس دور فريقكم الآن');
      if(lock.exists&&lock.data().answered)throw new Error('تم استخدام السؤال');
      const ownerId=myTeamDocId();
      const ownerName=team?.name||teamName;
      const startedAtMs=Date.now();
      tx.set(ref,{team:ownerId,teamName:ownerName,answered:false,createdAt:FieldValue.serverTimestamp(),startedAtMs},{merge:true});
      tx.set(activeRef,{id:key,team:ownerId,teamName:ownerName,status:'asking',duration:15,startedAtMs,revealDone:false},{merge:true});
    });
  }catch(e){alert(e.message||'لا يمكن اختيار السؤال الآن')}
};


/* ===== V9.5.41 Final Stage 1 Arrange Fix: real click ordering, 4 equal options, correct comparison ===== */
function s1EscV9541(x){return String(x??'').replace(/[&<>\"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;'}[c]||c));}
function normalizeStageQuestionTypeV9541(t){
  const raw=String(t||'').trim(); const low=raw.toLowerCase(); const compact=raw.replace(/[\sـ]/g,'');
  if(['arrange','order','sort','رتب','رتّب'].includes(low)||compact==='رتب'||compact==='رتّب')return 'رتّب';
  if(['choice','multiple','اختر من متعدد','اختيار'].includes(low))return 'اختر من متعدد';
  if(['missing','ماذا ينقص','ماذا ينقص؟'].includes(low))return 'ماذا ينقص';
  if(['fill','blank','فراغات','أكمل الفراغات','اكمل الفراغات'].includes(low))return 'فراغات';
  return raw||'اختر من متعدد';
}
function splitArrangePartsV9541(v){return String(v||'').split(/\s*[|،,؛;\n]+\s*/).map(x=>x.trim()).filter(Boolean);}
function arrangePartsV9541(q){
  let parts=[];
  if(Array.isArray(q?.options)&&q.options.filter(Boolean).length>=4)parts=q.options.filter(Boolean).slice(0,4).map(String);
  else if(Array.isArray(q?.arrangeOptions)&&q.arrangeOptions.length>=4)parts=q.arrangeOptions.slice(0,4).map(String);
  else if(String(q?.arrange||'').trim())parts=splitArrangePartsV9541(q.arrange).slice(0,4);
  else if(splitArrangePartsV9541(q?.answer).length>=4)parts=splitArrangePartsV9541(q.answer).slice(0,4);
  else{
    const words=String(q?.answer||'').trim().split(/\s+/).filter(Boolean);
    if(words.length<=4)parts=words;
    else{const size=Math.ceil(words.length/4); for(let i=0;i<4;i++)parts.push(words.slice(i*size,(i+1)*size).join(' '));}
  }
  parts=parts.map(x=>String(x||'').trim()).filter(Boolean);
  while(parts.length<4)parts.push('—');
  return parts.slice(0,4);
}
function arrangeExpectedV9541(q){return arrangePartsV9541(q).join(' ');}
function renderStage1ArrangeV9541(q,i){
  const items=seededShuffle(arrangePartsV9541(q),`arrange-v9541|${teamName}|${i}|${q?.q||''}`);
  return `<div class="stage1-arrange-click-v9541"><p class="muted arrange-help-v9541">اضغط الخيار الأول ثم الثاني ثم الثالث ثم الرابع، وبعدها اضغط تأكيد الترتيب.</p><div class="arrange-options-v9541">${items.map(x=>`<button class="answer arrange-option-v9541" type="button" data-value="${s1EscV9541(x)}">${s1EscV9541(x)}</button>`).join('')}</div><div class="arrange-picked-v9541"><b>الترتيب المختار:</b><div id="arrangePickedListV9541" class="arrange-picked-list-v9541"><span class="muted">لم تختر بعد</span></div></div><div class="arrange-actions-v9541"><button class="btn secondary" id="arrangeResetV9541" type="button">إعادة الترتيب</button><button class="btn stage1-submit" id="stage1Submit" type="button" disabled>تأكيد الترتيب</button></div></div>`;
}
function renderStage1Input(q,i,type){
  type=normalizeStageQuestionTypeV9541(type);
  if(type==='رتّب')return renderStage1ArrangeV9541(q,i);
  return `<div class="stage1-input-card"><input id="stage1Input" class="stage1-input" autocomplete="off" placeholder="اكتب الإجابة هنا"><button class="btn stage1-submit" id="stage1Submit" type="button">تسجيل الإجابة</button></div>`;
}
function renderStage1Question(q,i,type){
  type=normalizeStageQuestionTypeV9541(type);
  if(type==='اختر من متعدد')return [...(q.options||[])].filter(Boolean).map(o=>`<button class="answer" data-a="${s1EscV9541(o)}">${s1EscV9541(o)}</button>`).join('');
  if(type==='رتّب')return renderStage1ArrangeV9541(q,i);
  return renderStage1Input(q,i,type);
}
function bindStage1Answers(i,q,p,type){
  type=normalizeStageQuestionTypeV9541(type);
  if(type==='اختر من متعدد'){
    document.querySelectorAll('#a1 .answer').forEach(b=>b.onclick=()=>answerStage1(b,i,q,p,b.dataset.a)); return;
  }
  if(type==='رتّب'){
    const picked=[], expectedCount=arrangePartsV9541(q).length;
    const list=$('arrangePickedListV9541'), submit=$('stage1Submit'), reset=$('arrangeResetV9541');
    const refresh=()=>{if(list)list.innerHTML=picked.length?picked.map((x,n)=>`<span class="arrange-picked-chip-v9541"><b>${n+1}</b>${s1EscV9541(x)}</span>`).join(''):'<span class="muted">لم تختر بعد</span>'; if(submit)submit.disabled=picked.length!==expectedCount;};
    document.querySelectorAll('#a1 .arrange-option-v9541').forEach(btn=>{btn.onclick=()=>{if(btn.disabled||picked.length>=expectedCount)return; picked.push(btn.dataset.value||btn.textContent.trim()); btn.disabled=true; btn.classList.add('stage1-selected','picked'); refresh();};});
    if(reset)reset.onclick=()=>{picked.length=0;document.querySelectorAll('#a1 .arrange-option-v9541').forEach(b=>{b.disabled=false;b.classList.remove('stage1-selected','picked')});refresh();};
    if(submit)submit.onclick=()=>answerStage1(submit,i,q,p,picked.join(' '));
    refresh(); return;
  }
  const input=$('stage1Input'), submit=$('stage1Submit');
  if(input){input.onfocus=()=>{input.dataset.placeholder=input.dataset.placeholder||input.placeholder;input.placeholder='';};input.onblur=()=>{if(!input.value)input.placeholder=input.dataset.placeholder||'اكتب الإجابة هنا';};input.focus();input.onkeydown=e=>{if(e.key==='Enter')submit?.click();};}
  if(submit)submit.onclick=()=>answerStage1(submit,i,q,p,input?.value||'');
}
async function answerStage1(trigger,i,q,p,selected){
  if(stage1Busy || stage1PendingAdvance)return;
  const answer=String(selected||'').trim(); if(!answer)return;
  stage1Busy=true; stage1PendingAdvance=true;
  const qtype=normalizeStageQuestionTypeV9541(q?.type||STAGE1_TYPES[i%STAGE1_TYPES.length]||'اختر من متعدد');
  const expected=qtype==='رتّب'?arrangeExpectedV9541(q):String(q.answer||'');
  const ok=norm(answer)===norm(expected);
  if(trigger)trigger.classList.add('stage1-selected');
  document.querySelectorAll('#a1 button,#a1 input').forEach(x=>x.disabled=true);
  const pts=ok?5:0;
  const remaining=stage1Runtime.remaining??(()=>{const secText=($('timer1')?.innerText||'07:00').split(':');return (Number(secText[0]||0)*60)+Number(secText[1]||0);})();
  const nextI=i+1; stage1LocalI=nextI; stage1LocalKey=String((team.progress?.stage1||{}).startedAt||'stage1');
  const latestStage1=Object.assign({},team.progress?.stage1||p,{i:nextI,remaining});
  if(team?.progress?.stage1)team.progress.stage1=latestStage1;
  stage1Busy=false; stage1PendingAdvance=false; showQ1();
  try{await changeScore(pts,'stage1',makeLog('اجمعوا الكنوز',q.q,answer,expected,ok,pts),{progress:Object.assign({},team.progress,{stage1:latestStage1})});}
  catch(e){console.error(e);} finally{stage1Busy=false;stage1PendingAdvance=false;}
}


/* ===== V9.5.47 Contestant fixes ===== */
(function(){
  'use strict';
  function escH(v){return String(v??'').replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[m]));}
  window.render4 = render4 = function(){
    const live=stage4LiveV95 || {status:'waiting',index:team?.progress?.stage4?.i||0};
    const idx=Number(live.index||0);
    const q=DATA.stage4?.[idx];
    const p=team.progress?.stage4||{i:0,streak:0};
    if(!q){ return finishAll(); }
    $('count4').innerText=`سؤال ${idx+1} من ${DATA.stage4.length}`;
    if($('stage4Type')) $('stage4Type').innerText=stage4QuestionType(q);
    $('streak').innerText='متتالية: '+(p.streak||0);
    $('progress4').style.width=(idx/DATA.stage4.length*100)+'%';
    const left=liveTimeLeftSeconds(live);
    const asking=live.status==='asking' && left>0;
    const roundId='stage4_'+idx+'_'+String(live.startedAtMs||'manual');
    const answered=teamLiveAnswer('stage4',roundId);
    if(!live.startedAtMs || live.status==='waiting'){
      $('q4').innerHTML=`<div class="stage4-wait-card"><h3>بانتظار بداية المرحلة الرابعة</h3><p>لن يظهر السؤال إلا بعد أن يضغط الميسر زر <b>بداية المرحلة</b>.</p></div>`;
      $('a4').innerHTML='<div class="stage4-wait-card"><h3>انتظروا بداية السؤال من لوحة الميسر</h3><p>عند بدء السؤال ستظهر خانة الإجابة والوقت هنا.</p></div>';
      clearInterval(stage4LiveTimerV95);
      return;
    }
    $('q4').innerHTML=`${escH(q.q)}<div class="stage4-live-meta"><span class="timer ${left<=5?'timer-danger':''}" id="stage4LiveTimer">${asking?left:0}s</span></div>`;
    clearInterval(stage4LiveTimerV95);
    stage4LiveTimerV95=setInterval(()=>{ if(team?.current!=='stage4'){ clearInterval(stage4LiveTimerV95); return; } const el=$('stage4LiveTimer'); if(el&&stage4LiveV95){ const l=liveTimeLeftSeconds(stage4LiveV95); el.textContent=(stage4LiveV95.status==='asking'?l:0)+'s'; el.classList.toggle('timer-danger',l<=5); if(l<=0) render4(); } },500);
    if(answered){ $('a4').innerHTML=`<div class="stage4-wait-card"><h3>تم تسجيل إجابتكم</h3><p>إجابتكم: <b>${escH(answered.answer)}</b></p><span class="badge green">انتظروا عرض النتائج</span></div>`; return; }
    if(!asking){ $('a4').innerHTML='<div class="stage4-wait-card"><h3>انتهى وقت الإجابة</h3><p>انتظروا عرض الإجابات على شاشة الجمهور.</p></div>'; return; }
    $('a4').innerHTML=`<div class="stage4-input-card"><input id="stage4LiveAnswer" placeholder="اكتب إجابتك هنا"><button class="btn" id="stage4SendBtn">إرسال الإجابة</button><button class="btn secondary" id="stage4SkipBtn">تخطي</button></div>`;
    $('stage4SendBtn').onclick=()=>submitStage4LiveAnswer(false);
    $('stage4SkipBtn').onclick=()=>submitStage4LiveAnswer(true);
  };
})();


/* ===== V9.5.49 final arrange renderer ===== */
(function(){
  'use strict';
  if(typeof renderStage1ArrangeV9541==='function'){
    window.renderStage1ArrangeV9541 = renderStage1ArrangeV9541 = function(q,i){
      const items=seededShuffle(arrangePartsV9541(q),`arrange-v9549|${teamName}|${i}|${q?.q||''}`);
      return `<div class="stage1-arrange-click-v9549"><p class="muted arrange-help-v9549">اضغط الخيار الأول ثم الثاني ثم الثالث ثم الرابع، وبعدها اضغط تأكيد الترتيب.</p><div class="arrange-options-v9549">${items.map(x=>`<button class="answer arrange-option-v9541 arrange-option-v9549" type="button" data-value="${s1EscV9541(x)}">${s1EscV9541(x)}</button>`).join('')}</div><div class="arrange-picked-v9549"><b>الترتيب المختار:</b><div id="arrangePickedListV9541" class="arrange-picked-list-v9541 arrange-picked-list-v9549"><span class="muted">لم تختر بعد</span></div></div><div class="arrange-actions-v9549"><button class="btn secondary" id="arrangeResetV9541" type="button">إعادة الترتيب</button><button class="btn stage1-submit" id="stage1Submit" type="button" disabled>تأكيد الترتيب</button></div></div>`;
    };
  }
})();


/* ===== V9.5.50 Deep fix: single final Stage 1 arrange renderer ===== */
function renderStage1ArrangeV9550(q,i){
  const parts=(typeof arrangePartsV9541==='function'?arrangePartsV9541(q):stage1ArrangeItemsV9540(q,i)).slice(0,4);
  const items=(typeof seededShuffle==='function'?seededShuffle(parts,`arrange-v9550|${teamName}|${i}|${q?.q||''}`):parts);
  const esc=(typeof s1EscV9541==='function')?s1EscV9541:(x=>String(x??''));
  return `<div class="stage1-arrange-v9550">
    <p class="arrange-help-v9550">اضغط الخيار الأول ثم الثاني ثم الثالث ثم الرابع، وبعدها اضغط تأكيد الترتيب.</p>
    <div class="arrange-options-v9550">${items.map(x=>`<button class="answer arrange-option-v9550" type="button" data-value="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <div class="arrange-picked-v9550"><b>الترتيب المختار:</b><div id="arrangePickedListV9550" class="arrange-picked-list-v9550"><span class="muted">لم تختر بعد</span></div></div>
    <div class="arrange-action-bar-v9550"><button class="btn secondary arrange-reset-v9550" id="arrangeResetV9550" type="button">إعادة الترتيب</button><button class="btn stage1-submit arrange-submit-v9550" id="stage1Submit" type="button" disabled>تأكيد الترتيب</button></div>
  </div>`;
}
function renderStage1Input(q,i,type){
  type=(typeof normalizeStageQuestionTypeV9541==='function'?normalizeStageQuestionTypeV9541(type):type);
  if(type==='رتّب') return renderStage1ArrangeV9550(q,i);
  return `<div class="stage1-input-card"><input id="stage1Input" class="stage1-input" autocomplete="off" placeholder="اكتب الإجابة هنا"><button class="btn stage1-submit" id="stage1Submit" type="button">تسجيل الإجابة</button></div>`;
}
function renderStage1Question(q,i,type){
  type=(typeof normalizeStageQuestionTypeV9541==='function'?normalizeStageQuestionTypeV9541(type):type);
  const esc=(typeof s1EscV9541==='function')?s1EscV9541:(x=>String(x??''));
  if(type==='اختر من متعدد') return [...(q.options||[])].filter(Boolean).map(o=>`<button class="answer" data-a="${esc(o)}">${esc(o)}</button>`).join('');
  if(type==='رتّب') return renderStage1ArrangeV9550(q,i);
  return renderStage1Input(q,i,type);
}
function bindStage1Answers(i,q,p,type){
  type=(typeof normalizeStageQuestionTypeV9541==='function'?normalizeStageQuestionTypeV9541(type):type);
  if(type==='اختر من متعدد'){
    document.querySelectorAll('#a1 .answer').forEach(b=>b.onclick=()=>answerStage1(b,i,q,p,b.dataset.a));
    return;
  }
  if(type==='رتّب'){
    const expected=(typeof arrangePartsV9541==='function'?arrangePartsV9541(q):stage1ArrangeItemsV9540(q,i)).slice(0,4);
    const picked=[];
    const esc=(typeof s1EscV9541==='function')?s1EscV9541:(x=>String(x??''));
    const list=document.getElementById('arrangePickedListV9550');
    const submit=document.getElementById('stage1Submit');
    const reset=document.getElementById('arrangeResetV9550');
    const refresh=()=>{
      if(list) list.innerHTML=picked.length?picked.map((x,n)=>`<span class="arrange-picked-chip-v9550"><b>${n+1}</b>${esc(x)}</span>`).join(''):'<span class="muted">لم تختر بعد</span>';
      if(submit) submit.disabled=picked.length!==expected.length;
    };
    document.querySelectorAll('#a1 .arrange-option-v9550').forEach(btn=>{
      btn.onclick=()=>{ if(btn.disabled||picked.length>=expected.length)return; picked.push(btn.dataset.value||btn.textContent.trim()); btn.disabled=true; btn.classList.add('stage1-selected','picked'); refresh(); };
    });
    if(reset) reset.onclick=()=>{ picked.length=0; document.querySelectorAll('#a1 .arrange-option-v9550').forEach(b=>{b.disabled=false;b.classList.remove('stage1-selected','picked')}); refresh(); };
    if(submit) submit.onclick=()=>answerStage1(submit,i,q,p,picked.join(' '));
    refresh();
    return;
  }
  const input=document.getElementById('stage1Input'), submit=document.getElementById('stage1Submit');
  if(input){input.onfocus=()=>{input.dataset.placeholder=input.dataset.placeholder||input.placeholder;input.placeholder='';};input.onblur=()=>{if(!input.value)input.placeholder=input.dataset.placeholder||'اكتب الإجابة هنا';};input.focus();input.onkeydown=e=>{if(e.key==='Enter')submit?.click();};}
  if(submit)submit.onclick=()=>answerStage1(submit,i,q,p,input?.value||'');
}

/* ===== V9.5.54 CLEAN FINAL: no contestant correctness/score feedback ===== */
(function(){
  'use strict';
  window.showScorePop = showScorePop = function(){ return; };
  document.addEventListener('click',()=>{ setTimeout(()=>{document.querySelectorAll('.answer.correct,.answer.wrong,.match-left.correct,.match-right.correct,.match-left.wrong,.match-right.wrong').forEach(el=>{el.classList.remove('correct','wrong');el.classList.add('answer-locked');});},0); }, true);
})();

/* ===== V9.5.55 FINAL: contestant never sees correctness/points after stage 3/4 answers ===== */
(function(){
  'use strict';
  window.showScorePop = showScorePop = function(){ return; };
  function safe(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[m]));}
  if(typeof renderActive3==='function'){
    window.renderActive3 = renderActive3 = function(){
      const box=$('stage3Box'), answers=$('a3'), meta=$('stage3Meta'), question=$('q3'), note=$('stage3OwnerNote');
      if(!box||!answers||!meta||!question||!note)return;
      const info=stage3CurrentQuestion();
      if(!activeStage3||!activeStage3.id||!info||stage3Locks[activeStage3.id]?.answered){box.classList.add('hidden');setStage3ActiveState(false);return;}
      const owner=activeStage3.team;
      const ownerDisplay=activeStage3.teamName||teamDisplayName(owner);
      const isOwner=sameTeam(owner,teamName);
      const roundId=activeStage3RoundId();
      const answered=teamLiveAnswer('stage3',roundId);
      const left=liveTimeLeftSeconds(activeStage3);
      const locked=left<=0 || activeStage3.status==='locked' || activeStage3.status==='revealing' || activeStage3.status==='paused';
      box.classList.remove('hidden');
      setStage3ActiveState(true);
      meta.innerText=`${info.cat.cat} - ${info.level} | صاحب السؤال: ${ownerDisplay}`;
      question.innerText=info.text;
      note.innerHTML=`<span class="timer ${left<=5?'timer-danger':''}" id="stage3LiveTimer">${left}s</span> ` + (isOwner?'هذا سؤالكم: لا يمكن التخطي.':'أجيبوا خلال الوقت المحدد. تخطي الإجابة متاح للفرق غير صاحبة السؤال.');
      clearInterval(stage3AudienceTimerV95);
      stage3AudienceTimerV95=setInterval(()=>{if(team?.current!=='stage3'){clearInterval(stage3AudienceTimerV95);return;} const el=$('stage3LiveTimer'); if(el&&activeStage3){const l=liveTimeLeftSeconds(activeStage3); el.textContent=l+'s'; el.classList.toggle('timer-danger',l<=5); if(l<=0)renderActive3();}},500);
      if(answered){answers.innerHTML=`<p class="badge green">تم تسجيل إجابة فريقكم. انتظروا إعلان النتائج على شاشة الجمهور.</p>`;return;}
      if(locked){answers.innerHTML='<p class="badge">انتهى وقت الإجابة. انتظروا إعلان النتائج على شاشة الجمهور.</p>';return;}
      let opts=[info.correct,'يسوع','موسى','داود','بطرس','بولس','نوح'].filter((v,i,a)=>a.indexOf(v)===i).slice(0,4);
      if(!opts.includes(info.correct))opts[0]=info.correct;
      answers.innerHTML=seededShuffle(opts,`${roundId}|opts`).map(o=>`<button class="answer" data-a="${safe(o)}">${safe(o)}</button>`).join('')+(isOwner?'':"<button class='btn secondary skip-stage3' id='skip3Btn'>تخطي الإجابة</button>");
      const skipBtn=document.getElementById('skip3Btn');
      if(skipBtn)skipBtn.onclick=()=>skip3(info.key);
      document.querySelectorAll('#a3 .answer').forEach(b=>b.onclick=()=>answer3(info.key,b));
    };
  }
  if(typeof render4==='function'){
    const previousRender4 = render4;
    window.render4 = render4 = function(){
      previousRender4();
      try{
        const live=stage4LiveV95 || {};
        const idx=Number(live.index||0);
        const roundId='stage4_'+idx+'_'+String(live.startedAtMs||'manual');
        const answered=teamLiveAnswer('stage4',roundId);
        if(answered && $('a4')){
          $('a4').innerHTML=`<div class="stage4-wait-card"><h3>تم تسجيل إجابتكم</h3><p>انتظروا إعلان النتائج على شاشة الجمهور.</p></div>`;
        }
      }catch(e){}
    };
  }
})();
