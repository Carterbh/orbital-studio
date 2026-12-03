'use strict';
// Display geometry uses only saved shape recipes and two reusable primitives.
// No radial probability evaluation or isosurface extraction happens here.
const OrbitalVisual=(()=>{
  const shapes=typeof OrbitalShapes!=='undefined'?OrbitalShapes:require('./orbital-shapes.js');
  const primitiveCache=new Map(),surfaceCache=new Map();
  const transform=(b,p)=>[0,1,2].map(k=>b[k]*p[0]+b[k+3]*p[1]+b[k+6]*p[2]);
  function primitive(type){
    if(primitiveCache.has(type))return primitiveCache.get(type);
    const uCount=48,vCount=32,vertices=[],normals=[],indices=[];
    for(let v=0;v<=vCount;v++)for(let u=0;u<=uCount;u++){
      const a=2*Math.PI*u/uCount,b=(type==='torus'?2*Math.PI:Math.PI)*v/vCount;
      const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b);
      if(type==='torus'){vertices.push((1+.25*cb)*ca,(1+.25*cb)*sa,.25*sb);normals.push(cb*ca,cb*sa,sb);}
      else{vertices.push(sb*ca,sb*sa,cb);normals.push(sb*ca,sb*sa,cb);}
    }
    for(let v=0;v<vCount;v++)for(let u=0;u<uCount;u++){
      const i=v*(uCount+1)+u;
      for(const tri of [[i,i+1,i+uCount+1],[i+1,i+uCount+2,i+uCount+1]]){
        const [a,b,c]=tri.map(j=>vertices.slice(j*3,j*3+3)),x=b.map((q,k)=>q-a[k]),y=c.map((q,k)=>q-a[k]);
        const n=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];
        if(Math.hypot(...n)<1e-10)continue;
        if(n.reduce((s,q,k)=>s+q*normals[tri[0]*3+k],0)<0)tri.reverse();
        indices.push(...tri);
      }
    }
    const result={vertices:new Float32Array(vertices),normals:new Float32Array(normals),indices:new Uint16Array(indices)};
    primitiveCache.set(type,result);return result;
  }
  function recipe(o){
    const result=shapes.orbitals[`${o.n}/${o.l}/${o.m}`];
    if(!result)throw Error('Unknown orbital shape');return result;
  }
  function instances(o){
    const r=recipe(o),parts=shapes.angular[r.template],scale=r.extent/(o.charge||1),result=[];
    for(const shell of r.shells)for(const part of parts)result.push({type:part.type,
      center:part.center.map(x=>x*shell.scale*scale),basis:part.basis.map(x=>x*shell.scale*scale),
      sign:part.sign*shell.sign,occupancy:o.occupancy??1,inner:shell.scale<1});
    return result;
  }
  // Canvas fallback shares the same saved geometry; cache once per n/l/m.
  function surface(o){
    const key=`${o.n}/${o.l}/${o.m}`;if(surfaceCache.has(key))return surfaceCache.get(key);
    const r=recipe(o),layers=[];
    for(const part of instances({...o,charge:1})){
      const mesh=primitive(part.type),vertices=[];
      for(let i=0;i<mesh.vertices.length;i+=3){const p=transform(part.basis,mesh.vertices.subarray(i,i+3));vertices.push(...p.map((x,k)=>x+part.center[k]));}
      const faces=[];
      for(let i=0;i<mesh.indices.length;i+=3){
        const [a,b,c]=Array.from(mesh.indices.subarray(i,i+3),j=>vertices.slice(j*3,j*3+3));
        const u=b.map((x,k)=>x-a[k]),v=c.map((x,k)=>x-a[k]);
        const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],length=Math.hypot(...n)||1;
        faces.push(...a,...b,...c,...n.map(x=>x/length),part.sign>0?1:0);
      }
      layers.push({vertices:new Float32Array(vertices),indices:mesh.indices,faces:new Float32Array(faces),inner:part.inner});
    }
    const result={extent:r.extent,layers};surfaceCache.set(key,result);return result;
  }
  function createRenderer(){
    const canvas=document.createElement('canvas');let gl;
    try{gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:true});
      if(!gl||typeof gl.getParameter(gl.VERSION)!=='string')return null;
    }catch{return null;}
    const shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
    const program=gl.createProgram();
    try{
      gl.attachShader(program,shader(gl.VERTEX_SHADER,`
        attribute vec3 position;attribute vec3 normal;
        uniform mat3 basis;uniform mat3 camera;uniform vec3 center;
        uniform vec2 screen;uniform float scale;uniform float depthRange;uniform bool lens;
        varying vec3 world;varying vec3 shadingNormal;
        void main(){
          vec3 p=center+basis*position;world=p;
          vec3 lengths=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
          vec3 n=normalize(basis*(normal/lengths));
          if(lens){float r=length(p);if(r>0.00001){vec3 d=p/r;float f=log(1.0+r)/r;n=normalize(n/f+((1.0+r)-1.0/f)*dot(n,d)*d);p*=f;}}
          vec3 q=camera*p;shadingNormal=camera*n;
          gl_Position=vec4(q.xy*scale*2.0/screen,-q.z/depthRange,1.0);
        }`));
      gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
        precision mediump float;
        uniform vec3 color;uniform float opacity;uniform int cut;uniform float slice;
        varying vec3 world;varying vec3 shadingNormal;
        void main(){
          if(cut==1&&world.z>0.0)discard;
          if(cut==2&&abs(world.z)>slice)discard;
          vec3 n=normalize(shadingNormal);if(!gl_FrontFacing)n=-n;
          float diffuse=0.72+0.28*max(0.0,dot(n,normalize(vec3(-0.4,0.6,1.0))));
          float rim=pow(1.0-abs(n.z),2.0);
          float shine=0.18*pow(max(0.0,dot(n,normalize(vec3(-0.2,0.3,1.0)))),24.0);
          gl_FragColor=vec4(color*diffuse+vec3(shine),opacity*(0.62+0.38*rim));
        }`));
      gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
    }catch{return null;}
    const uniforms=Object.fromEntries(['basis','camera','center','screen','scale','depthRange','lens','color','opacity','cut','slice'].map(k=>[k,gl.getUniformLocation(program,k)]));
    const attributes={position:gl.getAttribLocation(program,'position'),normal:gl.getAttribLocation(program,'normal')},buffers=new Map();
    for(const type of ['sphere','torus']){
      const mesh=primitive(type),b={count:mesh.indices.length};
      for(const [name,data] of [['position',mesh.vertices],['normal',mesh.normals],['indices',mesh.indices]]){
        b[name]=gl.createBuffer();const target=name==='indices'?gl.ELEMENT_ARRAY_BUFFER:gl.ARRAY_BUFFER;
        gl.bindBuffer(target,b[name]);gl.bufferData(target,data,gl.STATIC_DRAW);
      }
      buffers.set(type,b);
    }
    return {canvas,draw(orbitals,options){
      if(gl.isContextLost())return false;
      const {width,height,dpr=1,scale,yaw,pitch,lens,phase,cut,slice,extent}=options;
      const W=Math.round(width*dpr),H=Math.round(height*dpr);if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
      gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(program);
      const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
      gl.uniformMatrix3fv(uniforms.camera,false,[cy,sy*sp,-sy*cp,0,cp,sp,sy,-cy*sp,cy*cp]);
      gl.uniform2f(uniforms.screen,width,height);gl.uniform1f(uniforms.scale,scale);
      gl.uniform1f(uniforms.depthRange,Math.max(1,extent*4));gl.uniform1i(uniforms.lens,lens?1:0);
      gl.uniform1i(uniforms.cut,cut==='half'?1:cut==='slice'?2:0);gl.uniform1f(uniforms.slice,slice);
      gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);
      const parts=orbitals.filter(o=>o.occupancy>0).flatMap(o=>instances(o).map(p=>({...p,color:o.color})));
      const depth=p=>p.center[1]*sp+(-p.center[0]*sy+p.center[2]*cy)*cp;
      parts.sort((a,b)=>depth(a)-depth(b));
      for(const part of parts){
        const b=buffers.get(part.type);
        for(const name of ['position','normal']){gl.bindBuffer(gl.ARRAY_BUFFER,b[name]);gl.enableVertexAttribArray(attributes[name]);gl.vertexAttribPointer(attributes[name],3,gl.FLOAT,false,0,0);}
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b.indices);
        gl.uniformMatrix3fv(uniforms.basis,false,part.basis);gl.uniform3fv(uniforms.center,part.center);
        gl.uniform3fv(uniforms.color,phase?(part.sign>0?[.376,.918,.839]:[.686,.541,1]):part.color.map(x=>x/255));
        gl.uniform1f(uniforms.opacity,1-(1-(part.inner?.14:.24))**part.occupancy);
        gl.cullFace(gl.FRONT);gl.drawElements(gl.TRIANGLES,b.count,gl.UNSIGNED_SHORT,0);
        gl.cullFace(gl.BACK);gl.drawElements(gl.TRIANGLES,b.count,gl.UNSIGNED_SHORT,0);
      }
      return true;
    }};
  }
  return {recipe,instances,primitive,surface,createRenderer};
})();
if(typeof module!=='undefined')module.exports=OrbitalVisual;
