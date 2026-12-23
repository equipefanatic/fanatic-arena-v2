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
    dragon3d: { name: 'Dragão 3D FANATIC', emoji: '🐉', animation: 'fly', frames: 20, cell: 144, duration: 1150 },
    fenix:    { name: 'Fênix 3D FANATIC', emoji: '🔥', animation: 'fly', frames: 18, cell: 128, duration: 1050 },
    lobo:     { name: 'Lobo 3D FANATIC', emoji: '🐺', animation: 'walk', frames: 15, cell: 100, duration: 900 },
    ursinho:  { name: 'Urso de Pelúcia 3D', emoji: '🧸', animation: 'idle', frames: 12, cell: 80, duration: 700 },
    elefante: { name: 'Elefante 3D FANATIC', emoji: '🐘', animation: 'walk', frames: 16, cell: 110, duration: 950 },
    pinguim:  { name: 'Pinguim 3D FANATIC', emoji: '🐧', animation: 'walk', frames: 14, cell: 96, duration: 850 },
    gato:     { name: 'Gato 3D FANATIC', emoji: '😺', animation: 'idle', frames: 10, cell: 64, duration: 600 },
    ourico:   { name: 'Ourinho 3D FANATIC', emoji: '🦔', animation: 'run', frames: 16, cell: 100, duration: 950 },
    coelho:   { name: 'Coelho 3D FANATIC', emoji: '🐰', animation: 'jump', frames: 12, cell: 72, duration: 750 },
    raposa:   { name: 'Ravena 3D FANATIC', emoji: '🦊', animation: 'fly', frames: 18, cell: 128, duration: 1050 },
    pegaso:   { name: 'Pégaso 3D FANATIC', emoji: '✨', animation: 'fly', frames: 20, cell: 144, duration: 1150 }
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
    'uniform float uSpec;',
    'uniform float uShine;',
    'uniform float uTwo;',
    'uniform vec3 uCam;',
    'void main(){',
    '  vec3 N = normalize(vNormal);',
    '  vec3 V = normalize(uCam - vWorld);',
    '  vec3 L1 = normalize(vec3(-0.48, 0.72, 0.86));',
    '  vec3 L2 = normalize(vec3(0.72, 0.12, 0.56));',
    '  vec3 L3 = normalize(vec3(0.15, -0.60, -0.70));',
    '  float d1 = dot(N, L1);',
    '  float d2 = dot(N, L2);',
    '  float d3 = max(dot(N, L3), 0.0);',
    '  if (uTwo > 0.5) { d1 = abs(d1); d2 = abs(d2); } else { d1 = max(d1, 0.0); d2 = max(d2, 0.0); }',
    '  float up = N.y * 0.5 + 0.5;',
    '  vec3 col = uColor * (0.30 + 0.10 * up + 0.76 * d1 + 0.18 * d2 + 0.12 * d3);',
    '  float rim = pow(1.0 - abs(dot(N, V)), 2.1);',
    '  col += rim * (0.32 * vec3(0.94, 0.80, 0.36) + 0.12 * vec3(0.28, 0.95, 0.36));',
    '  vec3 H = normalize(L1 + V);',
    '  float sp = pow(abs(dot(N, H)), uShine) * uSpec;',
    '  col += vec3(1.0, 0.93, 0.74) * sp;',
    '  col += uEmissive;',
    '  gl_FragColor = vec4(col, 1.0);',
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
      green: { c: [0.16, 0.56, 0.24], e: [0.0, 0.018, 0.006], s: 0.34, sh: 26, two: 0 },
      greenDark: { c: [0.095, 0.37, 0.17], e: [0.0, 0.01, 0.004], s: 0.28, sh: 22, two: 0 },
      greenLight: { c: [0.27, 0.68, 0.33], e: [0.0, 0.018, 0.006], s: 0.36, sh: 28, two: 0 },
      belly: { c: [0.86, 0.74, 0.43], e: [0.012, 0.008, 0.0], s: 0.22, sh: 18, two: 0 },
      gold: { c: [0.95, 0.79, 0.28], e: [0.06, 0.042, 0.007], s: 0.78, sh: 42, two: 0 },
      membrane: { c: [0.13, 0.54, 0.26], e: [0.006, 0.05, 0.016], s: 0.12, sh: 16, two: 1 },
      eye: { c: [1.0, 0.78, 0.22], e: [0.62, 0.36, 0.035], s: 0.3, sh: 24, two: 0 },
      dark: { c: [0.035, 0.03, 0.02], e: [0.0, 0.0, 0.0], s: 0.65, sh: 30, two: 0 },
      tooth: { c: [0.95, 0.93, 0.82], e: [0.025, 0.025, 0.02], s: 0.42, sh: 30, two: 0 },
      /* Cores dos novos mascotes */
      orange: { c: [0.92, 0.38, 0.08], e: [0.06, 0.014, 0.0], s: 0.3, sh: 24, two: 0 },
      orangeDark: { c: [0.62, 0.22, 0.04], e: [0.02, 0.004, 0.0], s: 0.26, sh: 20, two: 0 },
      flame: { c: [1.0, 0.62, 0.12], e: [0.24, 0.10, 0.005], s: 0.18, sh: 16, two: 0 },
      ember: { c: [0.86, 0.20, 0.05], e: [0.16, 0.02, 0.0], s: 0.2, sh: 14, two: 0 },
      gray: { c: [0.44, 0.47, 0.52], e: [0.005, 0.006, 0.01], s: 0.35, sh: 26, two: 0 },
      grayDark: { c: [0.25, 0.27, 0.31], e: [0.0, 0.0, 0.004], s: 0.3, sh: 22, two: 0 },
      white: { c: [0.92, 0.92, 0.94], e: [0.02, 0.02, 0.025], s: 0.35, sh: 26, two: 0 },
      cream: { c: [0.95, 0.88, 0.76], e: [0.02, 0.018, 0.012], s: 0.25, sh: 20, two: 0 },
      brown: { c: [0.56, 0.36, 0.18], e: [0.01, 0.005, 0.0], s: 0.28, sh: 22, two: 0 },
      brownDark: { c: [0.38, 0.24, 0.11], e: [0.005, 0.003, 0.0], s: 0.25, sh: 20, two: 0 },
      black: { c: [0.10, 0.11, 0.13], e: [0.004, 0.004, 0.006], s: 0.4, sh: 28, two: 0 },
      blue: { c: [0.18, 0.38, 0.66], e: [0.006, 0.014, 0.03], s: 0.35, sh: 26, two: 0 },
      pink: { c: [0.90, 0.45, 0.50], e: [0.02, 0.006, 0.008], s: 0.25, sh: 20, two: 0 },
      catEye: { c: [0.45, 0.95, 0.35], e: [0.10, 0.42, 0.06], s: 0.35, sh: 26, two: 0 },
      wingGold: { c: [0.90, 0.72, 0.30], e: [0.02, 0.016, 0.004], s: 0.2, sh: 16, two: 1 },
      wingFlame: { c: [0.97, 0.46, 0.10], e: [0.05, 0.014, 0.0], s: 0.12, sh: 14, two: 1 }
    };

    var eye = [0.0, 0.34, 5.25];
    var viewProj = m4Mul(m4Perspective(36 * Math.PI / 180, 1, 0.1, 30), m4LookAt(eye, [0, 0.10, 0], [0, 1, 0]));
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
      sclera: { c: [0.98, 0.97, 0.94], e: [0.03, 0.03, 0.03], s: 0.5, sh: 40, two: 0 },
      iris: { c: [0.32, 0.66, 0.28], e: [0.08, 0.24, 0.06], s: 0.5, sh: 40, two: 0 },
      irisAmber: { c: [1.0, 0.74, 0.20], e: [0.50, 0.28, 0.03], s: 0.4, sh: 30, two: 0 },
      pupil: { c: [0.02, 0.02, 0.02], e: [0.0, 0.0, 0.0], s: 0.9, sh: 60, two: 0 },
      glint: { c: [1.0, 1.0, 1.0], e: [0.60, 0.60, 0.60], s: 0.2, sh: 10, two: 0 }
    };
    var EYE_G = {
      white: E(0.060, 0.072, 0.030, 12, 8),
      iris: E(0.042, 0.050, 0.020, 10, 8),
      pupil: E(0.022, 0.030, 0.012, 8, 6),
      glint: E(0.010, 0.010, 0.006, 6, 5)
    };
    function drawEye(xform, sd, x, y, z, s, amber) {
      s = s || 1;
      var base = m4Mul(xform, m4T(sd * x, y, z));
      drawGeom(EYE_G.white, m4Mul(base, m4S(s, s, s)), EYE_MAT.sclera);
      drawGeom(EYE_G.iris, m4Mul(base, m4Mul(m4T(0, 0, 0.016), m4S(s, s, s))), amber ? EYE_MAT.irisAmber : EYE_MAT.iris);
      drawGeom(EYE_G.pupil, m4Mul(base, m4Mul(m4T(0, 0, 0.028), m4S(s, s, s))), EYE_MAT.pupil);
      drawGeom(EYE_G.glint, m4Mul(base, m4Mul(m4T(-sd * 0.010, 0.014, 0.034), m4S(s, s, s))), EYE_MAT.glint);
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
        torso: E(0.40, 0.34, 0.50, 18, 12),
        chest: E(0.26, 0.24, 0.24, 14, 10),
        head: E(0.24, 0.22, 0.23, 16, 10),
        eye: E(0.040, 0.048, 0.028, 10, 8),
        pupil: E(0.017, 0.028, 0.012, 8, 6),
        beak: C(0.065, 0.22, 8),
        crest: C(0.050, 0.28, 8),
        leg: E(0.035, 0.12, 0.035, 8, 6),
        claw: C(0.022, 0.09, 6),
        feather: E(0.38, 0.095, 0.035, 10, 6),
        tail: [C(0.075, 0.36, 8), C(0.058, 0.32, 8), C(0.044, 0.28, 8)]
      };
      return function (phase) {
        var s1 = Math.sin(phase), s2 = Math.sin(phase - 0.8), s3 = Math.cos(phase * 2);
        var bob = 0.07 * s2;
        var root = m4Mul(m4T(0, 0.08 + bob, 0), m4Mul(
          m4Ry(-0.24 + 0.05 * s1),
          m4Mul(m4Rx(-0.04 + 0.04 * s2), m4S(1.05, 1.05, 1.05))
        ));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }

        part(G.torso, m4Rx(0.10), MAT.orange);
        part(G.chest, m4Mul(m4T(0, 0.06, 0.36), m4S(0.9, 0.9, 0.7)), MAT.flame);

        var head = m4Mul(root, m4Mul(m4T(0, 0.44, 0.20), m4Mul(m4Rx(-0.10 + 0.05 * s2), m4Ry(0.10 * s3))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.orange);
        hp(G.beak, m4Mul(m4T(0, -0.015, 0.24), m4Rx(Math.PI / 2 + 0.10)), MAT.gold);
        [1, -1].forEach(function (sd) {
          drawEye(head, sd, 0.10, 0.05, 0.18, 0.75, true);
        });
        // Crista de fogo
        [-1, 0, 1].forEach(function (i) {
          var fl = 1 + 0.22 * Math.sin(phase * 2 + i);
          hp(G.crest, m4Mul(m4T(i * 0.05, 0.22, -0.02), m4Mul(m4Rx(-0.35 + i * 0.12), m4S(fl, fl, fl))), i === 0 ? MAT.flame : MAT.ember);
        });

        // Asas de penas flamejantes em camadas
        var flap = 0.10 + 0.45 * s1;
        [1, -1].forEach(function (sd) {
          [0, 1, 2].forEach(function (fi) {
            var wm = m4Mul(root, m4Mul(
              m4T(sd * 0.16, 0.26 - fi * 0.04, -0.06 + fi * 0.03),
              m4Mul(m4Rz(sd * (0.55 + flap + fi * 0.32)), m4Mul(m4Ry(sd * 0.12), m4S(1, 1 - fi * 0.12, 1)))
            ));
            drawGeom(G.feather, m4Mul(wm, m4T(sd * 0.32, 0, 0)), fi === 0 ? MAT.flame : (fi === 1 ? MAT.orange : MAT.ember));
          });
        });

        // Cauda de chamas (cone aponta para -Z)
        [0, 1, 2].forEach(function (i) {
          var fl = 1 + 0.20 * Math.sin(phase * 2 + i * 1.2);
          part(G.tail[i], m4Mul(
            m4T((i - 1) * 0.06, 0.02 - i * 0.03, -0.44 - i * 0.10),
            m4Mul(m4Rx(-Math.PI / 2 + 0.22), m4S(fl, fl, fl))
          ), i === 0 ? MAT.flame : MAT.ember);
        });

        // Pernas recolhidas
        [1, -1].forEach(function (sd) {
          part(G.leg, m4Mul(m4T(sd * 0.10, -0.22, 0.06), m4Rx(0.5 + 0.15 * s2)), MAT.gold);
          part(G.claw, m4Mul(m4T(sd * 0.10, -0.32, 0.12), m4Rx(-1.6)), MAT.gold);
        });
      };
    }

    /* ======================================================================
       LOBO — quadrúpede andando (patas alternadas, cauda abanando)
       ====================================================================== */
    function loboScene() {
      var G = {
        body: E(0.34, 0.30, 0.62, 18, 12),
        chest: E(0.26, 0.26, 0.28, 14, 10),
        head: E(0.24, 0.21, 0.23, 16, 10),
        snout: E(0.13, 0.11, 0.20, 12, 8),
        ear: C(0.07, 0.18, 8),
        legU: E(0.075, 0.16, 0.08, 10, 8),
        legL: E(0.06, 0.15, 0.065, 10, 8),
        paw: E(0.075, 0.05, 0.10, 10, 8),
        tail: E(0.09, 0.09, 0.28, 10, 8),
        eye: E(0.032, 0.038, 0.02, 8, 6),
        nose: E(0.045, 0.035, 0.03, 8, 6)
      };
      return function (phase) {
        var gait = Math.sin(phase), gaitB = Math.sin(phase + Math.PI);
        var bob = 0.025 * Math.abs(Math.cos(phase));
        var root = m4Mul(m4T(0, 0.02 + bob, 0), m4Mul(m4Ry(0.18 + 0.03 * gait), m4S(1.30, 1.30, 1.30)));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }
        part(G.body, m4Mul(m4T(0, 0.42, 0), m4Rx(0.03)), MAT.gray);
        part(G.chest, m4Mul(m4T(0, 0.46, 0.42), m4S(1, 0.95, 0.8)), MAT.gray);
        var head = m4Mul(root, m4Mul(m4T(0, 0.62, 0.55), m4Mul(m4Ry(0.06 * gait), m4Rx(-0.06 + 0.03 * gaitB))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.gray);
        hp(G.snout, m4T(0, -0.05, 0.22), MAT.grayDark);
        hp(G.nose, m4T(0, -0.02, 0.40), MAT.black);
        [1, -1].forEach(function (sd) {
          hp(G.ear, m4Mul(m4T(sd * 0.13, 0.20, -0.02), m4Mul(m4Rz(-sd * 0.25), m4Rx(-0.15))), MAT.grayDark);
          drawEye(head, sd, 0.11, 0.05, 0.18, 0.8, true);
        });
        [[0.16, 0.30], [-0.16, 0.30], [0.16, -0.30], [-0.16, -0.30]].forEach(function (L, i) {
          var sw = (i < 2 ? gait : gaitB) * 0.5;
          part(G.legU, m4Mul(m4T(L[0], 0.26, L[1]), m4Rx(sw)), MAT.gray);
          part(G.legL, m4Mul(m4T(L[0], 0.12, L[1] + Math.sin(sw) * 0.08), m4Rx(-sw * 0.7)), MAT.grayDark);
          part(G.paw, m4T(L[0], 0.03, L[1] + Math.sin(sw) * 0.14 + 0.03), MAT.grayDark);
        });
        part(G.tail, m4Mul(m4T(0, 0.46, -0.55), m4Mul(m4Rx(-0.9), m4Rz(0.30 * gait))), MAT.grayDark);
      };
    }

    /* ======================================================================
       URSINHO DE PELÚCIA — parado, respirando e balançando a cabeça
       ====================================================================== */
    function ursinhoScene() {
      var G = {
        body: E(0.34, 0.38, 0.30, 16, 12),
        belly: E(0.22, 0.24, 0.16, 12, 8),
        head: E(0.30, 0.27, 0.28, 16, 10),
        ear: E(0.09, 0.09, 0.06, 10, 8),
        muzzle: E(0.12, 0.09, 0.08, 10, 8),
        arm: E(0.10, 0.17, 0.10, 10, 8),
        leg: E(0.11, 0.14, 0.12, 10, 8),
        eye: E(0.028, 0.032, 0.02, 8, 6),
        nose: E(0.05, 0.04, 0.035, 8, 6)
      };
      return function (phase) {
        var br = 1 + 0.028 * Math.sin(phase);
        var tilt = 0.08 * Math.sin(phase * 0.5 + 0.6);
        var root = m4Mul(m4T(0, 0.06, 0), m4Mul(m4Ry(0.12), m4S(1.15 * br, 1.15 * (2 - br), 1.15)));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }
        part(G.body, m4T(0, 0.42, 0), MAT.brown);
        part(G.belly, m4Mul(m4T(0, 0.38, 0.16), m4S(1, 1, 0.55)), MAT.cream);
        [1, -1].forEach(function (sd) {
          part(G.arm, m4Mul(m4T(sd * 0.34, 0.44, 0.04), m4Mul(m4Rz(-sd * (0.5 + 0.10 * Math.sin(phase + sd))), m4Rx(0.2))), MAT.brownDark);
          part(G.leg, m4T(sd * 0.17, 0.10, 0.10), MAT.brownDark);
        });
        var head = m4Mul(root, m4Mul(m4T(0, 0.88, 0.02), m4Mul(m4Rz(tilt), m4Rx(0.03 * Math.sin(phase)))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.brown);
        hp(G.muzzle, m4T(0, -0.07, 0.24), MAT.cream);
        hp(G.nose, m4T(0, -0.04, 0.31), MAT.brownDark);
        [1, -1].forEach(function (sd) {
          hp(G.ear, m4T(sd * 0.21, 0.20, -0.02), MAT.brownDark);
          drawEye(head, sd, 0.11, 0.05, 0.23, 0.85, false);
        });
      };
    }

    /* ======================================================================
       ELEFANTE — anda balançando a tromba e as orelhas
       ====================================================================== */
    function elefanteScene() {
      var G = {
        body: E(0.46, 0.40, 0.60, 18, 12),
        head: E(0.30, 0.28, 0.30, 16, 10),
        ear: E(0.24, 0.28, 0.06, 12, 8),
        legU: E(0.12, 0.18, 0.13, 10, 8),
        foot: E(0.13, 0.06, 0.14, 10, 8),
        trunk: [E(0.10, 0.11, 0.10, 10, 8), E(0.085, 0.10, 0.085, 10, 8), E(0.07, 0.09, 0.07, 10, 8), E(0.055, 0.08, 0.055, 8, 6)],
        tusk: C(0.028, 0.16, 6),
        tail: E(0.03, 0.14, 0.03, 6, 5),
        eye: E(0.035, 0.04, 0.02, 8, 6)
      };
      return function (phase) {
        var gait = Math.sin(phase), gaitB = Math.sin(phase + Math.PI);
        var bob = 0.02 * Math.abs(Math.cos(phase));
        var root = m4Mul(m4T(0, 0.0 + bob, 0), m4Mul(m4Ry(0.14 + 0.02 * gait), m4S(1.20, 1.20, 1.20)));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }
        part(G.body, m4Mul(m4T(0, 0.52, -0.05), m4Rx(0.02)), MAT.gray);
        var head = m4Mul(root, m4Mul(m4T(0, 0.62, 0.48), m4Mul(m4Rx(-0.04 + 0.03 * gaitB), m4Ry(0.05 * gait))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.gray);
        [1, -1].forEach(function (sd) {
          hp(G.ear, m4Mul(m4T(sd * 0.28, 0.05, -0.02), m4Mul(m4Rz(-sd * (0.35 + 0.12 * Math.sin(phase))), m4Ry(sd * 0.25))), MAT.grayDark);
          drawEye(head, sd, 0.13, 0.10, 0.24, 0.75, false);
          hp(G.tusk, m4Mul(m4T(sd * 0.10, -0.16, 0.20), m4Mul(m4Rx(Math.PI / 2 + 0.7), m4Rz(sd * 0.2))), MAT.tooth);
        });
        // Tromba em cadeia balançando
        var trunk = m4Mul(head, m4Mul(m4T(0, -0.10, 0.24), m4Rx(Math.PI / 2 - 0.5)));
        for (var t = 0; t < G.trunk.length; t++) {
          trunk = m4Mul(trunk, m4T(0, 0.15, 0));
          drawGeom(G.trunk[t], trunk, t < 2 ? MAT.gray : MAT.grayDark);
          trunk = m4Mul(trunk, m4Mul(m4Rx(0.38 + 0.18 * Math.sin(phase - t * 0.7)), m4Rz(0.10 * Math.sin(phase * 0.5))));
        }
        [[0.18, 0.30], [-0.18, 0.30], [0.18, -0.30], [-0.18, -0.30]].forEach(function (L, i) {
          var sw = (i < 2 ? gait : gaitB) * 0.35;
          part(G.legU, m4Mul(m4T(L[0], 0.30, L[1]), m4Rx(sw)), MAT.gray);
          part(G.foot, m4T(L[0], 0.12, L[1] + Math.sin(sw) * 0.06), MAT.grayDark);
        });
        part(G.tail, m4Mul(m4T(0, 0.55, -0.64), m4Rx(0.5)), MAT.grayDark);
      };
    }

    /* ======================================================================
       PINGUIM — anda gingando (waddle) com as nadadeiras
       ====================================================================== */
    function pinguimScene() {
      var G = {
        body: E(0.26, 0.42, 0.24, 16, 12),
        belly: E(0.20, 0.32, 0.16, 14, 10),
        head: E(0.20, 0.18, 0.20, 14, 10),
        face: E(0.14, 0.12, 0.10, 10, 8),
        beak: C(0.05, 0.16, 8),
        flipper: E(0.06, 0.22, 0.10, 10, 8),
        foot: E(0.09, 0.04, 0.13, 8, 6),
        eye: E(0.03, 0.036, 0.02, 8, 6)
      };
      return function (phase) {
        var gait = Math.sin(phase);
        var waddle = 0.10 * gait;
        var root = m4Mul(m4T(0, 0.05 + 0.02 * Math.abs(gait), 0), m4Mul(m4Rz(waddle), m4Mul(m4Ry(0.10), m4S(1.45, 1.45, 1.45))));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }
        part(G.body, m4T(0, 0.44, 0), MAT.black);
        part(G.belly, m4Mul(m4T(0, 0.40, 0.13), m4S(1, 1, 0.6)), MAT.white);
        var head = m4Mul(root, m4Mul(m4T(0, 0.82, 0.01), m4Mul(m4Rz(0.05 * gait), m4Rx(0.03 * Math.cos(phase)))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.black);
        hp(G.face, m4T(0, -0.02, 0.13), MAT.white);
        hp(G.beak, m4Mul(m4T(0, -0.04, 0.21), m4Rx(Math.PI / 2)), MAT.gold);
        [1, -1].forEach(function (sd) {
          drawEye(head, sd, 0.08, 0.04, 0.16, 0.7, false);
          part(G.flipper, m4Mul(m4T(sd * 0.26, 0.46, 0.0), m4Mul(m4Rz(-sd * (0.35 + 0.25 * gait * sd)), m4Ry(sd * 0.2))), MAT.black);
          part(G.foot, m4T(sd * 0.11, 0.03 + Math.max(0, gait * sd) * 0.05, 0.10), MAT.gold);
        });
      };
    }

    /* ======================================================================
       GATO — sentado, miando (cauda e orelhas se mexendo)
       ====================================================================== */
    function gatoScene() {
      var G = {
        body: E(0.28, 0.34, 0.24, 16, 12),
        belly: E(0.18, 0.24, 0.12, 12, 8),
        head: E(0.24, 0.21, 0.22, 16, 10),
        ear: C(0.07, 0.16, 8),
        muzzle: E(0.09, 0.06, 0.06, 10, 8),
        legF: E(0.06, 0.16, 0.06, 8, 6),
        legB: E(0.10, 0.14, 0.16, 10, 8),
        tail: [E(0.055, 0.055, 0.16, 8, 6), E(0.05, 0.05, 0.15, 8, 6), E(0.045, 0.045, 0.14, 8, 6)],
        eye: E(0.035, 0.045, 0.02, 8, 6),
        nose: E(0.025, 0.02, 0.018, 6, 5)
      };
      return function (phase) {
        var br = 1 + 0.022 * Math.sin(phase);
        var twitch = Math.sin(phase * 2 + 1) > 0.86 ? 0.18 : 0;
        var root = m4Mul(m4T(0, 0.02, 0), m4Mul(m4Ry(0.16), m4S(1.30 * br, 1.30 * (2 - br), 1.30)));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }
        part(G.body, m4T(0, 0.34, 0), MAT.orange);
        part(G.belly, m4Mul(m4T(0, 0.32, 0.14), m4S(1, 1, 0.5)), MAT.cream);
        [1, -1].forEach(function (sd) {
          part(G.legB, m4T(sd * 0.18, 0.14, -0.05), MAT.orange);
          part(G.legF, m4T(sd * 0.10, 0.14, 0.18), MAT.orange);
        });
        var head = m4Mul(root, m4Mul(m4T(0, 0.74, 0.03), m4Mul(m4Rx(0.03 * Math.sin(phase)), m4Rz(0.05 * Math.sin(phase * 0.5)))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.orange);
        hp(G.muzzle, m4T(0, -0.06, 0.19), MAT.cream);
        hp(G.nose, m4T(0, -0.03, 0.245), MAT.pink);
        [1, -1].forEach(function (sd) {
          hp(G.ear, m4Mul(m4T(sd * 0.13, 0.17, -0.02), m4Mul(m4Rz(-sd * (0.28 + twitch)), m4Rx(-0.1))), MAT.orange);
          drawEye(head, sd, 0.10, 0.04, 0.16, 0.9, false);
        });
        var tail = m4Mul(root, m4Mul(m4T(0.20, 0.22, -0.16), m4Ry(-0.9)));
        for (var t = 0; t < G.tail.length; t++) {
          tail = m4Mul(tail, m4T(0, 0.13, 0));
          drawGeom(G.tail[t], tail, t === 2 ? MAT.cream : MAT.orange);
          tail = m4Mul(tail, m4Mul(m4Ry(0.5 + 0.25 * Math.sin(phase - t * 0.8)), m4Rx(-0.15)));
        }
      };
    }

    /* ======================================================================
       OURINHO — corre com os espinhos vibrando
       ====================================================================== */
    function ouricoScene() {
      var spikes = [];
      function spikeRing(n, rx, rz, y, tilt, len, offset) {
        for (var i = 0; i < n; i++) {
          var a = (i / n) * Math.PI * 2 + (offset || 0);
          var x = Math.cos(a) * rx, z = Math.sin(a) * rz - 0.04;
          var dirx = Math.cos(a), dirz = Math.sin(a), diry = tilt;
          var yaw = Math.atan2(dirx, dirz);
          var pitch = Math.atan2(Math.hypot(dirx, dirz), diry);
          spikes.push(rawTransform(rawCone(0.040, len, 6), m4Mul(m4T(x, y, z), m4Mul(m4Ry(yaw), m4Rx(pitch)))));
        }
      }
      spikeRing(9, 0.24, 0.30, 0.10, 0.55, 0.22, 0);
      spikeRing(6, 0.13, 0.18, 0.22, 1.30, 0.20, 0.5);
      var G = {
        base: E(0.30, 0.26, 0.38, 16, 12),
        face: E(0.15, 0.13, 0.15, 12, 8),
        nose: E(0.05, 0.04, 0.04, 8, 6),
        leg: E(0.045, 0.09, 0.045, 8, 6),
        eye: E(0.025, 0.03, 0.018, 6, 5),
        spikes: geom(rawMerge(spikes))
      };
      return function (phase) {
        var gait = Math.sin(phase * 2);
        var root = m4Mul(m4T(0, 0.10 + 0.03 * Math.abs(gait), 0), m4Mul(m4Ry(0.20), m4S(1.25, 1.25, 1.25)));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }
        part(G.base, m4Rx(0.05), MAT.brown);
        part(G.spikes, m4Mul(m4T(0, 0.02, 0), m4S(1 + 0.05 * gait, 1, 1 - 0.05 * gait)), MAT.brownDark);
        part(G.face, m4T(0, 0.03, 0.30), MAT.cream);
        part(G.nose, m4T(0, 0.0, 0.44), MAT.dark);
        [1, -1].forEach(function (sd) {
          drawEye(root, sd, 0.07, 0.09, 0.35, 0.7, false);
          part(G.leg, m4Mul(m4T(sd * 0.14, -0.16, 0.12), m4Rx(gait * sd * 0.7)), MAT.brownDark);
          part(G.leg, m4Mul(m4T(sd * 0.14, -0.16, -0.14), m4Rx(-gait * sd * 0.7)), MAT.brownDark);
        });
      };
    }

    /* ======================================================================
       COELHO — pula a cada passo (squash & stretch)
       ====================================================================== */
    function coelhoScene() {
      var G = {
        body: E(0.26, 0.28, 0.30, 16, 12),
        head: E(0.22, 0.20, 0.22, 14, 10),
        ear: E(0.06, 0.26, 0.05, 10, 8),
        muzzle: E(0.10, 0.075, 0.07, 10, 8),
        legB: E(0.10, 0.14, 0.16, 10, 8),
        legF: E(0.06, 0.12, 0.06, 8, 6),
        tail: E(0.07, 0.07, 0.07, 8, 6),
        eye: E(0.03, 0.036, 0.02, 8, 6),
        nose: E(0.025, 0.02, 0.018, 6, 5)
      };
      return function (phase) {
        var hop = Math.max(0, Math.sin(phase));
        var land = Math.max(0, -Math.sin(phase));
        var sy = 1 + 0.10 * hop - 0.12 * land;
        var sxz = 1 - 0.06 * hop + 0.08 * land;
        var root = m4Mul(m4T(0, 0.06 + 0.20 * hop, 0), m4Mul(m4Ry(0.14), m4S(sxz * 1.45, sy * 1.45, sxz * 1.45)));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }
        part(G.body, m4T(0, 0.38, 0), MAT.white);
        part(G.tail, m4T(0, 0.38, -0.30), MAT.cream);
        [1, -1].forEach(function (sd) {
          part(G.legB, m4Mul(m4T(sd * 0.16, 0.16, -0.08), m4Rx(-0.4 * hop)), MAT.white);
          part(G.legF, m4Mul(m4T(sd * 0.09, 0.14, 0.20), m4Rx(0.3 * hop)), MAT.white);
        });
        var head = m4Mul(root, m4Mul(m4T(0, 0.66, 0.04), m4Mul(m4Rx(-0.06 + 0.10 * hop), m4Rz(0.04 * Math.sin(phase * 2)))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.white);
        hp(G.muzzle, m4T(0, -0.06, 0.19), MAT.cream);
        hp(G.nose, m4T(0, -0.03, 0.245), MAT.pink);
        [1, -1].forEach(function (sd) {
          hp(G.ear, m4Mul(m4T(sd * 0.08, 0.24, -0.02), m4Mul(m4Rx(-0.18 - 0.10 * hop), m4Rz(-sd * 0.10))), MAT.white);
          drawEye(head, sd, 0.09, 0.03, 0.16, 0.8, true);
        });
      };
    }

    /* ======================================================================
       RAPOSA (Ravena) — voa com asas pequenas e cauda peluda
       ====================================================================== */
    function raposaScene() {
      var G = {
        body: E(0.28, 0.26, 0.50, 16, 12),
        chest: E(0.20, 0.20, 0.16, 12, 8),
        head: E(0.21, 0.19, 0.20, 14, 10),
        snout: E(0.09, 0.08, 0.16, 10, 8),
        ear: C(0.06, 0.16, 8),
        leg: E(0.05, 0.13, 0.05, 8, 6),
        tail: [E(0.12, 0.12, 0.22, 10, 8), E(0.10, 0.10, 0.20, 10, 8), E(0.08, 0.08, 0.18, 8, 6)],
        wingMem: geom(rawWingMembrane()),
        wingBones: geom(rawMerge([
          rawBone(0.00, 0.02, 0.50, 0.56, 0.035),
          rawBone(0.50, 0.56, 0.96, 0.68, 0.028),
          rawBone(0.96, 0.68, 1.30, 0.30, 0.022),
          rawBone(0.80, 0.55, 0.30, -0.05, 0.018)
        ])),
        eye: E(0.03, 0.036, 0.02, 8, 6),
        nose: E(0.035, 0.028, 0.024, 6, 5)
      };
      return function (phase) {
        var s1 = Math.sin(phase), s2 = Math.sin(phase - 0.7);
        var bob = 0.06 * s2;
        var root = m4Mul(m4T(0, 0.06 + bob, 0), m4Mul(m4Ry(-0.22 + 0.04 * s1), m4Mul(m4Rx(-0.02 + 0.03 * s2), m4S(1.02, 1.02, 1.02))));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }
        part(G.body, m4Rx(0.06), MAT.orange);
        part(G.chest, m4T(0, -0.02, 0.40), MAT.cream);
        var head = m4Mul(root, m4Mul(m4T(0, 0.30, 0.52), m4Mul(m4Rx(-0.05 + 0.04 * s2), m4Ry(0.08 * s1))));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.orange);
        hp(G.snout, m4T(0, -0.05, 0.19), MAT.cream);
        hp(G.nose, m4T(0, -0.03, 0.33), MAT.dark);
        [1, -1].forEach(function (sd) {
          hp(G.ear, m4Mul(m4T(sd * 0.11, 0.17, -0.02), m4Mul(m4Rz(-sd * 0.25), m4Rx(-0.12))), MAT.orangeDark);
          drawEye(head, sd, 0.09, 0.03, 0.15, 0.75, true);
        });
        var flap = 0.10 + 0.42 * s1;
        [1, -1].forEach(function (sd) {
          var wm = m4Mul(root, m4Mul(m4T(sd * 0.20, 0.18, -0.10), m4Mul(m4S(sd * 0.72, 0.72, 0.72), m4Mul(m4Ry(sd * 0.15), m4Rz(sd * flap)))));
          drawGeom(G.wingMem, wm, MAT.orangeDark);
          drawGeom(G.wingBones, wm, MAT.gold);
          part(G.leg, m4Mul(m4T(sd * 0.12, -0.20, 0.12), m4Rx(0.5 + 0.2 * s2)), MAT.orangeDark);
        });
        var tail = m4Mul(root, m4Mul(m4T(0, -0.06, -0.44), m4Mul(m4Rx(0.35), m4Ry(0.25 * s1))));
        for (var t = 0; t < G.tail.length; t++) {
          tail = m4Mul(tail, m4T(0, 0, -0.16));
          drawGeom(G.tail[t], tail, t === 2 ? MAT.cream : MAT.orange);
          tail = m4Mul(tail, m4Mul(m4Rx(-0.18), m4Ry(0.28 * Math.sin(phase - t * 0.6))));
        }
      };
    }

    /* ======================================================================
       PÉGASO — cavalo alado voando (galope no ar + asas douradas)
       ====================================================================== */
    function pegasoScene() {
      var G = {
        body: E(0.30, 0.30, 0.55, 18, 12),
        chest: E(0.26, 0.28, 0.26, 14, 10),
        neck: E(0.14, 0.30, 0.16, 12, 8),
        head: E(0.16, 0.15, 0.24, 14, 10),
        muzzle: E(0.11, 0.10, 0.16, 10, 8),
        ear: C(0.035, 0.12, 6),
        mane: C(0.05, 0.20, 7),
        legU: E(0.07, 0.16, 0.08, 10, 8),
        legL: E(0.055, 0.16, 0.06, 10, 8),
        hoof: E(0.07, 0.05, 0.08, 8, 6),
        tail: [C(0.07, 0.28, 7), C(0.055, 0.24, 7)],
        wingMem: geom(rawWingMembrane()),
        wingBones: geom(rawMerge([
          rawBone(0.00, 0.02, 0.50, 0.56, 0.048),
          rawBone(0.50, 0.56, 0.96, 0.68, 0.040),
          rawBone(0.96, 0.68, 1.30, 0.30, 0.030),
          rawBone(0.92, 0.62, 0.80, -0.20, 0.024),
          rawBone(0.60, 0.50, 0.10, -0.10, 0.020)
        ])),
        eye: E(0.03, 0.036, 0.02, 8, 6)
      };
      return function (phase) {
        var s1 = Math.sin(phase), s2 = Math.sin(phase - 0.8);
        var gallop = Math.sin(phase * 2);
        var bob = 0.06 * s2;
        var root = m4Mul(m4T(0, 0.05 + bob, 0), m4Mul(m4Ry(-0.20 + 0.05 * s1), m4Mul(m4Rx(-0.06 + 0.04 * gallop), m4S(1.0, 1.0, 1.0))));
        function part(g, l, mat) { drawGeom(g, m4Mul(root, l), mat); }
        part(G.body, m4Rx(0.03), MAT.white);
        part(G.chest, m4T(0, 0.02, 0.38), MAT.white);
        // Pescoço e cabeça
        var neck = m4Mul(root, m4Mul(m4T(0, 0.30, 0.42), m4Rx(-0.55 + 0.06 * gallop)));
        drawGeom(G.neck, neck, MAT.white);
        var head = m4Mul(neck, m4T(0, 0.26, 0.06));
        function hp(g, l, mat) { drawGeom(g, m4Mul(head, l), mat); }
        hp(G.head, m4Ident(), MAT.white);
        hp(G.muzzle, m4T(0, -0.03, 0.20), MAT.cream);
        [1, -1].forEach(function (sd) {
          hp(G.ear, m4Mul(m4T(sd * 0.07, 0.16, -0.02), m4Mul(m4Rz(-sd * 0.18), m4Rx(-0.1))), MAT.white);
          drawEye(head, sd, 0.09, 0.03, 0.14, 0.7, false);
        });
        // Crina dourada
        for (var mi = 0; mi < 4; mi++) {
          hp(G.mane, m4Mul(m4T(0, 0.10 - mi * 0.10, -0.12 - mi * 0.03), m4Mul(m4Rx(-0.7 - mi * 0.15), m4Rz(0.1 * Math.sin(phase + mi)))), MAT.gold);
        }
        // Patas em galope
        [[0.14, 0.28, 0], [-0.14, 0.28, Math.PI], [0.14, -0.30, Math.PI], [-0.14, -0.30, 0]].forEach(function (L) {
          var sw = Math.sin(phase * 2 + L[2]) * 0.6;
          part(G.legU, m4Mul(m4T(L[0], 0.24, L[1]), m4Rx(sw)), MAT.white);
          part(G.legL, m4Mul(m4T(L[0], 0.10, L[1] + Math.sin(sw) * 0.10), m4Rx(-sw * 0.8)), MAT.cream);
          part(G.hoof, m4T(L[0], 0.01, L[1] + Math.sin(sw) * 0.16), MAT.gold);
        });
        // Cauda
        [0, 1].forEach(function (i) {
          part(G.tail[i], m4Mul(m4T(0, 0.10 - i * 0.10, -0.55 - i * 0.06), m4Mul(m4Rx(-1.0 - i * 0.25), m4Ry(0.2 * Math.sin(phase - i)))), i ? MAT.cream : MAT.gold);
        });
        // Asas
        var flap = 0.10 + 0.45 * s1;
        [1, -1].forEach(function (sd) {
          var wm = m4Mul(root, m4Mul(m4T(sd * 0.22, 0.24, -0.12), m4Mul(m4S(sd, 1, 1), m4Mul(m4Ry(sd * 0.12), m4Rz(sd * flap)))));
          drawGeom(G.wingMem, wm, MAT.wingGold);
          drawGeom(G.wingBones, wm, MAT.gold);
        });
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

  /* ---------- Movimento extra do mascote dentro do card ---------- */
  var MOTION_CSS_ID = 'pet3d-motion-style';
  function injectMotionCss() {
    if (document.getElementById(MOTION_CSS_ID)) return;
    var css = [
      '@keyframes pet3d-motion-fly{0%,100%{transform:translate3d(0,0,0)}25%{transform:translate3d(-4px,-5px,0)}50%{transform:translate3d(4px,-8px,0)}75%{transform:translate3d(-3px,-3px,0)}}',
      '@keyframes pet3d-motion-walk{0%,100%{transform:translate3d(0,0,0)}25%{transform:translate3d(-9px,-1px,0)}75%{transform:translate3d(9px,-1px,0)}}',
      '@keyframes pet3d-motion-run{0%,100%{transform:translate3d(0,0,0)}25%{transform:translate3d(-7px,-2px,0)}50%{transform:translate3d(0,0,0)}75%{transform:translate3d(7px,-2px,0)}}',
      '@keyframes pet3d-motion-idle{0%,100%{transform:scale(1)}50%{transform:scale(1.07) translateY(-1px)}}',
      '@keyframes pet3d-motion-jump{0%,100%{transform:translateY(0) scaleY(1)}30%{transform:translateY(-7px) scaleY(1.05)}60%{transform:translateY(0) scaleY(0.95)}}',
      '@media (prefers-reduced-motion: reduce){.pet{animation:none!important;}}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = MOTION_CSS_ID;
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }
  var MOTION_ANIM = {
    fly: 'pet3d-motion-fly 3.6s ease-in-out infinite',
    walk: 'pet3d-motion-walk 2.8s ease-in-out infinite',
    run: 'pet3d-motion-run 1.1s ease-in-out infinite',
    idle: 'pet3d-motion-idle 2.8s ease-in-out infinite',
    jump: 'pet3d-motion-jump 1.2s ease-in-out infinite'
  };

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
    var motion = MOTION_ANIM[def.animation] || '';
    var css =
      '.pet--' + id + '{' +
        'background-image:url("' + url + '");' +
        'background-repeat:no-repeat;' +
        'background-size:calc(var(--pet-size,38px) * ' + def.frames + ') var(--pet-size,38px);' +
        'background-position:0 50%;' +
        'animation:pet3d-' + id + ' ' + def.duration + 'ms steps(' + def.frames + ') infinite' + (motion ? ', ' + motion : '') + ';' +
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
  var spriteMap = {};

  function generate(id) {
    var def = PET_DEFS[id];
    if (!def) return false;
    var cell = def.cell, frames = def.frames;
    var glCanvas = makeCanvas(cell, cell);
    var gl = null;
    try {
      gl = glCanvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
      if (!gl) gl = glCanvas.getContext('experimental-webgl', { alpha: true, antialias: true, preserveDrawingBuffer: true });
    } catch (err) { gl = null; }
    if (!gl) return false;
    var scene = buildScene(gl, id);
    var sheet = makeCanvas(cell * frames, cell);
    var ctx = sheet.getContext('2d');
    gl.viewport(0, 0, cell, cell);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, cell, cell);
    for (var i = 0; i < frames; i++) {
      var phase = (i / frames) * Math.PI * 2;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      scene.draw(phase);
      ctx.drawImage(glCanvas, i * cell, 0, cell, cell);
    }
    gl.disable(gl.SCISSOR_TEST);
    var url = sheet.toDataURL('image/png');
    if (!url || url.length < 200) return false;
    injectSpriteCss(id, def, url);
    spriteMap[id] = { url: url, frames: frames, cell: cell };
    readyMap[id] = true;
    try { document.documentElement.classList.add('pet3d-ready-' + id); } catch (eCls) { /* ok */ }
    try { gl.getExtension('WEBGL_lose_context') && gl.getExtension('WEBGL_lose_context').loseContext(); } catch (e) { /* ok */ }
    return true;
  }

  injectMotionCss();
  Object.keys(PET_DEFS).forEach(function (id) {
    injectFallbackCss(id, PET_DEFS[id]);
    try { generate(id); } catch (err) {
      readyMap[id] = false;
      if (window.console && console.warn) console.warn('Mascote 3D ' + id + ' indisponível, usando fallback:', err && err.message ? err.message : err);
    }
  });

  window.FANATIC_PETS = {
    defs: PET_DEFS,
    has: function (id) { return !!PET_DEFS[id]; },
    ready: function (id) { return !!(PET_DEFS[id] && readyMap[id]); },
    sprite: function (id) { return spriteMap[id] ? spriteMap[id].url : ''; }
  };
})();
