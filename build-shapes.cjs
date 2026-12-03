'use strict';
// Offline authoring helper. Stores rounded primitive arrangements, never
// sampled probability contours. This script is NOT loaded by the website.
const fs=require('node:fs');
const M=require('./elements.js');
const round=x=>Math.abs(x)<1e-7?0:+x.toFixed(6);
const scale=(v,s)=>v.map(x=>round(x*s));
const angular={};
for(let l=0;l<=6;l++)for(let m=-l;m<=l;m++){
  const parts=[],a=Math.abs(m);
  if(l===0)parts.push({type:'sphere',center:[0,0,0],basis:[1,0,0,0,1,0,0,0,1],sign:1});
  else {
    // Find only the symmetry-axis directions of the real harmonic's lobes.
    // The final lobe is an intentionally smooth ellipsoid, not a fitted field.
    const theta=[],steps=3600,phi=m<0?Math.PI/(2*a):0;
    const strength=i=>Math.abs(M.angular(l,m,Math.cos(i*Math.PI/steps),phi));
    if(a===0)theta.push(0);
    for(let i=1;i<steps;i++)if(strength(i)>=strength(i-1)&&strength(i)>strength(i+1))theta.push(i*Math.PI/steps);
    if(a===0)theta.push(Math.PI);
    for(let band=0;band<theta.length;band++){
      const t=theta[band],ct=Math.cos(t),st=Math.sin(t);
      if(a===0&&band>0&&band<theta.length-1){
        const major=.65*st,tube=Math.min(.18,.5*Math.sin(Math.PI/(l+1)));
        parts.push({type:'torus',center:[0,0,round(.65*ct)],basis:[round(major),0,0,0,round(major),0,0,0,round(tube/.25)],sign:Math.sign(M.angular(l,0,ct,0))});
      }else for(let sector=0;sector<(a?2*a:1);sector++){
        const p=phi+(a?sector*Math.PI/a:0),cp=Math.cos(p),sp=Math.sin(p);
        const radial=[st*cp,st*sp,ct],polar=[ct*cp,ct*sp,-st],azimuth=[-sp,cp,0];
        const gap=Math.min(t-(theta[band-1]??-t), (theta[band+1]??(2*Math.PI-t))-t)||Math.PI;
        const polarWidth=l===1?.30:Math.min(.29,.55*Math.sin(Math.max(.3,gap)/2));
        const azimuthWidth=a?Math.min(.30,.55*Math.sin(Math.PI/(2*a))):polarWidth;
        parts.push({type:'sphere',center:scale(radial,.52),basis:[...scale(polar,polarWidth),...scale(azimuth,azimuthWidth),...scale(radial,.48)],sign:Math.sign(M.angular(l,m,ct,p))});
      }
    }
  }
  angular[`${l}/${m}`]=parts;
}
const orbitals={};
for(let n=1;n<=7;n++)for(let l=0;l<n;l++)for(let m=-l;m<=l;m++){
  const bands=n-l;
  // Compact spherical cores leave outer lobes readable in combined views.
  // This is schematic sizing, not a probability-enclosing radius.
  orbitals[`${n}/${l}/${m}`]={template:`${l}/${m}`,extent:n===1?2:n*n*(l===0?1:2),radialNodes:bands-1,
    shells:Array.from({length:bands},(_,i)=>({scale:round(((i+1)/bands)**1.25),sign:(bands-1-i)%2?-1:1}))};
}
const data=JSON.stringify({version:1,angular,orbitals});
fs.writeFileSync('orbital-shapes.js',`'use strict';\n// Idealized rounded shape recipes. Generated offline by build-shapes.cjs.\nconst OrbitalShapes=${data};\nif(typeof module!=='undefined')module.exports=OrbitalShapes;\n`);
console.log(`Stored ${Object.keys(orbitals).length} orbital recipes using ${Object.keys(angular).length} shared arrangements (${Buffer.byteLength(data)} bytes).`);
