// 종이 울리면 — 게임 규칙(Env) + 신경망(Net) + PPO
// 브라우저, 웹 워커, Node가 모두 이 파일 하나를 함께 씁니다.
function BELL() {
  // ───────── 1. 규칙 숫자 (여기를 바꾸면 게임이 바뀝니다) ─────────
  const DT = 0.05, SUB = 2, P_SPEED = 4, TOUCH = 0.6, HEARTS = 1, CHARGE = 0.8;
  // 역할군: len 앞으로 닿는 칸, wide 옆 폭, c* 는 모아치기
  const CLS = [
    { id: 'bat', name: '야구부', cost: 10, dmg: 20, cd: .4, len: 1.5, wide: 1.5, cdmg: 40, push: 4, slow: 0, info: '넓게 휘두르고, 모아치면 멀리 날려 보냄' },
    { id: 'bow', name: '양궁부', cost: 10, dmg: 24, cd: .6, len: 6.5, wide: .6, cdmg: 48, push: 1, slow: 0, line: 1, info: '6칸 앞까지 쏘고, 모아쏘면 관통' },
    { id: 'ext', name: '방재부', cost: 5, dmg: 13, cd: .35, len: 2.5, wide: 1.5, cdmg: 26, push: 2, slow: 2, info: '소화기로 여럿을 한꺼번에 느리게 만듦' },
  ];
  const Z = {
    doze:  { name: '꾸벅이',   hp: 20, sp: 2.0, r: .15, stop: 3 },
    dash:  { name: '지각생',   hp: 50, sp: 2.7, r: .25 },
    big:   { name: '급식대장', hp: 90, sp: 2.2, r: .4 },
    blink: { name: '깜빡이',   hp: 60, sp: 0, r: .4, imm: 1, tp: 2, per: 1.6 },
    spit:  { name: '잉크통',   hp: 50, sp: 1.6, r: .35, shot: 2.6 },
    fee:   { name: '연체료',   hp: 420, sp: 1.6, r: 3, imm: 1, boss: 1, big: 1.0, shot: 2.4 },
    noise: { name: '잡음 PD',  hp: 360, sp: 1.2, r: 3, imm: 1, boss: 2, big: .9, shot: 2.0 },
  };
  const KINDS = Object.keys(Z), DX = [0, 0, 0, -1, 1], DY = [0, -1, 1, 0, 0]; // 정지, 위, 아래, 왼쪽, 오른쪽

  // ───────── 2. 맵 (# 벽/책장, d 낮은 가구, S 시작, G 출구) ─────────
  function carve(w, h, rects) {
    const g = Array.from({ length: h }, () => Array(w).fill('#'));
    for (const [x0, y0, x1, y1, c = '.'] of rects) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = c;
    return g;
  }
  function stacks() { // 지하 서고: 세로 책장 사이로 틈을 찾아 오른쪽으로
    const r = [[1, 1, 34, 13]], gaps = [[2, 9], [6, 11], [1, 8], [4, 11], [2, 7], [5, 10], [1, 8], [3, 11], [6, 12]];
    gaps.forEach((v, i) => { const x = 5 + i * 3 + (i > 4 ? 2 : 0); r.push([x, 1, x, 13, '#']); for (const y of v) r.push([x, y, x, Math.min(13, y + 1)]); });
    r.push([18, 6, 18, 8, 'd']);
    const g = carve(36, 15, r); g[12][2] = 'S'; for (let y = 5; y <= 8; y++) g[y][34] = 'G'; return g;
  }
  function vault() { const g = carve(17, 13, [[1, 1, 15, 11], [4, 3, 4, 3, '#'], [12, 3, 12, 3, '#'], [4, 9, 4, 9, '#'], [12, 9, 12, 9, '#']]); g[10][8] = 'S'; return g; }
  function onair() { // 방송실: 왼쪽 뉴스 책상, 오른쪽 방청석, 가운데 카메라
    const g = carve(25, 15, [[1, 1, 23, 13], [4, 4, 4, 9, 'd'], [5, 4, 7, 4, 'd'], [5, 9, 7, 9, 'd'], [16, 3, 20, 3, 'd'], [17, 6, 21, 6, 'd'], [16, 9, 20, 9, 'd'], [17, 12, 21, 12, 'd'], [11, 3, 11, 3, 'd'], [12, 11, 12, 11, 'd']]);
    g[7][12] = 'S'; return g;
  }
  function control() { const g = carve(19, 13, [[1, 1, 17, 11], [5, 4, 6, 4, 'd'], [12, 4, 13, 4, 'd'], [5, 8, 6, 8, 'd'], [12, 8, 13, 8, 'd']]); g[10][9] = 'S'; return g; }
  const STAGES = [
    { id: 'stacks', name: '지하 서고', goal: '오른쪽 비상구로 탈출', time: 90, grid: stacks(), mobs: [['doze', 5], ['dash', 4], ['big', 1], ['blink', 1], ['spit', 1]] },
    { id: 'vault', name: '서고 보스', goal: '연체료 처치', time: 60, grid: vault(), kill: 1, boss: 'fee', mobs: [] },
    { id: 'onair', name: '심야 방송실', goal: '좀비 전부 처치', time: 90, grid: onair(), kill: 1, doors: [[23, 1], [23, 13], [1, 1], [1, 13]], mobs: [['doze', 5], ['dash', 3], ['big', 1], ['blink', 1], ['spit', 2]] },
    { id: 'control', name: '방송실 보스', goal: '잡음 PD 처치', time: 60, grid: control(), kill: 1, boss: 'noise', doors: [[1, 1], [17, 1]], mobs: [] },
  ];
  for (const s of STAGES) {
    s.h = s.grid.length; s.w = s.grid[0].length; s.wall = new Uint8Array(s.w * s.h); s.floor = []; const goals = [];
    s.grid.forEach((row, y) => row.forEach((c, x) => { const i = y * s.w + x; if (c === '#' || c === 'd') s.wall[i] = c === '#' ? 1 : 2; else s.floor.push(i); if (c === 'S') s.start = [x, y]; if (c === 'G') goals.push(i); }));
    s.goalDist = bfs(s, goals, new Int16Array(s.w * s.h)); s.startDist = bfs(s, [s.start[1] * s.w + s.start[0]], new Int16Array(s.w * s.h));
    s.maxGoal = s.kill ? 1 : s.goalDist[s.start[1] * s.w + s.start[0]];
  }
  function bfs(s, src, out) {
    out.fill(999); const q = src.slice(); for (const i of q) out[i] = 0;
    for (let k = 0; k < q.length; k++) { const i = q[k], d = out[i] + 1; for (const j of [i - 1, i + 1, i - s.w, i + s.w]) if (!s.wall[j] && out[j] > d) { out[j] = d; q.push(j); } }
    return out;
  }

  // ───────── 3. 환경 ─────────
  const NZ = 7, ZF = 12, VIEW = 4, OBS = 81 + NZ * ZF + 46, ACT = 10;
  class Env {
    constructor(seed = 1) { this.s0 = seed >>> 0 || 1; this.obs = new Float32Array(OBS); }
    rnd() { let x = this.s0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s0 = x >>> 0; return this.s0 / 4294967296; }
    // stage 맵, cls 역할군, dense 좀비 수, hp 체력 배율, atk 공격력 배율, hearts 체력
    reset(o = {}) {
      const s = this.st = STAGES[o.stage ?? 0]; this.stage = o.stage ?? 0; this.cls = o.cls ?? 0; this.C = CLS[this.cls]; this.atk = o.atk ?? 1;
      this.hpMul = o.hp ?? 1; const dense = o.dense ?? 1; this.t = 0; this.done = 0; this.kills = 0; this.reward = 0; this.fx = []; this.hz = []; this.food = 0; this.crates = [];
      this.p = { x: s.start[0], y: s.start[1], tx: s.start[0], ty: s.start[1], prog: 1, dir: s.kill ? 1 : 4, cd: 0, ch: 0, still: 1, hearts: o.hearts ?? HEARTS, inv: 0 };
      this.zs = []; this.queue = []; this.dist = new Int16Array(s.w * s.h); this.pc = -1; this.nid = 0;
      for (const [k, n] of s.mobs) {
        const m = Math.max(k === 'doze' ? 1 : 0, Math.floor(n * dense + this.rnd()));
        for (let i = 0; i < m; i++) { if (s.doors) this.queue.push([k, 1 + this.rnd() * 22]); else { const c = this.cell(7); this.spawn(k, c % s.w, c / s.w | 0); } }
      }
      if (s.boss) { const b = this.spawn(s.boss, s.w >> 1, 3); b.hp = b.max = b.hp * (.25 + .75 * Math.min(1, dense)); b.aggro = true; b.sum = 0; }
      else for (let i = 0; i < 3; i++) { const c = this.cell(4); this.crates.push([c % s.w, c / s.w | 0]); }
      this.queue.sort((a, b) => a[1] - b[1]); this.total = this.zs.length + this.queue.length; this.field(); return this.observe();
    }
    cell(far) { const s = this.st; let c; do c = s.floor[this.rnd() * s.floor.length | 0]; while (s.startDist[c] < far); return c; }
    spawn(k, x, y) {
      const d = Z[k], hp = d.hp * this.hpMul;
      const z = { k, d, x, y, tx: x, ty: y, prog: 1, dir: 2, hp, max: hp, sp: d.sp, wait: 0, n: 0, tm: d.per ? d.per * (.4 + .6 * this.rnd()) : 0, sh: d.shot ? d.shot * (.5 + .5 * this.rnd()) : 0, aggro: !!this.st.kill, push: 0, pdir: 0, slow: 0, hurt: 0, id: this.nid++ };
      this.zs.push(z); return z;
    }
    field() { const i = this.p.ty * this.st.w + this.p.tx; if (i !== this.pc) { this.pc = i; bfs(this.st, [i], this.dist); } }
    pos(o) { const q = 1 - o.prog; return [o.tx + (o.x - o.tx) * q, o.ty + (o.y - o.ty) * q]; }
    reach(dir) { // 화살은 벽(책장)에 막힘
      const p = this.p; if (!this.C.line) return this.C.len; let n = 0; const X = Math.round(this.pos(p)[0]), Y = Math.round(this.pos(p)[1]);
      while (n < 6 && this.st.wall[(Y + DY[dir] * (n + 1)) * this.st.w + X + DX[dir] * (n + 1)] !== 1) n++; return n + .5;
    }
    inSwing(z, dir, len = this.reach(dir)) {
      const [px, py] = this.pos(this.p), [zx, zy] = z.d ? this.pos(z) : z, a = zx - px, b = zy - py, e = z.d && z.d.big ? .6 : 0;
      const f = a * DX[dir] + b * DY[dir], l = Math.abs(a * DY[dir]) + Math.abs(b * DX[dir]); return f > -.5 && f < len + e && l < this.C.wide + e;
    }
    fire(full) {
      const p = this.p, c = this.C, len = this.reach(p.dir), [x, y] = this.pos(p); p.cd = c.cd; p.ch = 0; this.fx.push({ full, dir: p.dir, x, y, len, wide: c.wide, age: 0, cls: this.cls });
      let hit = this.zs.filter(z => this.inSwing(z, p.dir, len));
      if (c.line && !full && hit.length > 1) { const d = z => { const q = this.pos(z); return Math.abs(q[0] - x) + Math.abs(q[1] - y); }; hit = [hit.reduce((a, b) => d(a) <= d(b) ? a : b)]; }
      for (const z of hit) {
        const h = Math.min(z.hp, (full ? c.cdmg : c.dmg) * this.atk); z.hp -= h; z.aggro = true; z.hurt = .15; this.reward += (z.d.r + .15) * h / z.max;
        if (c.slow) z.slow = c.slow * (full ? 1.5 : 1); if (full && !z.d.imm) { z.push = c.push; z.pdir = p.dir; } if (z.hp <= 0) this.kills++;
      }
      this.zs = this.zs.filter(z => z.hp > 0);
      this.crates = this.crates.filter(k => { if (!this.inSwing(k, p.dir, len)) return true; this.food += 5; this.reward += .08; return false; });
      if (this.st.boss && !this.zs.some(z => z.d.boss)) this.done = 1;
    }
    step(a) {
      this.reward = -.002; const mv = a % 5, btn = a / 5 | 0, p = this.p; // btn: 0 누르고 있기(모으기), 1 떼기(공격), 2 안 누름(사람 조작용)
      const g0 = this.st.goalDist[p.ty * this.st.w + p.tx];
      if (btn === 0) { if (p.cd <= 0) p.ch += DT * SUB; } else if (btn === 1 && p.cd <= 0) this.fire(p.ch >= CHARGE - 1e-6);
      for (let k = 0; k < SUB && !this.done; k++) this.tick(mv);
      p.still = p.prog >= 1 && !mv ? 1 : 0;
      if (!this.st.kill) this.reward += 3 * (g0 - this.st.goalDist[p.ty * this.st.w + p.tx]) / this.st.maxGoal;
      if (this.done === 1) this.reward += 3; else if (this.done) this.reward -= 1.5; return this.reward;
    }
    ouch(who) { const p = this.p; if (p.inv > 0 || this.done) return; p.hearts--; p.inv = 1.5; this.reward -= 1; this.killer = who; if (p.hearts <= 0) this.done = 2; }
    mark(x0, y0, x1, y1, t, who) { this.hz.push({ x0, y0, x1, y1, t, T: t, who }); } // 붉게 예고한 뒤 터지는 바닥
    tick(mv) {
      const p = this.p, s = this.st; this.t += DT; p.cd = Math.max(0, p.cd - DT); p.inv = Math.max(0, p.inv - DT);
      for (const f of this.fx) f.age += DT; if (this.fx.length && this.fx[0].age > .25) this.fx.shift();
      while (this.queue.length && this.queue[0][1] <= this.t) { const [k] = this.queue.shift(), d = s.doors[this.rnd() * s.doors.length | 0]; this.spawn(k, d[0], d[1]); }
      if (p.prog >= 1 && mv) this.go(p, mv);
      if (p.prog < 1) { p.prog += P_SPEED * DT; if (p.prog >= 1 - 1e-6) { const o = p.prog - 1; p.prog = 1; p.x = p.tx; p.y = p.ty; if (mv && o > 1e-6) { this.go(p, mv); if (p.prog < 1) p.prog += o; } } }
      this.field(); const [px, py] = this.pos(p), n = this.zs.length;
      for (let i = 0; i < n; i++) { const z = this.zs[i]; this.moveZ(z); if (z.push) continue; const [zx, zy] = this.pos(z), r = z.d.big || TOUCH; if (Math.abs(zx - px) < r && Math.abs(zy - py) < r) this.ouch(z.d.name); }
      for (const h of this.hz) { h.t -= DT; if (h.t <= 0 && px > h.x0 - .5 && px < h.x1 + .5 && py > h.y0 - .5 && py < h.y1 + .5) this.ouch(h.who); }
      this.hz = this.hz.filter(h => h.t > 0); if (this.done) return;
      if (!s.boss && (s.kill ? !this.zs.length && !this.queue.length : s.goalDist[p.ty * s.w + p.tx] === 0)) this.done = 1; else if (this.t >= s.time) this.done = 3;
    }
    go(o, d) { const x = o.tx + DX[d], y = o.ty + DY[d]; if (this.st.wall[y * this.st.w + x]) return false; o.dir = d; /* 움직일 때만 방향이 바뀐다 */ o.x = o.tx; o.y = o.ty; o.tx = x; o.ty = y; o.prog = 0; return true; }
    toward(x, y) { const w = this.st.w, D = this.dist, b = D[y * w + x]; let r = 0, n = 0; for (let d = 1; d < 5; d++) if (D[(y + DY[d]) * w + x + DX[d]] < b && this.rnd() * ++n < 1) r = d; return r; }
    boss(z) { // 보스 공격. 체력이 절반 아래면 2단계
      const p = this.p, s = this.st, rage = z.hp < z.max / 2; z.rage = rage; z.sh -= DT; if (z.sh > 0) return; z.sh = z.d.shot * (rage ? .75 : 1);
      if (z.d.boss === 1) { // 연체료: 발밑 3x3에 책 무더기 낙하
        this.mark(p.tx - 1, p.ty - 1, p.tx + 1, p.ty + 1, 1, z.d.name); z.sp = rage ? 2.2 : 1.6;
        if (rage) for (let i = 0; i < 2; i++) { const c = this.cell(0), x = c % s.w, y = c / s.w | 0; this.mark(x - 1, y - 1, x + 1, y + 1, 1.2, z.d.name); }
      } else { // 잡음 PD: 가로·세로 전파, 3번째마다 자리 이동, 체력이 깎이면 지각생 호출
        const row = this.rnd() < .5; if (row || rage) this.mark(1, p.ty, s.w - 2, p.ty, 1, z.d.name); if (!row || rage) this.mark(p.tx, 1, p.tx, s.h - 2, 1, z.d.name);
        if (++z.n % 3 === 0) { let c, k = 0; do c = this.cell(0); while (this.dist[c] < 5 && k++ < 50); z.x = z.tx = c % s.w; z.y = z.ty = c / s.w | 0; z.prog = 1; z.wait = .6; }
        const q = z.hp < z.max / 3 ? 2 : z.hp < z.max * 2 / 3 ? 1 : 0; if (z.sum < q) { z.sum++; const d = s.doors[this.rnd() * 2 | 0]; this.spawn('dash', d[0], d[1]); }
      }
    }
    moveZ(z) {
      z.hurt = Math.max(0, z.hurt - DT); z.slow = Math.max(0, z.slow - DT);
      if (z.push) { if (z.prog >= 1) { if (z.push-- <= 1 || !this.go(z, z.pdir)) { z.push = 0; z.wait = .2; return; } } z.prog = Math.min(1, z.prog + 14 * DT); if (z.prog >= 1) { z.x = z.tx; z.y = z.ty; } return; }
      const w = this.st.w, D = this.dist[z.ty * w + z.tx], k = z.slow ? .5 : 1; if (!z.aggro && D <= 8) z.aggro = true;
      if (z.d.boss) this.boss(z);
      else if (z.d.shot && z.aggro && D < 8) { z.sh -= DT * k; if (z.sh <= 0) { z.sh = z.d.shot; z.wait = .5; this.mark(this.p.tx, this.p.ty, this.p.tx, this.p.ty, .8, z.d.name); } }
      if (z.d.tp) { if (!z.aggro) return; z.tm -= DT * k; if (z.tm > 0) return; z.tm = z.d.per; for (let i = 0; i < z.d.tp; i++) { const d = this.toward(z.x, z.y); if (!d) break; z.dir = d; z.x += DX[d]; z.y += DY[d]; } z.tx = z.x; z.ty = z.y; return; }
      if (z.wait > 0) { z.wait -= DT; return; }
      if (z.prog >= 1) { let d; if (z.aggro) d = this.toward(z.x, z.y); else if (this.rnd() < .04) d = 1 + (this.rnd() * 4 | 0); else return; if (!d || !this.go(z, d)) return; if (z.d.stop && ++z.n % z.d.stop === 0) z.wait = .7; }
      z.prog += z.sp * k * DT; if (z.prog >= 1 - 1e-6) { z.prog = 1; z.x = z.tx; z.y = z.ty; }
    }
    danger(x, y) { let m = 0; for (const h of this.hz) if (x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1) m = Math.max(m, 1.2 - h.t); return m; }
    // AI가 보는 정보: 주변 9x9(벽 1, 위험 바닥 음수), 가까운 적 7마리, 내 상태와 목표 방향
    observe() {
      const o = this.obs, s = this.st, p = this.p, w = s.w; o.fill(0); let k = 0;
      for (let y = -VIEW; y <= VIEW; y++) for (let x = -VIEW; x <= VIEW; x++, k++) { const a = p.tx + x, b = p.ty + y; if (a < 0 || b < 0 || a >= w || b >= s.h || s.wall[b * w + a]) o[k] = 1; else if (this.hz.length) o[k] = -this.danger(a, b); }
      const [px, py] = this.pos(p), L = [];
      for (const z of this.zs) { const d = this.dist[z.ty * w + z.tx]; if (d < 13 || z.d.boss) L.push([d + (z.prog < 1 ? .5 : 0), z, ...this.pos(z)]); }
      L.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < NZ; i++, k += ZF) {
        if (i >= L.length) continue; const [D, z, zx, zy] = L[i], m = z.prog < 1 ? 1 : 0;
        o[k] = 1; o[k + 1] = (zx - px) / 4; o[k + 2] = (zy - py) / 4; o[k + 3] = Math.max(0, 1 - D / 8); o[k + 4] = m * DX[z.dir]; o[k + 5] = m * DY[z.dir];
        o[k + 6] = Math.min(6, Math.ceil(z.hp / this.C.dmg)) / 3; o[k + 7] = z.sp * (z.slow ? .5 : 1) / 3; o[k + 8] = z.d.tp ? 1 - z.tm / z.d.per : z.d.shot ? 1 - z.sh / z.d.shot : 0; o[k + 9] = (z.d.tp || 0) / 2; o[k + 10] = Math.max(z.wait, z.push ? 1 : 0); o[k + 11] = z.d.boss ? 1 : 0;
      }
      o[k++] = px - p.tx; o[k++] = py - p.ty; o[k + p.dir - 1] = 1; k += 4;
      o[k++] = p.cd / this.C.cd; o[k++] = Math.min(1, p.ch / CHARGE); o[k++] = p.ch >= CHARGE ? 1 : 0; o[k++] = p.still;
      const G = s.goalDist, g = G[p.ty * w + p.tx];
      for (let d = 1; d < 5; d++) o[k++] = s.kill ? 0 : Math.max(-1, Math.min(1, g - G[(p.ty + DY[d]) * w + p.tx + DX[d]]));
      for (let d = 1; d < 5; d++) { const len = this.reach(d); let n = 0; for (const e of L) if (this.inSwing(e[1], d, len)) n++; o[k++] = Math.min(3, n) / 2; }
      for (let d = 0; d < 5; d++) { const a = p.tx + DX[d], b = p.ty + DY[d]; let m = 5; for (const e of L) { const n = Math.abs(e[2] - a) + Math.abs(e[3] - b) - (e[1].d.big ? .4 : 0); if (n < m) m = n; } o[k++] = 1 - m / 5; }
      for (let d = 0; d < 5; d++) o[k++] = this.danger(p.tx + DX[d], p.ty + DY[d]);
      o[k++] = this.t / s.time; o[k++] = s.boss ? (this.zs.find(z => z.d.boss)?.hp || 0) / 400 : s.kill ? (this.zs.length + this.queue.length) / 12 : g / 45;
      o[k + this.stage] = 1; k += 4; o[k + this.cls] = 1; k += 3; o[k++] = p.hearts / 2; o[k++] = p.inv; o[k++] = this.atk - 1;
      let c = null, cd = 6; for (const q of this.crates) { const n = Math.abs(q[0] - px) + Math.abs(q[1] - py); if (n < cd) { cd = n; c = q; } } if (c) { o[k] = 1; o[k + 1] = (c[0] - px) / 4; o[k + 2] = (c[1] - py) / 4; } k += 3; o[k] = 1;
      return o;
    }
  }

  // ───────── 4. 신경망: 입력 211 → 128 → 96 → 행동 10개(이동 5 x 버튼 2) + 가치 1개 ─────────
  const H1 = 128, H2 = 96, OUT = ACT + 1;
  const o1 = OBS * H1, o2 = o1 + H1, o3 = o2 + H1 * H2, o4 = o3 + H2, o5 = o4 + H2 * OUT, NP = o5 + OUT;
  function initParams(P, seed = 7) {
    const e = new Env(seed), n = () => Math.sqrt(-2 * Math.log(e.rnd() + 1e-9)) * Math.cos(6.2832 * e.rnd());
    P.fill(0);
    for (let i = 0; i < o1; i++) P[i] = n() * .12;
    for (let i = o2; i < o3; i++) P[i] = n() * Math.sqrt(2 / H1);
    for (let i = o4; i < o5; i++) P[i] = n() * ((i - o4) % OUT === ACT ? .1 : .01);
    return P;
  }
  class Net {
    constructor(P) { this.P = P; this.a = new Float32Array(H1); this.b = new Float32Array(H2); this.y = new Float32Array(OUT); this.pr = new Float32Array(ACT); this.da = new Float32Array(H1); this.db = new Float32Array(H2); this.dy = new Float32Array(OUT); }
    forward(X, xo) {
      const { P, a, b, y, pr } = this;
      for (let j = 0; j < H1; j++) a[j] = P[o1 + j];
      for (let i = 0; i < OBS; i++) { const v = X[xo + i]; if (v !== 0) { const w = i * H1; for (let j = 0; j < H1; j++) a[j] += v * P[w + j]; } }
      for (let j = 0; j < H2; j++) b[j] = P[o3 + j];
      for (let i = 0; i < H1; i++) { const v = a[i]; if (v > 0) { const w = o2 + i * H2; for (let j = 0; j < H2; j++) b[j] += v * P[w + j]; } else a[i] = 0; }
      for (let j = 0; j < OUT; j++) y[j] = P[o5 + j];
      for (let i = 0; i < H2; i++) { const v = b[i]; if (v > 0) { const w = o4 + i * OUT; for (let j = 0; j < OUT; j++) y[j] += v * P[w + j]; } else b[i] = 0; }
      let m = -1e9, s = 0; for (let j = 0; j < ACT; j++) if (y[j] > m) m = y[j];
      for (let j = 0; j < ACT; j++) s += pr[j] = Math.exp(y[j] - m); for (let j = 0; j < ACT; j++) pr[j] /= s;
      return y[ACT];
    }
    backward(X, xo, G) { // dy를 채운 뒤 호출
      const { P, a, b, da, db, dy } = this;
      for (let j = 0; j < OUT; j++) G[o5 + j] += dy[j];
      for (let i = 0; i < H2; i++) { const v = b[i]; db[i] = 0; if (v > 0) { const w = o4 + i * OUT; let s = 0; for (let j = 0; j < OUT; j++) { s += dy[j] * P[w + j]; G[w + j] += v * dy[j]; } db[i] = s; } }
      for (let j = 0; j < H2; j++) G[o3 + j] += db[j];
      for (let i = 0; i < H1; i++) { const v = a[i]; da[i] = 0; if (v > 0) { const w = o2 + i * H2; let s = 0; for (let j = 0; j < H2; j++) { s += db[j] * P[w + j]; G[w + j] += v * db[j]; } da[i] = s; } }
      for (let j = 0; j < H1; j++) G[o1 + j] += da[j];
      for (let i = 0; i < OBS; i++) { const v = X[xo + i]; if (v !== 0) { const w = i * H1; for (let j = 0; j < H1; j++) G[w + j] += v * da[j]; } }
    }
    sample(r) { let i = 0; for (; i < ACT - 1; i++) { r -= this.pr[i]; if (r < 0) break; } return i; }
    best() { let m = 0; for (let i = 1; i < ACT; i++) if (this.pr[i] > this.pr[m]) m = i; return m; }
  }
  class Adam {
    constructor() { this.m = new Float32Array(NP); this.v = new Float32Array(NP); this.t = 0; }
    step(P, G, lr) {
      let n = 0; for (let i = 0; i < NP; i++) n += G[i] * G[i]; n = Math.sqrt(n); const c = n > .5 ? .5 / n : 1; this.t++;
      const k = lr * Math.sqrt(1 - Math.pow(.999, this.t)) / (1 - Math.pow(.9, this.t)), { m, v } = this;
      for (let i = 0; i < NP; i++) { const g = G[i] * c; m[i] = .9 * m[i] + .1 * g; v[i] = .999 * v[i] + .001 * g * g; P[i] -= k * m[i] / (Math.sqrt(v[i]) + 1e-7); }
    }
  }

  // ───────── 5. PPO ─────────
  class PPO {
    // apply(G): 기울기를 받아 파라미터를 고치는 함수 (여러 스레드로 나눌 때 바꿔 끼움)
    constructor(P, { envs = 32, T = 128, seed = 1, stages = [0, 1, 2, 3], apply } = {}) {
      Object.assign(this, { P, N: envs, T, stages, net: new Net(P), adam: new Adam(), steps: 0, lr: 5e-4, ent: .01, gamma: .99, lam: .95, epochs: 3, mb: 512 });
      this.apply = apply || (G => this.adam.step(P, G, this.lr));
      this.R = new Env(seed * 7919); this.E = Array.from({ length: envs }, (_, i) => new Env(seed * 1000 + i * 77 + 1));
      const M = envs * T; this.X = new Float32Array(M * OBS); this.A = new Uint8Array(M); this.LP = new Float32Array(M); this.V = new Float32Array(M + envs); this.Rw = new Float32Array(M); this.D = new Uint8Array(M); this.Ad = new Float32Array(M); this.G = new Float32Array(NP); this.idx = new Int32Array(M).map((_, i) => i);
      this.level = [.05, .05, .05, .05]; this.inc = .01; this.ret = new Float32Array(envs); this.log = []; this.E.forEach(e => this.fresh(e));
    }
    // 커리큘럼: 깨면 level이 올라 좀비가 늘고, 죽으면 조금 내려감
    fresh(e) { const r = this.R, s = this.stages[r.rnd() * this.stages.length | 0], L = this.level[s]; e.hard = r.rnd() < .7; e.reset({ stage: s, dense: (e.hard ? 1 : r.rnd()) * L * 1.1, hp: L > .6 ? [1, 1, 1.2, 1.5][r.rnd() * 4 | 0] : 1, cls: r.rnd() * 3 | 0, atk: 1 + .5 * r.rnd() * r.rnd(), hearts: HEARTS }); }
    collect() {
      const { N, T, net, E } = this;
      for (let t = 0; t < T; t++) for (let n = 0; n < N; n++) {
        const k = t * N + n, e = E[n]; this.X.set(e.obs, k * OBS); this.V[k] = net.forward(this.X, k * OBS);
        const a = net.sample(this.R.rnd()); this.A[k] = a; this.LP[k] = Math.log(net.pr[a] + 1e-9);
        this.Rw[k] = e.step(a); this.ret[n] += this.Rw[k]; this.D[k] = e.done ? 1 : 0;
        if (e.done) { if (e.hard) this.level[e.stage] = Math.max(.05, Math.min(1, this.level[e.stage] + (e.done === 1 ? this.inc : -this.inc))); this.log.push([e.stage, e.done, this.ret[n], e.kills]); this.ret[n] = 0; this.fresh(e); } else e.observe();
      }
      for (let n = 0; n < N; n++) { this.V[T * N + n] = net.forward(E[n].obs, 0); let g = 0; for (let t = T - 1; t >= 0; t--) { const k = t * N + n, nd = 1 - this.D[k]; g = this.Rw[k] + nd * this.gamma * this.V[k + N] - this.V[k] + nd * this.gamma * this.lam * g; this.Ad[k] = g; } }
      this.steps += N * T;
    }
    update() {
      const { idx, G, net, X } = this, M = idx.length;
      for (let ep = 0; ep < this.epochs; ep++) {
        for (let i = M - 1; i > 0; i--) { const j = this.R.rnd() * (i + 1) | 0, q = idx[i]; idx[i] = idx[j]; idx[j] = q; }
        for (let b = 0; b + this.mb <= M; b += this.mb) {
          let mu = 0, sd = 0; for (let i = b; i < b + this.mb; i++) mu += this.Ad[idx[i]]; mu /= this.mb;
          for (let i = b; i < b + this.mb; i++) sd += (this.Ad[idx[i]] - mu) ** 2; sd = Math.sqrt(sd / this.mb) + 1e-6; G.fill(0);
          for (let i = b; i < b + this.mb; i++) {
            const k = idx[i], v = net.forward(X, k * OBS), a = this.A[k], pr = net.pr, dy = net.dy, adv = (this.Ad[k] - mu) / sd;
            const r = Math.exp(Math.log(pr[a] + 1e-9) - this.LP[k]), clip = (adv > 0 && r > 1.2) || (adv < 0 && r < .8);
            let H = 0; for (let j = 0; j < ACT; j++) H -= pr[j] * Math.log(pr[j] + 1e-9);
            const q = clip ? 0 : -adv * r;
            for (let j = 0; j < ACT; j++) dy[j] = (q * ((j === a ? 1 : 0) - pr[j]) + this.ent * pr[j] * (Math.log(pr[j] + 1e-9) + H)) / this.mb;
            dy[ACT] = .5 * (v - (this.V[k] + this.Ad[k])) / this.mb;
            net.backward(X, k * OBS, G);
          }
          this.apply(G);
        }
      }
    }
    iterate() { this.collect(); this.update(); const l = this.log; this.log = []; return l; }
  }
  // 비교용: 사람이 짠 단순 규칙 (목표로 가면서 사거리에 들어오면 휘두름)
  function ruleBot(e) {
    const p = e.p, s = e.st, w = s.w; let m = 0, best = s.kill ? 0 : s.goalDist[p.ty * w + p.tx];
    if (!s.kill) for (let d = 1; d < 5; d++) { const g = s.goalDist[(p.ty + DY[d]) * w + p.tx + DX[d]]; if (g < best) { best = g; m = d; } }
    let hit = false; for (const z of e.zs) if (e.inSwing(z, p.dir)) hit = true;
    if (!hit) for (const z of e.zs) for (let d = 1; d < 5; d++) if (e.inSwing(z, d)) { m = d; }
    return (hit ? 0 : m) + (hit ? 5 : 0);
  }
  return { Env, Net, Adam, PPO, ruleBot, initParams, STAGES, Z, KINDS, CLS, CHARGE, HEARTS, OBS, ACT, NP, H1, H2, DX, DY };
}
if (typeof module !== 'undefined') module.exports = BELL();
