'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const M=require('./elements.js'),S=require('./orbital-shapes.js'),V=require('./visual-cloud.js');
assert.equal(Object.keys(S.orbitals).length,140);
assert.equal(Object.keys(S.angular).length,49);
assert.ok(fs.statSync('orbital-shapes.js').size<100000,'compact saved library');
for(let n=1;n<=7;n++)for(let l=0;l<n;l++)for(let m=-l;m<=l;m++){
  const o={n,l,m,charge:1,occupancy:1},r=V.recipe(o),parts=V.instances(o);
  assert.equal(r.radialNodes,n-l-1);
  assert.equal(r.shells.length,n-l);
  assert.equal(r.shells.at(-1).scale,1);
  r.shells.forEach((shell,i)=>{
    assert.ok(shell.scale>0);
    if(i){assert.ok(shell.scale>r.shells[i-1].scale);assert.equal(shell.sign,-r.shells[i-1].sign);}
  });
  assert.ok(parts.length);
  for(const part of parts){
    assert.ok(['sphere','torus'].includes(part.type));
    assert.ok([...part.center,...part.basis].every(Number.isFinite));
    assert.ok(Math.abs(part.sign)===1);
    for(let i=0;i<3;i++)assert.ok(Math.hypot(...part.basis.slice(i*3,i*3+3))>0);
  }
  const scaled=V.instances({...o,charge:2,occupancy:2});
  assert.deepEqual(scaled[0].center,parts[0].center.map(x=>x/2));
  assert.deepEqual(scaled[0].basis,parts[0].basis.map(x=>x/2));
  assert.equal(scaled[0].occupancy,2);
}
assert.equal(S.angular['0/0'].length,1);
for(const [m,axis] of [[1,0],[-1,1],[0,2]]){
  const parts=S.angular[`1/${m}`];assert.equal(parts.length,2);
  assert.equal(parts[0].sign,-parts[1].sign);
  for(let k=0;k<3;k++)assert.ok(Math.abs(parts[0].center[k]+parts[1].center[k])<1e-6);
  assert.ok(Math.abs(parts[0].center[axis])>.5);
  for(const part of parts)for(let k=0;k<3;k++)if(k!==axis)assert.equal(part.center[k],0);
}
for(const m of [-2,-1,1,2])assert.equal(S.angular[`2/${m}`].length,4);
assert.equal(S.angular['2/0'].filter(p=>p.type==='torus').length,1);
assert.equal(S.angular['3/0'].filter(p=>p.type==='torus').length,2);
for(const [m,count] of [[1,6],[2,8],[3,6]])for(const sign of [-1,1])assert.equal(S.angular[`3/${m*sign}`].length,count);
for(const type of ['sphere','torus']){
  const mesh=V.primitive(type);assert.equal(mesh,V.primitive(type));
  assert.ok(mesh.vertices.every(Number.isFinite));
  assert.ok(mesh.indices.every(i=>i<mesh.vertices.length/3));
  for(let i=0;i<mesh.normals.length;i+=3)assert.ok(Math.abs(Math.hypot(...mesh.normals.subarray(i,i+3))-1)<1e-6);
}
// Displaying the saved library must not call the probability functions.
M.angular=M.radialValue=M.radialDistribution=()=>{throw Error('Probability calculation called by saved shape display');};
for(const [n,l,m] of [[1,0,0],[2,1,1],[3,2,0],[4,3,2],[7,6,0]]){
  const model=V.surface({n,l,m});
  assert.equal(model,V.surface({n,l,m,charge:2,occupancy:2}),'reuse saved geometry across elements');
  for(const layer of model.layers){
    assert.ok(layer.faces.length>0);assert.equal(layer.faces.length%13,0);
    assert.ok(layer.faces.every(Number.isFinite));
    if(l===1)for(let i=0;i<layer.faces.length;i+=13){
      const xs=[0,3,6].map(j=>layer.faces[i+j]);
      assert.ok(xs.every(x=>x>0)||xs.every(x=>x<0),'p lobes stay separated at their angular node');
    }
  }
}
console.log('PASS: 140 compact saved recipes; spherical s, oriented p dumbbells, d/f lobe and ring layouts, radial regions, smooth primitive normals, charge scaling, and no runtime probability evaluation.');
