/* ==========================================================================
   FANATIC ARENA 2.0 — MASCOTES 3D
   Renderiza o mascote 3D uma única vez em uma folha de sprites (WebGL ->
   PNG transparente) e injeta o CSS da animação. Assim o ranking pode exibir
   vários mascotes animados sem abrir vários contextos WebGL nem pesar a página.
   Sem dependências externas e com fallback para navegadores sem WebGL.
   ========================================================================== */
(function () {
  'use strict';

  var PET_DEFS = {
    dragon3d: { name: 'Dragão 3D FANATIC', emoji: '🐉', animation: 'fly', frames: 20, cell: 144, duration: 1150 },
    // --- 10 novos mascotes abaixo ---
    fênix:      { name: 'Fênix 3D FANATIC', emoji: '🔥', animation: 'fly', frames: 18, cell: 128, duration: 1050 },
    lobo:       { name: 'Lobo 3D FANATIC', emoji: '🐺', animation: 'walk', frames: 15, cell: 100, duration: 900 },
    ursinho:    { name: 'Urso de Pelúcia 3D', emoji: '🧸', animation: 'idle', frames: 12, cell: 80, duration: 700 },
    elefante:   { name: 'Elefante 3D FANATIC', emoji: '🐘', animation: 'walk', frames: 16, cell: 110, duration: 950 },
    pinguim:    { name: 'Pinguim 3D FANATIC', emoji: '🐧', animation: 'walk', frames: 14, cell: 96, duration: 850 },
    gato:       { name: 'Gato 3D FANATIC', emoji: '😺', animation: 'idle', frames: 10, cell: 64, duration: 600 },
    ouriço:     { name: 'Ourinho 3D FANATIC', emoji: '🦔', animation: 'run', frames: 16, cell: 100, duration: 950 },
    coelho:     { name: 'Coelho 3D FANATIC', emoji: '🐰', animation: 'jump', frames: 12, cell: 72, duration: 750 },
    raposa:     { name: 'Ravena 3D FANATIC', emoji: '🦊', animation: 'fly', frames: 18, cell: 128, duration: 1050 },
    pegaso:     { name: 'Pégaso 3D FANATIC', emoji: '✨', animation: 'fly', frames: 20, cell: 144, duration: 1150 }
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
    '  float d1 = dot(N, L1);',
    '  float d2 = dot(N, L2);',
    '  if (uTwo > 0.5) { d1 = abs(d1); d2 = abs(d2); } else { d1 = max(d1, 0.0); d2 = max(d2, 0.0); }',
    '  float up = N.y * 0.5 + 0.5;',
    '  vec3 col = uColor * (0.24 + 0.11 * up + 0.80 * d1 + 0.20 * d2);',
    '  float rim = pow(1.0 - abs(dot(N, V)), 2.3);',
    '  col += rim * (0.30 * vec3(0.94, 0.80, 0.36) + 0.10 * vec3(0.28, 0.95, 0.36));',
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

  function buildScene(gl) {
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

    /* -- Materiais (verde FANATIC + dourado) -- */
    var MAT = {
      green: { c: [0.16, 0.56, 0.24], e: [0.0, 0.018, 0.006], s: 0.34, sh: 26, two: 0 },
      greenDark: { c: [0.095, 0.37, 0.17], e: [0.0, 0.01, 0.004], s: 0.28, sh: 22, two: 0 },
      greenLight: { c: [0.27, 0.68, 0.33], e: [0.0, 0.018, 0.006], s: 0.36, sh: 28, two: 0 },
      belly: { c: [0.86, 0.74, 0.43], e: [0.012, 0.008, 0.0], s: 0.22, sh: 18, two: 0 },
      gold: { c: [0.95, 0.79, 0.28], e: [0.06, 0.042, 0.007], s: 0.78, sh: 42, two: 0 },
      membrane: { c: [0.13, 0.54, 0.26], e: [0.006, 0.05, 0.016], s: 0.12, sh: 16, two: 1 },
      eye: { c: [1.0, 0.78, 0.22], e: [0.62, 0.36, 0.035], s: 0.3, sh: 24, two: 0 },
      dark: { c: [0.035, 0.03, 0.02], e: [0.0, 0.0, 0.0], s: 0.65, sh: 30, two: 0 },
      tooth: { c: [0.95, 0.93, 0.82], e: [0.025, 0.025, 0.02], s: 0.42, sh: 30, two: 0 }
    };

    /* -- Geometrias do dragão -- */
    var G = {
      torso: geom(rawEllipsoid(0.68, 0.55, 0.62, 22, 14)),
      belly: geom(rawEllipsoid(0.43, 0.40, 0.40, 18, 12)),
      chest: geom(rawEllipsoid(0.30, 0.28, 0.28, 16, 10)),
      neck: geom(rawEllipsoid(0.25, 0.35, 0.25, 16, 10)),
      skull: geom(rawEllipsoid(0.39, 0.33, 0.37, 20, 12)),
      snout: geom(rawEllipsoid(0.26, 0.20, 0.29, 18, 12)),
      jaw: geom(rawEllipsoid(0.23, 0.12, 0.25, 16, 10)),
      brow: geom(rawEllipsoid(0.14, 0.048, 0.09, 10, 7)),
      eye: geom(rawEllipsoid(0.075, 0.085, 0.055, 14, 10)),
      pupil: geom(rawEllipsoid(0.028, 0.056, 0.020, 10, 8)),
      nostril: geom(rawEllipsoid(0.026, 0.022, 0.018, 8, 6)),
      horn: geom(rawCone(0.10, 0.36, 10)),
      ear: geom(rawCone(0.07, 0.22, 9)),
      spike: geom(rawCone(0.085, 0.26, 9)),
      tooth: geom(rawCone(0.032, 0.13, 7)),
      arm: geom(rawEllipsoid(0.13, 0.22, 0.14, 14, 9)),
      hand: geom(rawEllipsoid(0.11, 0.10, 0.16, 12, 8)),
      thigh: geom(rawEllipsoid(0.17, 0.27, 0.20, 16, 10)),
      shin: geom(rawEllipsoid(0.12, 0.23, 0.13, 12, 8)),
      foot: geom(rawEllipsoid(0.11, 0.08, 0.18, 12, 8)),
      claw: geom(rawCone(0.042, 0.15, 8)),
      tail: [
        geom(rawEllipsoid(0.21, 0.19, 0.27, 16, 10)),
        geom(rawEllipsoid(0.18, 0.17, 0.25, 16, 10)),
        geom(rawEllipsoid(0.15, 0.14, 0.23, 14, 9)),
        geom(rawEllipsoid(0.12, 0.11, 0.21, 14, 9)),
        geom(rawEllipsoid(0.09, 0.085, 0.19, 12, 8))
      ],
      tailTip: geom(rawTransform(rawCone(0.15, 0.38, 8), m4Rx(-Math.PI / 2)))
    };

    /* -- Asas (membrana + ossos dourados), direita e esquerda -- */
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
    var wingLraw = rawBone; // mantém referência para clareza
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
    void wingLraw;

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

    var eye = [0.0, 0.34, 5.25];
    var viewProj = m4Mul(m4Perspective(36 * Math.PI / 180, 1, 0.1, 30), m4LookAt(eye, [0, 0.10, 0], [0, 1, 0]));
    gl.uniform3fv(loc.uCam, eye);
    gl.uniformMatrix4fv(loc.uViewProj, false, viewProj);

    function draw(phase) {
      var s1 = Math.sin(phase), s2 = Math.sin(phase - 0.9), s3 = Math.sin(phase + 0.5);
      var bob = 0.055 * s2;
      var root = m4Mul(m4T(0, 0.03 + bob, 0), m4Mul(
        m4Ry(-0.30 + 0.06 * s1),
        m4Mul(m4Rx(-0.05 + 0.035 * s3), m4S(0.92, 0.92, 0.92))
      ));
      var body = m4Mul(root, m4Mul(m4Rz(0.032 * s3), m4Ry(0.025 * s1)));

      function part(geom, local, mat) { drawGeom(geom, m4Mul(body, local), mat); }

      /* Corpo */
      part(G.torso, m4Rx(0.05), MAT.green);
      part(G.belly, m4Mul(m4T(0, -0.15, 0.25), m4Rx(-0.05)), MAT.belly);
      part(G.chest, m4Mul(m4T(0, 0.10, 0.42), m4S(1, 1, 0.8)), MAT.greenLight);
      part(G.neck, m4Mul(m4T(0, 0.40, 0.11), m4Rx(0.34)), MAT.green);
      part(G.belly, m4Mul(m4T(0, 0.32, 0.26), m4Mul(m4Rx(0.34), m4S(0.62, 0.72, 0.55))), MAT.belly);

      /* Espinhos do dorso */
      [[0, 0.50, -0.05, 0.9], [0, 0.43, -0.28, 0.82], [0, 0.28, -0.47, 0.72], [0, 0.09, -0.58, 0.6]].forEach(function (sp) {
        part(G.spike, m4Mul(m4T(sp[0], sp[1], sp[2]), m4Mul(m4Rx(-0.62), m4S(sp[3], sp[3], sp[3]))), MAT.gold);
      });

      /* Cabeça (pivot animado) */
      var head = m4Mul(body, m4Mul(
        m4T(0, 0.62, 0.17),
        m4Mul(m4Ry(0.10 * s3), m4Mul(m4Rx(-0.04 + 0.06 * s2), m4Rz(0.03 * s1)))
      ));
      function hp(geom, local, mat) { drawGeom(geom, m4Mul(head, local), mat); }
      hp(G.skull, m4T(0, 0.14, 0.05), MAT.green);
      hp(G.snout, m4T(0, 0.055, 0.33), MAT.green);
      hp(G.snout, m4Mul(m4T(0, 0.15, 0.27), m4S(0.72, 0.62, 0.85)), MAT.greenLight);
      hp(G.jaw, m4T(0, -0.09, 0.30), MAT.belly);
      hp(G.brow, m4Mul(m4T(0.20, 0.285, 0.29), m4Rz(-0.26)), MAT.greenDark);
      hp(G.brow, m4Mul(m4T(-0.20, 0.285, 0.29), m4Rz(0.26)), MAT.greenDark);
      /* Olhos e pupilas */
      [1, -1].forEach(function (sd) {
        hp(G.eye, m4T(sd * 0.215, 0.20, 0.325), MAT.eye);
        hp(G.pupil, m4Mul(m4T(sd * 0.263, 0.205, 0.362), m4Ry(sd * -0.45)), MAT.dark);
        hp(G.nostril, m4T(sd * 0.085, 0.115, 0.585), MAT.dark);
        /* Chifres dourados */
        hp(G.horn, m4Mul(m4T(sd * 0.20, 0.35, 0.04), m4Mul(m4Rz(-sd * 0.30), m4Rx(-0.55))), MAT.gold);
        hp(G.ear, m4Mul(m4T(sd * 0.31, 0.24, 0.06), m4Mul(m4Rz(-sd * 0.95), m4Rx(-0.25))), MAT.gold);
        /* Presas */
        hp(G.tooth, m4Mul(m4T(sd * 0.115, -0.045, 0.50), m4Rx(Math.PI - 0.12)), MAT.tooth);
      });

      /* Asas batendo */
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

      /* Pernas (leve balanço) */
      var legSwing = 0.10 * Math.sin(phase - 0.5);
      [1, -1].forEach(function (sd) {
        /* Dianteiras */
        part(G.arm, m4Mul(m4T(sd * 0.34, -0.22, 0.22), m4Mul(m4Rx(-0.35 + legSwing), m4Rz(sd * 0.22))), MAT.green);
        part(G.hand, m4Mul(m4T(sd * 0.39, -0.44, 0.35), m4Mul(m4Rx(-0.5 + legSwing), m4Rz(sd * 0.18))), MAT.greenLight);
        [0.10, -0.07].forEach(function (off) {
          part(G.claw, m4Mul(m4T(sd * 0.39 + off, -0.52, 0.47), m4Mul(m4Rx(-2.25 + legSwing), m4Rz(sd * 0.1))), MAT.gold);
        });
        /* Traseiras */
        part(G.thigh, m4Mul(m4T(sd * 0.38, -0.14, -0.18), m4Mul(m4Rx(0.32 - legSwing * 0.5), m4Rz(sd * 0.18))), MAT.green);
        part(G.shin, m4Mul(m4T(sd * 0.43, -0.39, -0.10), m4Mul(m4Rx(0.50 - legSwing * 0.7), m4Rz(sd * 0.10))), MAT.green);
        part(G.foot, m4Mul(m4T(sd * 0.45, -0.60, 0.02), m4Mul(m4Rx(0.28), m4Rz(sd * 0.10))), MAT.greenLight);
        [0.09, -0.08].forEach(function (off) {
          part(G.claw, m4Mul(m4T(sd * 0.45 + off, -0.66, 0.15), m4Mul(m4Rx(-2.05), m4Rz(sd * 0.1))), MAT.gold);
        });
      });

      /* Cauda articulada */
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
    }

    return { draw: draw };
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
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
        'animation:pet3d-' + id + ' ' + def.duration + 'ms steps(' + def.frames + ') infinite;' +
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
    var scene = buildScene(gl);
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

  Object.keys(PET_DEFS).forEach(function (id) {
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
