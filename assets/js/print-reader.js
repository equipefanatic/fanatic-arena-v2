/* Leitor do placar do Point Blank, gratuito e no próprio navegador (Tesseract).
   Lê só as áreas fixas da tela de pontuação (proporção 1680×1050) e devolve
   os campos para a conferência automática. Não inventa valores: o que não
   for legível vira alerta e a partida segue para o ADM. */
(function () {
  var ROWS_Y = [0.4076, 0.4524, 0.4962, 0.5410, 0.5848];
  var ROW_HALF = 0.021;
  var BOX = {
    nameL: [0.140, 0.275], nameR: [0.548, 0.681],
    kadL: [0.275, 0.348], kadR: [0.679, 0.751],
    scoreL: [0.330, 0.369], scoreR: [0.637, 0.667], scoreY: [0.171, 0.238],
    map: [0.464, 0.539], mapY: [0.200, 0.227],
    banner: [0.440, 0.560], bannerY: [0.838, 0.910]
  };

  function lev(a, b) {
    var m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur.slice();
    }
    return prev[n];
  }

  function normKey(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  }

  /* Só aceita um nick cadastrado se for claramente o mais parecido (sem empate). */
  function matchName(text, names) {
    var k = normKey(text);
    if (k.length < 3) return null;
    var best = null, bestD = 99, second = 99;
    names.forEach(function (n) {
      var d = lev(k, normKey(n));
      if (d < bestD) { second = bestD; bestD = d; best = n; }
      else if (d < second) second = d;
    });
    if (!best) return null;
    var lim = Math.max(0, Math.floor(normKey(best).length / 5));
    return bestD <= lim && bestD < second ? best : null;
  }

  function matchMap(text, maps) {
    var k = normKey(text);
    if (k.length < 4) return null;
    var best = null, bestD = 99;
    (maps || []).forEach(function (m) {
      var d = lev(k, normKey(m));
      if (d < bestD) { bestD = d; best = m; }
    });
    return best && bestD <= Math.max(1, Math.floor(normKey(best).length / 4)) ? best : null;
  }

  function hasTag(text) {
    return /F\s*N\s*T\s*C|FANAT/i.test(String(text || ''));
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('imagem inválida')); };
      img.src = src;
    });
  }

  /* Recorta uma área (frações da imagem), amplia e deixa texto claro em preto sobre branco. */
  function crop(img, box, yBox, scale, threshold) {
    var W = img.width, H = img.height;
    var x = Math.round(box[0] * W), y = Math.round(yBox[0] * H);
    var w = Math.max(1, Math.round((box[1] - box[0]) * W));
    var h = Math.max(1, Math.round((yBox[1] - yBox[0]) * H));
    var c = document.createElement('canvas');
    c.width = w * scale; c.height = h * scale;
    var ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
    var d = ctx.getImageData(0, 0, c.width, c.height), p = d.data;
    for (var i = 0; i < p.length; i += 4) {
      var g = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2];
      var v = g > threshold ? 0 : 255;
      p[i] = p[i + 1] = p[i + 2] = v;
    }
    ctx.putImageData(d, 0, 0);
    return c;
  }

  function ocr(worker, canvas, psm, whitelist) {
    return worker.setParameters({ tessedit_pageseg_mode: String(psm), tessedit_char_whitelist: whitelist || '' })
      .then(function () { return worker.recognize(canvas); })
      .then(function (r) { return String((r && r.data && r.data.text) || '').trim(); });
  }

  function rowBox(i) { return [ROWS_Y[i] - ROW_HALF, ROWS_Y[i] + ROW_HALF]; }

  /* Lê o print e devolve { fields, issues } (fields no formato de buildServerAnalysis). */
  function read(src, opts) {
    opts = opts || {};
    var names = opts.nicks || [];
    var maps = opts.maps || [];
    if (!window.Tesseract) return Promise.reject(new Error('OCR indisponível'));
    return loadImage(src).then(function (img) {
      var issues = [];
      if (Math.abs(img.width / img.height - 1.6) > 0.05) {
        issues.push('Print fora do padrão da tela de pontuação (1680×1050)');
      }
      var rows = [], worker = null, out = {};
      return window.Tesseract.createWorker('eng').then(function (w) {
        worker = w;
        var chain = Promise.resolve();
        for (var i = 0; i < ROWS_Y.length; i++) {
          (function (idx) {
            chain = chain.then(function () {
              return ocr(worker, crop(img, BOX.nameL, rowBox(idx), 3, 150), 7, '').then(function (t) { rows.push({ side: 'left', idx: idx, name: t }); });
            }).then(function () {
              return ocr(worker, crop(img, BOX.nameR, rowBox(idx), 3, 150), 7, '').then(function (t) { rows.push({ side: 'right', idx: idx, name: t }); });
            }).then(function () {
              var l = rows[rows.length - 2], r = rows[rows.length - 1];
              return ocr(worker, crop(img, BOX.kadL, rowBox(idx), 3, 110), 7, '0123456789/ ').then(function (t) { l.kad = t; });
            }).then(function () {
              var r = rows[rows.length - 1];
              return ocr(worker, crop(img, BOX.kadR, rowBox(idx), 3, 110), 7, '0123456789/ ').then(function (t) { r.kad = t; });
            });
          })(i);
        }
        chain = chain.then(function () { return ocr(worker, crop(img, BOX.scoreL, BOX.scoreY, 3, 110), 7, '0123456789'); })
          .then(function (t) { out.scoreL = t; })
          .then(function () { return ocr(worker, crop(img, BOX.scoreR, BOX.scoreY, 3, 110), 7, '0123456789'); })
          .then(function (t) { out.scoreR = t; })
          .then(function () { return ocr(worker, crop(img, BOX.map, BOX.mapY, 3, 150), 7, ''); })
          .then(function (t) { out.map = t; })
          .then(function () { return ocr(worker, crop(img, BOX.banner, BOX.bannerY, 2, 200), 6, ''); })
          .then(function (t) { out.banner = t; });
        return chain;
      }).finally(function () { if (worker) worker.terminate().catch(function () { }); })
        .then(function () { return analyse(rows, out, names, maps, issues); });
    });
  }

  function analyse(rows, out, names, maps, issues) {
    var sides = { left: [], right: [] };
    rows.forEach(function (r) {
      var t = String(r.name || '').replace(/[^A-Za-z0-9_.\[\]\-À-ÿ ]/g, '').trim();
      if (normKey(t).length < 3) return;
      var nick = matchName(t, names);
      sides[r.side].push({ idx: r.idx, read: t, nick: nick, tag: hasTag(t), kad: r.kad });
    });
    var score = function (list) { return list.filter(function (p) { return p.nick || p.tag; }).length; };
    var sl = score(sides.left), sr = score(sides.right);
    var fanSide = sl > sr ? 'left' : (sr > sl ? 'right' : null);
    if (!fanSide) {
      issues.push('Não foi possível identificar a equipe FANATIC no print');
      return { fields: { map: null, result: null, scoreFanatic: null, scoreEnemy: null, teamSize: 0, enemySize: 0, side: null, players: [], extraIssues: issues }, issues: issues };
    }
    var enemySide = fanSide === 'left' ? 'right' : 'left';
    var fanList = sides[fanSide];
    var players = [];
    var seen = {};
    fanList.forEach(function (p) {
      if (!p.nick && !p.tag) { issues.push('Jogador não reconhecido na equipe: ' + p.read); return; }
      var n = (p.kad || '').match(/\d+/g) || [];
      if (n.length !== 3) { issues.push('K/A/D ilegível: ' + p.read); return; }
      var nick = p.nick || p.read;
      if (!p.nick) issues.push('Nick não cadastrado: ' + p.read);
      if (seen[nick]) { issues.push('Jogador repetido no placar: ' + nick); return; }
      seen[nick] = true;
      players.push({
        nick: nick,
        kills: parseInt(n[0], 10), assists: parseInt(n[1], 10), deaths: parseInt(n[2], 10),
        objectives: null, headshots: null, damage: null, patente: null
      });
    });
    if (!players.length) issues.push('Nenhum jogador FANATIC reconhecido');

    var banner = normKey(out.banner);
    var winner = /vermel/.test(banner) ? 'left' : (/azul/.test(banner) ? 'right' : null);
    var sL = parseInt(String(out.scoreL || '').replace(/\D/g, ''), 10);
    var sR = parseInt(String(out.scoreR || '').replace(/\D/g, ''), 10);
    if (!isFinite(sL) || !isFinite(sR)) { sL = null; sR = null; }
    if (sL !== null && sL !== sR) {
      var byScore = sL > sR ? 'left' : 'right';
      if (winner && winner !== byScore) issues.push('Placar e vencedor não batem');
      if (!winner) winner = byScore;
    }
    if (!winner) issues.push('Resultado não identificado no banner');
    var result = winner ? (winner === fanSide ? 'win' : 'loss') : null;
    var mapName = matchMap(out.map, maps);
    var fanScore = sL === null ? null : (fanSide === 'left' ? sL : sR);
    var enemyScore = sL === null ? null : (fanSide === 'left' ? sR : sL);

    var fields = {
      map: mapName,
      result: result,
      scoreFanatic: fanScore,
      scoreEnemy: enemyScore,
      teamSize: players.length,
      enemySize: sides[enemySide].length,
      side: fanSide,
      players: players,
      extraIssues: issues
    };
    return { fields: fields, issues: issues };
  }

  window.FANATIC_READER = { read: read, matchName: matchName, lev: lev };
})();
