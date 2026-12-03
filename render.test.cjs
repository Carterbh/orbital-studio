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
