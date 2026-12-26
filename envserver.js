// fast.c 가 띄우는 환경 서버: 표준입력으로 행동을 받고 표준출력으로 관측·보상을 보냅니다.
const C = require('./core.js'), fs = require('fs'), N = +process.argv[2], seed = +process.argv[3], lv = +process.argv[4] || .05;
const T = new C.PPO(new Float32Array(C.NP), { envs: N, T: 1, seed }); T.level = [lv, lv, lv, lv];
const out = new Float32Array(N * (C.OBS + 2)), buf = Buffer.from(out.buffer), act = Buffer.alloc(N);
let log = [], n = 0, t0 = Date.now(), curve = [];
const rd = () => { let o = 0; while (o < N) { let k; try { k = fs.readSync(0, act, o, N - o); } catch (e) { if (e.code === 'EAGAIN') continue; throw e; } if (!k) { if (seed === 1) fs.writeFileSync(__dirname + '/curve.json', JSON.stringify(curve)); process.exit(); } o += k; } };
const wr = () => { let o = 0; while (o < buf.length) { try { o += fs.writeSync(1, buf, o, buf.length - o); } catch (e) { if (e.code !== 'EAGAIN') throw e; } } };
const put = i => out.set(T.E[i].observe(), i * (C.OBS + 2));
for (let i = 0; i < N; i++) put(i); wr();
for (;;) {
  rd(); n += N;
  for (let i = 0; i < N; i++) {
    const e = T.E[i], j = i * (C.OBS + 2) + C.OBS; out[j] = e.step(act[i]); out[j + 1] = e.done;
    if (e.done) { if (e.hard) { T.level[e.stage] = Math.max(.05, Math.min(1, T.level[e.stage] + (e.done === 1 ? .004 : -.004))); log.push([e.stage, e.done]); } T.fresh(e); }
    put(i);
  }
  wr();
  if (seed === 1 && log.length && n % (N * 1024) === 0) {
    const row = { steps: n * 2, clear: [0, 1, 2, 3].map(s => { const a = log.filter(l => l[0] === s); return +(a.filter(l => l[1] === 1).length / (a.length || 1)).toFixed(3); }), level: T.level.map(x => +x.toFixed(2)) };
    curve.push(row); log = []; if (curve.length % 12 === 0) console.error(((Date.now() - t0) / 1000 | 0) + 's', JSON.stringify(row));
  }
}
