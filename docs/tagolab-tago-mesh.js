"use strict";

(function(global){
  function makeWebGL(canvas,source,divisor){
    const w=Math.floor(source?.naturalWidth/divisor),h=Math.floor(source?.naturalHeight/divisor);
    if(!canvas||!(w>0&&h>0))return null;
    let gl,program,texture,xy,uv,elements;
    const shaders=[];
    let destroyed=false;
    function destroy(){
      if(destroyed)return;
      destroyed=true;
      if(!gl||gl.isContextLost())return;
      for(const s of shaders)gl.deleteShader(s);
      if(program)gl.deleteProgram(program);
      if(texture)gl.deleteTexture(texture);
      for(const b of [xy,uv,elements])if(b)gl.deleteBuffer(b);
    }
    try{
      gl=canvas.getContext("webgl",{alpha:true,premultipliedAlpha:true,antialias:true,depth:false,stencil:false,preserveDrawingBuffer:false});
      if(!gl)return null;
      const shader=(type,code)=>{
        const s=gl.createShader(type);
        if(!s)throw Error("shader");
        shaders.push(s);
        gl.shaderSource(s,code);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error("shader");
        return s;
      };
      program=gl.createProgram();
      if(!program)throw Error("program");
      gl.attachShader(program,shader(gl.VERTEX_SHADER,"attribute vec2 xy; attribute vec2 uv; varying mediump vec2 v; void main(){v=uv; gl_Position=vec4(2.0*xy.x-1.0,1.0-2.0*xy.y,0.0,1.0);}"));
      gl.attachShader(program,shader(gl.FRAGMENT_SHADER,"precision mediump float; varying mediump vec2 v; uniform sampler2D art; void main(){gl_FragColor=texture2D(art,v);}"));
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error("program");
      for(const s of shaders.splice(0)){gl.detachShader(program,s);gl.deleteShader(s);}
      gl.useProgram(program);
      // Isolate the one standing portrait once, before initializing the texture.
      const crop=document.createElement("canvas");crop.width=w;crop.height=h;
      const ctx=crop.getContext("2d");
      if(!ctx)throw Error("crop");
      ctx.drawImage(source,0,0,w,h,0,0,w,h);
      texture=gl.createTexture();
      if(!texture)throw Error("texture");
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,crop);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.uniform1i(gl.getUniformLocation(program,"art"),0);
      crop.width=crop.height=1;
      const n=32,stride=n+1;
      const rest=new Float32Array(stride*stride*2),live=new Float32Array(rest.length),indices=new Uint16Array(n*n*6);
      for(let j=0,k=0;j<=n;j++)for(let i=0;i<=n;i++){rest[k++]=i/n;rest[k++]=j/n;}
      for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++){
        const p=j*stride+i;indices[k++]=p;indices[k++]=p+1;indices[k++]=p+stride;
        indices[k++]=p+1;indices[k++]=p+stride+1;indices[k++]=p+stride;
      }
      xy=gl.createBuffer();uv=gl.createBuffer();elements=gl.createBuffer();
      if(!xy||!uv||!elements)throw Error("buffer");
      const bind=(buf,name,data,hint)=>{
        gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,data,hint);
        const location=gl.getAttribLocation(program,name);
        gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,2,gl.FLOAT,false,0,0);
      };
      bind(uv,"uv",rest,gl.STATIC_DRAW);bind(xy,"xy",rest,gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
      gl.clearColor(0,0,0,0);
      if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())throw Error("WebGL init");
      let cssW=0,cssH=0,scale=0;
      function resize(){
        cssW=canvas.clientWidth;cssH=canvas.clientHeight;
        if(!cssW||!cssH)return;
        scale=Math.min(global.devicePixelRatio||1,2,900/Math.max(cssW,cssH));
        const bw=Math.max(1,Math.round(cssW*scale)),bh=Math.max(1,Math.round(cssH*scale));
        if(canvas.width!==bw)canvas.width=bw;
        if(canvas.height!==bh)canvas.height=bh;
        gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
      }
      function frame(deform){
        if(destroyed||gl.isContextLost())return false;
        if(!scale)resize();
        if(!cssW||!cssH)return false;
        if(typeof deform==="function"){
          for(let i=0;i<rest.length;i+=2){
            const p=deform(rest[i],rest[i+1]);
            live[i]=Number.isFinite(p?.[0])?p[0]:rest[i];live[i+1]=Number.isFinite(p?.[1])?p[1]:rest[i+1];
          }
        }else live.set(rest);
        gl.bindBuffer(gl.ARRAY_BUFFER,xy);gl.bufferSubData(gl.ARRAY_BUFFER,0,live);
        gl.clear(gl.COLOR_BUFFER_BIT);gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
        return true;
      }
      resize();
      return {frame,resize,destroy,kind:"webgl"};
    }catch{destroy();return null;}
  }

  // Software inverse warp for machines that have no usable WebGL. No tiled drawImage seams.
  function makeSoftwareMesh(canvas,source,divisor){
    const w=Math.floor(source?.naturalWidth/divisor),h=Math.floor(source?.naturalHeight/divisor);
    if(!canvas||!(w>0&&h>0))return null;
    const ctx=canvas.getContext("2d",{alpha:true});
    if(!ctx)return null;
    const c=document.createElement("canvas");
    c.width=w;c.height=h;
    const src=c.getContext("2d",{willReadFrequently:true});
    if(!src)return null;
    src.drawImage(source,0,0,w,h,0,0,w,h);
    const pixels=src.getImageData(0,0,w,h).data;
    c.width=c.height=1;
    const n=24,stride=n+1,dx=new Float32Array(stride*stride),dy=new Float32Array(stride*stride);
    let W=0,H=0,output=null,dead=false;
    const latch=(k,max)=>Math.max(0,Math.min(max,k));
    const blend=(arr,k,a,b)=>{
      const upper=arr[k]+a*(arr[k+1]-arr[k]);
      return upper+b*(arr[k+stride]+a*(arr[k+stride+1]-arr[k+stride])-upper);
    };
    function resize(){
      const rw=canvas.clientWidth,rh=canvas.clientHeight;
      if(!rw||!rh)return;
      const scale=Math.min(global.devicePixelRatio||1,1.35,190/Math.max(rw,rh));
      const nw=Math.max(1,Math.round(rw*scale)),nh=Math.max(1,Math.round(rh*scale));
      if(nw===W&&nh===H&&output)return;
      canvas.width=W=nw;canvas.height=H=nh;
      output=ctx.createImageData(W,H);
    }
    function frame(deform){
      if(dead)return false;
      if(!output)resize();
      if(!output)return false;
      if(!deform){
        ctx.clearRect(0,0,W,H);
        ctx.drawImage(source,0,0,w,h,0,0,W,H);
        return true;
      }
      for(let j=0,k=0;j<=n;j++)for(let i=0;i<=n;i++){
        const x=i/n,y=j/n,p=deform(x,y);
        dx[k]=(Number.isFinite(p?.[0])?p[0]:x)-x;
        dy[k++]=(Number.isFinite(p?.[1])?p[1]:y)-y;
      }
      const dest=output.data;
      for(let py=0,k=0;py<H;py++){
        const y=(py+.5)/H,gy=y*n,iy=Math.floor(gy),ty=gy-iy;
        for(let px=0;px<W;px++,k+=4){
          const x=(px+.5)/W,gx=x*n,ix=Math.floor(gx),tx=gx-ix;
          const seed=iy*stride+ix;
          const u0=x-blend(dx,seed,tx,ty),v0=y-blend(dy,seed,tx,ty);
          const ax=latch(u0*n,n-.00001),ay=latch(v0*n,n-.00001);
          const ai=Math.floor(ax),aj=Math.floor(ay),q=aj*stride+ai;
          const u=x-blend(dx,q,ax-ai,ay-aj),v=y-blend(dy,q,ax-ai,ay-aj);
          if(u<0||u>1||v<0||v>1){dest[k+3]=0;continue;}
          const sx=latch(u*w-.5,w-1),sy=latch(v*h-.5,h-1);
          const x0=Math.floor(sx),y0=Math.floor(sy),s=sx-x0,t=sy-y0;
          const p00=(y0*w+x0)*4,p10=x0+1<w?p00+4:p00,
            p01=y0+1<h?p00+4*w:p00,p11=y0+1<h?p10+4*w:p10;
          const a=(1-s)*(1-t)*pixels[p00+3],b=s*(1-t)*pixels[p10+3],
            c=(1-s)*t*pixels[p01+3],d=s*t*pixels[p11+3],alpha=a+b+c+d;
          dest[k+3]=alpha;
          if(alpha<.5)continue;
          for(let ch=0;ch<3;ch++)dest[k+ch]=(a*pixels[p00+ch]+b*pixels[p10+ch]+c*pixels[p01+ch]+d*pixels[p11+ch])/alpha;
        }
      }
      ctx.putImageData(output,0,0);
      return true;
    }
    resize();
    return {frame,resize,kind:"software",destroy(){dead=true;output=null;}};
  }

  global.makeTagoMesh=function makeTagoMesh(canvas,source,whole=false){
    const divisor=whole?1:2;
    const mesh=makeWebGL(canvas,source,divisor);
    if(mesh)return mesh;
    try{return makeSoftwareMesh(canvas,source,divisor);}catch{return null;}
  };
})(window);
