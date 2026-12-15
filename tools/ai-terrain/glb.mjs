// Dependency-free GLB 2.0 prototype generation and static structural inspection.
// These shapes are proof-of-pipeline placeholders, not approved art.
const V = (x,y,z) => [x,y,z];
function box(out, center, size) {
  const [x,y,z]=center,[w,h,d]=size, a=V(x-w/2,y-h/2,z-d/2),b=V(x+w/2,y-h/2,z-d/2),
    c=V(x+w/2,y+h/2,z-d/2),e=V(x-w/2,y+h/2,z-d/2),f=V(x-w/2,y-h/2,z+d/2),
    g=V(x+w/2,y-h/2,z+d/2),i=V(x+w/2,y+h/2,z+d/2),j=V(x-w/2,y+h/2,z+d/2);
  for(const q of [[a,b,c,e],[f,j,i,g],[a,f,g,b],[e,c,i,j],[a,e,j,f],[b,g,i,c]]){
    out.push([q[0],q[1],q[2]], [q[0],q[2],q[3]]);
  }
}
function boulder(out, radius=1) {
  const n=7,lower=V(.06,0,.03),top=V(-.09,1.36*radius,-.06),ring=[];
  for(let k=0;k<n;k++){const a=2*Math.PI*k/n,r=radius*(0.78+.14*Math.sin(k*13.7));ring.push(V(Math.cos(a)*r,.4+.12*Math.cos(k*2.3),Math.sin(a)*r));}
  for(let k=0;k<n;k++){let l=(k+1)%n;out.push([lower,ring[l],ring[k]],[top,ring[k],ring[l]]);}
}
function cylinder(out, center, radius,height, segments=7) {
  const [x,y,z]=center,low=y-height/2,high=y+height/2;
  for(let k=0;k<segments;k++){
    const a=k*Math.PI*2/segments,b=(k+1)*Math.PI*2/segments;
    const p=V(x+radius*Math.cos(a),low,z+radius*Math.sin(a)),q=V(x+radius*Math.cos(b),low,z+radius*Math.sin(b)),
      t=V(p[0],high,p[2]),u=V(q[0],high,q[2]);
    out.push([p,q,u],[p,u,t],[V(x,high,z),t,u],[V(x,low,z),q,p]);
  }
}
export function prototypeParts(geometry) {
  const main=[],accent=[];
  switch(geometry){
    case 'rock': boulder(main);break;
    case 'arch': box(main,[-1.28,1.42,0],[.64,2.85,1.05]);box(main,[1.28,1.58,0],[.73,3.16,1.25]);box(main,[0,3.18,0],[3.24,.7,1.35]);break;
    case 'wall': box(main,[0,1.25,0],[3.2,2.5,.55]);break;
    case 'lantern': box(main,[0,.1,0],[.2,.24,.75]);box(main,[0,.55,.32],[.72,.12,.64]);box(main,[0,1.45,.32],[.72,.14,.64]);box(accent,[0,1,.32],[.55,.82,.5]);break;
    case 'mushroom': cylinder(main,[0,.43,0],.13,.86);boulder(accent,.58);break;
    case 'tree': cylinder(main,[0,1,0],.26,2);boulder(accent,1.4);break;
    case 'ground': box(main,[0,-.1,0],[10,.2,10]);break;
    case 'water': box(main,[0,-.05,0],[10,.1,10]);break;
    case 'box': box(main,[0,.5,0],[1,1,1]);break;
    default: throw new Error(`Prototype does not support ${geometry}`);
  }
  if(geometry==='mushroom'||geometry==='tree'){
    const factor=geometry==='mushroom'?.48:1.22,offset=geometry==='mushroom'?.86:1.7,seen=new WeakSet();
    for(const t of accent)for(const point of t)if(!seen.has(point)){seen.add(point);point[1]=point[1]*factor+offset;}
  }
  return [main,accent].filter(p=>p.length);
}
function rgba(hex) {
  const h=hex?.replace('#','') || 'a1a1a1';return [0,2,4].map(k=>parseInt(h.slice(k,k+2),16)/255).concat(1);
}
const padding = n => (n+3)&~3;
export function createGlb(assetDefs, objectInstances, previewFrame={ start:0, unitsPerStation:252 }) {
  const chunks=[],json={asset:{version:'2.0',generator:'terrain prototype; not final art'},scene:0,
    scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],accessors:[],bufferViews:[],buffers:[{byteLength:0}]};
  let byteOffset=0;
  const addData=(buffer,target)=>{const b=Buffer.alloc(padding(buffer.length));buffer.copy(b);let pos=byteOffset;byteOffset+=b.length;chunks.push(b);
    const view=json.bufferViews.push({buffer:0,byteOffset:pos,byteLength:buffer.length,target})-1;return view;};
  const addFloat=(array,target)=>{const buf=Buffer.alloc(array.length*4);array.forEach((v,i)=>buf.writeFloatLE(v,i*4));return addData(buf,target);};
  const addIndex=(array)=>{const buf=Buffer.alloc(array.length*2);array.forEach((v,i)=>buf.writeUInt16LE(v,i*2));return addData(buf,34963);};
  const meshes=new Map();
  for(const asset of assetDefs) {
    if(meshes.has(asset.id))throw new Error(`Duplicate asset: ${asset.id}`);
    let groups=prototypeParts(asset.geometry),primitives=[];
    for(let p=0;p<groups.length;p++) {
      const triangles=groups[p],positions=[],normals=[],indices=[];
      for(const tri of triangles){
        const [a,b,c]=tri, u=b.map((v,i)=>v-a[i]),v=c.map((t,i)=>t-a[i]);
        let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
        let size=Math.hypot(...n)||1;n=n.map(x=>x/size);
        for(const point of tri){indices.push(indices.length);positions.push(...point);normals.push(...n);}
      }
      if(indices.length>65535)throw new Error('Prototype exceeds UInt16 mesh budget');
      const pv=addFloat(positions,34962),nv=addFloat(normals,34962),iv=addIndex(indices);
      const coordinates=[0,1,2].map(k=>positions.filter((_,i)=>i%3===k));
      const aPos=json.accessors.push({bufferView:pv,componentType:5126,count:positions.length/3,type:'VEC3',
        min:coordinates.map(x=>Math.min(...x)),max:coordinates.map(x=>Math.max(...x))})-1;
      const aNorm=json.accessors.push({bufferView:nv,componentType:5126,count:normals.length/3,type:'VEC3'})-1;
      const aIndex=json.accessors.push({bufferView:iv,componentType:5123,count:indices.length,type:'SCALAR',min:[0],max:[indices.length-1]})-1;
      const color=p===0 ? asset.color || '#a1a1a1' : asset.accentColor || (asset.geometry==='lantern'?'#74d3c1':'#87bfb5');
      const mat=json.materials.push({name:`${asset.id}-${p}`,pbrMetallicRoughness:{baseColorFactor:rgba(color),metallicFactor:0,roughnessFactor:1},doubleSided:false})-1;
      primitives.push({attributes:{POSITION:aPos,NORMAL:aNorm},indices:aIndex,material:mat,mode:4});
    }
    const mesh=json.meshes.push({name:asset.id,primitives})-1;meshes.set(asset.id,mesh);
  }
  for(const object of objectInstances) {
    const mesh=meshes.get(object.assetId);if(mesh===undefined)throw new Error(`Missing prototype mesh for ${object.assetId}`);
    const scale=object.scale??1;
    const node={name:object.id,mesh,translation:[(object.lateral||0)/previewFrame.unitsPerStation,(object.elevation||0)/previewFrame.unitsPerStation,
      -(object.station-previewFrame.start)],scale:[scale,scale,scale]};
    if(object.yaw){node.rotation=[0,Math.sin(object.yaw/2),0,Math.cos(object.yaw/2)];}
    const index=json.nodes.push(node)-1;json.scenes[0].nodes.push(index);
  }
  json.buffers[0].byteLength=byteOffset;
  const body=Buffer.from(JSON.stringify(json),'utf8'),js=Buffer.alloc(padding(body.length),32);body.copy(js);
  const bin=Buffer.concat(chunks),total=12+8+js.length+8+bin.length;
  const glb=Buffer.alloc(total);glb.writeUInt32LE(0x46546c67,0);glb.writeUInt32LE(2,4);glb.writeUInt32LE(total,8);
  glb.writeUInt32LE(js.length,12);glb.writeUInt32LE(0x4e4f534a,16);js.copy(glb,20);
  const offset=20+js.length;glb.writeUInt32LE(bin.length,offset);glb.writeUInt32LE(0x004e4942,offset+4);bin.copy(glb,offset+8);
  return glb;
}
export function inspectGlb(bytes, limits={ triangles:20000, bytes: 20*1024*1024 }) {
  const errors=[],warnings=[];
  if(!Buffer.isBuffer(bytes) || bytes.length<20)throw Error('Not a GLB');
  if(bytes.readUInt32LE(0)!==0x46546c67 || bytes.readUInt32LE(4)!==2 || bytes.readUInt32LE(8)!==bytes.length)throw Error('Corrupted GLB 2.0 header');
  let cursor=12,json=null,binSize=0;
  while(cursor<bytes.length){if(cursor+8>bytes.length)throw Error('Truncated GLB chunk');const size=bytes.readUInt32LE(cursor),type=bytes.readUInt32LE(cursor+4);cursor+=8;
    if(size%4!==0||cursor+size>bytes.length)throw Error('Invalid GLB chunk size');
    if(type===0x4e4f534a){if(json)throw Error('Duplicate JSON chunk');json=JSON.parse(bytes.subarray(cursor,cursor+size).toString('utf8').trim());}
    if(type===0x004e4942)binSize=size;
    cursor+=size;
  }
  if(!json || json.asset?.version!=='2.0')throw Error('Missing glTF 2.0 JSON chunk');
  if(!Array.isArray(json.meshes)||!Array.isArray(json.accessors))throw Error('GLB missing meshes/accessors');
  let triangles=0;
  const meshTriangles=[];
  for(const m of json.meshes){const before=triangles;for(const p of m.primitives||[]){
    if((p.mode??4)!==4){warnings.push('Non-triangle primitives need conversion');continue;}
    const indexed=p.indices!==undefined?json.accessors[p.indices]:json.accessors[p.attributes?.POSITION];
    if(!indexed || !Number.isInteger(indexed.count)){errors.push('Missing primitive accessor');continue;}
    triangles+=Math.floor(indexed.count/3);
  } meshTriangles.push(triangles-before); }
  const allNodes=json.nodes||[], active=json.scenes?.[json.scene??0]?.nodes;
  let placedTriangles=0;
  function visit(index, ancestors=new Set()){
    if(ancestors.has(index))throw Error("Cyclic scene graph");
    const node=allNodes[index]; if(!node)throw Error("Invalid scene node index");
    if(node.mesh!==undefined){if(!Number.isInteger(node.mesh)||meshTriangles[node.mesh]===undefined)throw Error("Invalid scene mesh index");placedTriangles+=meshTriangles[node.mesh];}
    const next=new Set(ancestors).add(index);for(const child of node.children||[])visit(child,next);
  }
  if(active)for(const root of active)visit(root); else placedTriangles=triangles;
  if(placedTriangles>(limits.placedTriangles??Infinity))errors.push("GLB exceeds placed triangle budget");
  if(bytes.length>limits.bytes)errors.push('GLB exceeds mobile byte budget');
  if(triangles>limits.triangles)errors.push('GLB exceeds triangle budget');
  if((json.images||[]).length>8)warnings.push('Many image textures; verify memory and resolution');
  if((json.animations||[]).length>0)warnings.push('Unexpected animation in static world asset');
  if((json.lights||[]).length>0 || json.extensions?.KHR_lights_punctual)warnings.push('Contains authored lights; runtime owns lighting');
  if((json.materials||[]).some(m=>JSON.stringify(m).toLowerCase().includes('lightmap')))warnings.push('Potential baked lighting texture; manual albedo review required');
  warnings.push('GLB parsing cannot prove albedo is free of baked shadows; inspect texture visually');
  return { ok:errors.length===0,bytes:bytes.length,meshes:json.meshes.length,instances:(json.nodes||[]).length,
    materials:(json.materials||[]).length,textures:(json.textures||[]).length,triangles,placedTriangles,errors,warnings };
}
