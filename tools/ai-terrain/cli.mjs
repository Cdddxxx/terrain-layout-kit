#!/usr/bin/env node
// independent ecology production tool. Run with Node >=20; zero npm dependencies.
import { readFile, writeFile, mkdir, copyFile, stat, access } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPlan } from './core.mjs';
import { createGlb, inspectGlb } from './glb.mjs';

const base=dirname(fileURLToPath(import.meta.url));
const usage=`Terrain Layout Kit v0.1 (offline preview)
  node tools/ai-terrain/cli.mjs demo --out tmp/hollow-pilot
  node tools/ai-terrain/cli.mjs build --spec <ecology.json> --out <directory>
  node tools/ai-terrain/cli.mjs inspect --file <model.glb> [--max-placed-triangles <n>]
  node tools/ai-terrain/cli.mjs check --file <model.glb> --max-placed-triangles <n>
  node tools/ai-terrain/cli.mjs import --out <built-directory> --asset <id> --file <model.glb>
  Offline only. No account or API key needed.`;
function flags(args){const o={};for(let i=0;i<args.length;i++){const a=args[i];if(!a.startsWith('--'))throw Error('Unexpected argument '+a);
  const name=a.slice(2);if(!/^[a-z-]+$/.test(name))throw Error('Invalid flag '+a);
  if(name==='force'){o[name]=true;}else{if(!args[i+1]||args[i+1].startsWith('--'))throw Error(`Missing --${name} value`);o[name]=args[++i];}}
  return o;}
