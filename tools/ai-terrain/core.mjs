// Pure world-asset planning. No main-game camera, save data or physics ownership.
export const FRAME = 'shared-road-station-lateral-elevation';
const ID = /^[a-z][a-z0-9-]{1,47}$/;
const GEOMETRIES = new Set(['rock','arch','wall','lantern','mushroom','tree','box','ground','water','none']);
const METHODS = new Set(['model','procedural','runtime']);
const ROLES = new Set(['structure','landmark','prop','ground','effect']);
function assert(ok, message) { if (!ok) throw new Error(message); }
const number = (v) => typeof v === 'number' && Number.isFinite(v);
function safeRange(v, name) {
  assert(Array.isArray(v) && v.length === 2 && v.every(number) && v[0] <= v[1], `Invalid ${name}`);
}
export function validateSpec(spec) {
  assert(spec && typeof spec === 'object', 'Spec must be an object');
  assert(ID.test(spec.id || ''), 'Invalid ecology ID');
  assert(typeof spec.title === 'string' && spec.title.trim(), 'Missing title');
  assert(number(spec.seed), 'Missing numeric seed');
  safeRange(spec.stationRange, 'stationRange');
  assert(spec.stationRange[0] < spec.stationRange[1], 'Empty stationRange');
  assert(Array.isArray(spec.assets) && spec.assets.length > 0 && spec.assets.length <= 50, 'Expected 1..50 assets');
  const ids = new Set();
  for (const a of spec.assets) {
    assert(ID.test(a.id || '') && !ids.has(a.id), `Invalid/duplicate asset id ${a.id}`);
    ids.add(a.id);
    assert(typeof a.name === 'string' && a.name.trim(), `${a.id}: missing name`);
    assert(ROLES.has(a.role) && METHODS.has(a.method) && GEOMETRIES.has(a.geometry), `${a.id}: unsupported role/method/geometry`);
    assert(Number.isInteger(a.count) && a.count >= 0 && a.count <= 100, `${a.id}: invalid count`);
    assert(a.method !== 'runtime' || a.count === 0, `${a.id}: runtime effects must be declared, not placed as geometry`);
    assert(a.method === 'runtime' || a.geometry !== 'none', `${a.id}: missing geometry`);
    assert(typeof a.description === 'string' && a.description.trim(), `${a.id}: missing description`);
    if (a.placement) {
      safeRange(a.placement.stations, `${a.id}.stations`);
      safeRange(a.placement.laterals, `${a.id}.laterals`);
      assert(a.placement.stations[0] >= spec.stationRange[0] && a.placement.stations[1] <= spec.stationRange[1], `${a.id}: placement outside route`);
      assert(!a.placement.elevation || number(a.placement.elevation), `${a.id}: elevation must be finite`);
      assert(!a.placement.scale || number(a.placement.scale) && a.placement.scale > 0 && a.placement.scale <= 100, `${a.id}: invalid scale`);
      assert(['ground','wall','ceiling','road'].includes(a.placement.attach || 'ground'), `${a.id}: invalid attachment`);
    } else assert(a.count === 0, `${a.id}: count requires placement`);
    if (a.color) assert(/^#[0-9a-fA-F]{6}$/.test(a.color), `${a.id}: color must be #RRGGBB`);
    if (a.referenceImage) assert(typeof a.referenceImage === 'string' && !a.referenceImage.includes('..') && !a.referenceImage.startsWith('/'), `${a.id}: unsafe image path`);
  }
  return spec;
}
function random(seed) { let x = (Math.trunc(seed) >>> 0) || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; }
function hash(text) { let h = 2166136261; for (const c of text) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function round(n) { return Math.round(n * 1000) / 1000; }
export function assetPrompt(spec, asset) {
  const style = spec.artDirection || 'stylized graphic low-poly game art, strong silhouettes, restrained color palette';
  return [
    `Exactly ONE isolated ${asset.name}. ${asset.description}.`,
    `Design language: ${style}.`,
    'Complete object visible from all sides, clean geometry, neutral pose, centered on the ground-origin.',
    'Do NOT include any surrounding cave, landscape, road, trees, people or neighboring props.',
    'Use intrinsic flat albedo colors; NO baked directional light, cast shadow, AO, sun highlight or environment gradient.',
    'No text, backdrop, pedestal, watermark, scene floor or extra light sources.',
    asset.role === 'structure' ? 'Modular edges and usable attachment surfaces; no roads merged into the mesh.' : 'Keep it detachable and reusable in different arrangements.'
  ].join(' ').slice(0, 790);
}
export function buildPlan(source) {
  const spec = validateSpec(structuredClone(source));
  const jobs = [], instances = [], effects = [];
  for (const a of spec.assets) {
    if (a.method === 'runtime') { effects.push({ id: a.id, description: a.description, owner: 'shared-runtime', color: a.color || null }); continue; }
    const job = { id: a.id, name: a.name, role: a.role, method: a.method, geometry: a.geometry,
      referenceImage: a.referenceImage || null, prompt: assetPrompt(spec, a),
      materialPolicy: 'base-color-only-no-baked-light', state: 'PROTOTYPE_ONLY',
      importedModel: null, provenance: { source: a.method === 'procedural' ? 'generated-code' : 'pending-model-generation', license: 'not-yet-verified' } };
    jobs.push(job);
    const rnd = random(hash(`${spec.seed}:${a.id}`));
    for (let i = 0; i < a.count; i++) {
      const p = a.placement;
      // Half-step jitter avoids a uniform measured grid, while preserving seeded determinism.
      const t = (i + 0.22 + rnd() * 0.56) / Math.max(1, a.count);
      const station = round(p.stations[0] + t * (p.stations[1] - p.stations[0]));
      const lateral = round(p.laterals[0] + rnd() * (p.laterals[1] - p.laterals[0]));
      const scale = round((p.scale || 1) * (0.85 + rnd() * 0.3));
      instances.push({ id: `${a.id}-${String(i + 1).padStart(2, '0')}`, assetId: a.id,
        station, lateral, elevation: p.elevation || 0, scale, yaw: round((rnd() - .5) * 0.6),
        attach: p.attach || 'ground', localHeightMode: 'relative-to-shared-road',
        collision: ['structure','landmark'].includes(a.role) ? 'visual-only-pending-runtime-collider' : 'none' });
    }
  }
  const world = { schemaVersion: 1, id: spec.id, title: spec.title, creativeSignature: spec.creativeSignature || '', seed: spec.seed,
    sourceStatus: spec.sourceStatus || 'USER_OR_AI_SPEC_UNREVIEWED', referenceFrame: { kind: FRAME, unitsPerStation: 252,
      height: 'relative-to-shared-road', stationRange: spec.stationRange },
    assets: jobs.map(({ id, role, geometry }) => ({ id, role, geometry, state: 'PROTOTYPE_ONLY' })),
    instances, effects, runtimeOwners: ['road','camera','weather','fog','collisions','route','saves','clock'],
    integrationGate: { structureOnly: true, formalArt: false, runtimeIntegrated: false, mobileQA: false } };
  const report = verifyPlan(spec, jobs, world);
  return { jobs, world, report };
}
export function verifyPlan(spec, jobs, world) {
  const errors = [], warnings = [];
  const jobIds = new Set(jobs.map(j => j.id));
  for (const x of world.instances) {
    if (!jobIds.has(x.assetId)) errors.push(`Unknown asset ${x.assetId}`);
    if (![x.station, x.lateral, x.elevation, x.scale, x.yaw].every(number)) errors.push(`Invalid transform ${x.id}`);
    if (x.station < spec.stationRange[0] || x.station > spec.stationRange[1]) errors.push(`Outside route ${x.id}`);
    if (x.attach === 'road' && Math.abs(x.lateral) > 202) warnings.push(`Road attachment far from center: ${x.id}`);
    if (x.attach === 'ground' && Math.abs(x.lateral) < 202 && x.assetId !== 'road') warnings.push(`Possible road overlap: ${x.id}`);
  }
  for (const a of spec.assets) {
    if (a.method === 'model' && !a.referenceImage) warnings.push(`${a.id}: no isolated image; use text-to-3D or supply one`);
    if (a.method === 'runtime') warnings.push(`${a.id}: implementation delegated to shared rendering runtime`);
    if (a.role === 'structure') warnings.push(`${a.id}: verify road opening, double sidedness, collider and cave occlusion in main`);
  }
  if (!spec.creativeSignature) warnings.push('Missing creative signature; revisit visual differentiation');
  if (jobs.length > 16) warnings.push('Large asset family count; review mobile draw-call budget');
  return { passed: errors.length === 0, errors, warnings, checkedInstances: world.instances.length,
    modelJobs: jobs.filter(j => j.method === 'model').length, proceduralJobs: jobs.filter(j => j.method === 'procedural').length,
    formalArtApproved: false, mobileVerified: false, mainIntegrated: false };
}
