import * as T from "three";
import { rng } from "./world";

// One cutout atlas for the small branchlets. Dense, intersecting sprays
// preserve the silhouette up close without modelling every needle as a triangle.
function sprayTexture() {
  const c=document.createElement("canvas");
  c.width=1024; c.height=512;
  const g=c.getContext("2d")!, random=rng(102);
  g.lineCap="round";
  function line(x:number,y:number,u:number,v:number,w:number,color:string){
    g.strokeStyle=color;g.lineWidth=w;
    g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
  }
  line(0,256,943,256,13,"#423428");
  for(let j=0;j<68;j++){
    const x=j*13.3+random()*14, s=j%2?1:-1;
    const length=(1-x/1125)*(.68+random()*.43);
    const dx=Math.min(260*length+70,978-x),dy=s*(190*length+10);
    const snow=random()>.53;
    line(x,256,x+dx,256+dy,6,"#173327");
    for(let k=0;k<46;k++){
      const t=k/46, a=t*dx+x,b=256+dy*t;
      const v=k%2?-1:1;
      const l=18+random()*26;
      const tint=snow&&v===1&&t>.18 ? ["#839cac","#cddce7","#f0f7fc"] : ["#123326","#325645","#496752","#264b39"];
      const color=tint[Math.floor(random()*tint.length)];
      line(a,b,a+l,b+v*l*.67+s*10,4+random()*3,color);
      line(a,b,a+l*.97,b+v*l*.39+s*11,2,color);
    }
  }
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=1;
  return texture;
}

export function makeFir(){
  const random=rng(90),tree=new T.Group();
  const geo=new T.PlaneGeometry(1,1,3,1).translate(.5,0,0);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++)p.setZ(i,Math.sin(p.getX(i)*Math.PI)*.11);
  geo.computeVertexNormals();
  const needles=new T.MeshLambertMaterial({map:sprayTexture(),alphaTest:.32,side:T.DoubleSide});
  const sprays:T.Matrix4[]=[],colours:T.Color[]=[];
  const d=new T.Object3D(),baubles:T.Matrix4[]=[];
  for(let tier=0;tier<30;tier++){
    const y=2.4+tier*.585,r=6.54*(1-tier/30)+.18;
    const count= Math.ceil(6+r*3.4);
    for(let k=0;k<count;k++){
      const a=6.283*k/count+tier*2.4+random()*.18, len=r*(.92+.14*random());
      const bend=.59+.48*random();
      for(let j=0;j<4;j++){
        const u=j*.216;
        d.position.set(Math.cos(a)*len*u,y-bend*u+.14*random(),Math.sin(a)*len*u);
        const size=len*.35+.3;
        d.scale.set(size,Math.min(1.42,size*.71),size);
        d.rotation.set(1.18+random()*.68,-a+(random()-.5)*.34,(random()-.7)*.51,"YZX");
        for(let cross=0;cross<(j===3?2:1);cross++){
          d.rotation.x+=cross*1.47;
          d.updateMatrix();sprays.push(d.matrix.clone());
          colours.push(new T.Color(0xe5f4ff).multiplyScalar((.43+u*.85)*(.65+random()*.7)));
        }
      }
      if(k%4===1){
        const rad=.085+random()*.1;
        d.position.set(Math.cos(a)*len*.975,y-bend-.08,Math.sin(a)*len*.975);
        d.scale.setScalar(rad);d.updateMatrix();baubles.push(d.matrix.clone());
      }
    }
  }
  const leaves=new T.InstancedMesh(geo,needles,sprays.length);
  sprays.forEach((m,i)=>{leaves.setMatrixAt(i,m);leaves.setColorAt(i,colours[i]);});
  // Shadowing every transparent needle multiplies overdraw in the square.
  // Keep the silhouette in the shadow map, and use the branch colours for shade.
  leaves.castShadow=true;leaves.receiveShadow=false;
  const balls=new T.InstancedMesh(new T.SphereGeometry(1,9,7),new T.MeshStandardMaterial({roughness:.19,metalness:.68,envMapIntensity:1.15}),baubles.length);
  baubles.forEach((m,i)=>{balls.setMatrixAt(i,m);balls.setColorAt(i,new T.Color(i%3===0?0xf8bf58:0xc11722));});
  const trunk=new T.Mesh(new T.CylinderGeometry(.09,.64,19.7,16),new T.MeshStandardMaterial({color:0x422f21}));
  trunk.position.y=9.85;trunk.castShadow=true;
  // Clear the near plane if the player steps underneath the outer boughs.
  for(const mat of [needles,balls.material])mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace("#include <clipping_planes_fragment>",
      "#include <clipping_planes_fragment>\nif(length(vViewPosition)<1.65)discard;");
  };
  tree.add(trunk,leaves,balls);
  return tree;
}

