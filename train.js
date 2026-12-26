// 사용법: node train.js [학습 시간(분)=5] [이어서 학습할 파일]
// CPU 코어 수만큼 나눠 학습하고 weights.js 와 curve.json 을 저장합니다.
const { Worker, isMainThread, workerData, threadId } = require('worker_threads'), fs = require('fs'), os = require('os'), path = require('path');
const C = require('./core.js'), F = f => path.join(__dirname, f);
if (isMainThread) {
  const min = +process.argv[2] || 5, n = Math.max(1, os.cpus().length), sab = k => new SharedArrayBuffer(k);
  const sh = { P: sab(C.NP * 4), G: sab(C.NP * 4 * n), I: sab(64), n, min, stop: sab(4) }, P = new Float32Array(sh.P);
  if (process.argv[3]) P.set(load(process.argv[3])); else C.initParams(P);
  for (let i = 0; i < n; i++) new Worker(__filename, { workerData: { ...sh, i, warm: !!process.argv[3] } });
} else run(workerData);
function load(f) { const b = Buffer.from(fs.readFileSync(f, 'utf8').match(/w:"([^"]+)"/)[1], 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
function run({ P: p, G: g, I, stop: st, n, i, min, warm }) {
  const P = new Float32Array(p), all = new Float32Array(g), my = all.subarray(i * C.NP, (i + 1) * C.NP), B = new Int32Array(I), stop = new Int32Array(st), t0 = Date.now();
  const barrier = () => { const e = Atomics.load(B, 1); if (Atomics.add(B, 0, 1) === n - 1) { Atomics.store(B, 0, 0); Atomics.add(B, 1, 1); Atomics.notify(B, 1); } else while (Atomics.load(B, 1) === e) Atomics.wait(B, 1, e); };
  const adam = new C.Adam(), sum = new Float32Array(C.NP), lr0 = warm ? 3e-4 : 6e-4; let lr = lr0;
  const T = new C.PPO(P, { envs: 32, T: 128, seed: 11 + i + (warm ? 100 : 0), apply(G) {
    my.set(G); barrier();
    if (!i) { for (let k = 0; k < C.NP; k++) { let s = 0; for (let j = 0; j < n; j++) s += all[j * C.NP + k]; sum[k] = s / n; } adam.step(P, sum, lr); }
    barrier();
  } });
  if (warm) T.level = [1, 1, 1, 1];
  const curve = []; let acc = [];
  for (let it = 0; ; it++) {
    const f = Math.min(1, (Date.now() - t0) / 60000 / min); if (!i) Atomics.store(stop, 0, f >= 1 ? 1 : 0); barrier(); if (Atomics.load(stop, 0)) break;
    lr = lr0 * (1 - .9 * f); T.ent = (warm ? .006 : .012) * (1 - .8 * f); acc.push(...T.iterate());
    if (!i && it % 25 === 24) {
      const c = [0, 1, 2, 3].map(s => { const a = acc.filter(l => l[0] === s); return a.length ? a.filter(l => l[1] === 1).length / a.length : 0; });
      const row = { steps: T.steps * n, clear: c.map(x => +x.toFixed(3)), level: T.level.map(x => +x.toFixed(2)), ret: +(acc.reduce((s, l) => s + l[2], 0) / acc.length).toFixed(2) };
      curve.push(row); acc = []; if (it % 50 === 49) console.log(((Date.now() - t0) / 1000 | 0) + 's', JSON.stringify(row));
    }
  }
  if (!i) { fs.writeFileSync(F('weights.js'), `var WEIGHTS={steps:${T.steps * n},w:"${Buffer.from(P.buffer, 0, C.NP * 4).toString('base64')}"};\n`); fs.writeFileSync(F('curve.json'), JSON.stringify(curve)); }
}
