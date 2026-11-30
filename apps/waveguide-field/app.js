/* ============================================================
   导波结构场结构可视化
   - 矩形波导: TE_mn / TM_mn 解析场
   - 同轴线: TEM 解析场
   - 微带线: 准 TEM，Laplace 数值解 + 90° 旋转近似 H
   ============================================================ */

// ---------- 配置 ----------
const C = 299.792458; // mm/ns -> GHz·mm 换算用

const STRUCTURES = {
  rectangular: {
    label: '矩形波导',
    modes: {
      TE10: { type: 'TE', m: 1, n: 0, label: 'TE₁₀' },
      TE20: { type: 'TE', m: 2, n: 0, label: 'TE₂₀' },
      TE01: { type: 'TE', m: 0, n: 1, label: 'TE₀₁' },
      TE11: { type: 'TE', m: 1, n: 1, label: 'TE₁₁' },
      TM11: { type: 'TM', m: 1, n: 1, label: 'TM₁₁' },
      TM21: { type: 'TM', m: 2, n: 1, label: 'TM₂₁' },
    },
    params: [
      { key: 'a', label: '宽边 a', unit: 'mm', value: 22.86, min: 5, max: 60, step: 0.1 },
      { key: 'b', label: '窄边 b', unit: 'mm', value: 10.16, min: 2, max: 40, step: 0.1 },
      { key: 'freq', label: '工作频率', unit: 'GHz', value: 10, min: 1, max: 40, step: 0.1 },
    ],
    note: '默认尺寸对应 WR-90 波导（8.2–12.4 GHz）。TE₁₀ 为主模，截止频率最低。',
  },
  coaxial: {
    label: '同轴线',
    modes: {
      TEM: { type: 'TEM', m: 0, n: 0, label: 'TEM' },
    },
    params: [
      { key: 'a', label: '内导体半径 a', unit: 'mm', value: 1.5, min: 0.2, max: 10, step: 0.1 },
      { key: 'b', label: '外导体内半径 b', unit: 'mm', value: 3.5, min: 0.5, max: 20, step: 0.1 },
      { key: 'freq', label: '工作频率', unit: 'GHz', value: 5, min: 0.1, max: 30, step: 0.1 },
    ],
    note: 'TEM 模无截止频率；特性阻抗 Z₀ = 60 ln(b/a) / √εᵣ（空气时 εᵣ=1）。',
  },
  microstrip: {
    label: '微带线',
    modes: {
      QuasiTEM: { type: 'QuasiTEM', m: 0, n: 0, label: '准 TEM' },
    },
    params: [
      { key: 'w', label: '条带宽度 w', unit: 'mm', value: 3.0, min: 0.2, max: 20, step: 0.1 },
      { key: 'h', label: '介质厚度 h', unit: 'mm', value: 1.5, min: 0.2, max: 10, step: 0.1 },
      { key: 'er', label: '介电常数 εᵣ', unit: '', value: 4.4, min: 1, max: 12, step: 0.1 },
      { key: 'freq', label: '工作频率', unit: 'GHz', value: 3, min: 0.1, max: 20, step: 0.1 },
    ],
    note: '微带线为非均匀介质，严格来说不存在纯 TEM 模；准 TEM 近似适用于常用频段。',
  },
};

const COLORS = {
  E: '#d64545',
  ESoft: 'rgba(214,69,69,.35)',
  H: '#2563eb',
  HSoft: 'rgba(37,99,235,.35)',
  Long: '#7c3aed',
  wall: '#334155',
  wallFill: '#e2e8f0',
  conductor: '#b45309',
  substrate: '#dbeafe',
  grid: '#e8edf5',
  text: '#64748b',
};

// ---------- 状态 ----------
const state = {
  type: 'rectangular',
  mode: 'TE10',
  phase: Math.PI / 4, // rad，默认 45° 使横向场与纵向分量同时可见
  playing: true,
  speed: 1,
  showE: true,
  showH: true,
  showLong: true,
  showGrid: false,
  params: {
    rectangular: { a: 22.86, b: 10.16, freq: 10 },
    coaxial: { a: 1.5, b: 3.5, freq: 5 },
    microstrip: { w: 3.0, h: 1.5, er: 4.4, freq: 3 },
  },
  microstripSolution: null,
  microstripKey: '',
};

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const crossCanvas = $('crossCanvas');
const longCanvas = $('longCanvas');

// ---------- 工具函数 ----------
function fitCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: rect.width, h: rect.height };
}

function drawArrow(ctx, x1, y1, x2, y2, color, lineWidth = 1.6, head = 5) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return;
  const ux = dx / len, uy = dy / len;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  // 箭头
  const bx = x2, by = y2;
  const a1 = Math.atan2(uy, ux) + Math.PI - 0.42;
  const a2 = Math.atan2(uy, ux) + Math.PI + 0.42;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx + head * Math.cos(a1), by + head * Math.sin(a1));
  ctx.lineTo(bx + head * Math.cos(a2), by + head * Math.sin(a2));
  ctx.closePath();
  ctx.fill();
}

function drawDoubleArrow(ctx, x1, y1, x2, y2, color, lineWidth = 1.6, head = 5) {
  drawArrow(ctx, x1, y1, x2, y2, color, lineWidth, head);
  drawArrow(ctx, x2, y2, x1, y1, color, lineWidth, head);
}