export function topper(){
  const outline = new T.Shape();
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5, r=i%2?.39:.99;
    const x=r*Math.sin(a), y=r*Math.cos(a);
    if(i===0)outline.moveTo(x,y);else outline.lineTo(x,y);
  }
  outline.closePath();
  return new T.ExtrudeGeometry(outline,{depth:.11,bevelSize:.048,bevelThickness:.1,bevelSegments:3});
}


// Shared geometry for the 883 trees around the skyline. Vary the branch
// orientations per tier, then vary rotation, tint and scale per tree.
export function woodland(pines:{x:number;y:number;z:number;s:number}[]){
  const random=rng(152);
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  const v=new T.Vector3(),rotation=new T.Euler();
  for(let tier=0;tier<12;tier++){
    const ratio=tier/12, n=Math.floor(11-ratio*6);
    for(let i=0;i<n;i++){
      const a=i/n*2*Math.PI+tier*1.87+random()*.34;
      const r=(2.64-2.18*ratio)*(.88+.24*random());
      const y=1.58+ratio*5.02+random()*.19;
      rotation.set(.69+random()*.62,-a,-.49+ratio*.83+random()*.19,"YZX");
      const start=positions.length/3;
      for(const [x,t] of [[0,0],[1,0],[0,1],[1,1]]){
        v.set(x*r,(t-.5)*r*.92,0).applyEuler(rotation);
        positions.push(v.x,y+v.y,v.z);uv.push(x,t);
      }
      indices.push(start,start+1,start+2,start+1,start+3,start+2);
    }
  }
  const branches=new T.BufferGeometry();
  branches.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  branches.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  branches.setIndex(indices);branches.computeVertexNormals();
  // Let the renderer reject complete stands of trees outside the camera.
  const foliage=new T.MeshLambertMaterial({map:sprayTexture(),side:T.DoubleSide,alphaTest:.29});
  const cells=new Map<number,{matrix:T.Matrix4;color:T.Color}[]>();
  const trunks=new T.InstancedMesh(new T.CylinderGeometry(.06,.19,6.3,6).translate(0,3.15,0),new T.MeshLambertMaterial({color:0x49392d}),pines.length);
  const d=new T.Object3D();
  pines.forEach((p,i)=>{
    d.position.set(p.x,p.y,p.z);d.rotation.y=random()*Math.PI*2;
    d.scale.set(p.s,p.s*(.77+random()*.37),p.s);
    d.updateMatrix();
    trunks.setMatrixAt(i,d.matrix);
    const key=Math.floor(p.x/32)*32+Math.floor(p.z/32);
    if(!cells.has(key))cells.set(key,[]);
    cells.get(key)!.push({matrix:d.matrix.clone(),color:new T.Color(0xd1e4ec).multiplyScalar(.53+random()*.48)});
  });
  const stands=Array.from(cells.values(),cell=>{
    const mesh=new T.InstancedMesh(branches,foliage,cell.length);
    cell.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);});
    mesh.computeBoundingSphere();
    return mesh;
  });
  return [...stands,trunks];
}