async function jsonFile(file){return JSON.parse(await readFile(file,'utf8'));}
async function save(file,data){await mkdir(dirname(resolve(file)),{recursive:true});await writeFile(file,JSON.stringify(data,null,2)+'\n','utf8');}
function required(v,field){if(!v)throw Error(`Missing --${field}`);return v;}
function safeId(s){if(!/^[a-z][a-z0-9-]{1,47}$/.test(s||''))throw Error('Unsafe asset ID');return s;}
function htmlPreview(world,report){
  const data=JSON.stringify({world,report}).replace(/</g,'\\u003c').replace(/&/g,'\\u0026');
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>地编生产管线·结构预览</title>
  <style>body{margin:0;background:#131e24;color:#e5f0ed;font:15px system-ui,sans-serif}header{padding:18px 24px;border-bottom:1px solid #40505a}h1{font-size:21px;margin:0 0 8px}.hint{color:#a8bdc2}.layout{display:grid;grid-template-columns:minmax(280px,2fr) minmax(220px,1fr);gap:16px;padding:16px}canvas{width:100%;background:#27333a;border:1px solid #5d6b70;border-radius:8px;min-height:440px}.panel{background:#1e2d34;border-radius:8px;padding:16px}.asset{padding:9px;border-bottom:1px solid #46565d}small{display:block;color:#a8bdc2;margin-top:4px}strong{font-weight:650}@media(max-width:760px){.layout{grid-template-columns:1fr}canvas{min-height:280px}}</style>
  <header><h1>地貌资产拆解 · 结构布局预览</h1><div class="hint">仅验证资产清单及世界位置。不是正式美术，也不是主游戏 3D 渲染或手机性能验收。</div></header>
  <div class="layout"><canvas id="map" width="960" height="560"></canvas><section class="panel" id="details"></section></div>
  <script>const {world,report}=${data};const canvas=document.getElementById('map'),ctx=canvas.getContext('2d');const items=world.instances,assets=new Map(world.assets.map(a=>[a.id,a]));
  const escapeHtml=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const minS=world.referenceFrame.stationRange[0],maxS=world.referenceFrame.stationRange[1],maxL=Math.max(1800,...items.map(x=>Math.abs(x.lateral)));
  function coord(p){return [canvas.width*.5+p.lateral/(maxL*2.5)*canvas.width, 40+(p.station-minS)/(maxS-minS)*(canvas.height-80)];}
  function draw(){ctx.clearRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#28373b';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='#697b7b';ctx.fillRect(canvas.width*.49,40,canvas.width*.02,canvas.height-80);ctx.setLineDash([11,9]);ctx.strokeStyle='#e2d5a7';ctx.beginPath();ctx.moveTo(canvas.width/2,40);ctx.lineTo(canvas.width/2,canvas.height-40);ctx.stroke();ctx.setLineDash([]);
    for(const p of items){const [x,y]=coord(p);const role=assets.get(p.assetId).role;ctx.beginPath();ctx.arc(x,y,role==='structure'?10:6,0,Math.PI*2);ctx.fillStyle=role==='structure'?'#d5a6d2':role==='landmark'?'#e8c99d':'#8bd6be';ctx.fill();}
    ctx.fillStyle='#e5f0ed';ctx.font='13px sans-serif';ctx.fillText('站点 '+minS,20,35);ctx.fillText('站点 '+maxS,20,canvas.height-20);}
  draw();document.getElementById('details').innerHTML='<strong>'+escapeHtml(world.title)+'</strong><small>'+escapeHtml(world.creativeSignature)+'</small><small>'+items.length+' 个实例 / '+world.assets.length+' 种模型族 / '+report.errors.length+' 个结构错误</small>'+
    world.assets.map(a=>'<div class="asset"><strong>'+escapeHtml(a.id)+'</strong><small>'+escapeHtml(a.role)+' / '+escapeHtml(a.geometry)+' / '+escapeHtml(a.state)+'</small></div>').join('')+'<small>GLB 原型及资产任务清单在本目录中。所有碰撞和道路由主程序负责。</small>';
  canvas.addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*canvas.width/r.width,y=(e.clientY-r.top)*canvas.height/r.height;
    const closest=items.map(p=>({p,d:Math.hypot(...coord(p).map((v,i)=>v-[x,y][i]))})).sort((a,b)=>a.d-b.d)[0];canvas.title=closest&&closest.d<18?closest.p.id+' / station '+closest.p.station+' / lateral '+closest.p.lateral:'';});
  </script></html>`;
}
async function doBuild(specFile,out,force=false){
  const src=await jsonFile(specFile),{jobs,world,report}=buildPlan(src);
  const root=resolve(out),marker=join(root,'.ai-terrain-output');
  let exists=false;
  try { await stat(root);exists=true; }catch(e){if(e.code!=='ENOENT')throw e;}
  if(exists){
    if(!force)throw Error('Output directory exists; use another --out or --force');
    try { await access(marker); }catch { throw Error('Refusing to overwrite a directory without the tool ownership marker'); }
  }
  await mkdir(join(root,'prototypes'),{recursive:true});
  for(const job of jobs){
    const buffer=createGlb([{id:job.id,geometry:job.geometry,color:src.assets.find(a=>a.id===job.id).color}],
      [{id:job.id,assetId:job.id,station:0,lateral:0,elevation:0,scale:1}],{start:0,unitsPerStation:252});
    await writeFile(join(root,'prototypes',`${job.id}.glb`),buffer);
    job.prototype={file:`prototypes/${job.id}.glb`,inspection:inspectGlb(buffer)};
  }
  const modelDefs=jobs.map(j=>({id:j.id,geometry:j.geometry,color:src.assets.find(a=>a.id===j.id).color}));
  const scene=createGlb(modelDefs,world.instances,{start:world.referenceFrame.stationRange[0],unitsPerStation:252});
  const sceneInspection=inspectGlb(scene,{triangles:6000,bytes:8*1024*1024});
  if(!sceneInspection.ok)report.errors.push(...sceneInspection.errors);
  report.prototypeGlb=sceneInspection;report.passed=report.errors.length===0;
  await writeFile(join(root,'scene-prototype.glb'),scene);
  await Promise.all([save(join(root,'asset-jobs.json'),jobs),save(join(root,'world-instance-layout.json'),world),
    save(join(root,'QA_REPORT.json'),report),writeFile(join(root,'preview.html'),htmlPreview(world,report),'utf8'),
    save(join(root,'PROVENANCE.json'),{schemaVersion:1,sourceSpec:basename(specFile),process:'scripted asset decomposition',
      aiImageAnalysisPerformed:src.sourceStatus==='AI_VISION_UNREVIEWED',paidGenerationPerformed:false,
      prototypeOnly:true,mainRuntimeIntegrated:false,artApproval:'NOT_REQUESTED',assetOwnership:'original procedural prototypes or pending supplied models'})]);
  await writeFile(marker,'This directory was created by ai-terrain CLI.\n');
  return {out:root,report,assetFamilies:jobs.length,preview:'preview.html',prototypeScene:'scene-prototype.glb'};
}
async function run(){const [command,...args]=process.argv.slice(2),o=flags(args);
  if(!command||command==='help'){console.log(usage);return;}
  if(command==='demo'||command==='build'){
    const input=command==='demo'?join(base,'examples','hollow-field.json'):required(o.spec,'spec');
    const result=await doBuild(input,required(o.out,'out'),o.force);console.log(JSON.stringify(result,null,2));return;
  }
  if(command==='inspect'||command==='check'){
    if(command==='check')required(o['max-placed-triangles'],'max-placed-triangles');
    const cap=Number(o['max-placed-triangles']??Infinity);
    if(o['max-placed-triangles']!==undefined&&(!Number.isSafeInteger(cap)||cap<1))throw Error('Expected positive integer triangle budget');
    const report=inspectGlb(await readFile(required(o.file,'file')),{triangles:20000,bytes:20*1024*1024,placedTriangles:cap});
    console.log(JSON.stringify(report,null,2));
    if(command==='check'&&!report.ok)process.exitCode=2;
    return;
  }
  if(command==='import'){
    const root=resolve(required(o.out,'out')),id=safeId(required(o.asset,'asset'));
    await access(join(root,'.ai-terrain-output'));
    const jobs=await jsonFile(join(root,'asset-jobs.json')),job=jobs.find(x=>x.id===id);
    if(!job)throw Error('No such asset job');
    const file=required(o.file,'file');if(extname(file).toLowerCase()!=='.glb')throw Error('Only GLB supported');
    const result=inspectGlb(await readFile(file),{triangles:20000,bytes:20*1024*1024});
    if(!result.ok)throw Error(`Import rejected: ${result.errors.join('; ')}`);
    await mkdir(join(root,'imported'),{recursive:true});await copyFile(file,join(root,'imported',`${id}.glb`));
    job.importedModel=`imported/${id}.glb`;job.state='IMPORTED_REVIEW_REQUIRED';job.inspection=result;
    const world=await jsonFile(join(root,'world-instance-layout.json'));const item=world.assets.find(a=>a.id===id);
    item.importedModel=job.importedModel;item.state='IMPORTED_REVIEW_REQUIRED';
    await save(join(root,'asset-jobs.json'),jobs);await save(join(root,'world-instance-layout.json'),world);
    console.log(`导入成功：${id}，${result.triangles} triangles。待人工材质/方向/碰撞与主程序接入验证。`);return;
  }
  throw Error('Unknown command.\n'+usage);
}
run().catch(e=>{console.error('AI地貌工具错误：'+e.message);process.exitCode=1;});