function drawSymbol(ctx, x, y, value, maxAbs, color, r = 6) {
  const norm = Math.abs(value) / maxAbs;
  if (norm < 0.08) return;
  ctx.globalAlpha = Math.min(1, 0.3 + norm * 0.8);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, r * (0.7 + 0.3 * norm), 0, Math.PI * 2);
  ctx.stroke();
  if (value >= 0) {
    // ⊙ 出纸面
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.6, r * 0.24 * norm), 0, Math.PI * 2);
    ctx.fill();
  } else {
    // ⊗ 入纸面
    const d = r * 0.55;
    ctx.beginPath();
    ctx.moveTo(x - d, y - d); ctx.lineTo(x + d, y + d);
    ctx.moveTo(x + d, y - d); ctx.lineTo(x - d, y + d);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawGrid(ctx, region, nx, ny) {
  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 0.6;
  for (let i = 0; i <= nx; i++) {
    const x = region.x + (i / nx) * region.w;
    ctx.beginPath(); ctx.moveTo(x, region.y); ctx.lineTo(x, region.y + region.h); ctx.stroke();
  }
  for (let j = 0; j <= ny; j++) {
    const y = region.y + (j / ny) * region.h;
    ctx.beginPath(); ctx.moveTo(region.x, y); ctx.lineTo(region.x + region.w, y); ctx.stroke();
  }
}

// 绘制矢量场网格箭头（自动归一化）
function drawVectorGrid(ctx, region, fieldFn, color, nx = 12, ny = 9, maxLenScale = 0.72) {
  const cells = [];
  let maxMag = 0;
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= ny; j++) {
      const u = i / nx, v = j / ny;
      const f = fieldFn(u, v);
      const mag = Math.hypot(f.x, f.y);
      cells.push({ u, v, fx: f.x, fy: f.y, mag });
      if (mag > maxMag) maxMag = mag;
    }
  }
  if (maxMag < 1e-9) return;
  const cellW = region.w / nx, cellH = region.h / ny;
  const maxLen = Math.min(cellW, cellH) * maxLenScale;
  for (const c of cells) {
    if (c.mag < maxMag * 0.06) continue;
    const px = region.x + c.u * region.w;
    const py = region.y + (1 - c.v) * region.h; // 物理 y 向上
    const len = (c.mag / maxMag) * maxLen;
    const dx = (c.fx / c.mag) * len;
    const dy = -(c.fy / c.mag) * len; // canvas y 翻转
    drawArrow(ctx, px - dx / 2, py - dy / 2, px + dx / 2, py + dy / 2, color, 1.5, Math.min(5, len * 0.45));
  }
}

// 绘制纵向分量符号网格
function drawLongGrid(ctx, region, fieldFn, color, nx = 7, ny = 5) {
  const vals = [];
  let maxAbs = 0;
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= ny; j++) {
      const u = i / nx, v = j / ny;
      const val = fieldFn(u, v);
      vals.push({ u, v, val });
      if (Math.abs(val) > maxAbs) maxAbs = Math.abs(val);
    }
  }
  if (maxAbs < 1e-9) return;
  for (const p of vals) {
    const px = region.x + p.u * region.w;
    const py = region.y + (1 - p.v) * region.h;
    drawSymbol(ctx, px, py, p.val, maxAbs, color);
  }
}

// ---------- 矩形波导解析场 ----------
// 返回归一化场分量；u=x/a, v=y/b, θ=ωt-βz
function rectField(mode, u, v, theta) {
  const { type, m, n } = mode;
  const mx = m * Math.PI * u;
  const ny = n * Math.PI * v;
  const c = Math.cos(theta);
  const s = Math.sin(theta);

  if (type === 'TE') {
    const Ex = n ? -n * Math.cos(mx) * Math.sin(ny) * s : 0;
    const Ey = m ? m * Math.sin(mx) * Math.cos(ny) * s : 0;
    const Hx = m ? -m * Math.sin(mx) * Math.cos(ny) * s : 0;
    const Hy = n ? -n * Math.cos(mx) * Math.sin(ny) * s : 0;
    const Hz = Math.cos(mx) * Math.cos(ny) * c;
    return { Ex, Ey, Ez: 0, Hx, Hy, Hz };
  } else {
    // TM: m,n >= 1
    const norm = Math.max(m * m + n * n, 1);
    const Ex = m * Math.cos(mx) * Math.sin(ny) * s / norm;
    const Ey = n * Math.sin(mx) * Math.cos(ny) * s / norm;
    const Ez = Math.sin(mx) * Math.sin(ny) * c;
    const Hx = -n * Math.sin(mx) * Math.cos(ny) * s / norm;
    const Hy = m * Math.cos(mx) * Math.sin(ny) * s / norm;
    return { Ex, Ey, Ez, Hx, Hy, Hz: 0 };
  }
}

// ---------- 同轴线 TEM 解析场 ----------
function coaxField(u, v, theta, ratio) {
  // u,v ∈ [0,1] 映射到 [-1,1]
  const x = 2 * u - 1, y = 2 * v - 1;
  const r = Math.hypot(x, y);
  const inner = ratio; // a/b
  if (r < inner || r > 1) return { Ex: 0, Ey: 0, Hx: 0, Hy: 0, inside: false };
  const mag = (1 / r) * Math.cos(theta);
  const Ex = (x / r) * mag;
  const Ey = (y / r) * mag;
  // H = ẑ × E (旋转 90°)
  const Hx = -Ey, Hy = Ex;
  return { Ex, Ey, Hx, Hy, inside: true };
}

