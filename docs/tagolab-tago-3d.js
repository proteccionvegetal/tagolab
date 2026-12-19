"use strict";

// Geometry and material palette exported from Blender. Browser rendering has no external dependencies.
const mountTago3D=(()=>{
  let modelPromise;
  async function model(){
    const r=await fetch("tagolab-tago-figura.bin?v=7");
    if(!r.ok)throw new Error("Modelo no disponible");
    const decoded=r.body.pipeThrough(new DecompressionStream("gzip"));
    const src=await new Response(decoded).json();
    const rgb=src.palette.map(s=>[0,2,4].map(i=>parseInt(s.slice(i,i+2),16)/255));
    let offset=0, indices=[];
    const parts=src.parts.map(([name,parent,pivot,v,f])=>{
      const first=offset,indexStart=indices.length;offset+=v.length/7;
      for(const i of f)indices.push(first+i);
      return {name,parent,pivot,data:Float32Array.from(v),first,indexStart,indexCount:f.length};
    });
    return {rgb,parts,indices:Uint16Array.from(indices),count:offset,writing:src.writing};
  }
  const eye=()=>[1,0,0,0,1,0,0,0,1];
  const trs=(x,y,z,sx=1,sy=1,sz=1)=>{
    const cx=Math.cos(x),cy=Math.cos(y),cz=Math.cos(z),a=Math.sin(x),b=Math.sin(y),c=Math.sin(z);
    return [cy*cz*sx,(a*b*cz-cx*c)*sy,(cx*b*cz+a*c)*sz,cy*c*sx,(a*b*c+cx*cz)*sy,(cx*b*c-a*cz)*sz,-b*sx,a*cy*sy,cx*cy*sz];
  };
  const vec=(m,p)=>[m[0]*p[0]+m[1]*p[1]+m[2]*p[2],m[3]*p[0]+m[4]*p[1]+m[5]*p[2],m[6]*p[0]+m[7]*p[1]+m[8]*p[2]];
  const mul=(a,b)=>Array.from({length:9},(_,i)=>{
    const k=Math.floor(i/3)*3,j=i%3;
    return a[k]*b[j]+a[k+1]*b[j+3]+a[k+2]*b[j+6];
  });
  const plus=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const scale3=(a,b)=>[a[0]*b,a[1]*b,a[2]*b];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const length=a=>Math.hypot(...a);
  const unit=a=>scale3(a,1/Math.max(length(a),.00001));
  const lerp3=(a,b,v)=>a.map((x,i)=>x+(b[i]-x)*v);
  function align(from,to){
    const a=unit(from),b=unit(to),c=dot(a,b),v=cross(a,b);
    if(c>.999999)return eye();
    const [x,y,z]=v,k=1/Math.max(.0001,1+c);
    return [1-(y*y+z*z)*k,-z+x*y*k,y+x*z*k,z+x*y*k,1-(x*x+z*z)*k,-x+y*z*k,-y+x*z*k,x+y*z*k,1-(x*x+y*y)*k];
  }
  function reach(shoulder,elbow,wrist,target){
    const [am,a]=shoulder,[em,e]=elbow,[wm,w]=wrist;
    const L=length(sub(e,a)),R=length(sub(w,e));
    const axis=unit(sub(target,a)),d=clamp(length(sub(target,a)),Math.abs(L-R)+.004,L+R-.005);
    const q=(L*L-R*R+d*d)/(2*d);
    const side=unit(sub(sub(e,a),scale3(axis,dot(sub(e,a),axis))));
    const bent=plus(plus(a,scale3(axis,q)),scale3(side,Math.sqrt(Math.max(.00001,L*L-q*q))));
    const at=plus(a,scale3(axis,d));
    shoulder[0]=mul(align(sub(e,a),sub(bent,a)),am);
    elbow[0]=mul(align(sub(w,e),sub(at,bent)),em);
    elbow[1]=bent;wrist[1]=at;
  }
  const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n));
  const mix=(a,b,k)=>a+(b-a)*k;
  function webgl(canvas,indices){
    const gl=canvas.getContext("webgl",{alpha:true,antialias:true,depth:true,premultipliedAlpha:false,preserveDrawingBuffer:false});
    if(!gl)throw Error("WebGL no disponible");
    function shader(type,source){
      const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      return s;
    }
    const p=gl.createProgram(),vs=shader(gl.VERTEX_SHADER,
      "attribute vec3 xyz; attribute vec3 tint; varying vec3 rgb; void main(){rgb=tint;gl_Position=vec4(xyz,1.);}");
    const fs=shader(gl.FRAGMENT_SHADER,"precision mediump float; varying vec3 rgb; void main(){gl_FragColor=vec4(rgb,1.);}");
    gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);gl.deleteShader(vs);gl.deleteShader(fs);
    const vb=gl.createBuffer(), ib=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,vb);
    for(const [name,offset] of [["xyz",0],["tint",12]]){
      const n=gl.getAttribLocation(p,name);
      gl.enableVertexAttribArray(n);
      gl.vertexAttribPointer(n,3,gl.FLOAT,false,24,offset);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
    return v=>{
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.bufferData(gl.ARRAY_BUFFER,v,gl.DYNAMIC_DRAW);
      gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
    };
  }
  function software(canvas,indices){
    const ctx=canvas.getContext("2d",{alpha:true});
    if(!ctx)throw Error("Dibujo no disponible");
    let image,depth,positions;
    return v=>{
      const w=canvas.width,h=canvas.height;
      if(!image||image.width!==w||image.height!==h){
        image=ctx.createImageData(w,h);
        depth=new Float32Array(w*h);
        positions=new Float32Array(v.length);
      }
      const pixels=image.data;pixels.fill(0);depth.fill(1);
      for(let i=0;i<v.length;i+=6){
        positions[i]=(1+v[i])*w/2;positions[i+1]=(1-v[i+1])*h/2;
      }
      // Real depth buffer rather than painter-style overlapping triangle edges.
      for(let i=0;i<indices.length;i+=3){
        const a=indices[i]*6,b=indices[i+1]*6,c=indices[i+2]*6;
        const ax=positions[a],ay=positions[a+1], bx=positions[b],by=positions[b+1], cx=positions[c],cy=positions[c+1];
        const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
        if(det>=-1e-6)continue;
        const xmin=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)), xmax=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5));
        const ymin=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)), ymax=Math.min(h-1,Math.floor(Math.max(ay,by,cy)-.5));
        if(xmax<xmin||ymax<ymin)continue;
        const dx1=(by-cy)/det,dy1=(cx-bx)/det, dx2=(cy-ay)/det,dy2=(ax-cx)/det;
        for(let y=ymin;y<=ymax;y++){
          let wa=dx1*(xmin+.5-cx)+dy1*(y+.5-cy),wb=dx2*(xmin+.5-cx)+dy2*(y+.5-cy);
          let p=y*w+xmin;
          for(let x=xmin;x<=xmax;x++,wa+=dx1,wb+=dx2,p++){
            const wc=1-wa-wb;
            if(wa<-.00003||wb<-.00003||wc<-.00003)continue;
            const z=wa*v[a+2]+wb*v[b+2]+wc*v[c+2];
            if(z>=depth[p])continue;
            depth[p]=z;const k=p*4;
            for(let ch=0;ch<3;ch++)pixels[k+ch]=255*(wa*v[a+3+ch]+wb*v[b+3+ch]+wc*v[c+3+ch]);
            pixels[k+3]=255;
          }
        }
      }
      ctx.putImageData(image,0,0);
    };
  }
  return async function mount(actor,guide,original){
    modelPromise ||= model();
    const modelData=await modelPromise;
    const {parts,rgb,count,indices,writing}=modelData;
    const partId=Object.fromEntries(parts.map(({name},i)=>[name,i]));
    let wasWriting=false, writingStart=0, inkVisible=0;
    let canvas=original,draw,engine="webgl",native=null;
    function cpu(){
      const replacement=canvas.cloneNode();
      canvas.replaceWith(replacement);canvas=replacement;
      draw=software(canvas,indices);
      engine="canvas";
    }
    if(typeof tagoThreeRenderer==="function"){
      try{native=await tagoThreeRenderer(canvas,modelData);engine=native.engine;actor.dataset.blenderClips=String(native.clips);}
      catch{
        // A partially initialized WebGL2 context cannot be reused as WebGL1/2D.
        const replacement=canvas.cloneNode();canvas.replaceWith(replacement);canvas=replacement;
      }
    }
    if(!native)try{draw=webgl(canvas,indices);}catch{cpu();}
    const output=new Float32Array(count*6),poses=[];
    const act=typeof createTagoPerformance==="function"?createTagoPerformance():null;
    const choreography=typeof createTagoChoreography==="function"?createTagoChoreography():null;
    let raf=0,prior=performance.now(),lastDraw=-Infinity,time=0,working=true,gesture="",gTime=0,
      speaking=false,sTime=0,wordTime=0,word="",yaw=-.14,pitch=0,drive=0,blink=0,jaw=0,wide=1,hover=false,visible=true,drewStatic=false;
    canvas.addEventListener("webglcontextlost",e=>{
      e.preventDefault();
      try{native?.dispose();native=null;delete actor.dataset.blenderClips;cpu();actor.dataset.engine=engine;drewStatic=false;wake();}
      catch{working=false;delete actor.dataset.figure;}
    },{once:true});
    const launch=actor.closest("button");
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    let cursor=null,gazeYaw=0,gazePitch=0,gazeWeight=0;
    const clearCursor=()=>{cursor=null;};
    // Capture observation only: Tago follows all desktop pointer positions without consuming the UI event.
    window.addEventListener("pointermove",e=>{
      if(e.pointerType==="touch"){clearCursor();return;}
      if(!e.isPrimary||(e.pointerType!=="mouse"&&e.pointerType!=="pen"))return;
      cursor={x:e.clientX,y:e.clientY};
    },{capture:true,passive:true});
    window.addEventListener("pointerdown",e=>{
      if(e.pointerType==="touch")clearCursor();
    },{capture:true,passive:true});
    window.addEventListener("pointerout",e=>{
      if(!e.relatedTarget)clearCursor();
    },{capture:true,passive:true});
    window.addEventListener("blur",clearCursor);
    reduced.addEventListener("change",()=>{drewStatic=false;wake();});
    function wake(){if(!raf&&working)raf=requestAnimationFrame(frame);}
    const io=new IntersectionObserver(items=>{visible=items[0].isIntersecting;if(visible)wake();});
    io.observe(actor);
    const watch=new MutationObserver(()=>{drewStatic=false;wake();});
    watch.observe(guide,{attributes:true,attributeFilter:["data-motion","data-speaking","data-open","data-tone","data-voice-beat","hidden"]});
    watch.observe(actor,{attributes:true,attributeFilter:["data-gesture","data-writing"]});
    const resize=new ResizeObserver(()=>{drewStatic=false;wake();});resize.observe(actor);
    launch.addEventListener("pointerenter",e=>{hover=e.pointerType==="mouse";wake();});
    launch.addEventListener("pointerleave",()=>{hover=false;});
    document.addEventListener("visibilitychange",()=>{if(document.hidden)clearCursor();else{drewStatic=false;wake();}});
    function frame(now){
      raf=0;
      if(document.hidden||guide.hidden||!visible||!working)return;
      const paused=guide.dataset.motion==="off"||reduced.matches;
      if(paused&&drewStatic)return;
      if(now-lastDraw<(engine==="canvas"?49:27)){wake();return;}
      const dt=clamp((now-prior)/1000,0,.075);
      prior=lastDraw=now;time+=dt;
      const current=actor.dataset.gesture||"";
      if(gesture!==current){gesture=current;gTime=0;}else gTime+=dt;
      const live=guide.dataset.speaking==="true";
      const activelyWriting=actor.dataset.writing==="true"&&!paused;
      if(activelyWriting&&!wasWriting){writingStart=time;inkVisible=0;}
      wasWriting=activelyWriting;
      if(live&&!speaking){sTime=0;wordTime=time;}else sTime+=dt;
      speaking=live;
      const beat=guide.dataset.voiceBeat||"";
      if(beat!==word){word=beat;wordTime=time;}
      if(paused){yaw=-.12;pitch=0;drive=0;blink=0;jaw=0;wide=1;}
      else{
        yaw=mix(yaw,-.13+Math.sin(time*1.02)*.17+(hover?.22:0),1-Math.exp(-3.7*dt));
        pitch=mix(pitch,.021*Math.sin(time*1.2),1-Math.exp(-5*dt));
        drive=mix(drive,actor.dataset.writing==="true"?1:0,1-Math.exp(-8*dt));
        const k=(time+.7)%(4.9+Math.sin(time*.19)*.38);
        blink=k<.19?Math.sin(Math.PI*k/.19):0;
        const p=clamp((time-wordTime)/.39);
        const envelope=p<1?.40+.60*Math.sin(Math.PI*p):.57;
        const pulses=Math.pow(.5+.5*Math.sin(40*sTime+Math.sin(11*sTime)),.72);
        jaw=mix(jaw,speaking?(.18+.72*pulses)*envelope:0,1-Math.exp(-25*dt));
        wide=mix(wide,speaking&&p<.65?(word.includes(":o")?.72:word.includes(":i")?1.18:1):1,1-Math.exp(-14*dt));
      }
      const scale=engine==="canvas"?Math.min(1.7,Math.max(1.48,devicePixelRatio||1)):Math.min(2.15,Math.max(1.55,devicePixelRatio||1));
      const bounds=actor.getBoundingClientRect();
      if(paused){gazeYaw=0;gazePitch=0;gazeWeight=0;}
      else{
        const dtGaze=1-Math.exp(-7*dt);
        // Soften near the fixed portrait: no snapping to edge directions or aggressive profile angles.
        const dx=cursor?(cursor.x-(bounds.left+bounds.width*.5))/Math.max(innerWidth,320):0;
        const dy=cursor?(cursor.y-(bounds.top+bounds.height*.20))/Math.max(innerHeight,320):0;
        gazeYaw=mix(gazeYaw,.35*Math.tanh(dx*1.25),dtGaze);
        gazePitch=mix(gazePitch,.24*Math.tanh(dy*1.25),dtGaze);
        gazeWeight=mix(gazeWeight,cursor?1:0,dtGaze);
      }
      const w=Math.max(1,Math.round(bounds.width*scale)),h=Math.max(1,Math.round(bounds.height*scale));
      if(!native&&(canvas.width!==w||canvas.height!==h)){canvas.width=w;canvas.height=h;}
      const ratio=h/w, s=2/3.13;
      const movement=act?.(time,dt,{paused,tone:guide.dataset.tone,speaking,beat,
        cursor:!!cursor,side:guide.dataset.side,open:guide.dataset.open==="true"});
      const stance=movement||{mode:"rest",lift:0,hip:0,chest:0,head:[0,0,0],torso:[0,0,0],elbow:0,hand:0,reach:0,pressure:1,shadowX:0};
      if(actor.dataset.performance!==stance.mode)actor.dataset.performance=stance.mode;
      actor.style.setProperty("--tago-floor-press",stance.pressure.toFixed(3));
      actor.style.setProperty("--tago-floor-shift",(stance.shadowX*67).toFixed(2)+"px");
      const lift=stance.lift;
      const amount=paused?0:clamp(gTime/.34)*clamp((1.95-gTime)/.46);
      const wave=gesture==="wave"?amount:0, cheer=gesture==="celebrate"?amount:0, think=gesture==="think"?amount:0,
        point=gesture==="point"?amount:0, nod=gesture==="nod"?amount:0, notice=gesture==="notice"?amount:0,
        stretch=gesture==="stretch"?amount:0, rest=gesture==="rest"?amount:0,
        impatient=gesture==="impatient"?amount:0, cap=gesture==="cap"?amount:0;
      const tap=impatient*Math.max(0,Math.sin(gTime*17));
      const nodAngle=nod*.19*Math.max(0,Math.sin(gTime*9.6));
      // Keep the feet on the horizontal floor. Attention pitch is carried by torso and neck.
      const root=trs(0,mix(yaw,gazeYaw*.43-.025,gazeWeight),0);
      const clip=choreography?.sample(time,{speaking,writing:actor.dataset.writing==="true",
        tone:guide.dataset.tone,hover,gesture,paused});
      if(clip&&actor.dataset.clip!==clip.id)actor.dataset.clip=clip.id;
      const lid=clamp(blink-(clip?.joints.blink?.[4]||0)+.4*rest);
      const authored=native?.motion(dt,{mode:stance.mode,speaking,paused,gesture,writing:activelyWriting});
      for(let index=0;index<parts.length;index++){
        const {name,parent,pivot,data,first}=parts[index];
        let rm=eye(),pos=pivot.slice();
        if(name==="body"){
          rm=trs(.018*drive-.091*stretch+.062*rest+stance.torso[0]+pitch*.30+gazePitch*.15,
            paused?0:Math.sin(time*1.38)*.041+.06*drive-.14*impatient+stance.torso[1],
            paused?0:.023*Math.sin(time*1.20)-.049*think+.043*notice-.068*rest+stance.torso[2]);
          pos[0]+=stance.hip-.023*rest;pos[1]+=lift+.017*stretch-.023*rest+.004*tap;
        }
        if(name==="head")rm=trs(-.11*drive+.11*think+cheer*.18*Math.sin(gTime*10)+jaw*.049-nodAngle-
          .14*rest+.11*stretch+.12*notice+stance.head[0],paused?0:Math.sin(time*1.56)*.084-.133*think-.219*impatient+stance.head[1],
          -.063*think+.086*wave+.061*jaw+.19*rest-.065*cap+stance.head[2]);
        if(name==="blink")rm=trs(0,0,0,1,Math.max(.06,1-.91*blink-.56*rest+.06*notice),1);
        if(name==="mouth"){rm=trs(0,0,0,wide,.25+jaw*1.67+cheer*.37,1);pos[1]-=jaw*.013;}
        if(name==="jaw"){rm=trs(jaw*.08,0,0);pos[1]-=jaw*.031;}
        if(name==="armR"||name==="armL")pos[1]+=.0062*stance.chest;
        if(name==="armR")rm=trs(-.14*drive+.16*think,-.10*wave,(1.86+Math.sin(gTime*15)*.22)*wave+.55*cheer+.58*point+.035*drive*Math.sin(time*13)+.68*stretch+1.12*cap+.12*notice-.16*rest);
        if(name==="foreR")rm=trs(.12*drive+.95*wave+.49*cap-.15*stretch,-.37*wave-.18*cap,.6*wave+.25*think+.11*point+.90*cap-.16*notice+stance.elbow);
        if(name==="handR")rm=trs(-.23*drive*Math.sin(time*13),.20*wave,Math.sin(gTime*20)*.39*wave+stance.hand);
        if(name==="armL")rm=trs(0,.14*cheer,-.34*cheer-.57*stretch+.065*rest);
        if(name==="foreL")rm=trs(.14*stretch,0,-.095*stretch);
        if(name==="legR"){rm=trs(-.05*tap,0,-.017*impatient);pos[1]+=.035*tap;}
        if(name==="book")rm=trs(drive*-.15+.10*cheer,paused?0:Math.sin(time*2.0)*.026,.05*drive);
        const more=clip?.joints[name];
        if(more){
          const factor=name==="page"?1-drive:1;
          rm=mul(rm,trs(more[0]*factor,more[1]*factor,more[2]*factor));
          pos[0]+=more[3]*factor;pos[1]+=more[4]*factor;pos[2]+=more[5]*factor;
        }
        const key=authored?.[name];
        if(key){
          rm=mul(rm,key.r);pos[0]+=key.p[0];pos[1]+=key.p[1];pos[2]+=key.p[2];
        }
        if(name==="head"&&gazeWeight>.0001){
          // Leave room for spoken nods, stretches and notebook glances while maintaining cursor focus.
          rm=mul(rm,trs(gazePitch*.61,gazeYaw*.76,0));
        }
        const [pm,pt]=parent<0?[root,[0,0,0]]:poses[parent];
        const m=mul(pm,rm),tr=plus(pt,vec(pm,pos));
        poses[index]=[m,tr];
      }
      if(writing?.grip){
        const [cm,cp]=poses[partId.book], left=poses[partId.handL];
        const pad=plus(cp,vec(cm,writing.grip));
        const palm=vec(left[0],[.056,-.016,.024]);
        const rest=sub(pad,palm);
        const weight=1-.18*Math.max(stretch,cheer);
        reach(poses[partId.armL],poses[partId.foreL],left,lerp3(left[1],rest,weight));
      }
      const instruct=stance.reach*(1-clamp(drive/.38))*(1-Math.max(wave,cheer,cap,stretch));
      if(writing&&instruct>.012&&!paused){
        const [bm,bp]=poses[partId.body], pen=poses[partId.handR];
        const target=plus(bp,vec(bm,stance.wrist));
        reach(poses[partId.armR],poses[partId.foreR],pen,lerp3(pen[1],target,instruct));
        const from=vec(pen[0],writing.direction);
        pen[0]=mul(align(from,lerp3(unit(from),unit(vec(bm,stance.pencil)),instruct*.86)),pen[0]);
      }
      if(writing&&drive>.025&&!paused){
        const settle=clamp((time-writingStart-.28)/3.10);
        const steps=writing.track.length-1;
        const n=Math.min(steps-1,Math.floor(settle*steps)),fraction=settle*steps-n;
        const local=lerp3(writing.track[n],writing.track[n+1],fraction);
        const [bm,bp]=poses[partId.book];
        const goal=plus(bp,vec(bm,local));
        const pen=poses[partId.handR];
        const aim=vec(poses[partId.body][0],[-.67,-.63,.23]);
        const from=vec(pen[0],writing.direction);
        const amount=clamp(drive*(1-Math.max(wave,cheer,cap,stretch)));
        const adjusted=mul(align(from,lerp3(unit(from),unit(aim),amount)),pen[0]);
        const want=sub(goal,vec(adjusted,writing.tip));
        reach(poses[partId.armR],poses[partId.foreR],pen,lerp3(pen[1],want,amount));
        pen[0]=adjusted;
        const contact=length(sub(goal,plus(pen[1],vec(pen[0],writing.tip))));
        if(activelyWriting&&amount>.96&&contact<.014)inkVisible=Math.max(inkVisible,Math.floor(settle*steps+.0001));
        actor.dataset.penGap=contact.toFixed(4);
      }else if(actor.dataset.penGap)delete actor.dataset.penGap;
      if(native){
        native.draw(poses,{chest:stance.chest,jaw,wide,lid,ink:inkVisible},w,h);
        actor.dataset.figure="3d";actor.dataset.engine=engine;
        drewStatic=paused;if(!paused)wake();
        return;
      }
      for(let index=0;index<parts.length;index++){
        const {name,data,first}=parts[index];
        const [m,tr]=poses[index];
        const hiddenInk=name.startsWith("noteInk")&&Number(name.slice(7))>=inkVisible;
        for(let i=0,k=first*6;i<data.length;i+=7,k+=6){
          if(hiddenInk){output[k]=2;output[k+1]=2;output[k+2]=0;continue;}
          let x=data[i]/4096,y=data[i+1]/4096,z=data[i+2]/4096;
          if(name==="body"){
            // Cloth shaping is restricted to upper torso vertices. The portrait and feet are rigid.
            const rib=clamp((y-.41)/.47)*stance.chest;
            x*=1+.013*rib;z*=1+.028*rib;y+=.003*rib;
          }
          if(name==="portrait"&&z>.055){
            // Move the authentic photo with the geometry. No substitute eyes or duplicate lips.
            const hx=(x+.019)/.085,hy=(y-.239)/.069;
            if(Math.abs(hx)<2.4&&Math.abs(hy)<2.4){
              const lips=Math.exp(-1.4*(hx*hx+hy*hy));
              y-=lips*.036*jaw;
              x+=lips*(x+.019)*(wide-1)*.58;
              z+=lips*.008*jaw;
            }
            const upper=(y-.406)/.028,eyeX=(Math.abs(x+.035)-.074)/.047;
            if(Math.abs(upper)<2&&Math.abs(eyeX)<2)y-=.50*lid*(y-.406)*Math.exp(-(eyeX*eyeX+upper*upper));
          }
          let vx=m[0]*x+m[1]*y+m[2]*z+tr[0],vy=m[3]*x+m[4]*y+m[5]*z+tr[1],vz=m[6]*x+m[7]*y+m[8]*z+tr[2];
          if(name==="neck"){
            // The lower neck stays with the torso; the upper skin follows the jaw.
            const [hm,hp]=poses[partId.head];
            const a=clamp((y-.053)/.075),k=a*a*(3-2*a);
            vx=mix(vx,hm[0]*x+hm[1]*y+hm[2]*z+hp[0],k);
            vy=mix(vy,hm[3]*x+hm[4]*y+hm[5]*z+hp[1],k);
            vz=mix(vz,hm[6]*x+hm[7]*y+hm[8]*z+hp[2],k);
          }
          const nz=(m[6]*data[i+3]+m[7]*data[i+4]+m[8]*data[i+5])/127;
          const norm=Math.max(.36,Math.hypot(data[i+3],data[i+4],data[i+5])/127);
          const nx=(m[0]*data[i+3]+m[1]*data[i+4]+m[2]*data[i+5])/127,ny=(m[3]*data[i+3]+m[4]*data[i+4]+m[5]*data[i+5])/127;
          const l=name==="portrait"?clamp(.92+.11*nz+.043*ny):clamp(.69+.36*Math.max(0,(-.36*nx+.60*ny+.71*nz)/norm)+.095*Math.max(0,(.63*nx+.21*ny-.36*nz)/norm));
          const pers=1/(1-vz*.095);
          output[k]=vx*s*ratio*pers;output[k+1]=(vy-1.44)*s*pers;output[k+2]=-vz*.7;
          const c=rgb[data[i+6]];
          output[k+3]=c[0]*l;output[k+4]=c[1]*l;output[k+5]=c[2]*l;
        }
      }
      draw(output);
      actor.dataset.figure="3d";actor.dataset.engine=engine;
      drewStatic=paused;
      if(!paused)wake();
    }
    wake();
  };
})();
