# Terrain Layout Kit

A dependency-free Node.js tool that builds a low-poly scene prototype from a seeded JSON layout and checks the number of triangles in placed objects. It is a geometry-budget check, not a benchmark or a playable level exporter.

Node.js 20 or later. No account, network, or API key required.

```sh
node tools/ai-terrain/cli.mjs demo --out demo
node tools/ai-terrain/cli.mjs check --file demo/scene-prototype.glb --max-placed-triangles 1500
node --test tests/*.test.mjs
```

Open `demo/preview.html` or import `demo/scene-prototype.glb` in Blender. For the second synthetic example, run `build --spec cases/dense.json --out dense` with the same CLI. The two configs differ by one count (10 → 42). The unique mesh count stays at 140 triangles; the total across placed instances goes from 1,020 to 2,364. The demo budget is illustrative. The check returns 0 for a pass and 2 on a failed budget check.