// ---------- 微带线 Laplace 求解 ----------
function computeMicrostripSolution(p) {
  const key = `${p.w}|${p.h}|${p.er}`;
  if (state.microstripSolution && state.microstripKey === key) return state.microstripSolution;

  const NX = 96, NY = 72;
  const xMax = Math.max(p.w * 2.2, p.h * 6);
  const yMax = p.h + Math.max(p.h * 3, p.w * 1.5);
  const dx = (2 * xMax) / (NX - 1);
  const dy = yMax / (NY - 1);
  const V = new Float64Array(NX * NY);
  const eps = new Float64Array(NX * NY);
  const fixed = new Uint8Array(NX * NY);

  for (let j = 0; j < NY; j++) {
    const y = j * dy;
    for (let i = 0; i < NX; i++) {
      eps[j * NX + i] = y < p.h ? p.er : 1;
    }
  }

  const jGround = 0;
  const jStrip = Math.round(p.h / dy);
  for (let i = 0; i < NX; i++) {
    const x = -xMax + i * dx;
    fixed[jGround * NX + i] = 1;
    V[jGround * NX + i] = 0;
    if (Math.abs(x) <= p.w / 2 && jStrip < NY - 1) {
      fixed[jStrip * NX + i] = 1;
      V[jStrip * NX + i] = 1;
    }
  }
  // 顶部与左右设为 Neumann 近似（复制相邻）
  for (let i = 0; i < NX; i++) fixed[(NY - 1) * NX + i] = 1;

  const omega = 1.85;
  for (let iter = 0; iter < 900; iter++) {
    for (let j = 1; j < NY - 1; j++) {
      for (let i = 1; i < NX - 1; i++) {
        const idx = j * NX + i;
        if (fixed[idx]) continue;
        const eW = 2 / (1 / eps[idx] + 1 / eps[idx - 1]);
        const eE = 2 / (1 / eps[idx] + 1 / eps[idx + 1]);
        const eN = 2 / (1 / eps[idx] + 1 / eps[idx + NX]);
        const eS = 2 / (1 / eps[idx] + 1 / eps[idx - NX]);
        const sum = eW * V[idx - 1] + eE * V[idx + 1] + eN * V[idx + NX] + eS * V[idx - NX];
        const den = eW + eE + eN + eS;
        V[idx] += omega * (sum / den - V[idx]);
      }
    }
    // 顶部 Neumann: V[top] = V[top-1]
    for (let i = 0; i < NX; i++) V[(NY - 1) * NX + i] = V[(NY - 2) * NX + i];
  }

  const sol = { V, NX, NY, xMax, yMax, dx, dy, h: p.h, w: p.w, er: p.er };
  state.microstripSolution = sol;
  state.microstripKey = key;
  return sol;
}

function microstripFieldAt(sol, u, v, theta) {
  // u,v -> 物理坐标
  const x = (2 * u - 1) * sol.xMax;
  const y = v * sol.yMax;
  const sampleV = (xx, yy) => {
    const fi = Math.min(sol.NX - 1.001, Math.max(0, (xx + sol.xMax) / sol.dx));
    const fj = Math.min(sol.NY - 1.001, Math.max(0, yy / sol.dy));
    const i0 = Math.floor(fi), j0 = Math.floor(fj);
    const tx = fi - i0, ty = fj - j0;
    const a = sol.V[j0 * sol.NX + i0];
    const b = sol.V[j0 * sol.NX + i0 + 1];
    const c = sol.V[(j0 + 1) * sol.NX + i0];
    const d = sol.V[(j0 + 1) * sol.NX + i0 + 1];
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  };
  const eps = Math.max(sol.dx, sol.dy);
  let Ex = -(sampleV(x + eps, y) - sampleV(x - eps, y)) / (2 * eps);
  let Ey = -(sampleV(x, y + eps) - sampleV(x, y - eps)) / (2 * eps);
  const c = Math.cos(theta);
  Ex *= c; Ey *= c;
  // 准 TEM: H 为 E 旋转 90°
  return { Ex, Ey, Hx: -Ey, Hy: Ex, Ez: 0, Hz: 0 };
}

