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
  function modelOpacity(o,wholeAtom=[o]){
    if(o.n===1&&o.l===0)return .90;
    const radius=q=>recipe(q).extent/(q.charge||1);
    const sublevels=new Map(wholeAtom.filter(q=>q.occupancy>0).map(q=>[`${q.n}/${q.l}`,radius(q)]));
    // Even opacity steps across occupied sublevels, independent of how many
    // individual orbitals each contains. This never changes rendering order.
    const smaller=[...sublevels.values()].filter(r=>r<radius(o)).length;
    const fraction=sublevels.size>1?smaller/(sublevels.size-1):1;
    return .90-.45*fraction;
  }
  function surfaceOpacity(o){
    // Share the model's opacity across its nested shells and both faces.
    // A 90% 1s sphere therefore stays 90%, rather than becoming 99% opaque.
    return 1-(1-(o.opacity??modelOpacity(o)))**(1/(2*recipe(o).shells.length));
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
  // Combine every selected model in a fixed order. Rotation never changes
  // which models or faces are drawn.
  function sceneGeometry(orbitals,phase=false){
    const parts=orbitals.filter(o=>o.occupancy>0).flatMap(o=>instances(o).map(p=>({...p,color:o.color,opacity:surfaceOpacity(o)})));
    let vertexCount=0,indexCount=0;
    for(const p of parts){const mesh=primitive(p.type);vertexCount+=mesh.vertices.length/3;indexCount+=mesh.indices.length;}
    const vertices=new Float32Array(vertexCount*10),indices=new Uint32Array(indexCount);
    let vertexOffset=0,indexOffset=0;
    for(const part of parts){
      const mesh=primitive(part.type),lengths=[0,1,2].map(k=>part.basis.slice(k*3,k*3+3).reduce((s,x)=>s+x*x,0));
      const color=phase?(part.sign>0?[96,234,214]:[175,138,255]):part.color;
      const opacity=part.opacity;
      for(let i=0;i<mesh.vertices.length;i+=3){
        const p=transform(part.basis,mesh.vertices.subarray(i,i+3)).map((x,k)=>x+part.center[k]);
        const n=transform(part.basis,Array.from(mesh.normals.subarray(i,i+3),(x,k)=>x/lengths[k]));
        const length=Math.hypot(...n)||1,j=(vertexOffset+i/3)*10;
        vertices.set([...p,...n.map(x=>x/length),...color.map(x=>x/255),opacity],j);
      }
      for(let i=0;i<mesh.indices.length;i++)indices[indexOffset+i]=vertexOffset+mesh.indices[i];
      vertexOffset+=mesh.vertices.length/3;indexOffset+=mesh.indices.length;
    }
    return {vertices,indices};
  }
  function createRenderer(){
    const canvas=document.createElement('canvas');let gl;
    try{gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:true});
      if(!gl||typeof gl.getParameter(gl.VERSION)!=='string'||!gl.getExtension('OES_element_index_uint'))return null;
    }catch{return null;}
    const shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
    const program=gl.createProgram();
    try{
      gl.attachShader(program,shader(gl.VERTEX_SHADER,`
        attribute vec3 position;attribute vec3 normal;attribute vec4 material;
        uniform mat3 camera;uniform vec2 screen;uniform float scale;uniform bool lens;
        varying vec3 world;varying vec3 shadingNormal;varying vec4 tint;
        void main(){
          vec3 p=position;world=p;vec3 n=normal;
          if(lens){float r=length(p);if(r>0.00001){vec3 d=p/r;float f=log(1.0+r)/r;n=normalize(n/f+((1.0+r)-1.0/f)*dot(n,d)*d);p*=f;}}
          vec3 q=camera*p;shadingNormal=camera*n;tint=material;
          // No camera-depth clipping: every model stays included at every angle.
          gl_Position=vec4(q.xy*scale*2.0/screen,0.0,1.0);
        }`));
      gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
        precision mediump float;
        uniform int cut;uniform float slice;
        varying vec3 world;varying vec3 shadingNormal;varying vec4 tint;
        void main(){
          if(cut==1&&world.z>0.0)discard;
          if(cut==2&&abs(world.z)>slice)discard;
          vec3 n=normalize(shadingNormal);
          float light=0.72+0.28*abs(dot(n,normalize(vec3(-0.4,0.6,1.0))));
          gl_FragColor=vec4(tint.rgb*light,tint.a);
        }`));
      gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
    }catch{return null;}
    const uniforms=Object.fromEntries(['camera','screen','scale','lens','cut','slice'].map(k=>[k,gl.getUniformLocation(program,k)]));
    const attributes=Object.fromEntries(['position','normal','material'].map(k=>[k,gl.getAttribLocation(program,k)]));
    const vertexBuffer=gl.createBuffer(),indexBuffer=gl.createBuffer();let scene=null,sceneKey=null;
    return {canvas,draw(orbitals,options){
      if(gl.isContextLost())return false;
      const {width,height,dpr=1,scale,yaw,pitch,lens,phase,cut,slice}=options;
      const W=Math.round(width*dpr),H=Math.round(height*dpr);if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
      gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(program);
      const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
      gl.uniformMatrix3fv(uniforms.camera,false,[cy,sy*sp,-sy*cp,0,cp,sp,sy,-cy*sp,cy*cp]);
      gl.uniform2f(uniforms.screen,width,height);gl.uniform1f(uniforms.scale,scale);gl.uniform1i(uniforms.lens,lens?1:0);
      gl.uniform1i(uniforms.cut,cut==='half'?1:cut==='slice'?2:0);gl.uniform1f(uniforms.slice,slice);
      gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      // Every front/back surface contributes; camera orientation never selects a lobe.
      gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
      const key=JSON.stringify([phase,orbitals.map(o=>[o.n,o.l,o.m,o.charge,o.occupancy,o.opacity,o.color])]);
      gl.bindBuffer(gl.ARRAY_BUFFER,vertexBuffer);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indexBuffer);
      if(sceneKey!==key){
        scene=sceneGeometry(orbitals,phase);sceneKey=key;
        gl.bufferData(gl.ARRAY_BUFFER,scene.vertices,gl.STATIC_DRAW);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,scene.indices,gl.STATIC_DRAW);
      }
      for(const [name,size,offset] of [['position',3,0],['normal',3,12],['material',4,24]]){
        gl.enableVertexAttribArray(attributes[name]);gl.vertexAttribPointer(attributes[name],size,gl.FLOAT,false,40,offset);
      }
      gl.drawElements(gl.TRIANGLES,scene.indices.length,gl.UNSIGNED_INT,0);return true;
    }};
  }
  return {recipe,modelOpacity,surfaceOpacity,instances,primitive,surface,sceneGeometry,createRenderer};
})();
if(typeof module!=='undefined')module.exports=OrbitalVisual;
