"use strict";

(() => {
  const intro=document.querySelector(".tagolab-intro"), card=intro?.querySelector(".tagolab-saludo-tago");
  if(!intro||!card)return;
  const image=card.querySelector("img"),canvas=card.querySelector("canvas");
  const media=matchMedia("(prefers-reduced-motion: reduce)");
  let mesh=null,raf=0,start=0,drawn=-Infinity,pending=false,unavailable=false;
  const gauss=(x,y,cx,cy,sx,sy)=>Math.exp(-.5*(((x-cx)/sx)**2+((y-cy)/sy)**2));
  const ramp=(x,lo,hi)=>{const u=Math.min(1,Math.max(0,(x-lo)/(hi-lo)));return u*u*(3-2*u);};
  const weights=new Map(),point=[0,0];
  let palmPhase=0,shoulderPhase=0,headPhase=0;
  function deform(x,y){
    const key=Math.round(x*65535)+65536*Math.round(y*65535);
    let w=weights.get(key);
    if(!w){
      w={
        palm:gauss(x,y,.283,.192,.119,.118)*(1-ramp(x,.325,.41)),
        shoulder:gauss(x,y,.325,.326,.100,.09)*(1-ramp(x,.34,.48)),
        head:gauss(x,y,.477,.136,.099,.111)*(1-ramp(y,.17,.31)),
        calf:gauss(x,y,.513,.816,.198,.12)*ramp(y,.61,.77),
        slim:ramp(y,.25,.51)
      };weights.set(key,w);
    }
    const ax=x-.279,ay=y-.358; // pivot beside the raised elbow
    const rotatedX=Math.cos(palmPhase)*ax-Math.sin(palmPhase)*ay-ax;
    const rotatedY=Math.sin(palmPhase)*ax+Math.cos(palmPhase)*ay-ay;
    point[0]=x+rotatedX*w.palm+shoulderPhase*w.shoulder-(x-.49)*(.041*w.slim)
      +headPhase*(y-.21)*w.head+.004*Math.sin(headPhase*9)*w.calf;
    point[1]=y+rotatedY*w.palm+headPhase*(x-.46)*w.head+.004*shoulderPhase*w.calf;
    return point;
  }
  function stop(){
    cancelAnimationFrame(raf);raf=0;start=0;drawn=-Infinity;
    if(mesh){mesh.destroy();mesh=null;}
    delete card.dataset.animado;
  }
  function frame(now){
    raf=0;
    if(intro.hidden||media.matches||document.hidden){stop();return;}
    if(!start)start=now;
    if(now-drawn>=(mesh.kind==="software"?25:15)){
      const t=(now-start)/1000,welcoming=ramp(t,2.15,2.75)*(1-ramp(t,4.92,5.77));
      palmPhase=(Math.sin((t-2.16)*9.6)*.197+Math.sin((t-2.16)*4.8)*.046)*welcoming;
      shoulderPhase=Math.sin(t*3.1)*.0082*welcoming;
      headPhase=(Math.sin(t*3.0)*.074+.025)*welcoming;
      mesh.frame(deform);drawn=now;
    }
    raf=requestAnimationFrame(frame);
  }
  async function sync(){
    if(intro.hidden||media.matches||document.hidden){card.hidden=true;stop();return;}
    if(!image.complete||!image.naturalWidth||unavailable)return;
    card.hidden=false;
    if(mesh||pending||typeof makeTagoMesh!=="function")return;
    pending=true;
    try{
      const built=await makeTagoMesh(canvas,image,true);
      if(!built){unavailable=true;return;}
      if(intro.hidden||media.matches||document.hidden){built.destroy();return;}
      mesh=built;mesh.frame(deform);card.dataset.animado="si";
      raf=requestAnimationFrame(frame);
    }catch{unavailable=true;}
    finally{pending=false;}
  }
  const changes=new MutationObserver(sync);
  changes.observe(intro,{attributes:true,attributeFilter:["hidden"]});
  if(typeof ResizeObserver==="function"){
    const resize=new ResizeObserver(()=>{if(mesh){mesh.resize?.();mesh.frame(deform);}});
    resize.observe(canvas);
  }
  image.addEventListener("load",sync);
  image.addEventListener("error",()=>{card.hidden=true;stop();});
  canvas.addEventListener("webglcontextlost",()=>{unavailable=true;stop();});
  document.addEventListener("visibilitychange",sync);
  media.addEventListener?.("change",sync);
  window.addEventListener("pagehide",stop);
  void sync();
})();
