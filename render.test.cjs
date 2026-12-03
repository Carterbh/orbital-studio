'use strict';
const assert=require('node:assert/strict');
const V=require('./visual-cloud.js');
const orbitals=[{n:2,l:0,m:0,charge:2,occupancy:2,color:[255,221,115]},
  ...[-1,0,1].map(m=>({n:2,l:1,m,charge:2,occupancy:1,color:[96,181,255]}))];
const expectedCount=orbitals.flatMap(V.instances).reduce((n,p)=>n+V.primitive(p.type).indices.length,0);
const scene=V.sceneGeometry(orbitals);
assert.equal(scene.indices.length,expectedCount,'every front and back triangle of every selected shell is included');
assert.ok(scene.vertices.every(Number.isFinite));
const enabled=[],disabled=[],draws=[],uploads=[];
const constants=['VERSION','VERTEX_SHADER','FRAGMENT_SHADER','COMPILE_STATUS','LINK_STATUS','ARRAY_BUFFER','ELEMENT_ARRAY_BUFFER','STATIC_DRAW','COLOR_BUFFER_BIT','BLEND','SRC_ALPHA','ONE_MINUS_SRC_ALPHA','ONE','DEPTH_TEST','CULL_FACE','FLOAT','TRIANGLES','UNSIGNED_INT'];
const gl=new Proxy(Object.fromEntries(constants.map(k=>[k,k])),{get:(o,k)=>o[k]??(()=>{})});
Object.assign(gl,{getParameter:()=> 'WebGL test',getExtension:()=>({}),createShader:()=>({}),createProgram:()=>({}),
  getShaderParameter:()=>true,getProgramParameter:()=>true,getUniformLocation:(_,k)=>k,
  getAttribLocation:(_,k)=>({position:0,normal:1,material:2})[k],createBuffer:()=>({}),isContextLost:()=>false,
  enable:k=>enabled.push(k),disable:k=>disabled.push(k),drawElements:(...args)=>draws.push(args),
  bufferData:(target,data)=>uploads.push({target,data:Array.from(data)})});
global.document={createElement:()=>({getContext:()=>gl})};
const renderer=V.createRenderer();assert.ok(renderer);
const options={width:900,height:550,dpr:1,scale:20,yaw:0,pitch:0,lens:false,phase:false,cut:'none',slice:1};
for(const [yaw,pitch] of [[0,0],[Math.PI/2,0],[Math.PI,Math.PI/2],[Math.PI*2,-Math.PI/3]]){
  assert.equal(renderer.draw(orbitals,{...options,yaw,pitch}),true);
  assert.equal(draws.at(-1)[1],expectedCount,'rotation keeps every model face');
}
assert.equal(uploads.length,2,'rotation does not rewrite or reorder model buffers');
assert.deepEqual(uploads[1].data,Array.from(scene.indices),'renderer uses the saved fixed triangle order');
assert.ok(!enabled.includes(gl.DEPTH_TEST)&&!enabled.includes(gl.CULL_FACE));
assert.ok(disabled.includes(gl.DEPTH_TEST)&&disabled.includes(gl.CULL_FACE));
renderer.draw([orbitals[0]],options);
assert.equal(draws.at(-1)[1],V.sceneGeometry([orbitals[0]]).indices.length,'only explicit selection changes models');
renderer.draw([],options);assert.equal(draws.at(-1)[1],0);
delete global.document;
console.log('PASS: all selected shells render at every angle, fixed geometry order, no depth testing or face culling, and explicit selection still controls visibility.');
const core={n:1,l:0,m:0,charge:5,occupancy:2};
const middle={n:2,l:0,m:0,charge:3,occupancy:2};
const outside={n:3,l:1,m:0,charge:2,occupancy:2};
const atom=[core,middle,outside];
assert.equal(V.modelOpacity(core,atom),.9);
assert.equal(V.modelOpacity(outside,atom),.45);
assert.ok(V.modelOpacity(middle,atom)>.45&&V.modelOpacity(middle,atom)<.9);
assert.equal(V.modelOpacity({...core,occupancy:1},atom),.9,'hydrogen-like 1s remains bright');
for(const orbital of atom){
  const opacity=V.modelOpacity(orbital,atom),perFace=V.surfaceOpacity({...orbital,opacity});
  const composite=1-(1-perFace)**2;
  assert.ok(Math.abs(composite-opacity)<1e-12,'each shell matches its sublevel opacity regardless of radial shell count');
}
console.log('PASS: 90% core, 45% outer model, and each shell retains its sublevel opacity.');
const M=require('./elements.js');
for(const [z,expected] of [[3,[.9,.45]],[5,[.9,.675,.45]]]){
  const orbitals=M.atomOrbitals(M.elements[z-1]);
  const sublevels=[...new Map(orbitals.filter(o=>o.occupancy>0).map(o=>[o.key,o])).values()];
  sublevels.forEach((o,i)=>assert.ok(Math.abs(V.modelOpacity(o,orbitals)-expected[i])<1e-12));
  const rendered=sublevels.map(o=>{
    const mesh=V.sceneGeometry([{...o,color:[255,221,115],opacity:V.modelOpacity(o,orbitals)}]);
    // Compare actual material alpha on every vertex, including outer shells.
    const perFace=mesh.vertices[9];
    for(let i=9;i<mesh.vertices.length;i+=10)assert.equal(mesh.vertices[i],perFace);
    return 1-(1-perFace)**2;
  });
  rendered.forEach((opacity,i)=>assert.ok(Math.abs(opacity-expected[i])<1e-6));
  if(z===5)assert.ok(rendered[0]>rendered[1]&&rendered[1]>rendered[2],
    'boron actually renders 1s more opaque than 2s, and 2s more opaque than 2p');
}
console.log('PASS: lithium uses 90/45 and boron uses 90/67.5/45 across occupied sublevels.');
for(let n=1;n<=7;n++)for(let l=0;l<n;l++)for(let m=-l;m<=l;m++){
  const orbital={n,l,m,occupancy:1,charge:1,opacity:.675};
  const alpha=V.surfaceOpacity(orbital);
  assert.ok(Math.abs(1-(1-alpha)**2-.675)<1e-12,
    'every shell in every s through i orbital retains the full sublevel opacity');
}
console.log('PASS: no opacity dilution across all 140 orbital recipes, including every higher sublevel through 7i.');