// ---------- 横截面绘制 ----------
function drawCrossSection() {
  const { ctx, w, h } = fitCanvas(crossCanvas);
  ctx.clearRect(0, 0, w, h);
  const pad = 26;
  const region = { x: pad, y: pad, w: w - 2 * pad, h: h - 2 * pad };
  const mode = STRUCTURES[state.type].modes[state.mode];
  const theta = state.phase;

  if (state.showGrid) drawGrid(ctx, region, 12, 9);

  if (state.type === 'rectangular') {
    // 波导壁
    ctx.fillStyle = COLORS.wallFill;
    ctx.fillRect(region.x - 7, region.y - 7, region.w + 14, 7);
    ctx.fillRect(region.x - 7, region.y + region.h, region.w + 14, 7);
    ctx.fillRect(region.x - 7, region.y - 7, 7, region.h + 14);
    ctx.fillRect(region.x + region.w, region.y - 7, 7, region.h + 14);
    ctx.strokeStyle = COLORS.wall;
    ctx.lineWidth = 2;
    ctx.strokeRect(region.x - 7, region.y - 7, region.w + 14, region.h + 14);
    ctx.strokeRect(region.x, region.y, region.w, region.h);

    if (state.showE) {
      drawVectorGrid(ctx, region, (u, v) => {
        const f = rectField(mode, u, v, theta);
        return { x: f.Ex, y: f.Ey };
      }, COLORS.E, 13, 9);
    }
    if (state.showH) {
      drawVectorGrid(ctx, region, (u, v) => {
        const f = rectField(mode, u, v, theta);
        return { x: f.Hx, y: f.Hy };
      }, COLORS.H, 13, 9);
    }
    if (state.showLong && (mode.type === 'TE' || mode.type === 'TM')) {
      drawLongGrid(ctx, region, (u, v) => {
        const f = rectField(mode, u, v, theta);
        return mode.type === 'TE' ? f.Hz : f.Ez;
      }, COLORS.Long, 7, 5);
    }
    // 尺寸标注
    ctx.fillStyle = COLORS.text;
    ctx.font = '11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`a = ${state.params.rectangular.a.toFixed(1)} mm`, region.x + region.w / 2, region.y + region.h + 28);
    ctx.save();
    ctx.translate(region.x - 24, region.y + region.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(`b = ${state.params.rectangular.b.toFixed(1)} mm`, 0, 0);
    ctx.restore();
  } else if (state.type === 'coaxial') {
    const cx = region.x + region.w / 2;
    const cy = region.y + region.h / 2;
    const R = Math.min(region.w, region.h) / 2 - 10;
    const rIn = R * (state.params.coaxial.a / state.params.coaxial.b);
    // 外导体
    ctx.fillStyle = COLORS.wallFill;
    ctx.beginPath(); ctx.arc(cx, cy, R + 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = COLORS.wall; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R + 7, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    // 内导体
    ctx.fillStyle = COLORS.conductor;
    ctx.beginPath(); ctx.arc(cx, cy, rIn, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 1.5; ctx.stroke();

    const ratio = state.params.coaxial.a / state.params.coaxial.b;
    if (state.showE) {
      const nLines = 20;
      for (let k = 0; k < nLines; k++) {
        const ang = (k / nLines) * Math.PI * 2;
        const ux = Math.cos(ang), uy = -Math.sin(ang);
        const r0 = rIn + 3, r1 = R - 3;
        const theta = state.phase;
        const dir = Math.cos(theta) >= 0 ? 1 : -1;
        const sx = cx + ux * r0, sy = cy + uy * r0;
        const ex = cx + ux * r1, ey = cy + uy * r1;
        const x1 = dir > 0 ? sx : ex, y1 = dir > 0 ? sy : ey;
        const x2 = dir > 0 ? ex : sx, y2 = dir > 0 ? ey : sy;
        const alpha = 0.35 + 0.65 * Math.abs(Math.cos(theta));
        ctx.globalAlpha = alpha;
        drawArrow(ctx, x1, y1, x2, y2, COLORS.E, 1.5, 4.5);
        ctx.globalAlpha = 1;
      }
    }
    if (state.showH) {
      const nCircles = 4;
      const theta = state.phase;
      const dir = Math.cos(theta) >= 0 ? 1 : -1;
      for (let k = 1; k <= nCircles; k++) {
        const r = rIn + (R - rIn) * (k / (nCircles + 0.6));
        ctx.strokeStyle = COLORS.H;
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.cos(theta));
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
        // 方向箭头
        const ang = -Math.PI / 4;
        const px = cx + r * Math.cos(ang), py = cy + r * Math.sin(ang);
        const tang = dir > 0 ? ang + Math.PI / 2 : ang - Math.PI / 2;
        const ax = px + 6 * Math.cos(tang), ay = py + 6 * Math.sin(tang);
        drawArrow(ctx, px - 3 * Math.cos(tang), py - 3 * Math.sin(tang), ax, ay, COLORS.H, 1.5, 4);
      }
    }
    // 标注
    ctx.fillStyle = COLORS.text;
    ctx.font = '11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`a = ${state.params.coaxial.a.toFixed(2)} mm`, cx, cy - rIn - 12);
    ctx.fillText(`b = ${state.params.coaxial.b.toFixed(2)} mm`, cx, cy + R + 24);
  } else {
    // 微带线
    const p = state.params.microstrip;
    const sol = computeMicrostripSolution(p);
    // 布局比例
    const totalW = region.w;
    const totalH = region.h;
    const scale = Math.min(totalW / (2 * sol.xMax), totalH / sol.yMax) * 0.92;
    const ox = region.x + (totalW - 2 * sol.xMax * scale) / 2;
    const oy = region.y + (totalH - sol.yMax * scale) / 2;
    const toPx = (x, y) => ({ x: ox + (x + sol.xMax) * scale, y: oy + (sol.yMax - y) * scale });

    // 介质基片
    const g0 = toPx(-sol.xMax, 0), g1 = toPx(sol.xMax, p.h);
    ctx.fillStyle = COLORS.substrate;
    ctx.fillRect(g0.x, g1.y, g1.x - g0.x, g0.y - g1.y);
    ctx.strokeStyle = '#93c5fd'; ctx.lineWidth = 1;
    ctx.strokeRect(g0.x, g1.y, g1.x - g0.x, g0.y - g1.y);
    // 接地板
    ctx.fillStyle = COLORS.wall;
    ctx.fillRect(g0.x, g0.y - 3, g1.x - g0.x, 4);
    // 条带
    const s0 = toPx(-p.w / 2, p.h), s1 = toPx(p.w / 2, p.h);
    ctx.fillStyle = COLORS.conductor;
    ctx.fillRect(s0.x, s0.y - 3, s1.x - s0.x, 4);
    ctx.strokeStyle = '#92400e'; ctx.strokeRect(s0.x, s0.y - 3, s1.x - s0.x, 4);

    if (state.showE || state.showH) {
      const nx = 14, ny = 10;
      let maxE = 0;
      const cells = [];
      for (let i = 0; i <= nx; i++) {
        for (let j = 0; j <= ny; j++) {
          const u = i / nx, v = 0.02 + (j / ny) * 0.96;
          const f = microstripFieldAt(sol, u, v, state.phase);
          const mag = Math.hypot(f.Ex, f.Ey);
          cells.push({ u, v, f, mag });
          if (mag > maxE) maxE = mag;
        }
      }
      const cellW = (2 * sol.xMax * scale) / nx;
      const cellH = (sol.yMax * scale) / ny;
      const maxLen = Math.min(cellW, cellH) * 0.75;
      for (const c of cells) {
        if (c.mag < maxE * 0.06) continue;
        const pos = toPx((2 * c.u - 1) * sol.xMax, c.v * sol.yMax);
        const len = (c.mag / maxE) * maxLen;
        if (state.showE) {
          const dx = (c.f.Ex / c.mag) * len;
          const dy = -(c.f.Ey / c.mag) * len;
          drawArrow(ctx, pos.x - dx / 2, pos.y - dy / 2, pos.x + dx / 2, pos.y + dy / 2, COLORS.E, 1.4, 4);
        }
        if (state.showH) {
          const dx = (c.f.Hx / c.mag) * len;
          const dy = -(c.f.Hy / c.mag) * len;
          drawArrow(ctx, pos.x - dx / 2, pos.y - dy / 2, pos.x + dx / 2, pos.y + dy / 2, COLORS.H, 1.3, 3.8);
        }
      }
    }
    ctx.fillStyle = COLORS.text;
    ctx.font = '11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`w = ${p.w.toFixed(1)} mm`, (s0.x + s1.x) / 2, s0.y - 12);
    ctx.fillText(`h = ${p.h.toFixed(1)} mm  ·  εᵣ = ${p.er.toFixed(1)}`, ox + totalW - 10, g0.y - 8);
  }
}

// ---------- 伪 3D 纵向视图 ----------
function drawLongView() {
  const { ctx, w, h } = fitCanvas(longCanvas);
  ctx.clearRect(0, 0, w, h);
  const pad = 26;
  const region = { x: pad, y: pad, w: w - 2 * pad, h: h - 2 * pad };
  const mode = STRUCTURES[state.type].modes[state.mode];

  if (state.type === 'rectangular') {
    drawRect3D(ctx, region, mode);
  } else if (state.type === 'coaxial') {
    drawCoax3D(ctx, region);
  } else {
    drawMicrostrip3D(ctx, region);
  }
}

// 透视投影: u∈[0,1] 宽度, v∈[0,1] 高度, t∈[0,1] 深度
function project(u, v, t, reg) {
  const shrink = 1 - 0.38 * t;
  const fw = reg.w * 0.72;
  const fh = reg.h * 0.72;
  const ox = reg.x + reg.w * 0.04;
  const oy = reg.y + reg.h * 0.16;
  const dx = reg.w * 0.24;
  const dy = reg.h * 0.18;
  return { x: ox + u * fw * shrink + t * dx, y: oy + (1 - v) * fh * shrink - t * dy, s: shrink };
}

function drawRect3D(ctx, reg, mode) {
  // 管壁
  const corners = (t) => [
    project(0, 0, t, reg), project(1, 0, t, reg),
    project(1, 1, t, reg), project(0, 1, t, reg),
  ];
  const front = corners(0), back = corners(1);
  ctx.fillStyle = 'rgba(226,232,240,.45)';
  ctx.beginPath();
  ctx.moveTo(front[0].x, front[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(front[i].x, front[i].y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = COLORS.wall; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(front[0].x, front[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(front[i].x, front[i].y);
  ctx.closePath(); ctx.stroke();
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(back[0].x, back[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(back[i].x, back[i].y);
  ctx.closePath(); ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(front[i].x, front[i].y); ctx.lineTo(back[i].x, back[i].y); ctx.stroke();
  }

  // 多个 z 切片的场
  const slices = 4;
  for (let k = 0; k < slices; k++) {
    const t = 0.08 + (k / (slices - 1)) * 0.78;
    const phase = state.phase - t * Math.PI * 3.2;
    const nx = 6, ny = 4;
    let maxMag = 0;
    const arrows = [];
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= ny; j++) {
        const u = i / nx, v = j / ny;
        const f = rectField(mode, u, v, phase);
        const mag = Math.hypot(f.Ex, f.Ey);
        const hmag = Math.hypot(f.Hx, f.Hy);
        arrows.push({ u, v, i, j, f, mag, hmag });
        maxMag = Math.max(maxMag, mag, hmag);
      }
    }
    if (maxMag < 1e-9) continue;
    const scale = (reg.w / nx) * 0.42;
    for (const a of arrows) {
      const p = project(a.u, a.v, t, reg);
      const alpha = 0.35 + 0.65 * p.s;
      if (state.showE && a.mag > maxMag * 0.08) {
        const len = (a.mag / maxMag) * scale * p.s;
        const dx = (a.f.Ex / a.mag) * len;
        const dy = -(a.f.Ey / a.mag) * len;
        ctx.globalAlpha = alpha;
        drawArrow(ctx, p.x - dx / 2, p.y - dy / 2, p.x + dx / 2, p.y + dy / 2, COLORS.E, 1.3, 3.5);
        ctx.globalAlpha = 1;
      }
      if (state.showH && a.hmag > maxMag * 0.08) {
        const len = (a.hmag / maxMag) * scale * p.s;
        const dx = (a.f.Hx / a.hmag) * len;
        const dy = -(a.f.Hy / a.hmag) * len;
        ctx.globalAlpha = alpha;
        drawArrow(ctx, p.x - dx / 2, p.y - dy / 2, p.x + dx / 2, p.y + dy / 2, COLORS.H, 1.2, 3.2);
        ctx.globalAlpha = 1;
      }
      if (state.showLong && a.i % 2 === 0 && a.j % 2 === 0) {
        const lv = mode.type === 'TE' ? a.f.Hz : a.f.Ez;
        if (Math.abs(lv) > maxMag * 0.12) {
          ctx.globalAlpha = alpha;
          drawSymbol(ctx, p.x, p.y, lv, maxMag, COLORS.Long, 4.2 * p.s);
          ctx.globalAlpha = 1;
        }
      }
    }
  }
  ctx.fillStyle = COLORS.text;
  ctx.font = '11px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('z = 0', reg.x + 4, reg.y + reg.h - 4);
  ctx.textAlign = 'right';
  ctx.fillText('+z →', reg.x + reg.w - 4, reg.y + 14);
}

function drawCoax3D(ctx, reg) {
  const cx0 = reg.x + reg.w * 0.28;
  const cy0 = reg.y + reg.h * 0.52;
  const dx = reg.w * 0.42;
  const dy = -reg.h * 0.16;
  const R0 = Math.min(reg.w, reg.h) * 0.30;
  const R1 = R0 * 0.68;
  const rIn0 = R0 * (state.params.coaxial.a / state.params.coaxial.b);
  const rIn1 = rIn0 * 0.68;

  const ellipse = (cx, cy, rx, ry, stroke, fill, lw) => {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.5; ctx.stroke(); }
  };
  const ry0 = R0 * 0.42, ry1 = R1 * 0.42;
  const rinY0 = rIn0 * 0.42, rinY1 = rIn1 * 0.42;

  // 外导体管壁
  ctx.fillStyle = 'rgba(226,232,240,.35)';
  ctx.beginPath();
  ctx.moveTo(cx0 - R0, cy0);
  ctx.lineTo(cx0 + dx - R1, cy0 + dy);
  ctx.lineTo(cx0 + dx + R1, cy0 + dy);
  ctx.lineTo(cx0 + R0, cy0);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = COLORS.wall; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(cx0 - R0, cy0); ctx.lineTo(cx0 + dx - R1, cy0 + dy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx0 + R0, cy0); ctx.lineTo(cx0 + dx + R1, cy0 + dy); ctx.stroke();
  ellipse(cx0 + dx, cy0 + dy, R1, ry1, COLORS.wall, null, 1.5);
  ellipse(cx0, cy0, R0, ry0, COLORS.wall, null, 1.8);

  // 内导体
  ctx.fillStyle = COLORS.conductor;
  ctx.beginPath();
  ctx.moveTo(cx0 - rIn0, cy0);
  ctx.lineTo(cx0 + dx - rIn1, cy0 + dy);
  ctx.lineTo(cx0 + dx + rIn1, cy0 + dy);
  ctx.lineTo(cx0 + rIn0, cy0);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#92400e'; ctx.stroke();
  ellipse(cx0 + dx, cy0 + dy, rIn1, rinY1, '#92400e', null, 1.2);
  ellipse(cx0, cy0, rIn0, rinY0, '#92400e', null, 1.2);

  // 场线切片
  const slices = 5;
  for (let k = 0; k < slices; k++) {
    const t = 0.05 + (k / (slices - 1)) * 0.82;
    const cxp = cx0 + dx * t, cyp = cy0 + dy * t;
    const Rp = R0 * (1 - 0.32 * t);
    const rinp = rIn0 * (1 - 0.32 * t);
    const ry = Rp * 0.42;
    const phase = state.phase - t * Math.PI * 3.2;
    const dir = Math.cos(phase) >= 0 ? 1 : -1;
    const alpha = 0.4 + 0.6 * (1 - t);
    if (state.showE) {
      ctx.globalAlpha = alpha;
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const ux = Math.cos(ang), uy = -Math.sin(ang) * 0.42;
        const x1 = cxp + ux * (rinp + 2), y1 = cyp + uy * (rinp + 2);
        const x2 = cxp + ux * (Rp - 2), y2 = cyp + uy * (Rp - 2);
        const sx = dir > 0 ? x1 : x2, sy = dir > 0 ? y1 : y2;
        const ex = dir > 0 ? x2 : x1, ey = dir > 0 ? y2 : y1;
        drawArrow(ctx, sx, sy, ex, ey, COLORS.E, 1.2, 3.5);
      }
      ctx.globalAlpha = 1;
    }
    if (state.showH) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = COLORS.H; ctx.lineWidth = 1.1;
      for (let q = 1; q <= 2; q++) {
        const rr = rinp + (Rp - rinp) * (q / 3);
        ctx.beginPath();
        ctx.ellipse(cxp, cyp, rr, rr * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
  ctx.fillStyle = COLORS.text;
  ctx.font = '11px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('TEM 波：E 径向 · H 环向', reg.x + 2, reg.y + reg.h - 4);
  ctx.textAlign = 'right';
  ctx.fillText('+z →', reg.x + reg.w - 4, reg.y + 14);
}

function drawMicrostrip3D(ctx, reg) {
  const p = state.params.microstrip;
  const sol = computeMicrostripSolution(p);
  const t0 = 0, t1 = 1;
  const dx = reg.w * 0.40, dy = -reg.h * 0.14;
  const baseW = reg.w * 0.55;
  const baseH = reg.h * 0.30;
  const ox = reg.x + reg.w * 0.06;
  const oy = reg.y + reg.h * 0.30;

  const quad = (t, y0, y1, x0, x1, fill, stroke) => {
    const shrink = 1 - 0.28 * t;
    const X = (xx) => ox + dx * t + (xx + 0.5) * baseW * shrink;
    const Y = (yy) => oy + dy * t + (1 - yy) * baseH * shrink;
    ctx.beginPath();
    ctx.moveTo(X(x0), Y(y0));
    ctx.lineTo(X(x1), Y(y0));
    ctx.lineTo(X(x1), Y(y1));
    ctx.lineTo(X(x0), Y(y1));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.2; ctx.stroke(); }
  };

  // 介质基片（前后面 + 顶面）
  quad(t1, 0, 1, -0.5, 0.5, 'rgba(219,234,254,.55)', '#93c5fd');
  quad(t0, 0, 1, -0.5, 0.5, COLORS.substrate, '#93c5fd');
  ctx.strokeStyle = '#93c5fd'; ctx.lineWidth = 1;
  for (const xx of [-0.5, 0.5]) {
    ctx.beginPath();
    ctx.moveTo(ox + (xx + 0.5) * baseW, oy + 0);
    ctx.lineTo(ox + dx + (xx + 0.5) * baseW * 0.72, oy + dy + 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ox + (xx + 0.5) * baseW, oy + baseH);
    ctx.lineTo(ox + dx + (xx + 0.5) * baseW * 0.72, oy + dy + baseH * 0.72);
    ctx.stroke();
  }
  // 接地板
  const groundY = oy + baseH + 3;
  ctx.strokeStyle = COLORS.wall; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(ox, groundY); ctx.lineTo(ox + baseW, groundY); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ox + dx, groundY + dy); ctx.lineTo(ox + dx + baseW * 0.72, groundY + dy); ctx.stroke();

  // 条带
  const stripHalf = (p.w / (2 * sol.xMax)) * 0.5;
  quad(t0, 0.98, 1.02, -stripHalf, stripHalf, COLORS.conductor, '#92400e');
  quad(t1, 0.98, 1.02, -stripHalf, stripHalf, COLORS.conductor, '#92400e');

  // 场切片
  const slices = 4;
  for (let k = 0; k < slices; k++) {
    const t = 0.08 + (k / (slices - 1)) * 0.76;
    const shrink = 1 - 0.28 * t;
    const X = (xx) => ox + dx * t + (xx + 0.5) * baseW * shrink;
    const Y = (yy) => oy + dy * t + (1 - yy) * baseH * shrink;
    const phase = state.phase - t * Math.PI * 3.2;
    const nx = 8, ny = 4;
    const cells = [];
    let maxMag = 0;
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= ny; j++) {
        const u = i / nx, v = 0.05 + (j / ny) * 0.9;
        const f = microstripFieldAt(sol, u, v, phase);
        const mag = Math.hypot(f.Ex, f.Ey);
        cells.push({ u, v, f, mag });
        if (mag > maxMag) maxMag = mag;
      }
    }
    const alpha = 0.4 + 0.6 * (1 - t);
    const lenScale = (baseW / nx) * 0.28 * shrink;
    for (const c of cells) {
      if (c.mag < maxMag * 0.08) continue;
      const px = X(c.u - 0.5);
      const py = Y(c.v);
      const len = (c.mag / maxMag) * lenScale;
      if (state.showE) {
        const ddx = (c.f.Ex / c.mag) * len;
        const ddy = -(c.f.Ey / c.mag) * len;
        ctx.globalAlpha = alpha;
        drawArrow(ctx, px - ddx / 2, py - ddy / 2, px + ddx / 2, py + ddy / 2, COLORS.E, 1.2, 3.2);
        ctx.globalAlpha = 1;
      }
      if (state.showH) {
        const ddx = (c.f.Hx / c.mag) * len;
        const ddy = -(c.f.Hy / c.mag) * len;
        ctx.globalAlpha = alpha;
        drawArrow(ctx, px - ddx / 2, py - ddy / 2, px + ddx / 2, py + ddy / 2, COLORS.H, 1.1, 3);
        ctx.globalAlpha = 1;
      }
    }
  }
  ctx.fillStyle = COLORS.text;
  ctx.font = '11px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('准 TEM：E 条带→地 · H 环绕条带', reg.x + 2, reg.y + reg.h - 4);
  ctx.textAlign = 'right';
  ctx.fillText('+z →', reg.x + reg.w - 4, reg.y + 14);
}

// ---------- 信息面板 ----------
function updateInfo() {
  const p = state.params[state.type];
  const mode = STRUCTURES[state.type].modes[state.mode];
  let metrics = [];
  let formulas = '';

  if (state.type === 'rectangular') {
    const fc = (C / 2) * Math.hypot(mode.m / p.a, mode.n / p.b); // GHz
    const propagating = p.freq > fc;
    const lambdaC = fc > 0 ? C / fc : Infinity;
    const lambdaG = propagating ? 1 / Math.sqrt(1 / (C / p.freq) ** 2 - 1 / lambdaC ** 2) : NaN;
    let zTE = NaN, zTM = NaN;
    if (propagating) {
      const eta = 377;
      const ratio = p.freq / fc;
      zTE = eta / Math.sqrt(1 - 1 / (ratio * ratio));
      zTM = eta * Math.sqrt(1 - 1 / (ratio * ratio));
    }
    metrics = [
      { label: '截止频率 f_c', value: fc.toFixed(2), unit: 'GHz' },
      { label: '工作频率', value: p.freq.toFixed(2), unit: 'GHz' },
      { label: '传播状态', value: propagating ? '传播' : '截止', unit: '' },
      {
        label: '波导波长 λ_g',
        value: propagating ? lambdaG.toFixed(2) : '—',
        unit: propagating ? 'mm' : '',
      },
      {
        label: mode.type === 'TE' ? 'TE 波阻抗' : 'TM 波阻抗',
        value: propagating ? (mode.type === 'TE' ? zTE : zTM).toFixed(1) : '—',
        unit: propagating ? 'Ω' : '',
      },
    ];
    formulas = `
      <h4>${mode.type} 模式场分量（传播因子 e<sup>-jβz</sup> 省略）</h4>
      ${mode.type === 'TE' ? `
      <span class="eq">H_z = H₀ cos(mπx/a) cos(nπy/b)</span>
      <span class="eq">E_x ∝ -n cos(mπx/a) sin(nπy/b) · sin(ωt-βz)</span>
      <span class="eq">E_y ∝  m sin(mπx/a) cos(nπy/b) · sin(ωt-βz)</span>
      <span class="eq">H_x ∝ -m sin(mπx/a) cos(nπy/b) · sin(ωt-βz)</span>
      <span class="eq">H_y ∝ -n cos(mπx/a) sin(nπy/b) · sin(ωt-βz)</span>` : `
      <span class="eq">E_z = E₀ sin(mπx/a) sin(nπy/b) · cos(ωt-βz)</span>
      <span class="eq">E_x ∝  m cos(mπx/a) sin(nπy/b) · sin(ωt-βz)</span>
      <span class="eq">E_y ∝  n sin(mπx/a) cos(nπy/b) · sin(ωt-βz)</span>
      <span class="eq">H_x ∝ -n sin(mπx/a) cos(nπy/b) · sin(ωt-βz)</span>
      <span class="eq">H_y ∝  m cos(mπx/a) sin(nπy/b) · sin(ωt-βz)</span>`}
      <span class="eq">f_c = (c/2) √[(m/a)² + (n/b)²]</span>
      <p>红色箭头为横向电场，蓝色箭头为横向磁场；紫色 ⊙ / ⊗ 表示纵向分量 H<sub>z</sub>（TE）或 E<sub>z</sub>（TM）的方向。TE 模的纵向磁场与横向场相差 90° 相位。</p>
    `;
  } else if (state.type === 'coaxial') {
    const ratio = p.b / p.a;
    const z0 = 60 * Math.log(ratio); // 空气
    const lambda = C / p.freq;
    metrics = [
      { label: '模式', value: 'TEM', unit: '' },
      { label: '截止频率', value: '0', unit: 'GHz' },
      { label: '特性阻抗 Z₀', value: z0.toFixed(1), unit: 'Ω' },
      { label: '自由空间波长', value: lambda.toFixed(1), unit: 'mm' },
      { label: '相速度', value: 'c', unit: '' },
    ];
    formulas = `
      <h4>TEM 模式场分量</h4>
      <span class="eq">E_r(r) = V / [r ln(b/a)] · cos(ωt-βz)</span>
      <span class="eq">H_φ(r) = I / (2πr) · cos(ωt-βz) = E_r / η</span>
      <span class="eq">Z₀ = (60/√εᵣ) ln(b/a) ≈ ${z0.toFixed(1)} Ω (空气)</span>
      <p>电场沿径向从内导体指向外导体，磁场沿环向环绕内导体，二者相互垂直且与传播方向构成右手系。TEM 模没有纵向分量，也无截止频率。</p>
    `;
  } else {
    const sol = computeMicrostripSolution(p);
    // 有效介电常数经验公式
    const u = p.w / p.h;
    const eeff = (p.er + 1) / 2 + (p.er - 1) / 2 / Math.sqrt(1 + 12 / u);
    const z0 = u <= 1
      ? (60 / Math.sqrt(eeff)) * Math.log(8 / u + u / 4)
      : 120 * Math.PI / (Math.sqrt(eeff) * (u + 1.393 + 0.667 * Math.log(u + 1.444)));
    metrics = [
      { label: '模式', value: '准 TEM', unit: '' },
      { label: '有效介电常数', value: eeff.toFixed(2), unit: '' },
      { label: '特性阻抗 Z₀', value: z0.toFixed(1), unit: 'Ω' },
      { label: 'w/h', value: u.toFixed(2), unit: '' },
      { label: '相速度', value: (C / Math.sqrt(eeff)).toFixed(0), unit: 'mm/ns' },
    ];
    formulas = `
      <h4>准 TEM 近似</h4>
      <span class="eq">ε_eff ≈ (εᵣ+1)/2 + (εᵣ-1)/2 · (1+12h/w)<sup>-1/2</sup></span>
      <span class="eq">E ≈ -∇ₜV， H ≈ (1/η) ẑ × E</span>
      <p>横截面电场由 Laplace 方程数值求解得到（考虑介质分界面的 ε 加权），磁场近似为电场旋转 90°。由于基片与空气介质不均匀，严格意义上存在微小的纵向分量，故称"准 TEM"。</p>
    `;
  }

  $('modeInfo').innerHTML = metrics.map(m => `
    <div class="metric">
      <span class="metric-label">${m.label}</span>
      <span class="metric-value">${m.value}</span><span class="metric-unit">${m.unit}</span>
    </div>`).join('');
  $('formulaText').innerHTML = formulas;
  $('geometryNote').textContent = STRUCTURES[state.type].note;
  $('typePill').textContent = STRUCTURES[state.type].label;
  $('modePill').textContent = mode.label;
}

// ---------- UI 构建 ----------
function buildTypeTabs() {
  const el = $('typeTabs');
  el.innerHTML = Object.entries(STRUCTURES).map(([key, s]) =>
    `<button type="button" data-type="${key}" class="${key === state.type ? 'active' : ''}">${s.label}</button>`
  ).join('');
  el.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => {
      state.type = btn.dataset.type;
      state.mode = Object.keys(STRUCTURES[state.type].modes)[0];
      updateHash();
      buildTypeTabs();
      buildModeTabs();
      buildParamFields();
      updateInfo();
      render();
    });
  });
}

