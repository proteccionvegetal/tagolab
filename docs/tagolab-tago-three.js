"use strict";

// Three.js is pinned to r160.1 and served with TagoLab, with no CDN request.
// The lightweight pose solver stays renderer-independent for the software fallback.
const tagoThreeRenderer=(()=>{
  let modulePromise, animationPromise;
  async function three(){
    const response=await fetch("tagolab-tago-three.module.gz?v=1601");
    if(!response.ok)throw Error("Biblioteca 3D no disponible");
    const packed=await response.arrayBuffer(), magic=new Uint8Array(packed,0,2);
    // A few hosts negotiate gzip automatically; don't inflate twice.
    const code=magic[0]===31&&magic[1]===139?
      await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer():packed;
    const url=URL.createObjectURL(new Blob([code],{type:"text/javascript"}));
    try{return await import(url);}finally{URL.revokeObjectURL(url);}
  }
  async function clips(){
    const response=await fetch("tagolab-tago-clips.json?v=1");
    if(!response.ok)throw Error("Clips no disponibles");
    return response.json();
  }
  function animationControl(T,data){
    const root=new T.Group(), targets=new Map(), clipsByName=new Map();
    const euler=new T.Euler(),quat=new T.Quaternion(),work=new T.Quaternion(),mat=new T.Matrix4();
    for(const clip of data?.clips||[]){
      const tracks=[];
      for(const [name,flat] of Object.entries(clip.tracks)){
        if(!targets.has(name)){
          const node=new T.Object3D();node.name=name;root.add(node);targets.set(name,node);
        }
        const times=[],qs=[],positions=[];
        for(let i=0;i<flat.length;i+=7){
          times.push(flat[i]);
          euler.set(flat[i+1],flat[i+2],flat[i+3],"ZYX");
          quat.setFromEuler(euler).toArray(qs,qs.length);
          positions.push(flat[i+4],flat[i+5],flat[i+6]);
        }
        if(times.length>1){
          tracks.push(new T.QuaternionKeyframeTrack(name+".quaternion",times,qs));
          tracks.push(new T.VectorKeyframeTrack(name+".position",times,positions));
        }
      }
      if(tracks.length)clipsByName.set(clip.name,new T.AnimationClip(clip.name,clip.duration,tracks));
    }
    const mixer=new T.AnimationMixer(root),result={},cache=new Map();
    for(const [name,clip] of clipsByName)cache.set(name,mixer.clipAction(clip));
    let current="", active=null, from=null, blend=0;
    function modeFor(state){
      if(state.gesture==="wave"&&cache.has("greeting"))return "greeting";
      if(state.mode==="think")return "think";
      if(state.mode==="alert")return "alert";
      if(state.mode==="success")return "success";
      if(state.speaking||state.mode==="teach"||state.mode==="speech")return "explain";
      return "rest";
    }
    return {count:cache.size,sample(dt,state){
      if(state.paused){
        if(current){mixer.stopAllAction();current="";active=from=null;blend=0;}
        return null;
      }
      const name=modeFor(state), action=cache.get(name);
      if(!action)return null;
      if(name!==current){
        for(const other of cache.values())if(other!==active&&other!==action)other.stop();
        from=active;current=name;active=action;blend=0;
        if(from){from.stopFading();from.enabled=true;}
        action.reset().setLoop(name==="greeting"?T.LoopOnce:T.LoopRepeat,name==="greeting"?1:Infinity);
        action.clampWhenFinished=name==="greeting";
        action.setEffectiveWeight(from?0:1).play();
      }
      if(from){
        blend=Math.min(1,blend+dt/.36);const ramp=blend*blend*(3-2*blend);
        from.setEffectiveWeight(1-ramp);active.setEffectiveWeight(ramp);
        if(blend===1){from.stop();from=null;}
      }
      mixer.update(dt);
      const weight=state.writing ? .19 : state.gesture ? .36 : .42;
      for(const [name,obj] of targets){
        work.identity().slerp(obj.quaternion,weight);
        mat.makeRotationFromQuaternion(work);
        const m=mat.elements;
        result[name]={r:[m[0],m[4],m[8],m[1],m[5],m[9],m[2],m[6],m[10]],p:obj.position.toArray().map(n=>n*weight)};
      }
      return result;
    }};
  }
  function build(T,model){
    const {parts,rgb,indices,count}=model;
    const bones=[],rest=[];
    const positions=new Float32Array(3*count), normals=new Float32Array(3*count), colors=new Float32Array(3*count);
    const skinIndices=new Uint16Array(4*count),skinWeights=new Float32Array(4*count);
    const morphs=Array.from({length:4},()=>new Float32Array(3*count));
    const color=new T.Color(), palette=rgb.map(entry=>color.setRGB(...entry,T.SRGBColorSpace).toArray());
    const partByName=Object.fromEntries(parts.map((p,i)=>[p.name,i]));
    for(let i=0;i<parts.length;i++){
      const {name,parent,pivot,data,first}=parts[i],bone=new T.Bone();
      bone.name=name;bone.matrixAutoUpdate=false;bone.matrix.makeTranslation(...pivot);
      bones.push(bone);
      if(parent>=0)bones[parent].add(bone);
      const ancestor=parent>=0?rest[parent]:[0,0,0];
      rest.push(pivot.map((v,k)=>v+ancestor[k]));
      const origin=rest[i];
      for(let k=0,n=first;k<data.length;k+=7,n++){
        const x=data[k]/4096,y=data[k+1]/4096,z=data[k+2]/4096,d=n*3;
        positions.set([x+origin[0],y+origin[1],z+origin[2]],d);
        normals.set([data[k+3]/127,data[k+4]/127,data[k+5]/127],d);
        colors.set(palette[data[k+6]],d);
        skinIndices[n*4]=i;skinWeights[n*4]=1;
        if(name==="neck"){
          const a=Math.min(1,Math.max(0,(y-.053)/.075)),k=a*a*(3-2*a);
          skinIndices[n*4+1]=partByName.head;
          skinWeights[n*4]=1-k;skinWeights[n*4+1]=k;
        }else if(name==="body"){
          const rib=Math.max(0,Math.min(1,(y-.41)/.47));
          morphs[0].set([x*.013*rib,.003*rib,z*.028*rib],d);
        }else if(name==="portrait"&&z>.055){
          const hx=(x+.019)/.085,hy=(y-.239)/.069;
          if(Math.abs(hx)<2.4&&Math.abs(hy)<2.4){
            const lip=Math.exp(-1.4*(hx*hx+hy*hy));
            morphs[1].set([0,-lip*.036,lip*.008],d);
            morphs[2][d]=lip*(x+.019)*.58;
          }
          const up=(y-.406)/.028,eye=(Math.abs(x+.035)-.074)/.047;
          if(Math.abs(up)<2&&Math.abs(eye)<2)morphs[3][d+1]=-.50*(y-.406)*Math.exp(-(eye*eye+up*up));
        }
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.BufferAttribute(positions,3));
    geometry.setAttribute("normal",new T.BufferAttribute(normals,3));
    geometry.normalizeNormals();
    geometry.setAttribute("color",new T.BufferAttribute(colors,3));
    geometry.setAttribute("skinIndex",new T.BufferAttribute(skinIndices,4));
    geometry.setAttribute("skinWeight",new T.BufferAttribute(skinWeights,4));
    geometry.setIndex(new T.BufferAttribute(indices,1));
    geometry.morphAttributes.position=morphs.map(array=>new T.BufferAttribute(array,3));
    geometry.morphTargetsRelative=true;
    const cloth=new T.MeshLambertMaterial({vertexColors:true,side:T.FrontSide});
    const face=new T.MeshBasicMaterial({vertexColors:true,side:T.FrontSide});
    const materials=[cloth,face], ink=[];
    for(const part of parts){
      let mat=part.name==="portrait"?1:0;
      if(part.name.startsWith("noteInk")){
        mat=materials.length;
        const pencil=cloth.clone();pencil.visible=false;
        ink[Number(part.name.slice(7))]=pencil;materials.push(pencil);
      }
      if(part.indexCount)geometry.addGroup(part.indexStart,part.indexCount,mat);
    }
    const person=new T.SkinnedMesh(geometry,materials);
    // Morph target extremes and raised forearms extend outside the neutral bounding box.
    person.frustumCulled=false;
    for(let i=0;i<bones.length;i++)if(parts[i].parent<0)person.add(bones[i]);
    person.updateMatrixWorld(true);
    const skeleton=new T.Skeleton(bones);
    person.bind(skeleton);
    person.updateMorphTargets();
    const current=bones.map(()=>new T.Matrix4()), scratch=new T.Matrix4();
    function place(poses,expressions){
      for(let i=0;i<bones.length;i++){
        const [a,[x,y,z]]=poses[i];
        current[i].set(a[0],a[1],a[2],x,a[3],a[4],a[5],y,a[6],a[7],a[8],z,0,0,0,1);
        const parent=parts[i].parent;
        bones[i].matrix.copy(parent<0?current[i]:scratch.copy(current[parent]).invert().multiply(current[i]));
        bones[i].matrixWorldNeedsUpdate=true;
      }
      [person.morphTargetInfluences[0],person.morphTargetInfluences[1],person.morphTargetInfluences[2],person.morphTargetInfluences[3]]=
        [expressions.chest,expressions.jaw,expressions.wide-1,expressions.lid];
      for(let i=0;i<ink.length;i++)if(ink[i])ink[i].visible=i<expressions.ink;
    }
    function dispose(){geometry.dispose();for(const m of materials)m.dispose();skeleton.dispose();}
    return {person,bones,place,dispose};
  }
  return Object.assign(async function create(canvas,model){
    const opts={alpha:true,antialias:true,depth:true,premultipliedAlpha:true,preserveDrawingBuffer:false,powerPreference:"low-power"};
    const context=canvas.getContext("webgl2",opts)||canvas.getContext("webgl",opts);
    if(!context)throw Error("WebGL no disponible");
    modulePromise ||= three();
    animationPromise ||= clips().catch(()=>null);
    const [T,anim]=await Promise.all([modulePromise,animationPromise]);
    const renderer=new T.WebGLRenderer({canvas,context,...opts});
    renderer.setClearColor(0,0);renderer.outputColorSpace=T.SRGBColorSpace;
    const scene=new T.Scene(),distance=1/.095;
    const camera=new T.PerspectiveCamera(2*Math.atan(3.13/2/distance)*180/Math.PI,1,.2,30);
    camera.position.set(0,1.44,distance);
    scene.add(new T.AmbientLight(0xffffff,2.14));
    const key=new T.DirectionalLight(0xfff6e8,1.31);key.position.set(-3.6,6,7.1);scene.add(key);
    const edge=new T.DirectionalLight(0xfff9ef,.26);edge.position.set(6.3,2.1,-3.6);scene.add(edge);
    const rig=build(T,model);scene.add(rig.person);
    const motion=animationControl(T,anim);
    let w=0,h=0;
    return {engine:"three",clips:motion.count,motion:(dt,s)=>motion.sample(dt,s),draw(poses,expressions,width,height){
      if(w!==width||h!==height){w=width;h=height;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
      rig.place(poses,expressions);
      renderer.render(scene,camera);
    },dispose(){rig.dispose();renderer.dispose();}};
  },{build,animationControl});
})();
if(typeof module==="object"&&module.exports)module.exports=tagoThreeRenderer;
