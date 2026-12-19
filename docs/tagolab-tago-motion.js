"use strict";

/** The guide supplies goals; a single body texture moves towards them each frame. */
async function mountTagoMotion(actor, guide, image){
  if(typeof makeTagoMesh!=="function" || !actor || !guide)return false;
  const canvas=actor.querySelector(".tago-live-canvas");
  if(!canvas)return false;

  const mesh=await makeTagoMesh(canvas,image);
  if(!mesh)return false;
  const gaussian=(x,y,cx,cy,sx,sy)=>Math.exp(-.5*(((x-cx)/sx)**2+((y-cy)/sy)**2));
  const ramp=(x,lo,hi)=>{const u=Math.min(1,Math.max(0,(x-lo)/(hi-lo)));return u*u*(3-2*u);};
  // Landmark weights are fixed for the single atlas cell. Reuse them on every draw.
  const cached=new Map();
  const keyOf=(x,y)=>Math.round(y*65535)*65536+Math.round(x*65535);
  function weights(x,y){
    const key=keyOf(x,y);
    if(cached.has(key))return cached.get(key);
    const body=1-ramp(y,.53,.97), head=(1-ramp(y,.186,.25))*ramp(y,.015,.07);
    const out={
      body, head, slim:(1-.99*head)*ramp(y,.18,.40), rise:1-ramp(y,.49,.970),
      shoulder:gaussian(x,y,.50,.257,.187,.084)*(1-head),
      belly:gaussian(x,y,.52,.446,.146,.149),
      wrist:gaussian(x,y,.458,.343,.079,.072)*(1-ramp(x,.49,.58)),
      elbow:gaussian(x,y,.369,.372,.065,.094)*(1-ramp(x,.43,.55)),
      book:gaussian(x,y,.609,.39,.102,.083)*ramp(x,.45,.565),
      shin:gaussian(x,y,.51,.68,.16,.102)*(1-ramp(y,.74,.97)),
      lidL:gaussian(x,y,.481,.113,.027,.009),
      lidR:gaussian(x,y,.533,.114,.027,.009)
    };
    cached.set(key,out);return out;
  }

  let elapsed=0, previous=0, raf=0, lastDraw=-Infinity, destroyed=false, visible=true, cleanup=[];
  const state={write:0,think:0,rest:0,stretch:0,shift:0,cheer:0,wave:0,point:0,cap:0};
  let side=1,sway=0,lift=0,bodyDrop=0,angle=0,headLift=0,penX=0,penY=0,bookRot=0,blink=0,chest=0,leg=0;
  const media=matchMedia("(prefers-reduced-motion: reduce)");
  const frequency=mesh.kind==="software"?36:60;
  const intro=document.querySelector(".tagolab-intro");
  const allowed=()=>!document.hidden&&!guide.hidden&&guide.dataset.motion!=="off"&&!media.matches&&visible&&(!intro||intro.hidden);

  function solve(dt){
    const gesture=actor.dataset.gesture;
    const writing=actor.dataset.writing==="true";
    const mood=guide.dataset.tone;
    const next={
      write:writing&&gesture!=="celebrate"?1:0,
      think:!writing&&(gesture==="think"||mood==="wait")?1:0,
      rest:!writing&&gesture==="rest"?1:0, stretch:gesture==="stretch"?1:0,
      shift:gesture==="shift"?1:0, cheer:gesture==="celebrate"?1:0,
      wave:gesture==="wave"?1:0, point:gesture==="point"?1:0, cap:gesture==="cap"?1:0
    };
    for(const k of Object.keys(state))state[k]+=(next[k]-state[k])*(1-Math.exp(-dt/(k==="write"?.13:.25)));
    const t=elapsed;
    side+=( (guide.dataset.side==="left"?-1:1)-side)*(1-Math.exp(-dt/.26));
    const breath=.65*Math.sin(t*1.68)+.35*Math.sin(t*2.06+.7);
    const journal=Math.sin(t*15.0)+.19*Math.sin(t*23.4);
    sway=.0086*Math.sin(t*1.07)+.0031*Math.sin(t*2.04) + side*(.023*state.shift-.007*state.wave) + .007*state.rest;
    lift=.007*breath + .009*state.stretch + .011*state.cheer;
    bodyDrop=.022*state.rest + .0055*state.write;
    chest=.007*breath + .009*state.stretch;
    angle=.014*Math.sin(t*1.02+.24) -.072*state.think + .074*state.rest - .028*state.write
      + .036*state.cheer*Math.sin(t*5.0) -.047*state.cap + .027*state.point*side;
    headLift=-.007*state.think + .014*state.rest + .012*state.write + .003*Math.sin(t*2.1)
      + .0040*state.write*Math.sin(t*3.0);
    penX=state.write*(.008*journal+.017) - .020*state.wave*Math.sin(t*7.6) + .020*state.point*side - .020*state.cheer;
    penY=state.write*(.004*journal+.002) -.034*state.think -.054*state.cheer -.065*state.cap -.059*state.wave -.017*state.point
      -.007*state.stretch + .009*state.rest;
    bookRot=.015*state.write + .045*state.rest - .019*state.cheer;
    leg=.0048*Math.sin(t*1.4) + .0052*state.rest - .003*state.stretch;
    // Brief blinks at staggered intervals, only over the eyes of the source face.
    const k=Math.floor(t/4.65), phase=t-4.65*k;
    const offset=1.08+(k%4)*.66;
    blink=Math.max(0,1-Math.abs((phase-offset)/.108))*(1-.35*state.write);
  }
  const point=[0,0];
  function deform(x,y){
    const w=weights(x,y);
    const hx=x-.509,hy=y-.212;
    const bx=x-.594,by=y-.391;
    // The ankles stay anchored; the wrist, notebook, chest and head have independent motion.
    const dx=-(x-.51)*(.070*w.slim) + sway*w.body+(Math.cos(angle)*hx-Math.sin(angle)*hy-hx)*w.head
      + penX*w.wrist+penX*.32*w.elbow-bookRot*by*w.book + leg*w.shin;
    const dy=-.017*w.rise+(-lift+bodyDrop)*w.body+chest*(y-.423)*w.belly-.52*chest*w.shoulder
      + ((Math.sin(angle)*hx+Math.cos(angle)*hy)-hy+headLift)*w.head
      + penY*w.wrist+penY*.32*w.elbow+bookRot*bx*w.book
      - blink*.58*((y-.113)*w.lidL+(y-.114)*w.lidR);
    point[0]=x+dx;point[1]=y+dy;return point;
  }
  function still(x,y){
    const w=weights(x,y);
    point[0]=x-(x-.51)*(.070*w.slim);point[1]=y-.017*w.rise;
    return point;
  }
  function loop(now){
    raf=0;
    if(destroyed||!allowed())return;
    if(now-lastDraw>=1000/frequency-1.4){
      const dt=Math.min(.05,previous ? (now-previous)/1000 : 1/60);
      previous=now;lastDraw=now;elapsed+=dt;
      solve(dt);
      mesh.frame(deform);
    }
    raf=requestAnimationFrame(loop);
  }
  function pauseLoop(repaint=false){
    cancelAnimationFrame(raf);raf=0;previous=0;lastDraw=-Infinity;
    if(repaint&&!document.hidden&&!destroyed)mesh.frame(still);
  }
  function sync(){
    if(destroyed)return;
    if(!allowed()){pauseLoop(!guide.hidden);return;}
    if(!raf)raf=requestAnimationFrame(loop);
  }
  const track=new MutationObserver(sync);
  track.observe(guide,{attributes:true,attributeFilter:["hidden","data-motion"]});
  if(intro)track.observe(intro,{attributes:true,attributeFilter:["hidden"]});
  document.addEventListener("visibilitychange",sync);
  media.addEventListener?.("change",sync);
  cleanup.push(()=>track.disconnect(),()=>document.removeEventListener("visibilitychange",sync),()=>media.removeEventListener?.("change",sync));
  if(typeof IntersectionObserver==="function"){
    const watch=new IntersectionObserver(records=>{visible=records.some(r=>r.isIntersecting);sync();});
    watch.observe(canvas);cleanup.push(()=>watch.disconnect());
  }
  if(typeof ResizeObserver==="function"){
    const resize=new ResizeObserver(()=>{
      if(!destroyed){mesh.resize?.();mesh.frame(allowed()?deform:still);sync();}
    });
    resize.observe(canvas);cleanup.push(()=>resize.disconnect());
  }
  function fallback(){
    if(destroyed)return;
    destroyed=true;pauseLoop();cleanup.forEach(fn=>fn());cleanup=[];
    canvas.removeEventListener("webglcontextlost",fallback);
    delete actor.dataset.mesh;delete actor.dataset.motionEngine;
    mesh.destroy();
  }
  canvas.addEventListener("webglcontextlost",fallback,{once:true});
  window.addEventListener("pagehide",event=>{if(!event.persisted)fallback();else pauseLoop();});
  window.addEventListener("pageshow",sync);
  mesh.frame(still);
  actor.dataset.mesh="continuous";actor.dataset.motionEngine=mesh.kind;
  sync();
  return true;
}