function buildModeTabs() {
  const modes = STRUCTURES[state.type].modes;
  const el = $('modeTabs');
  const single = Object.keys(modes).length === 1;
  $('modeBlock').hidden = single;
  el.innerHTML = Object.entries(modes).map(([key, m]) =>
    `<button type="button" data-mode="${key}" class="${key === state.mode ? 'active' : ''}">${m.label}</button>`
  ).join('');
  el.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      updateHash();
      buildModeTabs();
      updateInfo();
      render();
    });
  });
}

function buildParamFields() {
  const params = STRUCTURES[state.type].params;
  const vals = state.params[state.type];
  $('paramFields').innerHTML = params.map(p => `
    <div class="param-item ${params.length === 3 ? '' : ''}">
      <label>${p.label}</label>
      <div class="input-with-unit">
        <input type="number" data-key="${p.key}" value="${vals[p.key]}" min="${p.min}" max="${p.max}" step="${p.step}" />
        <span>${p.unit || '—'}</span>
      </div>
    </div>`).join('');
  $('paramFields').querySelectorAll('input').forEach(inp => {
    inp.addEventListener('input', () => {
      const v = parseFloat(inp.value);
      if (isNaN(v)) return;
      const def = params.find(p => p.key === inp.dataset.key);
      state.params[state.type][inp.dataset.key] = Math.min(def.max, Math.max(def.min, v));
      updateInfo();
      render();
    });
  });
}

