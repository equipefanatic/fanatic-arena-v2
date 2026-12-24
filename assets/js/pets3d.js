/* ==========================================================================
   FANATIC ARENA 2.0 — MASCOTES 3D
   Renderiza cada mascote 3D uma única vez em uma folha de sprites (WebGL ->
   PNG transparente) e injeta o CSS da animação. Assim o ranking pode exibir
   vários mascotes animados sem abrir vários contextos WebGL nem pesar a página.
   Sem dependências externas e com fallback para navegadores sem WebGL.
   ========================================================================== */
(function () {
  'use strict';

  var PET_DEFS = {
    dragon3d: { name: 'Dragão 3D FANATIC', emoji: '🐉', animation: 'fly', frames: 18, cell: 208, duration: 1100, ground: false, glow: [1.0, 0.78, 0.32] },
    fenix:    { name: 'Fênix 3D FANATIC', emoji: '🔥', animation: 'fly', frames: 16, cell: 208, duration: 1000, ground: false, glow: [1.0, 0.55, 0.16] },
    lobo:     { name: 'Lobo 3D FANATIC', emoji: '🐺', animation: 'walk', frames: 14, cell: 208, duration: 900, ground: true },
    ursinho:  { name: 'Urso de Pelúcia 3D', emoji: '🧸', animation: 'idle', frames: 12, cell: 208, duration: 900, ground: true },
    elefante: { name: 'Elefante 3D FANATIC', emoji: '🐘', animation: 'walk', frames: 14, cell: 208, duration: 950, ground: true },
    pinguim:  { name: 'Pinguim 3D FANATIC', emoji: '🐧', animation: 'walk', frames: 14, cell: 208, duration: 850, ground: true },
    gato:     { name: 'Gato 3D FANATIC', emoji: '😺', animation: 'idle', frames: 12, cell: 208, duration: 900, ground: true },
    ourico:   { name: 'Ourinho 3D FANATIC', emoji: '🦔', animation: 'run', frames: 14, cell: 208, duration: 800, ground: true },
    coelho:   { name: 'Coelho 3D FANATIC', emoji: '🐰', animation: 'jump', frames: 12, cell: 208, duration: 850, ground: true },
    raposa:   { name: 'Ravena 3D FANATIC', emoji: '🦊', animation: 'fly', frames: 16, cell: 208, duration: 1000, ground: false, glow: [1.0, 0.62, 0.24] },
    pegaso:   { name: 'Pégaso 3D FANATIC', emoji: '✨', animation: 'fly', frames: 16, cell: 208, duration: 1000, ground: false, glow: [0.95, 0.88, 0.55] }
  };

  /* ---------- Matrizes 4x4 (coluna maior, igual ao WebGL) ---------- */
  function m4Ident() {
    return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }
  function m4Mul(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) {
      var b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      for (var r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
      }
    }
    return o;
  }
  function m4T(x, y, z) {
    var m = m4Ident();
    m[12] = x; m[13] = y; m[14] = z;
    return m;
  }
  function m4S(x, y, z) {
    var m = m4Ident();
    m[0] = x; m[5] = y; m[10] = z;
    return m;
  }
  function m4Rx(a) {
    var c = Math.cos(a), s = Math.sin(a), m = m4Ident();
    m[5] = c; m[6] = s; m[9] = -s; m[10] = c;
    return m;
  }
  function m4Ry(a) {
    var c = Math.cos(a), s = Math.sin(a), m = m4Ident();
    m[0] = c; m[2] = -s; m[8] = s; m[10] = c;
    return m;
  }
  function m4Rz(a) {
    var c = Math.cos(a), s = Math.sin(a), m = m4Ident();
    m[0] = c; m[1] = s; m[4] = -s; m[5] = c;
    return m;
  }
  function m4Perspective(fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    var m = new Float32Array(16);
    m[0] = f / aspect; m[5] = f; m[10] = (far + near) * nf; m[11] = -1; m[14] = 2 * far * near * nf;
    return m;
  }
  function m4LookAt(eye, center, up) {
    var zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    var zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
    var xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    var xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
    var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1
    ]);
  }
  function mat3FromM4(m) {
    return new Float32Array([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]);
  }

  /* ---------- Geometrias procedurais ---------- */
  function rawEllipsoid(rx, ry, rz, seg, rings) {
    var pos = [], nrm = [], idx = [];
    for (var i = 0; i <= rings; i++) {
      var theta = (i / rings) * Math.PI, st = Math.sin(theta), ct = Math.cos(theta);
      for (var j = 0; j <= seg; j++) {
        var phi = (j / seg) * Math.PI * 2, cp = Math.cos(phi), sp = Math.sin(phi);
        pos.push(rx * st * cp, ry * ct, rz * st * sp);
        var nx = st * cp / rx, ny = ct / ry, nz = st * sp / rz;
        var nl = Math.hypot(nx, ny, nz) || 1;
        nrm.push(nx / nl, ny / nl, nz / nl);
      }
    }
    for (var r = 0; r < rings; r++) {
      for (var c = 0; c < seg; c++) {
        var a = r * (seg + 1) + c, b = a + seg + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    return { pos: pos, nrm: nrm, idx: idx };
  }
  function rawCone(r, h, seg) {
    var pos = [], nrm = [], idx = [];
    var i, a, c, sn, cs, nl;
    for (i = 0; i < seg; i++) {
      a = (i / seg) * Math.PI * 2; c = Math.cos(a); sn = Math.sin(a);
      var a2 = ((i + 1) / seg) * Math.PI * 2, c2 = Math.cos(a2), sn2 = Math.sin(a2);
      var n1x = h * c, n1y = r, n1z = h * sn; nl = Math.hypot(n1x, n1y, n1z) || 1;
      var n2x = h * c2, n2y = r, n2z = h * sn2; var nl2 = Math.hypot(n2x, n2y, n2z) || 1;
      var mx = (c + c2) / 2, mz = (sn + sn2) / 2;
      var nmx = h * mx, nmy = r, nmz = h * mz; var nml = Math.hypot(nmx, nmy, nmz) || 1;
      var base = pos.length / 3;
      pos.push(r * c, 0, r * sn, r * c2, 0, r * sn2, 0, h, 0);
      nrm.push(n1x / nl, n1y / nl, n1z / nl, n2x / nl2, n2y / nl2, n2z / nl2, nmx / nml, nmy / nml, nmz / nml);
      idx.push(base, base + 1, base + 2);
    }
    // Tampa da base (voltada para -Y).
    var capStart = pos.length / 3;
    pos.push(0, 0, 0); nrm.push(0, -1, 0);
    for (i = 0; i <= seg; i++) {
      a = (i / seg) * Math.PI * 2;
      pos.push(r * Math.cos(a), 0, r * Math.sin(a)); nrm.push(0, -1, 0);
    }
    for (i = 0; i < seg; i++) idx.push(capStart, capStart + 1 + i, capStart + 2 + i);
    return { pos: pos, nrm: nrm, idx: idx };
  }
  function rawWingMembrane() {
    var outline = [
      [0.00, 0.06], [0.50, 0.56], [0.96, 0.68], [1.30, 0.30], [1.02, 0.16],
      [1.06, -0.16], [0.74, -0.04], [0.68, -0.34], [0.40, -0.16], [0.04, -0.14]
    ];
    var c = [0.46, 0.09];
    var pos = [], nrm = [], idx = [];
    outline.forEach(function (p) { pos.push(p[0], p[1], 0); nrm.push(0, 0, 1); });
    var ci = outline.length;
    pos.push(c[0], c[1], 0.015); nrm.push(0, 0, 1);
    for (var i = 0; i < outline.length; i++) {
      var j = (i + 1) % outline.length;
      idx.push(ci, i, j);
    }
    return { pos: pos, nrm: nrm, idx: idx };
  }
  function rawBone(x1, y1, x2, y2, thick) {
    var dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 0.001;
    var g = rawEllipsoid(len / 2, thick, thick * 0.82, 9, 6);
    return rawTransform(g, m4Mul(m4T((x1 + x2) / 2, (y1 + y2) / 2, 0.02), m4Rz(Math.atan2(dy, dx))));
  }
  function rawTransform(g, m) {
    var pos = [], nrm = [], i;
    for (i = 0; i < g.pos.length; i += 3) {
      var x = g.pos[i], y = g.pos[i + 1], z = g.pos[i + 2];
      pos.push(
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14]
      );
      var nx = g.nrm[i], ny = g.nrm[i + 1], nz = g.nrm[i + 2];
      var ox = m[0] * nx + m[4] * ny + m[8] * nz;
      var oy = m[1] * nx + m[5] * ny + m[9] * nz;
      var oz = m[2] * nx + m[6] * ny + m[10] * nz;
      var ol = Math.hypot(ox, oy, oz) || 1;
      nrm.push(ox / ol, oy / ol, oz / ol);
    }
    return { pos: pos, nrm: nrm, idx: g.idx.slice() };
  }
  function rawMirrorX(g) {
    var pos = g.pos.slice(), nrm = g.nrm.slice();
    for (var i = 0; i < pos.length; i += 3) { pos[i] = -pos[i]; nrm[i] = -nrm[i]; }
    return { pos: pos, nrm: nrm, idx: g.idx.slice() };
  }
  function rawMerge(list) {
    var pos = [], nrm = [], idx = [];
    list.forEach(function (g) {
      var base = pos.length / 3;
      for (var i = 0; i < g.pos.length; i++) { pos.push(g.pos[i]); nrm.push(g.nrm[i]); }
      for (var j = 0; j < g.idx.length; j++) idx.push(g.idx[j] + base);
    });
    return { pos: pos, nrm: nrm, idx: idx };
  }

  /* ---------- WebGL ---------- */
  var VS = [
    'attribute vec3 aPos;',
    'attribute vec3 aNormal;',
    'uniform mat4 uModel;',
    'uniform mat4 uViewProj;',
    'uniform mat3 uNormalMat;',
    'varying vec3 vNormal;',
    'varying vec3 vWorld;',
    'void main(){',
    '  vec4 wp = uModel * vec4(aPos, 1.0);',
    '  vWorld = wp.xyz;',
    '  vNormal = uNormalMat * aNormal;',
    '  gl_Position = uViewProj * wp;',
    '}'
  ].join('\n');
  var FS = [
    'precision mediump float;',
    'varying vec3 vNormal;',
    'varying vec3 vWorld;',
    'uniform vec3 uColor;',
    'uniform vec3 uEmissive;',
    'uniform vec3 uRim;',
    'uniform float uSpec;',
    'uniform float uShine;',
    'uniform float uTwo;',
    'uniform vec3 uCam;',
    'void main(){',
    '  vec3 N = normalize(vNormal);',
    '  vec3 V = normalize(uCam - vWorld);',
    '  if (uTwo > 0.5 && dot(N, V) < 0.0) N = -N;',
    '  vec3 L1 = normalize(vec3(-0.42, 0.78, 0.92));',
    '  vec3 L2 = normalize(vec3(0.82, 0.22, 0.54));',
    '  vec3 L3 = normalize(vec3(0.10, -0.52, -0.84));',
    '  float r1 = dot(N, L1);',
    '  float r2 = dot(N, L2);',
    '  float r3 = max(dot(N, L3), 0.0);',
    '  float d1 = max(r1, 0.0);',
    '  float d2 = max(r2, 0.0);',
    '  if (uTwo > 0.5) { d1 = abs(r1); d2 = abs(r2); }',
    '  float w1 = max((r1 + 0.45) / 1.45, 0.0);',
    '  float w2 = max((r2 + 0.32) / 1.32, 0.0);',
    '  float hemi = N.y * 0.5 + 0.5;',
    '  vec3 col = uColor * (0.46 + 0.16 * hemi + 0.56 * mix(d1, w1, 0.55) + 0.24 * mix(d2, w2, 0.50));',
    '  col += uColor * r3 * 0.16;',
    '  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.35);',
    '  col += rim * (0.16 + 0.34 * hemi) * uRim;',
    '  vec3 H = normalize(L1 + V);',
    '  float sp = pow(max(dot(N, H), 0.0), uShine) * uSpec;',
    '  col += vec3(1.0, 0.95, 0.85) * sp;',
    '  vec3 H2 = normalize(L2 + V);',
    '  col += vec3(0.85, 0.92, 1.0) * pow(max(dot(N, H2), 0.0), uShine) * uSpec * 0.20;',
    '  col += uEmissive;',
    '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n');

  function compile(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader');
    return sh;
  }

  function buildScene(gl, id) {
    var prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
    gl.useProgram(prog);

    var loc = {
      aPos: gl.getAttribLocation(prog, 'aPos'),
      aNormal: gl.getAttribLocation(prog, 'aNormal'),
      uModel: gl.getUniformLocation(prog, 'uModel'),
      uViewProj: gl.getUniformLocation(prog, 'uViewProj'),
      uNormalMat: gl.getUniformLocation(prog, 'uNormalMat'),
      uColor: gl.getUniformLocation(prog, 'uColor'),
      uEmissive: gl.getUniformLocation(prog, 'uEmissive'),
      uRim: gl.getUniformLocation(prog, 'uRim'),
      uSpec: gl.getUniformLocation(prog, 'uSpec'),
      uShine: gl.getUniformLocation(prog, 'uShine'),
      uTwo: gl.getUniformLocation(prog, 'uTwo'),
      uCam: gl.getUniformLocation(prog, 'uCam')
    };
    gl.enableVertexAttribArray(loc.aPos);
    gl.enableVertexAttribArray(loc.aNormal);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    function geom(raw) {
      var posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(raw.pos), gl.STATIC_DRAW);
      var nrmBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, nrmBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(raw.nrm), gl.STATIC_DRAW);
      var idxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(raw.idx), gl.STATIC_DRAW);
      return { pos: posBuf, nrm: nrmBuf, idx: idxBuf, count: raw.idx.length };
    }

    /* ---------- Materiais (verde FANATIC + dourado + cores dos bichos) ---------- */
    var MAT = {
      green: { c: [0.20, 0.68, 0.30], e: [0.0, 0.022, 0.008], s: 0.55, sh: 32, two: 0 },
      greenDark: { c: [0.11, 0.46, 0.22], e: [0.0, 0.012, 0.005], s: 0.42, sh: 26, two: 0 },
      greenLight: { c: [0.42, 0.85, 0.42], e: [0.0, 0.022, 0.008], s: 0.55, sh: 34, two: 0 },
      belly: { c: [0.99, 0.86, 0.50], e: [0.035, 0.022, 0.004], s: 0.35, sh: 22, two: 0 },
      gold: { c: [1.0, 0.84, 0.34], e: [0.10, 0.066, 0.012], s: 1.0, sh: 54, two: 0 },
      membrane: { c: [0.18, 0.65, 0.32], e: [0.01, 0.075, 0.025], s: 0.22, sh: 20, two: 1 },
      eye: { c: [1.0, 0.84, 0.28], e: [0.75, 0.46, 0.055], s: 0.4, sh: 28, two: 0 },
      dark: { c: [0.055, 0.05, 0.045], e: [0.0, 0.0, 0.0], s: 0.85, sh: 38, two: 0 },
      tooth: { c: [1.0, 0.98, 0.90], e: [0.035, 0.035, 0.028], s: 0.55, sh: 34, two: 0 },
      /* Cores dos novos mascotes */
      orange: { c: [1.0, 0.50, 0.12], e: [0.075, 0.018, 0.0], s: 0.48, sh: 30, two: 0 },
      orangeDark: { c: [0.82, 0.30, 0.06], e: [0.028, 0.006, 0.0], s: 0.40, sh: 26, two: 0 },
      flame: { c: [1.0, 0.74, 0.18], e: [0.30, 0.14, 0.008], s: 0.3, sh: 20, two: 0 },
      ember: { c: [0.96, 0.28, 0.07], e: [0.22, 0.03, 0.0], s: 0.3, sh: 18, two: 0 },
      gray: { c: [0.60, 0.64, 0.72], e: [0.008, 0.010, 0.016], s: 0.52, sh: 32, two: 0 },
      grayDark: { c: [0.36, 0.39, 0.48], e: [0.004, 0.005, 0.008], s: 0.45, sh: 28, two: 0 },
      white: { c: [0.98, 0.98, 1.0], e: [0.03, 0.03, 0.036], s: 0.52, sh: 32, two: 0 },
      cream: { c: [1.0, 0.94, 0.82], e: [0.032, 0.028, 0.018], s: 0.35, sh: 24, two: 0 },
      brown: { c: [0.72, 0.47, 0.24], e: [0.018, 0.009, 0.002], s: 0.42, sh: 28, two: 0 },
      brownDark: { c: [0.50, 0.31, 0.15], e: [0.01, 0.005, 0.0], s: 0.38, sh: 24, two: 0 },
      black: { c: [0.15, 0.16, 0.21], e: [0.008, 0.008, 0.012], s: 0.58, sh: 34, two: 0 },
      blue: { c: [0.26, 0.52, 0.86], e: [0.01, 0.022, 0.045], s: 0.5, sh: 30, two: 0 },
      blueLight: { c: [0.62, 0.79, 0.96], e: [0.02, 0.03, 0.04], s: 0.45, sh: 28, two: 0 },
      pink: { c: [1.0, 0.56, 0.64], e: [0.035, 0.01, 0.014], s: 0.35, sh: 24, two: 0 },
      pinkLight: { c: [1.0, 0.74, 0.80], e: [0.035, 0.018, 0.02], s: 0.3, sh: 22, two: 0 },
      catEye: { c: [0.50, 1.0, 0.45], e: [0.14, 0.46, 0.08], s: 0.5, sh: 30, two: 0 },
      wingGold: { c: [1.0, 0.86, 0.44], e: [0.03, 0.024, 0.006], s: 0.3, sh: 20, two: 1 },
      wingFlame: { c: [1.0, 0.56, 0.14], e: [0.07, 0.02, 0.0], s: 0.2, sh: 18, two: 1 },
      wingFox: { c: [1.0, 0.62, 0.24], e: [0.08, 0.03, 0.005], s: 0.28, sh: 20, two: 1 },
      cheek: { c: [1.0, 0.52, 0.58], e: [0.10, 0.022, 0.028], s: 0.24, sh: 16, two: 0, r: [1.0, 0.62, 0.62] },
      elephant: { c: [0.64, 0.76, 0.90], e: [0.018, 0.024, 0.035], s: 0.52, sh: 32, two: 0 },
      elephantDark: { c: [0.44, 0.57, 0.74], e: [0.01, 0.014, 0.022], s: 0.45, sh: 28, two: 0 },
      elephantLight: { c: [0.84, 0.90, 0.98], e: [0.03, 0.035, 0.045], s: 0.45, sh: 28, two: 0 },
      chestnut: { c: [0.82, 0.56, 0.30], e: [0.025, 0.012, 0.003], s: 0.42, sh: 28, two: 0 }
    };

    var eye = [0.0, 0.46, 6.6];
    var viewProj = m4Mul(m4Perspective(30 * Math.PI / 180, 1, 0.1, 30), m4LookAt(eye, [0, 0.08, 0], [0, 1, 0]));
    gl.uniform3fv(loc.uCam, eye);
    gl.uniformMatrix4fv(loc.uViewProj, false, viewProj);

    function drawGeom(g, m, mat) {
      gl.bindBuffer(gl.ARRAY_BUFFER, g.pos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.nrm);
      gl.vertexAttribPointer(loc.aNormal, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idx);
      gl.uniformMatrix4fv(loc.uModel, false, m);
      gl.uniformMatrix3fv(loc.uNormalMat, false, mat3FromM4(m));
      gl.uniform3fv(loc.uColor, mat.c);
      gl.uniform3fv(loc.uEmissive, mat.e);
      gl.uniform3fv(loc.uRim, mat.r || [0.95, 0.78, 0.36]);
      gl.uniform1f(loc.uSpec, mat.s);
      gl.uniform1f(loc.uShine, mat.sh);
      gl.uniform1f(loc.uTwo, mat.two);
      gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0);
    }

    function E(rx, ry, rz, seg, rings) { return geom(rawEllipsoid(rx, ry, rz, seg || 14, rings || 9)); }
    function C(r, h, seg) { return geom(rawCone(r, h, seg || 8)); }

    /* ---------- Olhos expressivos (esclera + íris + pupila + brilho) e
       acessórios compartilhados por todos os mascotes ---------- */
    var EYE_MAT = {
      sclera: { c: [1.0, 0.99, 0.97], e: [0.05, 0.05, 0.05], s: 0.75, sh: 48, two: 0, r: [1.0, 0.98, 0.9] },
      iris: { c: [0.36, 0.82, 0.34], e: [0.10, 0.30, 0.08], s: 0.7, sh: 46, two: 0 },
      irisAmber: { c: [1.0, 0.78, 0.22], e: [0.62, 0.34, 0.04], s: 0.6, sh: 38, two: 0 },
      irisBlue: { c: [0.30, 0.66, 1.0], e: [0.10, 0.32, 0.62], s: 0.6, sh: 38, two: 0 },
      irisBrown: { c: [0.46, 0.26, 0.10], e: [0.16, 0.07, 0.02], s: 0.6, sh: 38, two: 0 },
      irisDark: { c: [0.055, 0.05, 0.06], e: [0.03, 0.03, 0.04], s: 0.8, sh: 44, two: 0 },
      pupil: { c: [0.025, 0.025, 0.035], e: [0.0, 0.0, 0.0], s: 1.1, sh: 64, two: 0, r: [0.5, 0.6, 0.9] },
      glint: { c: [1.0, 1.0, 1.0], e: [0.75, 0.75, 0.75], s: 0.2, sh: 10, two: 0, r: [1, 1, 1] }
    };
    var EYE_G = {
      white: E(0.064, 0.078, 0.034, 14, 9),
      iris: E(0.047, 0.056, 0.024, 12, 8),
      pupil: E(0.028, 0.038, 0.016, 10, 7),
      glint: E(0.013, 0.013, 0.008, 6, 5),
      glintSm: E(0.006, 0.006, 0.004, 6, 4)
    };
    function drawEye(xform, sd, x, y, z, s, style) {
      s = s || 1;
      var base = m4Mul(xform, m4T(sd * x, y, z));
      var irisMat = (style === true || style === 'amber') ? EYE_MAT.irisAmber
        : (style === 'blue' ? EYE_MAT.irisBlue
          : (style === 'brown' ? EYE_MAT.irisBrown
            : (style === 'dark' ? EYE_MAT.irisDark : EYE_MAT.iris)));
      drawGeom(EYE_G.white, m4Mul(base, m4S(s, s, s)), EYE_MAT.sclera);
      drawGeom(EYE_G.iris, m4Mul(base, m4Mul(m4T(0, 0, 0.018), m4S(s, s, s))), irisMat);
      drawGeom(EYE_G.pupil, m4Mul(base, m4Mul(m4T(0, 0, 0.032), m4S(s, s, s))), EYE_MAT.pupil);
      drawGeom(EYE_G.glint, m4Mul(base, m4Mul(m4T(-sd * 0.012, 0.018, 0.040), m4S(s, s, s))), EYE_MAT.glint);
      drawGeom(EYE_G.glintSm, m4Mul(base, m4Mul(m4T(sd * 0.012, -0.014, 0.040), m4S(s, s, s))), EYE_MAT.glint);
    }
    var CHEEK_G = E(0.060, 0.046, 0.024, 10, 7);
    function drawCheek(xform, sd, x, y, z, s) {
      s = s || 1;
      drawGeom(CHEEK_G, m4Mul(xform, m4Mul(m4T(sd * x, y, z), m4S(s, s, s))), MAT.cheek);
    }

    /* ======================================================================
       DRAGÃO FANATIC
       ====================================================================== */
    function dragonScene() {
      var G = {
        torso: E(0.68, 0.55, 0.62, 22, 14),
        belly: E(0.43, 0.40, 0.40, 18, 12),
        chest: E(0.30, 0.28, 0.28, 16, 10),
        neck: E(0.25, 0.35, 0.25, 16, 10),
        skull: E(0.39, 0.33, 0.37, 20, 12),
        snout: E(0.26, 0.20, 0.29, 18, 12),
        jaw: E(0.23, 0.12, 0.25, 16, 10),
        brow: E(0.14, 0.048, 0.09, 10, 7),
        eye: E(0.075, 0.085, 0.055, 14, 10),
        pupil: E(0.028, 0.056, 0.020, 10, 8),
        nostril: E(0.026, 0.022, 0.018, 8, 6),
        horn: C(0.10, 0.36, 10),
        ear: C(0.07, 0.22, 9),
        spike: C(0.085, 0.26, 9),
        tooth: C(0.032, 0.13, 7),
        arm: E(0.13, 0.22, 0.14, 14, 9),
        hand: E(0.11, 0.10, 0.16, 12, 8),
        thigh: E(0.17, 0.27, 0.20, 16, 10),
        shin: E(0.12, 0.23, 0.13, 12, 8),
        foot: E(0.11, 0.08, 0.18, 12, 8),
        claw: C(0.042, 0.15, 8),
        tail: [
          E(0.21, 0.19, 0.27, 16, 10),
          E(0.18, 0.17, 0.25, 16, 10),
          E(0.15, 0.14, 0.23, 14, 9),
          E(0.12, 0.11, 0.21, 14, 9),
          E(0.09, 0.085, 0.19, 12, 8)
        ],
        tailTip: geom(rawTransform(rawCone(0.15, 0.38, 8), m4Rx(-Math.PI / 2)))
      };

      function buildWing() {
        var membrane = rawWingMembrane();
        var bones = rawMerge([
          rawBone(0.00, 0.02, 0.50, 0.56, 0.062),
          rawBone(0.50, 0.56, 0.96, 0.68, 0.052),
          rawBone(0.96, 0.68, 1.30, 0.30, 0.038),
          rawBone(0.94, 0.64, 1.06, -0.16, 0.030),
          rawBone(0.88, 0.58, 0.68, -0.34, 0.028),
          rawBone(0.40, 0.42, 0.04, -0.14, 0.026)
        ]);
        return { membrane: geom(membrane), bones: geom(bones) };
      }
      var wingR = buildWing();
      function mirrorWing(w) {
        var mem = rawMirrorX(rawWingMembrane());
        var bones = rawMerge([
          rawMirrorX(rawBone(0.00, 0.02, 0.50, 0.56, 0.062)),
          rawMirrorX(rawBone(0.50, 0.56, 0.96, 0.68, 0.052)),
          rawMirrorX(rawBone(0.96, 0.68, 1.30, 0.30, 0.038)),
          rawMirrorX(rawBone(0.94, 0.64, 1.06, -0.16, 0.030)),
          rawMirrorX(rawBone(0.88, 0.58, 0.68, -0.34, 0.028)),
          rawMirrorX(rawBone(0.40, 0.42, 0.04, -0.14, 0.026))
        ]);
        return { membrane: geom(mem), bones: geom(bones) };
      }
      var wingL = mirrorWing(wingR);

      return function (phase) {
        var s1 = Math.sin(phase), s2 = Math.sin(phase - 0.9), s3 = Math.sin(phase + 0.5);
        var bob = 0.055 * s2;
        var root = m4Mul(m4T(0, 0.03 + bob, 0), m4Mul(
          m4Ry(-0.30 + 0.06 * s1),
          m4Mul(m4Rx(-0.05 + 0.035 * s3), m4S(0.92, 0.92, 0.92))
        ));
        var body = m4Mul(root, m4Mul(m4Rz(0.032 * s3), m4Ry(0.025 * s1)));

        function part(g, local, mat) { drawGeom(g, m4Mul(body, local), mat); }

        part(G.torso, m4Rx(0.05), MAT.green);
        part(G.belly, m4Mul(m4T(0, -0.15, 0.25), m4Rx(-0.05)), MAT.belly);
        part(G.chest, m4Mul(m4T(0, 0.10, 0.42), m4S(1, 1, 0.8)), MAT.greenLight);
        part(G.neck, m4Mul(m4T(0, 0.40, 0.11), m4Rx(0.34)), MAT.green);
        part(G.belly, m4Mul(m4T(0, 0.32, 0.26), m4Mul(m4Rx(0.34), m4S(0.62, 0.72, 0.55))), MAT.belly);

        [[0, 0.50, -0.05, 0.9], [0, 0.43, -0.28, 0.82], [0, 0.28, -0.47, 0.72], [0, 0.09, -0.58, 0.6]].forEach(function (sp) {
          part(G.spike, m4Mul(m4T(sp[0], sp[1], sp[2]), m4Mul(m4Rx(-0.62), m4S(sp[3], sp[3], sp[3]))), MAT.gold);
        });

        var head = m4Mul(body, m4Mul(
          m4T(0, 0.62, 0.17),
          m4Mul(m4Ry(0.10 * s3), m4Mul(m4Rx(-0.04 + 0.06 * s2), m4Rz(0.03 * s1)))
        ));
        function hp(g, local, mat) { drawGeom(g, m4Mul(head, local), mat); }
        hp(G.skull, m4T(0, 0.14, 0.05), MAT.green);
        hp(G.snout, m4T(0, 0.055, 0.33), MAT.green);
        hp(G.snout, m4Mul(m4T(0, 0.15, 0.27), m4S(0.72, 0.62, 0.85)), MAT.greenLight);
        hp(G.jaw, m4T(0, -0.09, 0.30), MAT.belly);
        hp(G.brow, m4Mul(m4T(0.20, 0.285, 0.29), m4Rz(-0.26)), MAT.greenDark);
        hp(G.brow, m4Mul(m4T(-0.20, 0.285, 0.29), m4Rz(0.26)), MAT.greenDark);
        [1, -1].forEach(function (sd) {
          drawEye(head, sd, 0.215, 0.20, 0.315, 1.0, true);
          hp(G.nostril, m4T(sd * 0.085, 0.115, 0.585), MAT.dark);
          hp(G.horn, m4Mul(m4T(sd * 0.20, 0.35, 0.04), m4Mul(m4Rz(-sd * 0.30), m4Rx(-0.55))), MAT.gold);
          hp(G.ear, m4Mul(m4T(sd * 0.31, 0.24, 0.06), m4Mul(m4Rz(-sd * 0.95), m4Rx(-0.25))), MAT.gold);
          hp(G.tooth, m4Mul(m4T(sd * 0.115, -0.045, 0.50), m4Rx(Math.PI - 0.12)), MAT.tooth);
        });

        var flap = 0.06 + 0.34 * s1;
        var sweep = 0.17 + 0.06 * Math.cos(phase);
        [1, -1].forEach(function (sd) {
          var w = sd === 1 ? wingR : wingL;
          var wm = m4Mul(body, m4Mul(
            m4T(sd * 0.30, 0.35, -0.05),
            m4Mul(m4Ry(sd * sweep), m4Rz(sd * flap))
          ));
          drawGeom(w.membrane, wm, MAT.membrane);
          drawGeom(w.bones, wm, MAT.gold);
        });

        var legSwing = 0.10 * Math.sin(phase - 0.5);
        [1, -1].forEach(function (sd) {
          part(G.arm, m4Mul(m4T(sd * 0.34, -0.22, 0.22), m4Mul(m4Rx(-0.35 + legSwing), m4Rz(sd * 0.22))), MAT.green);
          part(G.hand, m4Mul(m4T(sd * 0.39, -0.44, 0.35), m4Mul(m4Rx(-0.5 + legSwing), m4Rz(sd * 0.18))), MAT.greenLight);
          [0.10, -0.07].forEach(function (off) {
            part(G.claw, m4Mul(m4T(sd * 0.39 + off, -0.52, 0.47), m4Mul(m4Rx(-2.25 + legSwing), m4Rz(sd * 0.1))), MAT.gold);
          });
          part(G.thigh, m4Mul(m4T(sd * 0.38, -0.14, -0.18), m4Mul(m4Rx(0.32 - legSwing * 0.5), m4Rz(sd * 0.18))), MAT.green);
          part(G.shin, m4Mul(m4T(sd * 0.43, -0.39, -0.10), m4Mul(m4Rx(0.50 - legSwing * 0.7), m4Rz(sd * 0.10))), MAT.green);
          part(G.foot, m4Mul(m4T(sd * 0.45, -0.60, 0.02), m4Mul(m4Rx(0.28), m4Rz(sd * 0.10))), MAT.greenLight);
          [0.09, -0.08].forEach(function (off) {
            part(G.claw, m4Mul(m4T(sd * 0.45 + off, -0.66, 0.15), m4Mul(m4Rx(-2.05), m4Rz(sd * 0.1))), MAT.gold);
          });
        });

        var chain = m4Mul(body, m4Mul(
          m4T(0, -0.01, -0.50),
          m4Mul(m4Ry(-0.38 + 0.10 * Math.sin(phase + 0.3)), m4Rx(-0.12))
        ));
        for (var t = 0; t < G.tail.length; t++) {
          var segM = m4Mul(chain, m4T(0, 0, -0.16));
          drawGeom(G.tail[t], segM, t < 2 ? MAT.green : MAT.greenDark);
          chain = m4Mul(chain, m4Mul(
            m4T(0, 0, -0.30),
            m4Mul(m4Ry(-0.10 + 0.11 * Math.sin(phase - t * 0.55)), m4Rx(0.10))
          ));
        }
        drawGeom(G.tailTip, m4Mul(chain, m4Mul(m4T(0, 0, -0.05), m4S(1, 1, 1.1))), MAT.gold);
      };
    }

    /* ======================================================================
       FÊNIX — pássaro de fogo que voa (asas batendo + cauda flamejante)
       ====================================================================== */
    function fenixScene() {
      var G = {
        torso: E(0.30, 0.30, 0.42, 18, 12),
        chest: E(0.21, 0.22, 0.20, 14, 10),
        neck: E(0.14, 0.20, 0.15, 14, 9),
        head: E(0.23, 0.21, 0.22, 18, 11),
        beakU: C(0.078, 0.24, 10),
        beakL: C(0.055, 0.16, 8),
        crest: C(0.060, 0.34, 8),
        leg: E(0.042, 0.13, 0.042, 8, 6),
        claw: C(0.026, 0.10, 6),
        feather: E(0.42, 0.095, 0.045, 12, 7),
        feather2: E(0.30, 0.080, 0.040, 10, 7),
        plume: C(0.095, 0.52, 9),
        plumeBase: E(0.10, 0.11, 0.10, 10, 7),
        spark: E(0.030, 0.030, 0.030, 8, 6)
      };
      return function (phase) {
        var s1 = Math.sin(phase), s2 = Math.sin(phase - 0.8), s3 = Math.cos(phase * 2);
        var bob = 0.075 * s2;
        var root = m4Mul(m4T(0, 0.10 + bob, 0), m4Mul(
          m4Ry(-0.22 + 0.05 * s1),
          m4Mul(m4Rx(-0.05 + 0.04 * s2), m4S(1.0, 1.0, 1.0))
        ));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }

        part(G.torso, m4Mul(m4T(0, 0.32, 0), m4Rx(0.18)), MAT.orange);
        part(G.chest, m4Mul(m4T(0, 0.34, 0.27), m4S(1, 1, 0.85)), MAT.flame);
        part(G.chest, m4Mul(m4T(0, 0.24, 0.30), m4S(0.82, 0.72, 0.70)), MAT.gold);
        part(G.neck, m4Mul(m4T(0, 0.56, 0.13), m4Rx(0.25)), MAT.orange);

        var head = m4Mul(root, m4Mul(m4T(0, 0.78, 0.20), m4Mul(m4Rx(-0.06 + 0.05 * s2), m4Mul(m4Ry(0.10 * s3), m4Rz(0.04 * s1)))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.orange);
        hp(G.beakU, m4Mul(m4T(0, -0.02, 0.19), m4Mul(m4Rx(Math.PI / 2 + 0.06), m4S(1, 1, 0.78))), MAT.gold);
        hp(G.beakL, m4Mul(m4T(0, -0.075, 0.17), m4Mul(m4Rx(Math.PI / 2 - 0.35), m4S(0.9, 0.85, 0.7))), MAT.orangeDark);
        [1, -1].forEach(function (sd) {
          drawEye(head, sd, 0.105, 0.045, 0.165, 0.90, 'amber');
          drawCheek(head, sd, 0.155, -0.045, 0.115, 0.80);
        });
        // Crista de fogo
        [-1, 0, 1].forEach(function (i) {
          var fl = 1 + 0.20 * Math.sin(phase * 2 + i * 1.3);
          hp(G.crest, m4Mul(m4T(i * 0.065, 0.17, -0.02), m4Mul(m4Rz(-i * 0.22), m4Mul(m4Rx(-0.50 - Math.abs(i) * 0.14), m4S(fl, fl * (1 - Math.abs(i) * 0.12), fl)))), i === 0 ? MAT.flame : (i < 0 ? MAT.gold : MAT.ember));
        });

        // Asas de penas flamejantes em duas camadas
        var flap = 0.14 + 0.46 * s1;
        [1, -1].forEach(function (sd) {
          var base = m4Mul(root, m4Mul(m4T(sd * 0.16, 0.48, -0.04), m4Mul(m4Ry(sd * 0.22), m4Rz(sd * flap))));
          for (var fi = 0; fi < 3; fi++) {
            var m2 = m4Mul(base, m4Mul(m4Rz(sd * (-0.34 - fi * 0.24)), m4Mul(m4T(sd * 0.30, 0, -0.035 + fi * 0.012), m4S(sd * (1.0 - fi * 0.07), 1.0 - fi * 0.09, 1))));
            drawGeom(G.feather2, m2, fi === 0 ? MAT.orange : (fi === 1 ? MAT.ember : MAT.flame));
          }
          for (var fj = 0; fj < 4; fj++) {
            var ang = sd * ((fj - 1.5) * 0.34);
            var len = 1.0 - Math.abs(fj - 1.5) * 0.09;
            var m1 = m4Mul(base, m4Mul(m4Rz(ang), m4Mul(m4T(sd * (0.34 + fj * 0.016), 0.012 * fj, 0.02 + fj * 0.012), m4S(sd * len, 1.0 - fj * 0.035, 1))));
            drawGeom(G.feather, m1, fj === 3 ? MAT.gold : (fj === 2 ? MAT.flame : (fj === 1 ? MAT.orange : MAT.flame)));
          }
        });

        // Cauda de chamas (5 plumas em leque)
        [-2, -1, 0, 1, 2].forEach(function (i) {
          var fl = 1 + 0.10 * Math.sin(phase * 2 + i * 0.9);
          var tb = m4Mul(root, m4Mul(
            m4T(i * 0.045, 0.27, -0.33),
            m4Mul(m4Ry(i * 0.10 + 0.14 * Math.sin(phase - i * 0.5)), m4Mul(m4Rz(-i * 0.20), m4Mul(m4Rx(-2.02 - Math.abs(i) * 0.05), m4S(1 - Math.abs(i) * 0.09, fl * (1 - Math.abs(i) * 0.10), 1 - Math.abs(i) * 0.09))))
          ));
          drawGeom(G.plumeBase, tb, Math.abs(i) < 2 ? MAT.flame : MAT.ember);
          drawGeom(G.plume, m4Mul(tb, m4T(0, 0.05, 0)), i === 0 ? MAT.flame : (Math.abs(i) === 1 ? MAT.gold : MAT.ember));
        });

        // Pernas recolhidas
        [1, -1].forEach(function (sd) {
          part(G.leg, m4Mul(m4T(sd * 0.11, 0.10, 0.16), m4Rx(0.9 + 0.12 * s2)), MAT.orangeDark);
          part(G.claw, m4Mul(m4T(sd * 0.11, 0.03, 0.20), m4Rx(-1.6)), MAT.gold);
        });

        // Fagulhas ao redor
        for (var sp = 0; sp < 4; sp++) {
          var a = phase * 0.95 + sp * 1.8;
          var sx = Math.cos(a) * (0.80 + sp * 0.05);
          var sy = 0.46 + Math.sin(a * 1.25 + sp) * 0.42;
          var sz = -0.15 + Math.sin(a) * 0.32;
          drawGeom(G.spark, m4Mul(m4T(sx, sy, sz), m4S(1 + 0.35 * Math.sin(phase * 2 + sp), 1, 1)), MAT.gold);
        }
      };
    }

    /* ======================================================================
       LOBO — quadrúpede andando (patas alternadas, cauda abanando)
       ====================================================================== */
    function loboScene() {
      var G = {
        body: E(0.34, 0.33, 0.54, 18, 12),
        chest: E(0.27, 0.27, 0.24, 16, 10),
        head: E(0.28, 0.25, 0.26, 18, 11),
        muzzle: E(0.145, 0.11, 0.19, 14, 9),
        nose: E(0.055, 0.042, 0.036, 10, 7),
        ear: C(0.085, 0.24, 9),
        earIn: C(0.050, 0.16, 8),
        cheek: C(0.075, 0.20, 8),
        legU: E(0.085, 0.18, 0.09, 12, 9),
        legL: E(0.068, 0.17, 0.07, 12, 9),
        paw: E(0.088, 0.055, 0.115, 12, 8),
        tail: [E(0.11, 0.11, 0.20, 12, 9), E(0.13, 0.13, 0.22, 12, 9), E(0.10, 0.10, 0.18, 12, 9)],
        collar: E(0.25, 0.06, 0.22, 18, 8),
        tag: E(0.060, 0.070, 0.030, 12, 8)
      };
      return function (phase) {
        var gait = Math.sin(phase), gaitB = Math.sin(phase + Math.PI);
        var bob = 0.030 * Math.abs(Math.cos(phase));
        var root = m4Mul(m4T(0, 0.02 + bob, 0), m4Mul(m4Ry(0.42 + 0.04 * gait), m4S(1.06, 1.06, 1.06)));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }

        part(G.body, m4Mul(m4T(0, 0.44, -0.04), m4Rx(0.03)), MAT.gray);
        part(G.chest, m4Mul(m4T(0, 0.46, 0.36), m4S(1, 0.98, 0.86)), MAT.white);
        [[-0.17, 0.31, 0.30, 1], [0.17, 0.31, 0.30, -1], [-0.17, 0.31, -0.32, -1], [0.17, 0.31, -0.32, 1]].forEach(function (L, i) {
          var sw = (i < 2 ? gait : gaitB) * 0.42 * L[3];
          var hip = m4Mul(root, m4Mul(m4T(L[0], L[1], L[2]), m4Rx(sw)));
          drawGeom(G.legU, m4Mul(hip, m4T(0, -0.12, 0)), MAT.gray);
          var knee = m4Mul(hip, m4Mul(m4T(0, -0.25, 0), m4Rx(-sw * 0.8)));
          drawGeom(G.legL, m4Mul(knee, m4T(0, -0.12, 0)), MAT.grayDark);
          var paw = m4Mul(knee, m4Mul(m4T(0, -0.25, 0.03), m4Rx(sw * 0.35)));
          drawGeom(G.paw, paw, MAT.white);
        });
        // Cauda peluda com ponta branca
        var tail = m4Mul(root, m4Mul(m4T(0, 0.52, -0.50), m4Mul(m4Rx(0.50), m4Rz(0.36 * gait))));
        for (var t = 0; t < G.tail.length; t++) {
          tail = m4Mul(tail, m4Mul(m4T(0, 0, -0.15), m4Mul(m4Rx(-0.12), m4Ry(0.16 * Math.sin(phase - t * 0.6)))));
          drawGeom(G.tail[t], tail, t === 2 ? MAT.white : (t === 0 ? MAT.grayDark : MAT.gray));
        }
        // Cabeça
        var head = m4Mul(root, m4Mul(m4T(0, 0.78, 0.38), m4Mul(m4Ry(0.06 * gait), m4Mul(m4Rx(-0.05 + 0.03 * gaitB), m4Rz(0.05 * Math.sin(phase * 0.5))))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.gray);
        hp(G.muzzle, m4Mul(m4T(0, -0.065, 0.20), m4S(1, 0.92, 1)), MAT.white);
        hp(G.nose, m4T(0, -0.030, 0.385), MAT.dark);
        [1, -1].forEach(function (sd) {
          hp(G.ear, m4Mul(m4T(sd * 0.175, 0.19, -0.03), m4Mul(m4Rz(-sd * 0.24), m4Rx(-0.12))), MAT.grayDark);
          hp(G.earIn, m4Mul(m4T(sd * 0.175, 0.195, 0.005), m4Mul(m4Rz(-sd * 0.24), m4Rx(-0.12))), MAT.pinkLight);
          hp(G.cheek, m4Mul(m4T(sd * 0.245, -0.075, 0.06), m4Mul(m4Rz(sd * 1.25), m4Rx(-0.10))), MAT.white);
          drawEye(head, sd, 0.128, 0.045, 0.205, 0.92, 'blue');
          drawCheek(head, sd, 0.185, -0.075, 0.145, 0.85);
        });
        // Coleira verde com plaquinha dourada
        part(G.collar, m4Mul(m4T(0, 0.60, 0.36), m4Rx(-0.15)), MAT.greenDark);
        part(G.tag, m4T(0, 0.545, 0.575), MAT.gold);
      };
    }

    /* ======================================================================
       URSINHO DE PELÚCIA — parado, respirando e balançando a cabeça
       ====================================================================== */
    function ursinhoScene() {
      var G = {
        body: E(0.35, 0.39, 0.31, 20, 13),
        belly: E(0.235, 0.265, 0.16, 16, 11),
        head: E(0.315, 0.285, 0.29, 20, 13),
        ear: E(0.105, 0.105, 0.070, 14, 9),
        earIn: E(0.062, 0.062, 0.040, 12, 8),
        muzzle: E(0.135, 0.100, 0.095, 16, 10),
        nose: E(0.055, 0.043, 0.038, 12, 8),
        arm: E(0.105, 0.19, 0.105, 14, 9),
        paw: E(0.080, 0.062, 0.085, 12, 8),
        leg: E(0.12, 0.15, 0.13, 14, 9),
        footPad: E(0.075, 0.095, 0.032, 12, 8),
        bow: E(0.090, 0.072, 0.050, 12, 8),
        knot: E(0.043, 0.050, 0.050, 10, 8)
      };
      return function (phase) {
        var br = 1 + 0.026 * Math.sin(phase);
        var tilt = 0.09 * Math.sin(phase * 0.5 + 0.6);
        var wave = Math.sin(phase * 2) * 0.14;
        var root = m4Mul(m4T(0, 0.06, 0), m4Mul(m4Ry(0.22), m4S(1.15 * br, 1.15 * (2 - br), 1.15)));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }

        part(G.body, m4T(0, 0.43, 0), MAT.brown);
        part(G.belly, m4T(0, 0.38, 0.165), MAT.cream);
        [1, -1].forEach(function (sd) {
          var armM = m4Mul(root, m4Mul(m4T(sd * 0.335, 0.46, 0.055), m4Mul(m4Rz(-sd * (0.58 + (sd > 0 ? wave : -wave * 0.4))), m4Rx(0.15))));
          drawGeom(G.arm, m4Mul(armM, m4T(0, -0.055, 0)), MAT.brownDark);
          drawGeom(G.paw, m4Mul(armM, m4T(0, -0.245, 0.022)), MAT.cream);
          part(G.leg, m4T(sd * 0.175, 0.105, 0.095), MAT.brownDark);
          part(G.footPad, m4Mul(m4T(sd * 0.175, 0.110, 0.205), m4Rx(-0.08)), MAT.cream);
        });
        // Gravatinha verde e dourada da FANATIC
        part(G.bow, m4Mul(m4T(0.088, 0.675, 0.287), m4Mul(m4Rz(0.24), m4S(1.05, 0.80, 0.45))), MAT.green);
        part(G.bow, m4Mul(m4T(-0.088, 0.675, 0.287), m4Mul(m4Rz(-0.24), m4S(1.05, 0.80, 0.45))), MAT.green);
        part(G.knot, m4T(0, 0.675, 0.310), MAT.gold);

        var head = m4Mul(root, m4Mul(m4T(0, 0.895, 0.025), m4Mul(m4Rz(tilt), m4Mul(m4Rx(0.03 * Math.sin(phase)), m4Ry(0.08 * Math.sin(phase * 0.5))))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.brown);
        hp(G.muzzle, m4T(0, -0.075, 0.235), MAT.cream);
        hp(G.nose, m4T(0, -0.045, 0.320), MAT.brownDark);
        [1, -1].forEach(function (sd) {
          hp(G.ear, m4T(sd * 0.225, 0.215, -0.02), MAT.brown);
          hp(G.earIn, m4T(sd * 0.228, 0.212, 0.020), MAT.cream);
          drawEye(head, sd, 0.118, 0.060, 0.225, 0.90, false);
          drawCheek(head, sd, 0.192, -0.045, 0.170, 0.85);
        });
      };
    }

    /* ======================================================================
       ELEFANTE — anda balançando a tromba e as orelhas
       ====================================================================== */
    function elefanteScene() {
      var G = {
        body: E(0.44, 0.40, 0.54, 20, 14),
        chest: E(0.30, 0.28, 0.28, 16, 11),
        head: E(0.34, 0.32, 0.32, 20, 13),
        forehead: E(0.20, 0.16, 0.16, 14, 9),
        ear: E(0.26, 0.30, 0.075, 16, 11),
        earIn: E(0.19, 0.23, 0.05, 14, 9),
        trunk: [E(0.10, 0.12, 0.10, 12, 9), E(0.09, 0.12, 0.09, 12, 9), E(0.08, 0.115, 0.08, 12, 9), E(0.07, 0.11, 0.07, 10, 8), E(0.058, 0.095, 0.058, 10, 8)],
        tusk: C(0.030, 0.17, 7),
        tail: E(0.030, 0.15, 0.030, 8, 6),
        tuft: E(0.05, 0.06, 0.05, 8, 6),
        legU: E(0.13, 0.19, 0.14, 14, 10),
        foot: E(0.145, 0.065, 0.165, 14, 9),
        toe: E(0.030, 0.030, 0.022, 8, 6)
      };
      return function (phase) {
        var gait = Math.sin(phase), gaitB = Math.sin(phase + Math.PI);
        var bob = 0.022 * Math.abs(Math.cos(phase));
        var root = m4Mul(m4T(0, 0.02 + bob, 0), m4Mul(m4Ry(0.24 + 0.03 * gait), m4S(1.08, 1.08, 1.08)));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }

        part(G.body, m4T(0, 0.48, -0.08), MAT.elephant);
        part(G.chest, m4Mul(m4T(0, 0.44, 0.28), m4S(1, 0.96, 0.75)), MAT.elephantLight);

        var head = m4Mul(root, m4Mul(m4T(0, 0.78, 0.30), m4Mul(m4Rx(-0.03 + 0.025 * gaitB), m4Ry(0.04 * gait))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.elephant);
        hp(G.forehead, m4T(0, 0.12, 0.12), MAT.elephantLight);
        [1, -1].forEach(function (sd) {
          var earM = m4Mul(head, m4Mul(
            m4T(sd * 0.34, 0.04, -0.02),
            m4Mul(m4Ry(sd * -0.62), m4Mul(m4Rz(sd * (0.10 + 0.10 * Math.sin(phase + sd))), m4Mul(m4Rx(-0.12), m4S(sd, 1, 1))))
          ));
          drawGeom(G.ear, earM, MAT.elephant);
          var earInM = m4Mul(head, m4Mul(
            m4T(sd * 0.34, 0.04, 0.032),
            m4Mul(m4Ry(sd * -0.62), m4Mul(m4Rz(sd * (0.10 + 0.10 * Math.sin(phase + sd))), m4Mul(m4Rx(-0.12), m4S(sd, 1, 1))))
          ));
          drawGeom(G.earIn, earInM, MAT.pinkLight);
          drawEye(head, sd, 0.165, 0.075, 0.285, 0.85, 'brown');
          drawCheek(head, sd, 0.235, -0.035, 0.235, 0.85);
          hp(G.tusk, m4Mul(m4T(sd * 0.125, -0.20, 0.20), m4Mul(m4Rx(Math.PI / 2 - 0.45), m4Rz(-sd * 0.18), m4S(1, 0.85, 1))), MAT.tooth);
        });
        // Tromba em cadeia, balançando e enrolando na ponta
        var trunk = m4Mul(head, m4Mul(m4T(0, -0.10, 0.30), m4Rx(-0.20)));
        for (var t = 0; t < G.trunk.length; t++) {
          trunk = m4Mul(trunk, m4T(0, -0.105, 0));
          drawGeom(G.trunk[t], trunk, t < 3 ? MAT.elephant : MAT.elephantDark);
          trunk = m4Mul(trunk, m4Mul(m4Ry(0.10 * Math.sin(phase - t * 0.7)), m4Rx(-0.27)));
        }
        // Patas
        [[-0.21, 0.34, 0.26, 1], [0.21, 0.34, 0.26, -1], [-0.23, 0.34, -0.36, -1], [0.23, 0.34, -0.36, 1]].forEach(function (L, i) {
          var sw = (i < 2 ? gait : gaitB) * 0.28 * L[3];
          part(G.legU, m4Mul(m4T(L[0], L[1] - 0.16, L[2] + Math.sin(sw) * 0.05), m4Rx(sw)), MAT.elephant);
          part(G.foot, m4Mul(m4T(L[0], 0.075 + Math.max(0, Math.sin(sw)) * 0.04, L[2] + 0.04 + Math.sin(sw) * 0.14), m4Rx(sw * 0.5)), MAT.elephantDark);
          [0.06, -0.06].forEach(function (ox) {
            part(G.toe, m4T(L[0] + ox, 0.055, L[2] + 0.17 + Math.sin(sw) * 0.14), MAT.cream);
          });
        });
        // Rabinho
        var tailM = m4Mul(root, m4Mul(m4T(0, 0.52, -0.56), m4Rz(0.22 * gait)));
        drawGeom(G.tail, m4Mul(tailM, m4T(0, -0.10, 0)), MAT.elephantDark);
        drawGeom(G.tuft, m4Mul(tailM, m4T(0, -0.25, 0)), MAT.grayDark);
      };
    }

    /* ======================================================================
       PINGUIM — anda gingando (waddle) com as nadadeiras
       ====================================================================== */
    function pinguimScene() {
      var G = {
        body: E(0.27, 0.43, 0.25, 20, 13),
        belly: E(0.205, 0.33, 0.17, 16, 11),
        chest: E(0.125, 0.105, 0.075, 14, 9),
        head: E(0.215, 0.195, 0.215, 18, 12),
        face: E(0.15, 0.135, 0.105, 14, 9),
        cheekMark: E(0.065, 0.055, 0.035, 12, 8),
        beak: C(0.058, 0.20, 10),
        beakL: C(0.042, 0.12, 8),
        flipper: E(0.070, 0.235, 0.115, 14, 9),
        foot: E(0.105, 0.045, 0.155, 12, 8)
      };
      return function (phase) {
        var gait = Math.sin(phase);
        var waddle = 0.11 * gait;
        var root = m4Mul(m4T(0, 0.05 + 0.022 * Math.abs(gait), 0), m4Mul(m4Rz(waddle), m4Mul(m4Ry(0.22), m4S(1.34, 1.34, 1.34))));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }

        part(G.body, m4T(0, 0.44, 0), MAT.black);
        part(G.belly, m4Mul(m4T(0, 0.39, 0.135), m4S(1, 1, 0.62)), MAT.white);
        part(G.chest, m4T(0, 0.665, 0.195), MAT.white);

        var head = m4Mul(root, m4Mul(m4T(0, 0.83, 0.015), m4Mul(m4Rz(0.05 * gait), m4Mul(m4Rx(0.03 * Math.cos(phase)), m4Ry(0.05 * gait)))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.black);
        hp(G.face, m4T(0, -0.020, 0.135), MAT.white);
        hp(G.beak, m4Mul(m4T(0, -0.015, 0.215), m4Mul(m4Rx(Math.PI / 2 + 0.06), m4S(1, 1, 0.78))), MAT.orange);
        hp(G.beakL, m4Mul(m4T(0, -0.065, 0.190), m4Mul(m4Rx(Math.PI / 2 - 0.30), m4S(0.95, 0.85, 0.72))), MAT.orangeDark);
        [1, -1].forEach(function (sd) {
          hp(G.cheekMark, m4T(sd * 0.108, -0.052, 0.158), MAT.cheek);
          drawEye(head, sd, 0.082, 0.038, 0.172, 0.82, 'dark');
          part(G.flipper, m4Mul(m4T(sd * 0.265, 0.47, 0.0), m4Mul(m4Rz(-sd * (0.36 + 0.26 * gait * sd)), m4Ry(sd * 0.24))), MAT.black);
          part(G.foot, m4T(sd * 0.125, 0.032 + Math.max(0, gait * sd) * 0.055, 0.115), MAT.orange);
        });
      };
    }

    /* ======================================================================
       GATO — sentado, miando (cauda e orelhas se mexendo)
       ====================================================================== */
    function gatoScene() {
      var G = {
        body: E(0.30, 0.36, 0.27, 18, 12),
        belly: E(0.19, 0.26, 0.14, 14, 10),
        head: E(0.27, 0.235, 0.24, 18, 12),
        muzzle: E(0.11, 0.075, 0.08, 12, 8),
        nose: E(0.030, 0.024, 0.020, 8, 6),
        ear: C(0.090, 0.22, 9),
        earIn: C(0.055, 0.15, 8),
        haunch: E(0.16, 0.20, 0.20, 14, 10),
        legF: E(0.065, 0.17, 0.07, 10, 8),
        paw: E(0.072, 0.052, 0.095, 10, 8),
        tail: [E(0.060, 0.060, 0.16, 10, 8), E(0.055, 0.055, 0.15, 10, 8), E(0.050, 0.050, 0.14, 10, 8), E(0.042, 0.042, 0.12, 8, 7)],
        stripe: E(0.055, 0.022, 0.022, 8, 6),
        whisker: C(0.010, 0.24, 5),
        collar: E(0.195, 0.045, 0.175, 16, 8),
        bell: E(0.055, 0.060, 0.050, 12, 8)
      };
      return function (phase) {
        var br = 1 + 0.020 * Math.sin(phase);
        var twitch = Math.sin(phase * 2 + 1) > 0.86 ? 0.16 : 0;
        var root = m4Mul(m4T(0, 0.02, 0), m4Mul(m4Ry(0.26), m4S(1.30 * br, 1.30 * (2 - br), 1.30)));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }

        part(G.body, m4T(0, 0.36, 0), MAT.orange);
        part(G.belly, m4Mul(m4T(0, 0.34, 0.16), m4S(1, 1, 0.55)), MAT.cream);
        [1, -1].forEach(function (sd) {
          part(G.haunch, m4T(sd * 0.18, 0.15, 0.00), MAT.orange);
          part(G.legF, m4T(sd * 0.105, 0.16, 0.20), MAT.orange);
          part(G.paw, m4T(sd * 0.105, 0.055, 0.235), MAT.white);
        });
        part(G.stripe, m4T(0.24, 0.52, 0.02), MAT.orangeDark);
        part(G.stripe, m4T(0.20, 0.60, 0.02), MAT.orangeDark);
        // Cauda felina enrolada
        var tail = m4Mul(root, m4Mul(m4T(0.24, 0.24, -0.16), m4Rz(-0.55)));
        for (var t = 0; t < G.tail.length; t++) {
          tail = m4Mul(tail, m4T(0, 0.13, 0));
          drawGeom(G.tail[t], tail, t === 3 ? MAT.cream : (t === 1 ? MAT.orangeDark : MAT.orange));
          tail = m4Mul(tail, m4Rz(0.26 + 0.10 * Math.sin(phase - t * 0.8)));
        }
        // Cabeça
        var head = m4Mul(root, m4Mul(m4T(0, 0.82, 0.04), m4Mul(m4Rx(0.03 * Math.sin(phase)), m4Rz(0.06 * Math.sin(phase * 0.5)))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.orange);
        hp(G.muzzle, m4T(0, -0.065, 0.205), MAT.cream);
        hp(G.nose, m4T(0, -0.030, 0.275), MAT.pink);
        [0, 0.07, -0.07].forEach(function (ox) {
          hp(G.stripe, m4Mul(m4T(ox, 0.205 - Math.abs(ox) * 0.5, 0.06), m4Rx(0.5)), MAT.orangeDark);
        });
        [1, -1].forEach(function (sd) {
          hp(G.ear, m4Mul(m4T(sd * 0.165, 0.215, -0.02), m4Mul(m4Rz(-sd * (0.24 + twitch)), m4Rx(-0.10))), MAT.orange);
          hp(G.earIn, m4Mul(m4T(sd * 0.160, 0.205, 0.020), m4Mul(m4Rz(-sd * (0.24 + twitch)), m4Rx(-0.10))), MAT.pinkLight);
          drawEye(head, sd, 0.116, 0.045, 0.205, 0.88, 'green');
          drawCheek(head, sd, 0.175, -0.075, 0.155, 0.85);
          [0.06, -0.02].forEach(function (wy, wi) {
            hp(G.whisker, m4Mul(m4T(sd * 0.13, wy - 0.04, 0.255), m4Rz(-sd * (1.35 - wi * 0.15))), MAT.white);
          });
        });
        // Coleira verde e sino dourado
        part(G.collar, m4Mul(m4T(0, 0.625, 0.08), m4Rx(0.10)), MAT.greenDark);
        part(G.bell, m4T(0, 0.565, 0.265), MAT.gold);
      };
    }

    /* ======================================================================
       OURINHO — corre com os espinhos vibrando
       ====================================================================== */
    function ouricoScene() {
      var spikesDark = [], spikesLight = [];
      function spikeRing(lst, n, rx, rz, y, tilt, len, offset) {
        for (var i = 0; i < n; i++) {
          var a = (i / n) * Math.PI * 2 + (offset || 0);
          if (Math.sin(a) > 0.58) continue;
          var x = Math.cos(a) * rx, z = Math.sin(a) * rz - 0.09;
          var dirx = Math.cos(a), dirz = Math.sin(a), diry = tilt;
          var yaw = Math.atan2(dirx, dirz);
          var pitch = Math.atan2(Math.hypot(dirx, dirz), diry);
          lst.push(rawTransform(rawCone(0.048, len, 7), m4Mul(m4T(x, y, z), m4Mul(m4Ry(yaw), m4Rx(pitch)))));
        }
      }
      spikeRing(spikesDark, 11, 0.31, 0.37, 0.24, 0.62, 0.27, 0);
      spikeRing(spikesLight, 9, 0.25, 0.31, 0.37, 1.10, 0.29, 0.35);
      spikeRing(spikesDark, 8, 0.17, 0.23, 0.48, 1.55, 0.29, 0);
      spikeRing(spikesLight, 5, 0.08, 0.13, 0.56, 2.10, 0.27, 0.4);
      var G = {
        base: E(0.34, 0.31, 0.42, 18, 12),
        faceMask: E(0.245, 0.22, 0.17, 16, 11),
        snout: E(0.125, 0.105, 0.14, 12, 9),
        nose: E(0.052, 0.042, 0.038, 10, 7),
        ear: E(0.080, 0.085, 0.055, 12, 8),
        earIn: E(0.050, 0.050, 0.032, 10, 7),
        leg: E(0.062, 0.085, 0.075, 10, 7),
        spikesA: geom(rawMerge(spikesDark)),
        spikesB: geom(rawMerge(spikesLight))
      };
      return function (phase) {
        var gait = Math.sin(phase * 2);
        var root = m4Mul(m4T(0, 0.02 + 0.035 * Math.abs(gait), 0), m4Mul(m4Ry(0.34 + 0.04 * gait), m4Mul(m4Rz(0.035 * gait), m4S(1.12, 1.12, 1.12))));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }
        part(G.base, m4T(0, 0.32, -0.02), MAT.brown);
        var spM = m4Mul(m4T(0, 0.34, -0.06), m4Mul(m4S(1 + 0.045 * gait, 1, 1 - 0.045 * gait), m4T(0, -0.34, 0.06)));
        part(G.spikesA, spM, MAT.brownDark);
        part(G.spikesB, spM, MAT.chestnut);
        part(G.faceMask, m4T(0, 0.30, 0.27), MAT.cream);
        part(G.snout, m4T(0, 0.255, 0.42), MAT.cream);
        part(G.nose, m4T(0, 0.265, 0.555), MAT.dark);
        [1, -1].forEach(function (sd) {
          part(G.ear, m4T(sd * 0.215, 0.50, 0.16), MAT.brown);
          part(G.earIn, m4T(sd * 0.215, 0.505, 0.20), MAT.pinkLight);
          drawEye(root, sd, 0.118, 0.385, 0.355, 0.95, 'dark');
          drawCheek(root, sd, 0.175, 0.245, 0.355, 0.85);
          part(G.leg, m4Mul(m4T(sd * 0.15, 0.075, 0.18), m4Rx(gait * sd * 0.6)), MAT.brownDark);
          part(G.leg, m4Mul(m4T(sd * 0.17, 0.075, -0.15), m4Rx(-gait * sd * 0.6)), MAT.brownDark);
        });
      };
    }

    /* ======================================================================
       COELHO — pula a cada passo (squash & stretch)
       ====================================================================== */
    function coelhoScene() {
      var G = {
        body: E(0.27, 0.29, 0.31, 20, 13),
        belly: E(0.175, 0.22, 0.13, 14, 10),
        chest: E(0.145, 0.15, 0.10, 14, 9),
        head: E(0.235, 0.21, 0.22, 18, 12),
        cheek: E(0.105, 0.088, 0.085, 14, 9),
        muzzle: E(0.105, 0.076, 0.078, 14, 9),
        nose: E(0.032, 0.026, 0.022, 10, 7),
        tooth: E(0.019, 0.028, 0.012, 10, 7),
        ear: E(0.078, 0.235, 0.060, 16, 11),
        earIn: E(0.045, 0.175, 0.030, 14, 9),
        haunch: E(0.155, 0.175, 0.19, 16, 10),
        footB: E(0.115, 0.072, 0.175, 14, 9),
        pawPad: E(0.058, 0.026, 0.055, 10, 7),
        arm: E(0.072, 0.13, 0.085, 12, 8),
        tuft: E(0.060, 0.048, 0.045, 10, 7),
        tail: E(0.105, 0.105, 0.105, 12, 8),
        tail2: E(0.075, 0.075, 0.075, 10, 7)
      };
      return function (phase) {
        var hop = Math.max(0, Math.sin(phase));
        var land = Math.max(0, -Math.sin(phase));
        var sy = 1 + 0.09 * hop - 0.10 * land;
        var sxz = 1 - 0.055 * hop + 0.07 * land;
        var root = m4Mul(m4T(0, 0.05 + 0.21 * hop, 0), m4Mul(m4Ry(0.24), m4S(sxz * 1.36, sy * 1.36, sxz * 1.36)));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }

        part(G.body, m4T(0, 0.39, 0), MAT.white);
        part(G.belly, m4T(0, 0.35, 0.19), MAT.cream);
        part(G.chest, m4T(0, 0.49, 0.20), MAT.cream);
        // Rabinho fofinho de algodão
        var tw = 0.10 * Math.sin(phase * 2);
        part(G.tail, m4Mul(m4T(0, 0.25, -0.31), m4Rz(tw)), MAT.white);
        part(G.tail2, m4T(0.06, 0.30, -0.35), MAT.cream);
        part(G.tail2, m4T(-0.07, 0.22, -0.34), MAT.cream);
        // Pernas, patas grandes e almofadinhas rosas
        [1, -1].forEach(function (sd) {
          part(G.haunch, m4T(sd * 0.155, 0.185, -0.01), MAT.white);
          part(G.footB, m4Mul(m4T(sd * 0.17, 0.072 + 0.035 * hop * sd * 0.5, 0.06 + 0.05 * hop), m4Rx(-0.28 * hop - 0.10)), MAT.white);
          part(G.pawPad, m4Mul(m4T(sd * 0.17, 0.098, 0.205 + 0.06 * hop), m4Rx(-0.28 * hop - 0.45)), MAT.pinkLight);
          part(G.arm, m4Mul(m4T(sd * 0.115, 0.40 + 0.02 * Math.sin(phase + sd), 0.25), m4Mul(m4Rx(-0.75 - 0.25 * hop), m4Rz(-sd * 0.42))), MAT.white);
          part(G.footB, m4Mul(m4T(sd * 0.20, 0.28 + 0.03 * hop, 0.28), m4Mul(m4Rx(-0.55 - 0.25 * hop), m4S(0.62, 0.72, 0.40))), MAT.white);
        });

        var head = m4Mul(root, m4Mul(m4T(0, 0.73, 0.04), m4Mul(m4Rx(-0.05 + 0.08 * hop), m4Mul(m4Rz(0.045 * Math.sin(phase * 2)), m4Ry(0.05 * Math.sin(phase))))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.white);
        hp(G.cheek, m4T(0.165, -0.045, 0.095), MAT.white);
        hp(G.cheek, m4T(-0.165, -0.045, 0.095), MAT.white);
        hp(G.muzzle, m4T(0, -0.058, 0.195), MAT.cream);
        hp(G.nose, m4T(0, -0.024, 0.268), MAT.pink);
        hp(G.tooth, m4T(0.020, -0.098, 0.246), MAT.tooth);
        hp(G.tooth, m4T(-0.020, -0.098, 0.246), MAT.tooth);
        hp(G.tuft, m4Mul(m4T(0.025, 0.205, 0.045), m4Rz(0.25)), MAT.white);
        hp(G.tuft, m4Mul(m4T(-0.028, 0.200, 0.050), m4Rz(-0.30)), MAT.cream);
        [1, -1].forEach(function (sd) {
          var earM = m4Mul(head, m4Mul(
            m4T(sd * 0.112, 0.345, -0.02),
            m4Mul(m4Rz(-sd * (0.12 + 0.10 * hop)), m4Mul(m4Rx(-0.10 - 0.26 * hop + 0.06 * land), m4Ry(sd * 0.10)))
          ));
          drawGeom(G.ear, earM, MAT.white);
          drawGeom(G.earIn, m4Mul(earM, m4Mul(m4T(0, -0.008, 0.046), m4S(0.58, 0.76, 0.34))), MAT.pinkLight);
          drawEye(head, sd, 0.112, 0.050, 0.168, 0.92, 'blue');
          drawCheek(head, sd, 0.172, -0.055, 0.120, 0.85);
        });
      };
    }

    /* ======================================================================
       RAPOSA (Ravena) — voa com asas pequenas e cauda peluda
       ====================================================================== */
    function raposaScene() {
      var G = {
        body: E(0.27, 0.25, 0.47, 20, 13),
        chest: E(0.20, 0.19, 0.15, 16, 11),
        ruff: E(0.15, 0.12, 0.12, 14, 9),
        head: E(0.235, 0.21, 0.215, 18, 12),
        snout: E(0.092, 0.080, 0.18, 16, 10),
        bridge: E(0.078, 0.060, 0.15, 14, 9),
        nose: E(0.047, 0.039, 0.036, 12, 8),
        cheek: E(0.095, 0.088, 0.075, 14, 9),
        tuft: C(0.070, 0.20, 9),
        ear: C(0.086, 0.27, 10),
        earIn: C(0.052, 0.19, 9),
        arm: E(0.065, 0.17, 0.075, 12, 8),
        paw: E(0.070, 0.060, 0.105, 12, 8),
        thigh: E(0.115, 0.17, 0.145, 14, 9),
        foot: E(0.072, 0.058, 0.135, 12, 8),
        tail: [
          E(0.125, 0.125, 0.21, 16, 10),
          E(0.150, 0.150, 0.22, 16, 10),
          E(0.150, 0.150, 0.21, 16, 10),
          E(0.125, 0.125, 0.20, 14, 9),
          E(0.082, 0.082, 0.17, 12, 8)
        ],
        spark: E(0.030, 0.030, 0.030, 8, 6),
        wingMem: geom(rawWingMembrane()),
        wingBones: geom(rawMerge([
          rawBone(0.00, 0.02, 0.50, 0.56, 0.042),
          rawBone(0.50, 0.56, 0.96, 0.68, 0.034),
          rawBone(0.96, 0.68, 1.30, 0.30, 0.026),
          rawBone(0.92, 0.62, 0.80, -0.20, 0.022),
          rawBone(0.40, 0.42, 0.06, -0.12, 0.022)
        ]))
      };
      return function (phase) {
        var s1 = Math.sin(phase), s2 = Math.sin(phase - 0.7);
        var bob = 0.06 * s2;
        var root = m4Mul(m4T(0, 0.06 + bob, 0), m4Mul(m4Ry(-0.34 + 0.04 * s1), m4Mul(m4Rx(-0.03 + 0.03 * s2), m4S(1.05, 1.05, 1.05))));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }

        part(G.body, m4Rx(0.05), MAT.orange);
        part(G.chest, m4T(0, -0.03, 0.38), MAT.cream);
        part(G.ruff, m4T(0, 0.05, 0.44), MAT.white);

        // Cabeça de raposa: orelhas grandes, focinho branco e bochechas fofas
        var head = m4Mul(root, m4Mul(m4T(0, 0.28, 0.47), m4Mul(m4Rx(-0.04 + 0.04 * s2), m4Mul(m4Ry(0.08 * s1), m4Rz(0.03 * s2)))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.orange);
        hp(G.snout, m4Mul(m4T(0, -0.062, 0.19), m4Rx(0.06)), MAT.cream);
        hp(G.bridge, m4Mul(m4T(0, -0.012, 0.165), m4Rx(0.10)), MAT.orange);
        hp(G.nose, m4T(0, -0.028, 0.365), MAT.dark);
        [1, -1].forEach(function (sd) {
          hp(G.cheek, m4Mul(m4T(sd * 0.185, -0.070, 0.070), m4Mul(m4Rz(sd * 0.72), m4S(1.05, 0.95, 0.9))), MAT.white);
          hp(G.tuft, m4Mul(m4T(sd * 0.185, -0.085, -0.015), m4Mul(m4Rz(-sd * 1.90), m4Rx(-0.20), m4S(1.0, 0.82, 0.8))), MAT.white);
          var earM = m4Mul(head, m4Mul(m4T(sd * 0.155, 0.205, -0.02), m4Mul(m4Rz(-sd * (0.20 + 0.04 * s1)), m4Rx(-0.08), m4Ry(sd * .20))));
          drawGeom(G.ear, earM, MAT.orangeDark);
          drawGeom(G.earIn, m4Mul(earM, m4Mul(m4T(0, 0.020, 0.030), m4S(0.60, 0.74, 0.42))), MAT.pinkLight);
          drawEye(head, sd, 0.108, 0.038, 0.168, 0.92, 'amber');
          drawCheek(head, sd, 0.176, -0.046, 0.112, 0.80);
        });

        // Patas recolhidas de raposa voadora
        [1, -1].forEach(function (sd) {
          part(G.arm, m4Mul(m4T(sd * 0.13, -0.075, 0.30), m4Mul(m4Rx(-0.95 + 0.10 * s2), m4Rz(sd * 0.12))), MAT.orangeDark);
          part(G.paw, m4Mul(m4T(sd * 0.145, -0.235, 0.37 + 0.025 * s2), m4Mul(m4Rx(-0.50), m4S(1.0, 0.82, 1.22))), MAT.cream);
          part(G.thigh, m4Mul(m4T(sd * 0.145, -0.105, -0.15), m4Rx(0.25), m4Rz(sd * 0.16)), MAT.orangeDark);
          part(G.foot, m4Mul(m4T(sd * 0.16, -0.25, -0.05 - 0.025 * s2), m4Mul(m4Rx(-0.15), m4S(1.0, 0.85, 1.2))), MAT.cream);
        });

        // Cauda enorme e volumosa com ponta branca, enrolada para cima
        var tail = m4Mul(root, m4Mul(m4T(0.07, -0.03, -0.38), m4Mul(m4Rx(0.50), m4Ry(-0.42 + 0.16 * s1))));
        for (var t = 0; t < G.tail.length; t++) {
          tail = m4Mul(tail, m4T(0, 0, -0.155));
          drawGeom(G.tail[t], tail, t >= 3 ? MAT.white : (t === 1 ? MAT.orangeDark : MAT.orange));
          tail = m4Mul(tail, m4Mul(m4Rx(0.10), m4Ry(0.22 * Math.sin(phase - t * 0.55))));
        }

        // Asinhas de morcego/fada, menores para valorizar a raposa
        var flap = 0.14 + 0.42 * s1;
        [1, -1].forEach(function (sd) {
          var wm = m4Mul(root, m4Mul(m4T(sd * 0.19, 0.14, -0.12), m4Mul(m4S(sd * 0.60, 0.60, 0.60), m4Mul(m4Ry(sd * 0.22), m4Rz(sd * flap)))));
          drawGeom(G.wingMem, wm, MAT.wingFox);
          drawGeom(G.wingBones, wm, MAT.gold);
        });

        // Fagulhas douradas flutuando
        for (var sp = 0; sp < 4; sp++) {
          var a = phase * 0.9 + sp * 1.8;
          drawGeom(G.spark, m4Mul(root, m4T(Math.cos(a) * (0.82 + sp * 0.04), 0.34 + Math.sin(a * 1.2 + sp) * 0.40, -0.28 + Math.sin(a) * 0.28)), MAT.gold);
        }
      };
    }

    /* ======================================================================
       PÉGASO — cavalo alado voando (galope no ar + asas douradas)
       ====================================================================== */
    function pegasoScene() {
      var G = {
        body: E(0.29, 0.29, 0.54, 20, 14),
        chest: E(0.26, 0.27, 0.24, 16, 11),
        rump: E(0.27, 0.27, 0.26, 16, 11),
        neck: E(0.17, 0.32, 0.18, 16, 11),
        head: E(0.165, 0.165, 0.235, 16, 11),
        muzzle: E(0.115, 0.10, 0.16, 12, 9),
        nostril: E(0.020, 0.017, 0.014, 8, 6),
        ear: C(0.042, 0.15, 7),
        mane: C(0.062, 0.30, 8),
        legU: E(0.078, 0.18, 0.085, 12, 9),
        legL: E(0.058, 0.18, 0.062, 12, 9),
        hoof: E(0.075, 0.058, 0.088, 10, 8),
        tail: C(0.088, 0.48, 8),
        feather: E(0.46, 0.105, 0.048, 14, 8),
        feather2: E(0.34, 0.085, 0.042, 12, 7),
        spark: E(0.034, 0.034, 0.034, 8, 6)
      };
      return function (phase) {
        var s1 = Math.sin(phase), s2 = Math.sin(phase - 0.7), gallop = Math.sin(phase * 2);
        var bob = 0.065 * s2;
        var root = m4Mul(m4T(0, 0.04 + bob, 0), m4Mul(m4Ry(-0.30 + 0.05 * s1), m4Mul(m4Rx(-0.04 + 0.035 * gallop), m4S(1.02, 1.02, 1.02))));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }

        part(G.body, m4T(0, 0.46, -0.02), MAT.white);
        part(G.chest, m4T(0, 0.48, 0.34), MAT.white);
        part(G.rump, m4T(0, 0.47, -0.40), MAT.white);

        // Pescoço, cabeça e focinho
        var neck = m4Mul(root, m4Mul(m4T(0, 0.72, 0.34), m4Rx(0.42 + 0.04 * gallop)));
        drawGeom(G.neck, neck, MAT.white);
        var head = m4Mul(neck, m4Mul(m4T(0, 0.29, 0.11), m4Rx(-0.20 + 0.04 * gallop)));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.white);
        hp(G.muzzle, m4Mul(m4T(0, -0.05, 0.19), m4Rx(0.10)), MAT.cream);
        [1, -1].forEach(function (sd) {
          hp(G.ear, m4Mul(m4T(sd * 0.085, 0.16, -0.07), m4Mul(m4Rz(-sd * 0.22), m4Rx(-0.25))), MAT.white);
          hp(G.nostril, m4T(sd * 0.052, -0.030, 0.335), MAT.dark);
          drawEye(head, sd, 0.102, 0.035, 0.148, 0.80, 'blue');
          drawCheek(head, sd, 0.140, -0.045, 0.105, 0.75);
        });
        // Crina dourada esvoaçante ao longo do pescoço
        for (var mi = 0; mi < 5; mi++) {
          var sway = 0.12 * Math.sin(phase - mi * 0.6);
          var mm = m4Mul(neck, m4Mul(
            m4T(0, 0.27 - mi * 0.115, -0.14),
            m4Mul(m4Rz(sway), m4Mul(m4Rx(-1.85 - mi * 0.08), m4S(1.05 - mi * 0.06, 1.05 - mi * 0.05, 1.05 - mi * 0.06)))
          ));
          drawGeom(G.mane, mm, mi % 2 ? MAT.gold : MAT.flame);
        }

        // Patas em galope (cadeia quadril -> joelho -> casco)
        [[-0.15, 0.40, 0.30, 0, 0], [0.15, 0.40, 0.30, Math.PI, 0], [-0.16, 0.42, -0.32, Math.PI, 1], [0.16, 0.42, -0.32, 0, 1]].forEach(function (L) {
          var sw = Math.sin(phase * 2 + L[3]) * 0.60;
          var hipA = (L[4] ? 0.38 : -0.18) + sw;
          var hip = m4Mul(root, m4Mul(m4T(L[0], L[1], L[2]), m4Rx(hipA)));
          drawGeom(G.legU, m4Mul(hip, m4T(0, -0.14, 0)), MAT.white);
          var knee = m4Mul(hip, m4Mul(m4T(0, -0.28, 0), m4Rx(L[4] ? (-0.95 - sw * 0.4) : (0.45 + sw * 0.45))));
          drawGeom(G.legL, m4Mul(knee, m4T(0, -0.14, 0)), MAT.cream);
          drawGeom(G.hoof, m4Mul(knee, m4Mul(m4T(0, -0.30, 0), m4Rx(-0.18))), MAT.gold);
        });

        // Asas de penas em duas camadas
        var flap = 0.38 + 0.42 * s1;
        [1, -1].forEach(function (sd) {
          var base = m4Mul(root, m4Mul(m4T(sd * 0.17, 0.60, 0.02), m4Mul(m4Ry(sd * -0.18), m4Rz(sd * flap))));
          for (var fi = 0; fi < 4; fi++) {
            var m2 = m4Mul(base, m4Mul(m4Rz(sd * (-0.30 - fi * 0.20)), m4Mul(m4T(sd * (0.30 + fi * 0.015), 0, -0.035), m4S(sd * (1.0 - fi * 0.05), 1.0 - fi * 0.10, 1))));
            drawGeom(G.feather2, m2, fi === 0 ? MAT.gold : MAT.cream);
          }
          for (var fj = 0; fj < 5; fj++) {
            var ang = sd * ((fj - 1.6) * 0.28);
            var len = 1.0 - Math.abs(fj - 2) * 0.075;
            var m1 = m4Mul(base, m4Mul(m4Rz(ang), m4Mul(m4T(sd * (0.36 + fj * 0.016), 0.02 * fj, 0.02 + fj * 0.014), m4S(sd * len, 1.0 - fj * 0.03, 1))));
            drawGeom(G.feather, m1, fj === 4 ? MAT.gold : MAT.white);
          }
        });

        // Cauda longa dourada
        for (var ti = 0; ti < 3; ti++) {
          var ta = m4Mul(root, m4Mul(
            m4T((ti - 1) * 0.07, 0.47 - ti * 0.02, -0.54 - ti * 0.05),
            m4Mul(m4Rz(0.16 * Math.sin(phase - ti * 0.8) + (ti - 1) * 0.16), m4Mul(m4Rx(-1.85 - ti * 0.10), m4S(1 + ti * 0.02, 1.0 + ti * 0.05, 1)))
          ));
          drawGeom(G.tail, ta, ti === 1 ? MAT.gold : MAT.cream);
        }

        // Poeira de estrelas
        for (var sp = 0; sp < 4; sp++) {
          var a = phase * 0.9 + sp * 1.75;
          var sx = Math.cos(a) * (0.82 + sp * 0.05);
          var sy = 0.48 + Math.sin(a * 1.3 + sp) * 0.44;
          var sz = -0.20 + Math.sin(a) * 0.35;
          drawGeom(G.spark, m4Mul(m4T(sx, sy, sz), m4S(1 + 0.35 * Math.sin(phase * 2 + sp), 1, 1)), MAT.gold);
        }
      };
    }

    var scenes = {
      dragon3d: dragonScene,
      fenix: fenixScene,
      lobo: loboScene,
      ursinho: ursinhoScene,
      elefante: elefanteScene,
      pinguim: pinguimScene,
      gato: gatoScene,
      ourico: ouricoScene,
      coelho: coelhoScene,
      raposa: raposaScene,
      pegaso: pegasoScene
    };
    var draw = (scenes[id] || dragonScene)();
    return { draw: draw };
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  /* ---------- Movimento dos mascotes ----------
     O sprite (pet3d-<id>) roda em background-position; o "movimento" no lugar
     (pet3d-motion-*) e a caminhada pelo card do ranking (pet3d-roam-*) usam
     propriedades de transformação separadas: `transform` para o balanço/pulo e
     `translate` para o deslocamento horizontal. Assim as três animações rodam
     juntas sem disputar a mesma propriedade. */
  var MOTION_CSS_ID = 'pet3d-motion-style';
  function injectMotionCss() {
    if (document.getElementById(MOTION_CSS_ID)) return;
    var css = [
      /* Movimento no lugar (loja, podio, modal, Meus itens) */
      '@keyframes pet3d-motion-fly{0%,100%{transform:translate3d(0,0,0)}25%{transform:translate3d(-4px,-5px,0)}50%{transform:translate3d(4px,-8px,0)}75%{transform:translate3d(-3px,-3px,0)}}',
      '@keyframes pet3d-motion-walk{0%,100%{transform:translate3d(0,0,0)}25%{transform:translate3d(-9px,-1px,0)}75%{transform:translate3d(9px,-1px,0)}}',
      '@keyframes pet3d-motion-run{0%,100%{transform:translate3d(0,0,0)}25%{transform:translate3d(-7px,-2px,0)}50%{transform:translate3d(0,0,0)}75%{transform:translate3d(7px,-2px,0)}}',
      '@keyframes pet3d-motion-idle{0%,100%{transform:scale(1)}50%{transform:scale(1.07) translateY(-1px)}}',
      '@keyframes pet3d-motion-jump{0%,100%{transform:translateY(0) scaleY(1)}30%{transform:translateY(-7px) scaleY(1.05)}60%{transform:translateY(0) scaleY(0.95)}}',
      /* Passeio pelo card do membro no ranking: vai de uma ponta a outra,
         pausa, volta e repete. As posições vem do JS (--roam-x0/--roam-x1). */
      '@keyframes pet3d-roam-travel{0%,8%{translate:var(--roam-x0,0px) 0;animation-timing-function:linear}46%,54%{translate:var(--roam-x1,0px) 0;animation-timing-function:linear}92%,100%{translate:var(--roam-x0,0px) 0}}',
      '@keyframes pet3d-roam-fly{0%,100%{transform:translate3d(0,-5px,0) rotate(0deg)}25%{transform:translate3d(0,-11px,0) rotate(-2.5deg)}50%{transform:translate3d(0,-5px,0) rotate(0deg)}75%{transform:translate3d(0,-12px,0) rotate(2.5deg)}}',
      '@keyframes pet3d-roam-walk{0%,100%{transform:translate3d(0,0,0) rotate(0deg)}12%{transform:translate3d(0,-3px,0) rotate(1.6deg)}25%{transform:translate3d(0,0,0) rotate(0deg)}37%{transform:translate3d(0,-3px,0) rotate(-1.6deg)}50%{transform:translate3d(0,0,0) rotate(0deg)}62%{transform:translate3d(0,-3px,0) rotate(1.6deg)}75%{transform:translate3d(0,0,0) rotate(0deg)}84%{transform:translate3d(0,-10px,0) rotate(0deg)}92%{transform:translate3d(0,0,0) scaleY(0.95)}100%{transform:translate3d(0,0,0) scaleY(1)}}',
      '@keyframes pet3d-roam-run{0%,100%{transform:translate3d(0,0,0) rotate(0deg)}20%{transform:translate3d(0,-6px,0) rotate(2deg)}40%{transform:translate3d(0,0,0) rotate(0deg)}60%{transform:translate3d(0,-6px,0) rotate(-2deg)}80%{transform:translate3d(0,0,0) rotate(0deg)}}',
      '@keyframes pet3d-roam-jump{0%,100%{transform:translate3d(0,0,0) scaleY(1) rotate(0deg)}10%{transform:translate3d(0,0,0) scaleY(0.9) scaleX(1.05)}34%{transform:translate3d(0,-18px,0) scaleY(1.05) scaleX(0.97) rotate(-3deg)}58%{transform:translate3d(0,0,0) scaleY(1) rotate(0deg)}70%{transform:translate3d(0,0,0) scaleY(0.93) scaleX(1.04)}84%{transform:translate3d(0,-9px,0) scaleY(1.02) rotate(2deg)}94%{transform:translate3d(0,0,0) scaleY(1) rotate(0deg)}}',
      '@keyframes pet3d-roam-idle{0%,100%{transform:translate3d(0,0,0) rotate(0deg)}30%{transform:translate3d(0,-2px,0) rotate(-1.6deg)}50%{transform:translate3d(0,0,0) rotate(0deg)}68%{transform:translate3d(0,-9px,0) rotate(1.6deg)}82%{transform:translate3d(0,0,0) scaleY(0.95)}92%{transform:translate3d(0,0,0) scaleY(1)}}',
      /* Base: quadros do sprite (variaveis por mascote) + movimento no lugar */
      '.pet{animation-name:var(--pet-frames-name,none),var(--pet-motion-name,pet3d-motion-idle);animation-duration:var(--pet-frames-dur,900ms),var(--pet-motion-dur,2.8s);animation-timing-function:var(--pet-frames-ease,linear),ease-in-out;animation-iteration-count:infinite,infinite;animation-delay:0s,var(--pet-delay,0s);}',
      '.pet--fly{--pet-motion-name:pet3d-motion-fly;--pet-motion-dur:3.6s;}',
      '.pet--walk{--pet-motion-name:pet3d-motion-walk;--pet-motion-dur:2.8s;}',
      '.pet--run{--pet-motion-name:pet3d-motion-run;--pet-motion-dur:1.1s;}',
      '.pet--idle{--pet-motion-name:pet3d-motion-idle;--pet-motion-dur:2.8s;}',
      '.pet--jump{--pet-motion-name:pet3d-motion-jump;--pet-motion-dur:1.2s;}',
      /* Ranking: mascote solto pelo card inteiro */
      '.pet-roam{display:inline-flex;align-items:center;justify-content:center;flex:none;width:var(--pet-size,54px);height:var(--pet-size,54px);position:relative;vertical-align:middle;z-index:2;pointer-events:none;}',
      '.pet-roam>.pet{pointer-events:none;}',
      '.pet-roam[data-pet-roam]>.pet{animation-name:var(--pet-frames-name),var(--pet-roam-motion,pet3d-roam-idle),pet3d-roam-travel;animation-duration:var(--pet-frames-dur),var(--pet-roam-motion-dur,2.4s),var(--roam-dur,12s);animation-timing-function:var(--pet-frames-ease),ease-in-out,linear;animation-iteration-count:infinite,infinite,infinite;animation-delay:0s,0s,var(--roam-delay,0s);}',
      '.pet-roam--fly>.pet{--pet-roam-motion:pet3d-roam-fly;--pet-roam-motion-dur:3.4s;}',
      '.pet-roam--walk>.pet{--pet-roam-motion:pet3d-roam-walk;--pet-roam-motion-dur:2.4s;}',
      '.pet-roam--run>.pet{--pet-roam-motion:pet3d-roam-run;--pet-roam-motion-dur:0.9s;}',
      '.pet-roam--jump>.pet{--pet-roam-motion:pet3d-roam-jump;--pet-roam-motion-dur:1.35s;}',
      '.pet-roam--idle>.pet{--pet-roam-motion:pet3d-roam-idle;--pet-roam-motion-dur:2.6s;}',
      '@media (prefers-reduced-motion: reduce){.pet{animation:none!important;}}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = MOTION_CSS_ID;
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }

  /* Fallback emoji para cada mascote (escondido quando o sprite 3D fica pronto). */
  function injectFallbackCss(id, def) {
    var styleId = 'pet3d-fallback-' + id;
    if (document.getElementById(styleId)) return;
    var st = document.createElement('style');
    st.id = styleId;
    st.textContent =
      '.pet--' + id + '::after{content:"' + def.emoji + '";}' +
      'html.pet3d-ready-' + id + ' .pet--' + id + '::after{content:none;}';
    (document.head || document.documentElement).appendChild(st);
  }

  function injectSpriteCss(id, def, url) {
    var styleId = 'pet3d-style-' + id;
    if (document.getElementById(styleId)) return;
    var css =
      '.pet--' + id + '{' +
        'background-image:url("' + url + '");' +
        'background-repeat:no-repeat;' +
        'background-size:calc(var(--pet-size,38px) * ' + def.frames + ') var(--pet-size,38px);' +
        'background-position:0 50%;' +
        '--pet-frames-name:pet3d-' + id + ';' +
        '--pet-frames-dur:' + def.duration + 'ms;' +
        '--pet-frames-ease:steps(' + def.frames + ');' +
      '}' +
      '@keyframes pet3d-' + id + '{' +
        'from{background-position-x:0;}' +
        'to{background-position-x:calc(var(--pet-size,38px) * -' + def.frames + ');}' +
      '}' +
      '@media (prefers-reduced-motion: reduce){.pet--' + id + '{animation:none!important;background-position-x:0;}}';
    var st = document.createElement('style');
    st.id = styleId;
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }

  var readyMap = {};
  var pendingMap = {};
  var spriteMap = {};

  function rgba(c, a) {
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + a + ')';
  }
  function softEllipse(ctx, cx, cy, rx, ry, color, alpha) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, rgba(color, alpha));
    g.addColorStop(0.55, rgba(color, alpha * 0.5));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function generate(id) {
    var def = PET_DEFS[id];
    if (!def) return false;
    if (readyMap[id]) return true;
    if (pendingMap[id]) return false;
    pendingMap[id] = true;
    var cell = def.cell || 208, frames = def.frames || 12, renderSize = 384;
    var glCanvas = makeCanvas(renderSize, renderSize);
    var gl = null;
    try {
      gl = glCanvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
      if (!gl) gl = glCanvas.getContext('experimental-webgl', { alpha: true, antialias: true, preserveDrawingBuffer: true });
    } catch (err) { gl = null; }
    if (!gl) { pendingMap[id] = false; return false; }
    var scene = buildScene(gl, id);
    gl.viewport(0, 0, renderSize, renderSize);
    function frameAt(i) {
      var phase = (i / frames) * Math.PI * 2;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      scene.draw(phase);
    }

    /* Passo 1: descobre a caixa de todos os quadros para enquadrar o
       mascote do mesmo tamanho e preenchendo quase todo o sprite. */
    var px = new Uint8Array(renderSize * renderSize * 4);
    var minX = renderSize, minY = renderSize, maxX = -1, maxY = -1;
    for (var i = 0; i < frames; i++) {
      frameAt(i);
      gl.readPixels(0, 0, renderSize, renderSize, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (var gy = 0; gy < renderSize; gy += 2) {
        var ty = renderSize - 1 - gy;
        var row = gy * renderSize * 4;
        for (var x = 0; x < renderSize; x += 2) {
          if (px[row + x * 4 + 3] > 18) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (ty < minY) minY = ty;
            if (ty > maxY) maxY = ty;
          }
        }
      }
    }
    if (maxX < 0) { pendingMap[id] = false; return false; }
    minX = Math.max(0, minX - 4); minY = Math.max(0, minY - 4);
    maxX = Math.min(renderSize - 1, maxX + 4); maxY = Math.min(renderSize - 1, maxY + 4);
    var bw = maxX - minX + 1, bh = maxY - minY + 1;
    var pad = Math.round(cell * 0.055);
    var inner = cell - pad * 2;
    var scale = Math.min(inner / bw, inner / bh);
    var dw = renderSize * scale, dh = renderSize * scale;
    var dx = (cell - bw * scale) / 2 - minX * scale;
    var dy = (cell - bh * scale) / 2 - minY * scale;
    var contentW = bw * scale, contentH = bh * scale;
    var contentBottom = (cell + contentH) / 2;
    var shadowRx = Math.min(cell * 0.36, Math.max(cell * 0.20, contentW * 0.36));

    /* Passo 2: compõe a folha final com sombra/brilho e suavização. */
    var sheet = makeCanvas(cell * frames, cell);
    var ctx = sheet.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    for (var f = 0; f < frames; f++) {
      frameAt(f);
      var ox = f * cell;
      if (def.glow) {
        var gc = [def.glow[0] * 255, def.glow[1] * 255, def.glow[2] * 255];
        softEllipse(ctx, ox + cell / 2, cell * 0.48, cell * 0.42, cell * 0.40, gc, 0.20);
      }
      if (def.ground) {
        softEllipse(ctx, ox + cell / 2, contentBottom - cell * 0.012, shadowRx, cell * 0.060, [0, 0, 0], 0.52);
      }
      ctx.drawImage(glCanvas, 0, 0, renderSize, renderSize, ox + dx, dy, dw, dh);
    }
    var url = sheet.toDataURL('image/png');
    pendingMap[id] = false;
    if (!url || url.length < 200) return false;
    injectSpriteCss(id, def, url);
    spriteMap[id] = { url: url, frames: frames, cell: cell };
    readyMap[id] = true;
    try { document.documentElement.classList.add('pet3d-ready-' + id); } catch (eCls) { /* ok */ }
    try { gl.getExtension('WEBGL_lose_context') && gl.getExtension('WEBGL_lose_context').loseContext(); } catch (e) { /* ok */ }
    return true;
  }

  /* ---------- Passeio pelo card no ranking ----------
     Mede a linha (<tr>) e define, em pixels, o ponto de partida e o de chegada
     do mascote dentro do card visível. O CSS cuida da animação (translate). */
  function hashText(s) {
    var h = 0, i;
    s = String(s || '');
    for (i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h);
  }
  var roamRaf = 0;
  function layoutRoam() {
    roamRaf = 0;
    var nodes = document.querySelectorAll('.pet-roam[data-pet-roam]');
    for (var i = 0; i < nodes.length; i++) {
      var wrap = nodes[i];
      var row = wrap.closest ? wrap.closest('tr') : null;
      if (!row) continue;
      var wr = wrap.getBoundingClientRect();
      if (!wr.width || !wr.height) continue;
      var rr = row.getBoundingClientRect();
      var left = rr.left, right = rr.right;
      var sw = wrap.closest('.table-wrap');
      if (sw) {
        var sr = sw.getBoundingClientRect();
        left = Math.max(left, sr.left);
        right = Math.min(right, sr.right);
      }
      var pad = 6;
      var x0 = Math.round(left + pad - wr.left);
      var x1 = Math.round(right - pad - wr.width - wr.left);
      if (x1 - x0 < 24) {
        x1 = x0 = Math.round((left + right) / 2 - wr.width / 2 - wr.left);
      }
      var type = wrap.getAttribute('data-pet-roam') || 'walk';
      var dist = Math.abs(x1 - x0);
      var speed = type === 'fly' ? 95 : (type === 'run' ? 112 : (type === 'jump' ? 62 : 70)); // px/s durante o trecho de ida/volta (38% do ciclo cada)
      var dur = Math.max(7.5, Math.min(26, dist / (speed * 0.38)));
      var nameEl = row.querySelector('.cell-user__name');
      var nick = (nameEl && nameEl.textContent) || String(i);
      var delay = -((hashText(nick) % 1000) / 1000) * dur;
      var key = x0 + ',' + x1 + ',' + dur.toFixed(2);
      if (wrap.getAttribute('data-roam-key') === key) continue;
      wrap.setAttribute('data-roam-key', key);
      wrap.style.setProperty('--roam-x0', x0 + 'px');
      wrap.style.setProperty('--roam-x1', x1 + 'px');
      wrap.style.setProperty('--roam-dur', dur.toFixed(2) + 's');
      wrap.style.setProperty('--roam-delay', delay.toFixed(2) + 's');
    }
  }
  function scheduleRoam() {
    if (roamRaf) return;
    var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 60); };
    roamRaf = raf(function () { try { layoutRoam(); } catch (err) { roamRaf = 0; } });
  }
  function bootRoam() {
    scheduleRoam();
    window.addEventListener('resize', scheduleRoam, { passive: true });
    window.addEventListener('hashchange', scheduleRoam);
    if (document.fonts && document.fonts.ready) { try { document.fonts.ready.then(scheduleRoam); } catch (err) {} }
    if (window.MutationObserver && document.body) {
      try { new MutationObserver(scheduleRoam).observe(document.body, { childList: true, subtree: true }); } catch (err) {}
    }
    setTimeout(scheduleRoam, 600);
    setTimeout(scheduleRoam, 1800);
  }

  injectMotionCss();
  var queue = Object.keys(PET_DEFS);
  queue.forEach(function (id) { injectFallbackCss(id, PET_DEFS[id]); });
  function pump() {
    var id = queue.shift();
    if (!id) return;
    try {
      generate(id);
    } catch (err) {
      pendingMap[id] = false;
      readyMap[id] = false;
      if (window.console && console.warn) console.warn('Mascote 3D ' + id + ' indisponível, usando fallback:', err && err.message ? err.message : err);
    }
    if (queue.length) setTimeout(pump, 12);
  }
  setTimeout(pump, 0);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootRoam);
  else bootRoam();

  window.FANATIC_PETS = {
    defs: PET_DEFS,
    has: function (id) { return !!PET_DEFS[id]; },
    ready: function (id) { return !!(PET_DEFS[id] && readyMap[id]); },
    sprite: function (id) { return spriteMap[id] ? spriteMap[id].url : ''; },
    refreshLayout: function () { try { layoutRoam(); } catch (err) {} },
    generate: function (id) {
      try { return generate(id); } catch (err) { pendingMap[id] = false; return false; }
    }
  };
})();
