(function (global) {
  'use strict';

  var C0 = 299792458;
  var MU0 = 4 * Math.PI * 1e-7;
  var NEPER_TO_DB = 8.685889638;

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  // 第一类完全椭圆积分 K(k)，用 AGM 迭代求解
  function ellipticK(k) {
    k = clamp(k, 0, 0.9999999);
    var a = 1;
    var b = Math.sqrt(Math.max(0, 1 - k * k));
    for (var i = 0; i < 40; i++) {
      var an = (a + b) / 2;
      var bn = Math.sqrt(a * b);
      a = an;
      b = bn;
      if (Math.abs(a - b) < 1e-15) break;
    }
    return Math.PI / (2 * a);
  }

  function surfaceResistance(fHz, sigma) {
    return Math.sqrt(Math.PI * fHz * MU0 / Math.max(sigma, 1));
  }

  var TYPES = {
    microstrip: {
      label: '微带线',
      en: 'Microstrip',
      geom: [
        { key: 'h', label: '介质厚度 h', unit: 'mm', def: 1.6, min: 0.02, max: 30, step: 0.01 },
        { key: 'W', label: '线宽 W', unit: 'mm', def: 3.0, min: 0.02, max: 100, step: 0.01 },
        { key: 't', label: '导体厚度 t', unit: 'µm', def: 35, min: 1, max: 500, step: 1 }
      ],
      solveKey: 'W',
      solveRange: [0.02, 100],
      note: '微带为 quasi-TEM 结构，存在频率色散；结果采用 Hammerstad-Jensen 经验式与简化色散修正，适合常规 FR4 / 高频板材估算。',
      formula: '<p><b>εeff</b> = (εr+1)/2 + (εr−1)/2 · (1+10·h/W)<sup>−a·b</sup>，其中 a、b 为 Hammerstad 拟合系数。</p>' +
        '<p><b>Z₀</b> = Z<sub>air</sub> / √εeff；W/h ≤ 1 时 Z<sub>air</sub> = 60·ln(8h/W + W/4h)，否则用宽线近似式。</p>' +
        '<p>导体厚度通过 <code>ΔW = (t/π)·ln(1+4h/t)</code> 做一阶修正；损耗 = 导体损耗 + 介质损耗。</p>'
    },
    stripline: {
      label: '带状线',
      en: 'Stripline',
      geom: [
        { key: 'b', label: '上下地板间距 b', unit: 'mm', def: 1.6, min: 0.1, max: 30, step: 0.01 },
        { key: 'W', label: '线宽 W', unit: 'mm', def: 0.8, min: 0.02, max: 30, step: 0.01 },
        { key: 't', label: '导体厚度 t', unit: 'µm', def: 35, min: 1, max: 500, step: 1 }
      ],
      solveKey: 'W',
      solveRange: [0.02, 30],
      note: '对称带状线为均匀介质中的 TEM 结构，色散很小；此处按零厚度近似并加入导体厚度修正，适用于 W/b 常规范围。',
      formula: '<p>对称带状线（零厚度近似）：</p>' +
        '<p>宽线 <code>W/b &gt; 0.35</code>：<b>Z₀</b> = 30π·b / [√εr·(W+0.441b)]</p>' +
        '<p>窄线 <code>W/b ≤ 0.35</code>：<b>Z₀</b> = (60/√εr)·ln[4b / (0.67π(0.8W+t))]</p>' +
        '<p>εeff ≈ εr，介质为均匀填充时损耗按 TEM 线计算。</p>'
    },
    coax: {
      label: '同轴',
      en: 'Coaxial',
      geom: [
        { key: 'a', label: '内导体半径 a', unit: 'mm', def: 1.05, min: 0.02, max: 100, step: 0.01 },
        { key: 'b', label: '外导体内半径 b', unit: 'mm', def: 3.5, min: 0.05, max: 200, step: 0.01 }
      ],
      solveKey: 'a',
      solveRange: [0.02, 100],
      solveModes: [
        { key: 'a', label: '固定外半径 b，求内半径 a' },
        { key: 'b', label: '固定内半径 a，求外半径 b' }
      ],
      note: '同轴线为严格 TEM 结构，εeff = εr，阻抗与频率无关；外导体按理想连续屏蔽计算，未计入编织网耦合与接头不连续。',
      formula: '<p><b>Z₀</b> = (60/√εr)·ln(b/a)</p>' +
        '<p><b>C</b> = 2πε/ln(b/a)，<b>L</b> = μ/(2π)·ln(b/a)，传播速度 v = c/√εr。</p>' +
        '<p>导体衰减 αc ≈ R<sub>s</sub>(1/a+1/b) / [2Z₀·ln(b/a)]，介质衰减 αd = (πf/c)·√εr·tanδ。</p>'
    },
    cpw: {
      label: '共面波导',
      en: 'CPW',
      geom: [
        { key: 'h', label: '介质厚度 h', unit: 'mm', def: 0.5, min: 0.02, max: 20, step: 0.01 },
        { key: 'W', label: '中心导体宽 W', unit: 'mm', def: 0.1, min: 0.005, max: 20, step: 0.005 },
        { key: 's', label: '单侧间隙 s', unit: 'mm', def: 0.06, min: 0.005, max: 20, step: 0.005 }
      ],
      solveKey: 'W',
      solveRange: [0.005, 20],
      solveModes: [
        { key: 'W', label: '固定间隙 s，求中心带宽 W' },
        { key: 's', label: '固定带宽 W，求间隙 s' }
      ],
      note: 'CPW 按无限宽地平面、零厚度导体处理。若背面有金属（导体背衬 CPW）或地平面宽度有限，结果会有明显偏差。',
      formula: '<p>令 <code>k = W/(W+2s)</code>，<code>k′ = √(1−k²)</code>，K 为第一类完全椭圆积分。</p>' +
        '<p><b>Z₀</b> = (30π/√εeff)·K(k′)/K(k)</p>' +
        '<p>有限厚度介质：<b>εeff</b> = 1 + (εr−1)/2 · [K(k₁)/K(k₁′)]·[K(k′)/K(k)]，' +
        '其中 <code>k₁ = sinh(πW/4h)/sinh(π(W+2s)/4h)</code>；h 很大时 εeff → (εr+1)/2。</p>'
    },
    twowire: {
      label: '双线',
      en: 'Two-wire',
      geom: [
        { key: 'a', label: '导线半径 a', unit: 'mm', def: 0.5, min: 0.01, max: 50, step: 0.01 },
        { key: 'D', label: '中心距 D', unit: 'mm', def: 6.1, min: 0.05, max: 500, step: 0.01 }
      ],
      solveKey: 'D',
      solveRange: [0.05, 500],
      note: '双线为 TEM 结构，要求 D > 2a。附近若存在金属或介质不均匀，实际阻抗会偏离解析值。',
      formula: '<p><b>Z₀</b> = (120/√εr)·arccosh(D/2a) = (120/√εr)·ln[D/2a + √((D/2a)²−1)]</p>' +
        '<p>εeff = εr，v = c/√εr；导体衰减按 <code>αc ≈ Rs/(2πa·Z₀)</code> 估算。</p>'
    }
  };

  var COMMON = [
    { key: 'freq', label: '工作频率', unit: 'GHz', def: 1, min: 0.001, max: 200, step: 0.01 },
    { key: 'er', label: '相对介电常数 εr', unit: '', def: 4.4, min: 1, max: 100, step: 0.01 },
    { key: 'tanD', label: '损耗角正切 tanδ', unit: '', def: 0.02, min: 0, max: 1, step: 0.0001 },
    { key: 'sigma', label: '导体电导率 σ', unit: 'S/m', def: 5.8e7, min: 1e4, max: 1e9, step: 1e6 },
    { key: 'len', label: '参考线长（电长度）', unit: 'mm', def: 25, min: 0.1, max: 1e5, step: 1 }
  ];

  var PRESETS = [
    { id: 'fr4', name: 'FR4 微带 50Ω（1.6 mm）', type: 'microstrip', values: { freq: 1, er: 4.4, tanD: 0.02, sigma: 5.8e7, len: 25, h: 1.6, W: 3.0, t: 35 } },
    { id: 'ro4350', name: 'RO4350B 微带 50Ω（0.762 mm）', type: 'microstrip', values: { freq: 5, er: 3.48, tanD: 0.0037, sigma: 5.8e7, len: 20, h: 0.762, W: 1.7, t: 35 } },
    { id: 'aircoax', name: '空气同轴 50Ω', type: 'coax', values: { freq: 1, er: 1.0, tanD: 0.0001, sigma: 5.8e7, len: 100, a: 1.52, b: 3.5 } },
    { id: 'ptfecoax', name: 'PTFE 同轴 50Ω（εr=2.1）', type: 'coax', values: { freq: 2, er: 2.1, tanD: 0.0004, sigma: 5.8e7, len: 100, a: 1.05, b: 3.5 } },
    { id: 'gaascpw', name: 'GaAs CPW 约 50Ω', type: 'cpw', values: { freq: 10, er: 12.9, tanD: 0.0006, sigma: 5.8e7, len: 5, h: 0.5, W: 0.1, s: 0.06 } },
    { id: 'twowire', name: '双线 约 300Ω', type: 'twowire', values: { freq: 10, er: 1.0, tanD: 0.0001, sigma: 5.8e7, len: 100, a: 0.5, D: 6.1 } }
  ];

  function forward(type, p, fHz) {
    var er = Math.max(p.er, 1);
    var tanD = Math.max(p.tanD || 0, 0);
    var sigma = Math.max(p.sigma || 5.8e7, 1);
    var Rs = surfaceResistance(fHz, sigma);
    var r = {};

    if (type === 'microstrip') {
      var h = p.h * 1e-3;
      var t = p.t * 1e-6;
      var dW = (t / Math.PI) * Math.log(1 + 4 * h / Math.max(t, 1e-12));
      var Weff = p.W * 1e-3 + dW;
      var u = Weff / h;
      var aa = 1 + (1 / 49) * Math.log((Math.pow(u, 4) + Math.pow(u / 52, 2)) / (Math.pow(u, 4) + 0.432)) +
        (1 / 18.7) * Math.log(1 + Math.pow(u / 18.1, 3));
      var bb = 0.564 * Math.pow(Math.max((er - 0.9) / (er + 3), 0.01), 0.053);
      var eeff0 = (er + 1) / 2 + (er - 1) / 2 * Math.pow(1 + 10 / u, -aa * bb);
      var zAir = u <= 1 ? 60 * Math.log(8 / u + u / 4) : 120 * Math.PI / (u + 1.393 + 0.667 * Math.log(u + 1.444));
      var f50 = er > 1.01 ? 0.4 * zAir / (p.h * Math.sqrt(er - 1)) : 1e9;
      var fg = fHz / 1e9;
      var eeff = er - (er - eeff0) / (1 + Math.pow(fg / f50, 2));
      eeff = clamp(eeff, Math.max(1, eeff0), er);
      var z0 = zAir / Math.sqrt(eeff);
      var alphaC = Rs / (2 * z0 * Weff) * (1 + 1 / (1 + 2 * Weff / h));
      var ratioD = er > 1.0001 ? (er * (eeff - 1)) / (Math.sqrt(eeff) * (er - 1)) : 1;
      var alphaD = (Math.PI * fHz / C0) * ratioD * tanD;
      r = { z0: z0, eeff: eeff, alphaC: alphaC, alphaD: alphaD, Weff: Weff };
    } else if (type === 'stripline') {
      var bs = p.b * 1e-3;
      var tS = p.t * 1e-6;
      var Ws = p.W * 1e-3;
      var WsEff = Math.min(Ws + tS, 0.95 * bs);
      var zS;
      if (WsEff / bs <= 0.35) {
        var inner = Math.max(4 * bs / (0.67 * Math.PI * (0.8 * Ws + tS)), 1.001);
        zS = (60 / Math.sqrt(er)) * Math.log(inner);
      } else {
        zS = 30 * Math.PI * bs / (Math.sqrt(er) * (WsEff + 0.441 * bs));
      }
      var alphaCs = Rs / (2 * zS * WsEff) * 1.5;
      var alphaDs = (Math.PI * fHz / C0) * Math.sqrt(er) * tanD;
      r = { z0: zS, eeff: er, alphaC: alphaCs, alphaD: alphaDs, Weff: WsEff };
    } else if (type === 'coax') {
      var a = p.a * 1e-3;
      var b = Math.max(p.b * 1e-3, a * 1.001);
      var ln = Math.log(b / a);
      var zC = 60 / Math.sqrt(er) * ln;
      var alphaCc = Rs * (1 / a + 1 / b) / (2 * zC * ln);
      var alphaDc = (Math.PI * fHz / C0) * Math.sqrt(er) * tanD;
      r = { z0: zC, eeff: er, alphaC: alphaCc, alphaD: alphaDc };
    } else if (type === 'cpw') {
      var hP = Math.max(p.h * 1e-3, 1e-9);
      var wP = p.W * 1e-3;
      var sP = p.s * 1e-3;
      var k = clamp(wP / (wP + 2 * sP), 1e-6, 0.999999);
      var kp = Math.sqrt(1 - k * k);
      var ratioK = ellipticK(kp) / ellipticK(k);
      var arg1 = Math.PI * wP / (4 * hP);
      var arg2 = Math.PI * (wP + 2 * sP) / (4 * hP);
      var k1;
      if (arg2 > 350) {
        k1 = Math.exp(arg1 - arg2);
      } else {
        k1 = Math.sinh(Math.min(arg1, 350)) / Math.sinh(Math.min(arg2, 350));
      }
      k1 = clamp(k1, 1e-9, 0.999999);
      var k1p = Math.sqrt(1 - k1 * k1);
      var substrateFactor = clamp((ellipticK(k1) / ellipticK(k1p)) * ratioK, 0, 1.001);
      var eeffP = 1 + (er - 1) / 2 * substrateFactor;
      var zP = 30 * Math.PI / Math.sqrt(eeffP) * ratioK;
      var alphaCp = Rs / (2 * zP * wP) * (1 + 0.6 * sP / (wP + 2 * sP));
      var ratioDp = er > 1.0001 ? (er * (eeffP - 1)) / (Math.sqrt(eeffP) * (er - 1)) : 1;
      var alphaDp = (Math.PI * fHz / C0) * ratioDp * tanD;
      r = { z0: zP, eeff: eeffP, alphaC: alphaCp, alphaD: alphaDp };
    } else if (type === 'twowire') {
      var aW = p.a * 1e-3;
      var DW = Math.max(p.D * 1e-3, 2.002 * aW);
      var x = DW / (2 * aW);
      var zW = 120 / Math.sqrt(er) * Math.log(x + Math.sqrt(x * x - 1));
      var alphaCw = Rs / (2 * Math.PI * aW * zW) * (x / Math.sqrt(x * x - 1));
      var alphaDw = (Math.PI * fHz / C0) * Math.sqrt(er) * tanD;
      r = { z0: zW, eeff: er, alphaC: alphaCw, alphaD: alphaDw };
    } else {
      throw new Error('未知传输线类型: ' + type);
    }

    var vp = C0 / Math.sqrt(r.eeff);
    var C = 1 / (r.z0 * vp);
    var L = r.z0 * r.z0 * C;
    var R = 2 * r.alphaC / r.z0;
    var G = 2 * r.alphaD / r.z0;
    var lambda = vp / fHz;
    var alphaTotal = r.alphaC + r.alphaD;

    return {
      z0: r.z0,
      eeff: r.eeff,
      vp: vp,
      delay: 1e9 / vp,
      wavelength: lambda * 1000,
      alphaC: r.alphaC * NEPER_TO_DB,
      alphaD: r.alphaD * NEPER_TO_DB,
      alphaTotal: alphaTotal * NEPER_TO_DB,
      C: C,
      L: L,
      R: R,
      G: G,
      lengthDeg: 360 * ((p.len || 0) * 1e-3) / lambda,
      Weff: r.Weff
    };
  }

  function solveReverse(type, p, fHz, targetZ, opts) {
    var key = opts.key;
    var lo = opts.range[0];
    var hi = opts.range[1];
    if (!(hi > lo) || !(targetZ > 0)) return null;

    var zAt = function (value) {
      var q = Object.assign({}, p);
      q[key] = value;
      return forward(type, q, fHz).z0;
    };

    var pts = [];
    var n = 300;
    for (var i = 0; i <= n; i++) {
      var v = lo * Math.pow(hi / lo, i / n);
      pts.push({ v: v, z: zAt(v) });
    }
    var bracket = null;
    for (var j = 0; j < pts.length - 1; j++) {
      var e1 = pts[j].z - targetZ;
      var e2 = pts[j + 1].z - targetZ;
      if (e1 === 0) return pts[j].v;
      if (e1 * e2 < 0) {
        bracket = [pts[j].v, pts[j + 1].v, e1];
        break;
      }
    }
    if (!bracket) return null;

    var left = bracket[0];
    var right = bracket[1];
    var errLeft = bracket[2];
    for (var it = 0; it < 80; it++) {
      var mid = Math.sqrt(left * right);
      var errMid = zAt(mid) - targetZ;
      if (Math.abs(errMid) < 1e-10 || (right - left) / left < 1e-12) return mid;
      if (errMid * errLeft > 0) {
        left = mid;
        errLeft = errMid;
      } else {
        right = mid;
      }
    }
    return Math.sqrt(left * right);
  }

  // ---------------- 界面部分 ----------------

  var state = {
    type: 'microstrip',
    mode: 'forward',
    freqUnit: 'GHz',
    solveMode: 'a',
    values: {},
    solved: null
  };

  function defaultsFor(type) {
    var out = {};
    COMMON.forEach(function (f) { out[f.key] = f.def; });
    TYPES[type].geom.forEach(function (f) { out[f.key] = f.def; });
    return out;
  }

  function currentSolveKey() {
    var cfg = TYPES[state.type];
    if (cfg.solveModes) {
      var found = cfg.solveModes.some(function (m) { return m.key === state.solveMode; });
      return found ? state.solveMode : cfg.solveKey;
    }
    return cfg.solveKey;
  }

  function freqHz() {
    var v = state.values.freq || 0;
    if (state.freqUnit === 'MHz') return v * 1e6;
    if (state.freqUnit === 'Hz') return v;
    return v * 1e9;
  }

  function el(id) { return document.getElementById(id); }

  function fieldHTML(f, value, disabled, extraClass) {
    var num = typeof value === 'number' && !isFinite(value) ? '' : value;
    return '<div class="field">' +
      '<label for="f_' + f.key + '">' + f.label + (f.sub ? ' <small>' + f.sub + '</small>' : '') + '</label>' +
      '<div class="field-control">' +
      '<input type="number" id="f_' + f.key + '" data-key="' + f.key + '" value="' + num + '" min="' + f.min + '" max="' + f.max + '" step="' + f.step + '"' + (disabled ? ' disabled' : '') + ' />' +
      (f.unit ? '<span class="unit">' + f.unit + '</span>' : '') +
      '</div></div>';
  }

  function renderTabs() {
    el('typeTabs').innerHTML = Object.keys(TYPES).map(function (key) {
      return '<button type="button" role="tab" data-type="' + key + '" class="' + (key === state.type ? 'active' : '') + '">' + TYPES[key].label + '</button>';
    }).join('');

    el('modeTabs').innerHTML = [
      '<button type="button" role="tab" data-mode="forward" class="' + (state.mode === 'forward' ? 'active' : '') + '">正向计算</button>',
      '<button type="button" role="tab" data-mode="reverse" class="' + (state.mode === 'reverse' ? 'active' : '') + '">反向综合</button>'
    ].join('');

    el('reverseTarget').hidden = state.mode !== 'reverse';
    el('modeHint').textContent = state.mode === 'forward' ? '几何尺寸 → 电气特性' : '目标阻抗 → 推荐尺寸';
  }

  function renderCommon() {
    var html = '<div class="field-group-title">公共参数</div>';
    COMMON.forEach(function (f) {
      if (f.key === 'freq') {
        html += '<div class="field">' +
          '<label for="f_freq">工作频率</label>' +
          '<div class="field-control">' +
          '<input type="number" id="f_freq" data-key="freq" value="' + state.values.freq + '" min="0.001" max="200" step="0.01" style="padding-right:62px" />' +
          '<select id="freqUnit" style="position:absolute;right:0;top:0;width:58px;height:100%;border:0;background:transparent;color:#8b98ad;font-size:11px;padding:0 4px;cursor:pointer">' +
          ['GHz', 'MHz', 'Hz'].map(function (u) { return '<option value="' + u + '"' + (u === state.freqUnit ? ' selected' : '') + '>' + u + '</option>'; }).join('') +
          '</select></div></div>';
      } else {
        html += fieldHTML(f, state.values[f.key], false);
      }
    });
    el('commonFields').innerHTML = html;
  }

  function renderTypeFields() {
    var cfg = TYPES[state.type];
    var solveKey = currentSolveKey();
    var html = '<div class="field-group-title">' + cfg.label + ' · 结构参数</div>';

    if (state.mode === 'reverse' && cfg.solveModes) {
      html += '<div class="field"><label for="solveMode">反算变量</label><div class="field-control">' +
        '<select id="solveMode">' + cfg.solveModes.map(function (m) {
          return '<option value="' + m.key + '"' + (m.key === state.solveMode ? ' selected' : '') + '>' + m.label + '</option>';
        }).join('') + '</select></div></div>';
    }

    cfg.geom.forEach(function (f) {
      if (state.mode === 'reverse' && f.key === solveKey) return;
      html += fieldHTML(f, state.values[f.key], false);
    });
    el('typeFields').innerHTML = html;
    el('geometryNote').textContent = cfg.note;
    el('formulaText').innerHTML = cfg.formula +
      '<p><b>说明：</b>理想 TEM 线（同轴、双线、带状线）的特性阻抗不随频率变化；频率主要影响损耗与电长度。微带与 CPW 为 quasi-TEM，含轻微色散。</p>' +
      '<p><b>单位换算：</b>1 Np/m = 8.686 dB/m；延迟 ns/m 数值上等于 ps/mm。</p>';
  }

  function fmt(v, digits) {
    if (!isFinite(v)) return '—';
    var d = digits === undefined ? 3 : digits;
    if (Math.abs(v) >= 1e5 || (Math.abs(v) > 0 && Math.abs(v) < 1e-3)) return v.toExponential(3);
    return v.toFixed(d);
  }

  function metric(label, value, unit, accent) {
    return '<div class="metric' + (accent ? ' accent' : '') + '">' +
      '<div class="metric-label">' + label + '</div>' +
      '<div class="metric-value">' + value + (unit ? '<span>' + unit + '</span>' : '') + '</div></div>';
  }

  function computedParams() {
    var p = Object.assign({}, state.values);
    if (state.mode === 'reverse' && state.solved) {
      p[currentSolveKey()] = state.solved.value;
    }
    return p;
  }

  function update() {
    var f = freqHz();
    var p = computedParams();
    var res = forward(state.type, p, f);

    el('z0Value').textContent = fmt(res.z0, 2);
    el('typePill').textContent = TYPES[state.type].label + ' · ' + TYPES[state.type].en;
    el('heroSub').innerHTML = '相速 <b>' + fmt(res.vp / 1e6, 2) + '</b> ×10⁶ m/s &nbsp;·&nbsp; 波长 <b>' + fmt(res.wavelength, 2) + '</b> mm';

    var solvedBar = el('solvedBar');
    if (state.mode === 'reverse' && state.solved) {
      var cfg = TYPES[state.type];
      var field = cfg.geom.filter(function (x) { return x.key === state.solved.key; })[0];
      solvedBar.hidden = false;
      solvedBar.innerHTML = '反算结果：' + field.label + ' = <strong>' + fmt(state.solved.value, 4) + '</strong> ' + field.unit +
        ' &nbsp;→&nbsp; 复算 Z₀ = <strong>' + fmt(res.z0, 2) + '</strong> Ω（目标 ' + fmt(state.values.targetZ || 0, 2) + ' Ω）';
    } else {
      solvedBar.hidden = true;
    }

    el('metricGrid').innerHTML = [
      metric('有效介电常数 εeff', fmt(res.eeff, 4), '', true),
      metric('单位长度时延', fmt(res.delay, 3), 'ns/m'),
      metric('导体衰减', fmt(res.alphaC, 3), 'dB/m'),
      metric('介质衰减', fmt(res.alphaD, 3), 'dB/m'),
      metric('总衰减', fmt(res.alphaTotal, 3), 'dB/m', true),
      metric('参考线长电长度', fmt(res.lengthDeg, 2), '°'),
      metric('单位电容 C′', fmt(res.C * 1e12, 3), 'pF/m'),
      metric('单位电感 L′', fmt(res.L * 1e9, 3), 'nH/m')
    ].join('');

    el('diagram').innerHTML = drawDiagram(state.type, p, res);
    drawCharts(p, f);
  }

  function svgText(x, y, text, anchor, size, fill) {
    return '<text x="' + x + '" y="' + y + '" text-anchor="' + (anchor || 'middle') + '" font-size="' + (size || 12) + '" fill="' + (fill || '#475569') + '">' + text + '</text>';
  }

  function drawDiagram(type, p, res) {
    var head = '<svg viewBox="0 0 620 220" xmlns="http://www.w3.org/2000/svg" font-family="ui-monospace, Menlo, Consolas, monospace">';
    var copper = '#c8782f';
    var copperDark = '#a85f1c';
    var dielectric = '#eaf1fb';
    var stroke = '#b9c8dd';
    var line = '#64748b';
    var body = '';

    if (type === 'microstrip') {
      var h = clamp(p.h * 32, 30, 120);
      var w = clamp(p.W / p.h * 34, 8, 420);
      var top = 110 - h;
      var tx = 310 - w / 2;
      body += '<rect x="55" y="' + top + '" width="510" height="' + h + '" fill="' + dielectric + '" stroke="' + stroke + '"/>';
      body += '<rect x="55" y="110" width="510" height="11" fill="#94a3b8"/>';
      body += '<rect x="' + tx + '" y="' + (top - 7) + '" width="' + w + '" height="7" fill="' + copper + '" stroke="' + copperDark + '"/>';
      body += '<path d="M' + tx + ' ' + (top - 22) + ' h' + w + ' M' + tx + ' ' + (top - 27) + ' v10 M' + (tx + w) + ' ' + (top - 27) + ' v10" stroke="' + line + '" fill="none"/>';
      body += svgText(310, top - 30, 'W = ' + fmt(p.W, 3) + ' mm');
      body += '<path d="M38 ' + top + ' v' + h + ' M33 ' + top + ' h10 M33 110 h10" stroke="' + line + '" fill="none"/>';
      body += svgText(48, top + h / 2 + 4, 'h=' + fmt(p.h, 2), 'end', 11);
      body += svgText(310, top + h / 2 + 5, 'εr=' + fmt(p.er, 2) + ', tanδ=' + fmt(p.tanD, 4), 'middle', 12, '#3f6fae');
      body += svgText(310, 138, '接地板', 'middle', 11, '#64748b');
    } else if (type === 'stripline') {
      var bpx = clamp(p.b * 55, 40, 130);
      var yTop = 110 - bpx / 2;
      var wS = clamp(p.W / p.b * 55, 6, 430);
      body += '<rect x="55" y="' + yTop + '" width="510" height="' + bpx + '" fill="' + dielectric + '" stroke="' + stroke + '"/>';
      body += '<rect x="55" y="' + (yTop - 10) + '" width="510" height="10" fill="#94a3b8"/>';
      body += '<rect x="55" y="' + (yTop + bpx) + '" width="510" height="10" fill="#94a3b8"/>';
      body += '<rect x="' + (310 - wS / 2) + '" y="106" width="' + wS + '" height="8" fill="' + copper + '" stroke="' + copperDark + '"/>';
      body += '<path d="M' + (310 - wS / 2) + ' 91 h' + wS + ' M' + (310 - wS / 2) + ' 86 v10 M' + (310 + wS / 2) + ' 86 v10" stroke="' + line + '" fill="none"/>';
      body += svgText(310, 82, 'W = ' + fmt(p.W, 3) + ' mm');
      body += '<path d="M38 ' + yTop + ' v' + bpx + ' M33 ' + yTop + ' h10 M33 ' + (yTop + bpx) + ' h10" stroke="' + line + '" fill="none"/>';
      body += svgText(48, yTop + bpx / 2 + 4, 'b=' + fmt(p.b, 2), 'end', 11);
      body += svgText(310, yTop + bpx / 2 + 5, 'εr=' + fmt(p.er, 2), 'middle', 12, '#3f6fae');
      body += svgText(310, yTop + bpx + 30, '上下接地板', 'middle', 11, '#64748b');
    } else if (type === 'coax') {
      var cx = 310;
      var cy = 108;
      var Rout = 88;
      var Rin = clamp(Rout * p.a / p.b, 6, Rout * 0.9);
      body += '<circle cx="' + cx + '" cy="' + cy + '" r="' + Rout + '" fill="#94a3b8"/>';
      body += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (Rout - 9) + '" fill="' + dielectric + '" stroke="' + stroke + '"/>';
      body += '<circle cx="' + cx + '" cy="' + cy + '" r="' + Rin + '" fill="' + copper + '" stroke="' + copperDark + '"/>';
      body += '<path d="M' + cx + ' ' + cy + ' h' + Rin + ' M' + (cx + Rin - 4) + ' ' + (cy - 4) + ' l4 4 l-4 4" stroke="#fff" fill="none"/>';
      body += '<path d="M' + cx + ' ' + cy + ' h' + (Rout - 9) + ' M' + (cx + Rout - 13) + ' ' + (cy - 4) + ' l5 4 l-5 4" stroke="#64748b" fill="none"/>';
      body += svgText(cx + Rin / 2, cy - 10, 'a', 'middle', 12, '#fff');
      body += svgText(cx + (Rout - 9) / 2, cy + 18, 'b', 'middle', 12, '#3f6fae');
      body += svgText(cx, 215, 'a=' + fmt(p.a, 3) + ' mm, b=' + fmt(p.b, 3) + ' mm, εr=' + fmt(p.er, 2), 'middle', 11);
    } else if (type === 'cpw') {
      var hP = clamp(p.h * 45, 25, 100);
      var yP = 90;
      var scale = 420 / Math.max(p.W + 2 * p.s + 0.6, 0.1);
      var wp = clamp(p.W * scale, 5, 250);
      var sp = clamp(p.s * scale, 4, 120);
      var total = wp + 2 * sp;
      var x0 = 310 - total / 2;
      body += '<rect x="55" y="' + yP + '" width="510" height="' + hP + '" fill="' + dielectric + '" stroke="' + stroke + '"/>';
      body += '<rect x="55" y="' + (yP - 8) + '" width="' + Math.max(x0 - 55, 2) + '" height="8" fill="' + copper + '"/>';
      body += '<rect x="' + (x0 + total) + '" y="' + (yP - 8) + '" width="' + Math.max(565 - x0 - total, 2) + '" height="8" fill="' + copper + '"/>';
      body += '<rect x="' + x0 + '" y="' + (yP - 8) + '" width="' + wp + '" height="8" fill="' + copper + '" stroke="' + copperDark + '"/>';
      body += '<path d="M' + x0 + ' ' + (yP - 30) + ' h' + wp + ' M' + x0 + ' ' + (yP - 35) + ' v10 M' + (x0 + wp) + ' ' + (yP - 35) + ' v10" stroke="' + line + '" fill="none"/>';
      body += svgText(310, yP - 38, 'W=' + fmt(p.W, 3) + ' mm');
      body += '<path d="M' + (x0 + wp) + ' ' + (yP - 22) + ' h' + sp + ' M' + (x0 + wp) + ' ' + (yP - 26) + ' v9 M' + (x0 + wp + sp) + ' ' + (yP - 26) + ' v9" stroke="' + line + '" fill="none"/>';
      body += svgText(x0 + wp + sp / 2, yP - 28, 's', 'middle', 11);
      body += svgText(310, yP + hP / 2 + 5, 'εr=' + fmt(p.er, 2) + ', h=' + fmt(p.h, 2) + ' mm', 'middle', 12, '#3f6fae');
      body += svgText(310, yP + hP + 28, '地平面（无限宽假设）', 'middle', 11, '#64748b');
    } else if (type === 'twowire') {
      var sep = clamp(p.D / p.a * 17, 55, 330);
      var rad = 20;
      var x1 = 310 - sep / 2;
      var x2 = 310 + sep / 2;
      body += '<rect x="55" y="55" width="510" height="120" fill="' + dielectric + '" stroke="' + stroke + '"/>';
      body += '<circle cx="' + x1 + '" cy="115" r="' + rad + '" fill="' + copper + '" stroke="' + copperDark + '"/>';
      body += '<circle cx="' + x2 + '" cy="115" r="' + rad + '" fill="' + copper + '" stroke="' + copperDark + '"/>';
      body += '<path d="M' + x1 + ' 115 h' + sep + ' M' + x1 + ' 110 v10 M' + x2 + ' 110 v10" stroke="#475569" fill="none" stroke-dasharray="5 4"/>';
      body += svgText(310, 98, 'D=' + fmt(p.D, 3) + ' mm');
      body += '<path d="M' + x1 + ' 115 h' + rad + ' M' + (x1 + rad - 4) + ' 111 l4 4 l-4 4" stroke="#fff" fill="none"/>';
      body += svgText(x1 + rad / 2, 105, 'a', 'middle', 11, '#fff');
      body += svgText(310, 200, 'a=' + fmt(p.a, 3) + ' mm, εr=' + fmt(p.er, 2) + ', Z₀=' + fmt(res.z0, 1) + ' Ω', 'middle', 11);
    }

    return head + body + '</svg>';
  }

  function drawLineChart(canvas, xs, ys, color, yLabel, currentX) {
    if (!canvas || !canvas.getContext) return;
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(rect.width, 200);
    var h = Math.max(rect.height, 150);
    var dpr = global.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var pad = { l: 46, r: 12, t: 12, b: 24 };
    var pw = w - pad.l - pad.r;
    var ph = h - pad.t - pad.b;
    var xmin = Math.log10(xs[0]);
    var xmax = Math.log10(xs[xs.length - 1]);
    var ymax = Math.max.apply(null, ys) * 1.12 || 1;
    var ymin = 0;
    var X = function (x) { return pad.l + (Math.log10(x) - xmin) / (xmax - xmin) * pw; };
    var Y = function (y) { return pad.t + ph - (y - ymin) / (ymax - ymin) * ph; };

    ctx.strokeStyle = '#e8edf5';
    ctx.fillStyle = '#8b98ad';
    ctx.lineWidth = 1;
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    var ticks = [0.01, 0.1, 1, 10, 100];
    ticks.forEach(function (t) {
      if (t < xs[0] || t > xs[xs.length - 1]) return;
      var xx = X(t);
      ctx.beginPath();
      ctx.moveTo(xx, pad.t);
      ctx.lineTo(xx, pad.t + ph);
      ctx.stroke();
      ctx.fillText(t >= 1 ? t + 'G' : (t * 1000) + 'M', xx - 8, h - 8);
    });
    for (var g = 0; g <= 4; g++) {
      var yy = pad.t + ph * g / 4;
      ctx.beginPath();
      ctx.moveTo(pad.l, yy);
      ctx.lineTo(w - pad.r, yy);
      ctx.stroke();
      ctx.fillText(fmt(ymax * (1 - g / 4), 1), 4, yy + 3);
    }

    ctx.beginPath();
    xs.forEach(function (x, i) {
      var px = X(x), py = Y(ys[i]);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.lineTo(X(xs[xs.length - 1]), pad.t + ph);
    ctx.lineTo(X(xs[0]), pad.t + ph);
    ctx.closePath();
    ctx.fillStyle = color.replace('rgb(', 'rgba(').replace(')', ',0.10)');
    ctx.fill();

    ctx.beginPath();
    xs.forEach(function (x, i) {
      var px = X(x), py = Y(ys[i]);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();

    if (currentX >= xs[0] && currentX <= xs[xs.length - 1]) {
      var cx = X(currentX);
      ctx.strokeStyle = '#cbd5e1';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(cx, pad.t);
      ctx.lineTo(cx, pad.t + ph);
      ctx.stroke();
      ctx.setLineDash([]);
      var idx = 0;
      var best = Infinity;
      for (var k = 0; k < xs.length; k++) {
        var d = Math.abs(Math.log10(xs[k]) - Math.log10(currentX));
        if (d < best) { best = d; idx = k; }
      }
      ctx.beginPath();
      ctx.arc(cx, Y(ys[idx]), 4, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.fillStyle = '#8b98ad';
    ctx.fillText(yLabel, pad.l + 4, pad.t + 9);
  }

  function drawCharts(p, f) {
    var fmin = 1e7;
    var fmax = Math.max(2e10, f * 8);
    var xs = [];
    for (var i = 0; i <= 120; i++) {
      xs.push(fmin * Math.pow(fmax / fmin, i / 120));
    }
    var losses = [];
    var epss = [];
    xs.forEach(function (ff) {
      var r = forward(state.type, p, ff);
      losses.push(r.alphaTotal);
      epss.push(r.eeff);
    });
    drawLineChart(el('lossChart'), xs, losses, 'rgb(214, 69, 69)', 'dB/m', f);
    drawLineChart(el('epsChart'), xs, epss, 'rgb(15, 155, 142)', 'εeff', f);
  }

  function rebuild() {
    renderTabs();
    renderCommon();
    renderTypeFields();
    el('targetZ').value = state.values.targetZ || 50;
    update();
  }

  function init() {
    state.values = defaultsFor(state.type);
    state.solveMode = currentSolveKey();

    if (global.location && global.location.search) {
      var query = new URLSearchParams(global.location.search);
      var queryType = query.get('type');
      if (queryType && TYPES[queryType]) state.type = queryType;
      if (query.get('mode') === 'reverse') state.mode = 'reverse';
      var queryZ = parseFloat(query.get('z'));
      if (isFinite(queryZ) && queryZ > 0) state.values.targetZ = queryZ;
      state.values = Object.assign(defaultsFor(state.type), state.values);
      state.solveMode = currentSolveKey();
    }

    var select = el('presetSelect');
    PRESETS.forEach(function (pr) {
      var opt = document.createElement('option');
      opt.value = pr.id;
      opt.textContent = pr.name;
      select.appendChild(opt);
    });

    el('typeTabs').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-type]');
      if (!btn) return;
      state.type = btn.dataset.type;
      state.mode = 'forward';
      state.solved = null;
      state.solveMode = currentSolveKey();
      state.values = defaultsFor(state.type);
      select.value = '';
      rebuild();
    });

    el('modeTabs').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-mode]');
      if (!btn || btn.dataset.mode === state.mode) return;
      state.mode = btn.dataset.mode;
      state.solved = null;
      state.solveMode = currentSolveKey();
      state.values.targetZ = 50;
      el('targetZ').value = 50;
      rebuild();
    });

    document.addEventListener('input', function (e) {
      var target = e.target;
      if (target.id === 'freqUnit') {
        state.freqUnit = target.value;
        update();
        return;
      }
      if (target.id === 'targetZ') {
        state.values.targetZ = parseFloat(target.value);
        recalcReverse();
        return;
      }
      if (target.id === 'solveMode') {
        state.solveMode = target.value;
        state.solved = null;
        renderTypeFields();
        recalcReverse();
        return;
      }
      if (target.dataset && target.dataset.key) {
        var v = parseFloat(target.value);
        if (!isFinite(v)) return;
        state.values[target.dataset.key] = v;
        if (state.mode === 'reverse') recalcReverse(); else update();
      }
    });

    select.addEventListener('change', function () {
      var pr = PRESETS.filter(function (x) { return x.id === select.value; })[0];
      if (!pr) return;
      state.type = pr.type;
      state.mode = 'forward';
      state.solved = null;
      state.freqUnit = 'GHz';
      state.values = Object.assign(defaultsFor(pr.type), pr.values);
      state.solveMode = currentSolveKey();
      rebuild();
    });

    el('resetBtn').addEventListener('click', function () {
      state.values = defaultsFor(state.type);
      state.freqUnit = 'GHz';
      state.mode = 'forward';
      state.solved = null;
      state.solveMode = currentSolveKey();
      select.value = '';
      rebuild();
    });

    el('copyBtn').addEventListener('click', function () {
      var f = freqHz();
      var p = computedParams();
      var r = forward(state.type, p, f);
      var lines = [
        '传输线计算结果 · ' + TYPES[state.type].label,
        '频率: ' + fmt(f / 1e9, 4) + ' GHz',
        'εr: ' + fmt(p.er, 3) + '   tanδ: ' + fmt(p.tanD, 5),
        'Z0: ' + fmt(r.z0, 3) + ' Ω',
        'εeff: ' + fmt(r.eeff, 5),
        '总衰减: ' + fmt(r.alphaTotal, 3) + ' dB/m',
        '波长: ' + fmt(r.wavelength, 3) + ' mm',
        '时延: ' + fmt(r.delay, 3) + ' ns/m'
      ];
      if (state.solved) lines.push('反算尺寸: ' + state.solved.key + ' = ' + fmt(state.solved.value, 4) + ' mm');
      var text = lines.join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { flashCopy('已复制'); }, function () { flashCopy('复制失败'); });
      } else {
        flashCopy('浏览器不支持');
      }
    });

    function flashCopy(msg) {
      var btn = el('copyBtn');
      var old = btn.textContent;
      btn.textContent = msg;
      setTimeout(function () { btn.textContent = old; }, 1400);
    }

    global.addEventListener('resize', function () {
      update();
    });

    rebuild();
    if (state.mode === 'reverse') recalcReverse();
  }

  function recalcReverse() {
    var target = parseFloat(el('targetZ').value);
    state.values.targetZ = target;
    if (!isFinite(target) || target <= 0) {
      state.solved = null;
      update();
      return;
    }
    var key = currentSolveKey();
    var cfg = TYPES[state.type];
    var fdef = cfg.geom.filter(function (x) { return x.key === key; })[0];
    var range = fdef ? [fdef.min, fdef.max] : cfg.solveRange;
    if (state.type === 'coax') {
      if (key === 'a') range = [Math.max(range[0], state.values.b * 0.01), state.values.b * 0.995];
      else range = [state.values.a * 1.005, Math.min(range[1], state.values.a * 200)];
    }
    var solved = solveReverse(state.type, state.values, freqHz(), target, { key: key, range: range });
    state.solved = solved ? { key: key, value: solved } : null;
    update();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { forward: forward, solveReverse: solveReverse, ellipticK: ellipticK, TYPES: TYPES, PRESETS: PRESETS };
  }
})(typeof window !== 'undefined' ? window : globalThis);