function setupControls() {
  $('showE').addEventListener('change', e => { state.showE = e.target.checked; render(); });
  $('showH').addEventListener('change', e => { state.showH = e.target.checked; render(); });
  $('showLong').addEventListener('change', e => { state.showLong = e.target.checked; render(); });
  $('showGrid').addEventListener('change', e => { state.showGrid = e.target.checked; render(); });

  $('playBtn').addEventListener('click', () => {
    state.playing = !state.playing;
    $('playBtn').textContent = state.playing ? '⏸ 暂停' : '▶ 播放';
  });
  $('stepBtn').addEventListener('click', () => {
    state.phase += 0.18;
    syncPhase();
    render();
  });
  $('phaseSlider').addEventListener('input', e => {
    state.phase = parseFloat(e.target.value) * Math.PI / 180;
    state.playing = false;
    $('playBtn').textContent = '▶ 播放';
    $('phaseOut').textContent = `${e.target.value}°`;
    render();
  });
  $('speedSlider').addEventListener('input', e => {
    state.speed = parseFloat(e.target.value);
    $('speedOut').textContent = `${state.speed.toFixed(1)}×`;
  });
}

function syncPhase() {
  const deg = ((state.phase * 180 / Math.PI) % 360 + 360) % 360;
  $('phaseSlider').value = deg.toFixed(0);
  $('phaseOut').textContent = `${deg.toFixed(0)}°`;
}

// ---------- 渲染与动画 ----------
function render() {
  drawCrossSection();
  drawLongView();
}

let lastTime = performance.now();
function animate(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (state.playing) {
    state.phase += dt * 1.1 * state.speed;
    if (state.phase > Math.PI * 2) state.phase -= Math.PI * 2;
    syncPhase();
    render();
  }
  requestAnimationFrame(animate);
}

window.addEventListener('resize', () => render());

// ---------- URL hash ----------
function updateHash() {
  const h = `#${state.type}/${state.mode}`;
  if (location.hash !== h) history.replaceState(null, '', h);
}

function readHash() {
  const parts = location.hash.replace(/^#/, '').split('/');
  if (parts[0] && STRUCTURES[parts[0]]) state.type = parts[0];
  if (parts[1] && STRUCTURES[state.type].modes[parts[1]]) state.mode = parts[1];
}

// ---------- 初始化 ----------
function init() {
  readHash();
  buildTypeTabs();
  buildModeTabs();
  buildParamFields();
  setupControls();
  updateInfo();
  render();
  requestAnimationFrame(animate);
}

init();
