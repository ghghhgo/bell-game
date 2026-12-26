// 사용법: node eval.js [판 수=500]  — 학습 때 안 쓴 시드로 클리어율을 비교합니다.
const C = require('./core.js'), fs = require('fs'), path = require('path'), N = +process.argv[2] || 500;
const b = Buffer.from(fs.readFileSync(path.join(__dirname, 'weights.js'), 'utf8').match(/w:"([^"]+)"/)[1], 'base64');
const net = new C.Net(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))), out = {};
const bots = { random: e => e.rnd() * C.ACT | 0, rule: C.ruleBot, ai: (e, r) => { net.forward(e.observe(), 0); return net.sample(r.rnd()); }, aiGreedy: e => { net.forward(e.observe(), 0); return net.best(); } };
for (const [hp, dense] of [[1, 1], [1.5, 1]]) for (const k in bots) for (let s = 0; s < 4; s++) {
  let c = 0, d = 0, t = 0, kills = 0, by = {}; const r = new C.Env(424242);
  for (let i = 0; i < N; i++) { const e = new C.Env(9e6 + i * 131); e.reset({ stage: s, dense, hp, cls: i % 3 }); while (!e.done) e.step(bots[k](e, r)); if (e.done === 1) { c++; t += e.t; } if (e.done === 2) { d++; by[e.killer] = (by[e.killer] || 0) + 1; } kills += e.kills; }
  out[`${k}|${s}|${hp}`] = [+(c / N * 100).toFixed(1), +(d / N * 100).toFixed(1), +(t / (c || 1)).toFixed(1), +(kills / N).toFixed(1)];
  console.log(hp, C.STAGES[s].name, k, 'clear%', out[`${k}|${s}|${hp}`][0], 'dead%', out[`${k}|${s}|${hp}`][1], 'time', out[`${k}|${s}|${hp}`][2], 'kills', out[`${k}|${s}|${hp}`][3], k.startsWith('ai') ? JSON.stringify(by) : '');
}
fs.writeFileSync(path.join(__dirname, 'eval.json'), JSON.stringify(out));
