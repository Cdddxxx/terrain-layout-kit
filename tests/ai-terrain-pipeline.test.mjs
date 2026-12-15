import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPlan, validateSpec, assetPrompt } from '../tools/ai-terrain/core.mjs';
import { createGlb, inspectGlb } from '../tools/ai-terrain/glb.mjs';
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const cli=join(root,'tools','ai-terrain','cli.mjs');
const example=join(root,'tools','ai-terrain','examples','hollow-field.json');
async function sample(){return JSON.parse(await readFile(example,'utf8'));}
const run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:20000});

test('sample decomposes lamps and cave into independent jobs, with shared coordinate frame',async()=>{
  const plan=buildPlan(await sample());
  assert.equal(plan.report.passed,true);assert.equal(plan.jobs.length,4);assert.equal(plan.world.instances.length,32);
  assert.ok(plan.world.effects.some(x=>x.id==='ambient-glow'));
  assert.equal(plan.world.referenceFrame.unitsPerStation,252);
  assert.ok(plan.jobs.find(x=>x.id==='wall-lamp').prompt.includes('Do NOT include any surrounding cave'));
  assert.equal(plan.world.integrationGate.runtimeIntegrated,false);
});

test('deterministic sampling, independent of process',async()=>{
  const spec=await sample();assert.deepEqual(buildPlan(spec),buildPlan(spec));
  assert.notDeepEqual(buildPlan({...spec,seed:100}).world.instances,buildPlan(spec).world.instances);
});

test('reject duplicate names, out-of-range anchors and malicious path references',async()=>{
  const spec=await sample();
  assert.throws(()=>validateSpec({...spec,assets:[spec.assets[0],spec.assets[0]]}),/duplicate/);
  const off=structuredClone(spec);off.assets[1].placement.stations=[34,300];assert.throws(()=>validateSpec(off),/outside route/);
  const traversal=structuredClone(spec);traversal.assets[1].referenceImage='../secret.key';assert.throws(()=>validateSpec(traversal),/unsafe image path/);
});

test('GLB 2.0 prototype is inspectable with model re-use and runtime light omitted',async()=>{
  const p=buildPlan(await sample());const defs=p.jobs.map(j=>({id:j.id,geometry:j.geometry,color:'#778899'}));
  const buf=createGlb(defs,p.world.instances,{start:64,unitsPerStation:252});
  const result=inspectGlb(buf);assert.equal(result.ok,true);assert.equal(result.instances,32);assert.equal(result.meshes,4);
  assert.equal(result.textures,0);assert.ok(result.triangles>50);
  const corrupt=Buffer.from(buf);corrupt.writeUInt32LE(0,0);assert.throws(()=>inspectGlb(corrupt),/header/);
});

test('CLI demo creates real GLBs/plan/QA and protects unmarked output directories',async()=>{
  const dest=await mkdtemp(join(tmpdir(),'terrain-pilot-'));
  const out=join(dest,'generated');let r=run('demo','--out',out);assert.equal(r.status,0,r.stderr);
  const files=await readdir(out);assert.ok(files.includes('scene-prototype.glb'));assert.ok(files.includes('preview.html'));
  const glb=inspectGlb(await readFile(join(out,'scene-prototype.glb')));assert.equal(glb.ok,true);
  const world=JSON.parse(await readFile(join(out,'world-instance-layout.json'),'utf8'));
  const qa=JSON.parse(await readFile(join(out,'QA_REPORT.json'),'utf8'));
  assert.equal(world.integrationGate.formalArt,false);assert.equal(qa.passed,true);
  r=run('demo','--out',out);assert.notEqual(r.status,0);assert.match(r.stderr,/exists/);
  const other=join(dest,'another');await (await import('node:fs/promises')).mkdir(other);
  r=run('demo','--out',other,'--force');assert.notEqual(r.status,0); // never overwrite non-tool directory
});


test('offline build exposes no provider commands',()=>{
  for(const c of ['analyze','submit','status','download']){
    const r=run(c);assert.notEqual(r.status,0);assert.match(r.stderr,/Unknown command/);
  }
});

test('same mesh geometry can pass or fail depending on how many times it is placed',async()=>{
  const temp=await mkdtemp(join(tmpdir(),'terrain-budget-'));
  for(const [name,placed,exit] of [['baseline',1020,0],['dense',2364,2]]){
    const out=join(temp,name);
    const build=run('build','--spec',join(root,'cases',name+'.json'),'--out',out);
    assert.equal(build.status,0,build.stderr);
    const check=run('check','--file',join(out,'scene-prototype.glb'),'--max-placed-triangles','1500');
    assert.equal(check.status,exit,check.stderr);
    const report=JSON.parse(check.stdout);
    assert.equal(report.triangles,140);
    assert.equal(report.placedTriangles,placed);
    assert.equal(report.ok,exit===0);
  }
});
