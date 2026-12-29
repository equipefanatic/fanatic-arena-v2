'use strict';
/* ==========================================================================
   IA FANATIC — motor próprio de decisão + arquivo de treino
   --------------------------------------------------------------------------
   1) decidePrint(fields): recebe a leitura do placar (campos estruturados)
      e decide sozinho: "approve" (aprovar), "reject" (recusar) ou "review"
      (mandar para conferência em caso raro de contradição).
      Regras do clã: basta resultado (vitória/derrota), membros FANATIC
      (brasão/TAG) e ordem/colocação. K/D/A, objetivos, headshot, dano e mapa
      NÃO bloqueiam a aprovação.
   2) Arquivo de treino (tabela ai_training): guarda a imagem do print, a
      leitura, a decisão da IA e o rótulo final dado pelo ADM/Auxiliar
      (aprovada / recusada / corrigida). Serve para aprender com as correções
      e, quando houver exemplos suficientes, treinar o modelo exclusivo.
   ========================================================================== */

const AI_ENGINE = 'fanatic-ai-1';

function normText(v) {
  return String(v == null ? '' : v).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim();
}
function normKey(v) {
  return normText(v).toLowerCase().replace(/[^a-z0-9]/g, '');
}
/* Só memoriza um apelido quando a leitura parece ser o MESMO nick (erro de
   OCR, variação de caixa/TAG). Nunca aprende um nome diferente como se fosse
   de um membro da FANATIC e nunca transforma um membro real em outro membro
   (ex.: NeghajuFNTC → GeerenteFANATIC). knownKeys: nicks conhecidos do clã. */
function safeLearnedAlias(read, matched, knownKeys) {
  const a = normKey(read), b = normKey(matched);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length < 3 || b.length < 3) return false;
  const known = (knownKeys && typeof knownKeys === 'object') ? knownKeys : null;
  if (known) {
    if (known[a] && known[b]) return false;
    if (known[a]) return false;
    if (!known[b]) return false;
  }
  if (a.indexOf(b) !== -1 || b.indexOf(a) !== -1) return true;
  const minL = Math.min(a.length, b.length);
  let p = 0; while (p < minL && a[p] === b[p]) p++;
  if (p >= 4) return true;
  let sfx = 0; while (sfx < minL && a[a.length - 1 - sfx] === b[b.length - 1 - sfx]) sfx++;
  if (sfx >= 4) return true;
  // distância de edição pequena (erro de leitura)
  const m = a.length, n = b.length;
  const prev = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    let diag = prev[0]; prev[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  const dist = prev[n];
  return dist <= 2 && dist <= Math.floor(Math.max(m, n) * 0.22);
}
function cleanSide(v) {
  const s = normText(v).toLowerCase();
  if (!s) return null;
  if (['left', 'esquerda', 'red', 'vermelho', 'fr'].indexOf(s) !== -1) return 'left';
  if (['right', 'direita', 'blue', 'azul', 'ct'].indexOf(s) !== -1) return 'right';
  return null;
}
function numOrNull(v) {
  const n = Number(v);
  return v === null || v === undefined || v === '' || !isFinite(n) ? null : n;
}
function isTrue(v) {
  return v === true || v === 'true' || v === 1 || v === '1';
}
function isFalse(v) {
  return v === false || v === 'false' || v === 0 || v === '0';
}

/* ---------- Motor de decisão ---------- */
function decidePrint(fields, opts) {
  opts = opts || {};
  fields = (fields && typeof fields === 'object' && !Array.isArray(fields)) ? fields : {};
  const rejectReasons = [];
  const reviewReasons = [];
  const checks = {};

  // 1) É realmente uma tela de placar final do Point Blank?
  if (isFalse(fields.isScoreboard)) {
    rejectReasons.push('A imagem não é um placar final do Point Blank.');
    checks.isScoreboard = false;
  } else {
    checks.isScoreboard = fields.isScoreboard === undefined ? null : true;
  }

  // 2) Membros FANATIC identificados (brasão/TAG) na ordem do placar.
  const rawPlayers = Array.isArray(fields.players) ? fields.players : [];
  const players = rawPlayers.map(function (p) {
    p = p || {};
    const nick = String(p.nick == null ? '' : p.nick).replace(/\s+/g, ' ').trim().slice(0, 60);
    return nick ? { nick: nick, crest: isTrue(p.hasClanCrest) && !isFalse(p.hasClanCrest) } : null;
  }).filter(Boolean);
  checks.playerCount = players.length;

  if (!players.length) {
    reviewReasons.push('Não consegui confirmar os jogadores FANATIC no placar (brasão/TAG) — conferir.');
  } else if (players.length > 8) {
    reviewReasons.push('Mais de 8 jogadores FANATIC no placar — conferir.');
  }

  // Nicks repetidos na mesma leitura = leitura suspeita/duplicada → conferir
  // (não recusar sozinho, para não perder partida boa por erro de leitura).
  const seen = {};
  const dups = [];
  players.forEach(function (p) {
    const k = normKey(p.nick);
    if (!k) return;
    if (seen[k]) dups.push(p.nick);
    seen[k] = true;
  });
  if (dups.length) {
    reviewReasons.push('Jogador repetido no placar: ' + dups[0] + ' — conferir.');
  }

  // 3) Resultado (vitória/derrota) — essencial. Usa a mesma coerência do
  //    cliente: lado do brasão + vencedor/placar.
  const side = cleanSide(fields.side || fields.fanaticSide);
  const winnerSide = cleanSide(fields.winnerSide || fields.winner);
  const left = numOrNull(fields.leftScore);
  const right = numOrNull(fields.rightScore);
  let scoreFanatic = numOrNull(fields.scoreFanatic);
  let scoreEnemy = numOrNull(fields.scoreEnemy);
  if (side && left !== null && right !== null) {
    scoreFanatic = side === 'left' ? left : right;
    scoreEnemy = side === 'left' ? right : left;
  }
  let result = (fields.result === 'win' || fields.result === 'loss') ? fields.result : null;
  if (side && winnerSide) {
    result = winnerSide === side ? 'win' : 'loss';
  } else if (result && side && (scoreFanatic !== null && scoreEnemy !== null) && scoreFanatic !== scoreEnemy) {
    // mantém o resultado declarado; a coerência com o placar é checada abaixo
  } else if (!result && scoreFanatic !== null && scoreEnemy !== null && scoreFanatic !== scoreEnemy) {
    result = scoreFanatic > scoreEnemy ? 'win' : 'loss';
  }
  checks.result = result;
  checks.side = side;
  checks.scoreFanatic = scoreFanatic;
  checks.scoreEnemy = scoreEnemy;

  if (!result) {
    reviewReasons.push('Resultado (vitória/derrota) não identificado no placar — conferir.');
  } else if (scoreFanatic !== null && scoreEnemy !== null) {
    if (scoreFanatic === scoreEnemy) {
      reviewReasons.push('Placar ' + scoreFanatic + ' × ' + scoreEnemy + ' (empate) não define vitória/derrota — conferir.');
    } else if (result === 'win' && scoreFanatic < scoreEnemy) {
      reviewReasons.push('Resultado (vitória) e placar (' + scoreFanatic + ' × ' + scoreEnemy + ') se contradizem — conferir.');
    } else if (result === 'loss' && scoreFanatic > scoreEnemy) {
      reviewReasons.push('Resultado (derrota) e placar (' + scoreFanatic + ' × ' + scoreEnemy + ') se contradizem — conferir.');
    }
  }

  // 4) Decisão final
  let decision = 'approve';
  let confidence = 0;
  let reasons = [];
  if (rejectReasons.length) {
    decision = 'reject';
    confidence = 0;
    reasons = rejectReasons;
  } else if (reviewReasons.length) {
    decision = 'review';
    confidence = 55;
    reasons = reviewReasons;
  } else {
    decision = 'approve';
    confidence = 50; // membros
    confidence += 35; // resultado
    if (scoreFanatic !== null && scoreEnemy !== null) confidence += 10;
    if (fields.map && String(fields.map).trim()) confidence += 5;
    if (side) confidence += 5;
    if (confidence > 100) confidence = 100;
    reasons = ['Leitura validada pela IA FANATIC: ' + players.length + ' jogador' + (players.length === 1 ? '' : 'es') +
      ' FANATIC • ' + (result === 'win' ? 'vitória' : 'derrota') +
      (scoreFanatic !== null && scoreEnemy !== null ? ' • ' + scoreFanatic + ' × ' + scoreEnemy : '') + '.'];
  }
  void opts;
  return {
    engine: AI_ENGINE,
    decision: decision,
    verdict: decision === 'approve' ? 'aprovada' : (decision === 'reject' ? 'recusada' : 'revisar'),
    confidence: confidence,
    reasons: reasons,
    checks: checks,
    at: Date.now()
  };
}

/* ---------- Arquivo de treino (ai_training) ---------- */
let tableReady = false;
async function ensureTrainingTable(sql) {
  if (tableReady) return;
  try {
    await sql`create table if not exists ai_training (
      print_id text primary key,
      image text,
      sig text,
      label text,
      fields jsonb,
      decision jsonb,
      meta jsonb,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`;
    tableReady = true;
  } catch (e) { /* segue sem a tabela */ }
}

function jsonOrNull(v) {
  return v === undefined || v === null ? null : JSON.stringify(v);
}

async function saveTrainingSample(sql, row) {
  try {
    await ensureTrainingTable(sql);
    row = row || {};
    const id = String(row.printId || '').trim().slice(0, 80);
    if (!id) return false;
    const image = (typeof row.image === 'string' && /^data:image\/(png|jpeg|jpg|webp);base64,/.test(row.image)) ? row.image : null;
    await sql`
      insert into ai_training (print_id, image, sig, label, fields, decision, meta, updated_at)
      values (
        ${id}, ${image}, ${row.sig ? String(row.sig).slice(0, 80) : null},
        ${row.label ? String(row.label).slice(0, 40) : null},
        ${jsonOrNull(row.fields)}::jsonb, ${jsonOrNull(row.decision)}::jsonb, ${jsonOrNull(row.meta)}::jsonb, now()
      )
      on conflict (print_id) do update set
        image = coalesce(excluded.image, ai_training.image),
        sig = coalesce(excluded.sig, ai_training.sig),
        label = coalesce(excluded.label, ai_training.label),
        fields = coalesce(excluded.fields, ai_training.fields),
        decision = coalesce(excluded.decision, ai_training.decision),
        meta = coalesce(excluded.meta, ai_training.meta),
        updated_at = now()`;
    return true;
  } catch (e) { return false; }
}

/* Decisão da IA para um print: usa a decisão gravada no envio ou reaplica o
   motor nas mesmas regras sobre a leitura salva (para os prints antigos). */
function decisionForTraining(p) {
  if (!p) return null;
  if (p.aiVerdict && typeof p.aiVerdict === 'object') return p.aiVerdict;
  const a = p.analysis || {};
  if (!a.fields && !(Array.isArray(a.players) && a.players.length)) return null;
  const f = a.fields || {};
  const players = (Array.isArray(a.players) ? a.players : [])
    .filter(function (pl) { return pl && pl.matchedNick; })
    .map(function (pl) { return { nick: pl.matchedNick, hasClanCrest: !!pl.hasClanCrest }; });
  const d = decidePrint(Object.assign({}, f, {
    players: players,
    side: f.side || null, result: f.result || null,
    scoreFanatic: f.scoreFanatic != null ? f.scoreFanatic : null,
    scoreEnemy: f.scoreEnemy != null ? f.scoreEnemy : null,
    leftScore: f.leftScore != null ? f.leftScore : null,
    rightScore: f.rightScore != null ? f.rightScore : null,
    winnerSide: f.winnerSide || null
  }));
  return Object.assign({}, d, { backfilled: true });
}

/* Atualiza só o rótulo/leitura/decisão de um print já existente no arquivo de
   treino (mantém a imagem gravada no envio). Se o print ainda não tem linha
   no arquivo, não cria registro sem imagem. */
async function saveTrainingLabelForPrint(sql, p) {
  try {
    if (!p || !p.id) return false;
    await ensureTrainingTable(sql);
    const id = String(p.id).slice(0, 60);
    const a = p.analysis || {};
    const fieldsJson = JSON.stringify({ fields: a.fields || {}, players: a.players || [], signature: a.signature || null, source: a.source || null });
    const metaJson = JSON.stringify(metaForPrint(p));
    const decisionObj = decisionForTraining(p);
    const decisionJson = decisionObj ? JSON.stringify(decisionObj) : null;
    const label = labelForPrint(p);
    const r = await sql`
      update ai_training set
        label = ${label},
        fields = ${fieldsJson}::jsonb,
        decision = coalesce(${decisionJson}::jsonb, decision),
        meta = ${metaJson}::jsonb,
        updated_at = now()
      where print_id = ${id}
      returning print_id`;
    return !!(r && r.length);
  } catch (e) { return false; }
}

function labelForPrint(p) {
  if (!p) return 'pendente';
  if (p.status === 'approved') return p.correctedAt ? 'corrigida' : 'aprovada';
  if (p.status === 'rejected') return 'recusada';
  if (p.status === 'processing') return 'processando';
  return 'pendente';
}

function metaForPrint(p) {
  if (!p) return {};
  const a = p.analysis || {};
  const f = a.fields || {};
  return {
    label: labelForPrint(p),
    status: p.status || null,
    owner: p.owner || null,
    at: p.at || null,
    approvedAt: p.approvedAt || null,
    reviewedAt: p.reviewedAt || null,
    correctedAt: p.correctedAt || null,
    correctedBy: p.correctedBy || null,
    rejectNote: p.rejectNote || null,
    statusNote: p.statusNote || null,
    review: p.review || null,
    awards: p.awards || [],
    fgAmount: p.fgAmount || 0,
    signature: a.signature || null,
    imageSig: p.imageSig || null,
    fields: f,
    players: a.players || [],
    aiVerdict: p.aiVerdict || null,
    labelSource: p.review ? (p.review.by || 'ADM') : (p.correctedBy || null)
  };
}

/* Sincroniza o arquivo de treino com o estado atual: copia fotos que ainda
   estão em print_images, atualiza leitura/decisão e grava o rótulo final
   (aprovada / recusada / corrigida / pendente). Deve rodar ANTES da limpeza
   das fotos públicas com mais de 48h. */
async function syncTrainingFromSite(sql, siteData, opts) {
  opts = opts || {};
  try {
    await ensureTrainingTable(sql);
    const list = Array.isArray(siteData && siteData.matchPrints) ? siteData.matchPrints : [];
    const maxImages = Math.max(1, Math.min(500, Number(opts.maxImages) || 200));
    let imgMap = {};
    try {
      const rows = await sql`select id, image from print_images order by updated_at desc limit ${maxImages}`;
      rows.forEach(function (r) {
        if (r && r.id && r.image) imgMap[String(r.id).slice(0, 60)] = r.image;
      });
    } catch (eImg) { /* tabela pode não existir ainda */ }
    let existingMap = {};
    try {
      const rows = await sql`select print_id, label from ai_training limit 2000`;
      rows.forEach(function (r) { if (r && r.print_id) existingMap[String(r.print_id)] = r.label || ''; });
    } catch (eEx) { /* segue */ }

    let inserted = 0, updated = 0;
    const seen = {};
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p || !p.id) continue;
      const id = String(p.id).slice(0, 60);
      if (seen[id]) continue;
      seen[id] = true;
      const image = imgMap[id] || null;
      const hasExisting = Object.prototype.hasOwnProperty.call(existingMap, id);
      if (!image && !hasExisting) continue; // sem foto e sem registro prévio: nada a guardar
      const a = p.analysis || {};
      const fields = { fields: a.fields || {}, players: a.players || [], signature: a.signature || null, source: a.source || null };
      const decision = decisionForTraining(p);
      const label = labelForPrint(p);
      await saveTrainingSample(sql, {
        printId: id, image: image, sig: p.serverSig || a.signature || null,
        label: label, fields: fields, decision: decision,
        meta: metaForPrint(p)
      });
      if (hasExisting) updated++; else inserted++;
    }
    return { ok: true, total: Object.keys(seen).length, inserted: inserted, updated: updated };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

let runsEnsured = false;
async function ensureRunsTable(sql) {
  if (runsEnsured) return;
  try {
    await sql`create table if not exists ai_training_runs (
      id serial primary key,
      at timestamptz not null default now(),
      by_nick text,
      count int not null default 0,
      summary jsonb
    )`;
    runsEnsured = true;
  } catch (e) { /* segue sem histórico */ }
}

/* Rodada de aprendizado: recebe vários prints selecionados pelo ADM e grava/
   reforça no arquivo de treino a imagem + leitura + decisão + rótulo, aprende
   correções de nick e registra a rodada. Quanto mais prints, mais exemplos. */
async function learnFromPrints(sql, siteData, ids, byNick) {
  try {
    await ensureTrainingTable(sql);
    await ensureRunsTable(sql);
    const list = Array.isArray(siteData && siteData.matchPrints) ? siteData.matchPrints : [];
    const byId = {};
    list.forEach(function (p) { if (p && p.id) byId[String(p.id)] = p; });
    const wanted = (Array.isArray(ids) ? ids : []).map(function (x) { return String(x || '').trim().slice(0, 60); }).filter(Boolean).slice(0, 120);
    let imgMap = {};
    let existing = {};
    if (wanted.length) {
      try {
        const rows = await sql`select id, image from print_images where id in (select jsonb_array_elements_text(${JSON.stringify(wanted)}::jsonb))`;
        rows.forEach(function (r) { if (r && r.id && r.image) imgMap[String(r.id)] = r.image; });
      } catch (eImg) { /* segue */ }
      try {
        const rows = await sql`select print_id from ai_training where print_id in (select jsonb_array_elements_text(${JSON.stringify(wanted)}::jsonb))`;
        rows.forEach(function (r) { if (r && r.print_id) existing[String(r.print_id)] = true; });
      } catch (eEx) { /* segue */ }
    }
    const aliases = {};
    // Nicks conhecidos do clã (nunca podem virar apelido de outro membro).
    const knownKeys = {};
    (function () {
      const memObj = (siteData && siteData.adminData && siteData.adminData.members && typeof siteData.adminData.members === 'object' && !Array.isArray(siteData.adminData.members)) ? siteData.adminData.members : {};
      Object.keys(memObj).forEach(function (k) {
        const row = memObj[k];
        if (!row || row._deleted) return;
        const k1 = normKey(k); if (k1) knownKeys[k1] = true;
        if (row.nick) { const k2 = normKey(row.nick); if (k2) knownKeys[k2] = true; }
      });
    })();
    const summary = { requested: wanted.length, used: 0, withImage: 0, skipped: 0, labels: {}, agreements: { correct: 0, wrong: 0, corrected: 0 }, learnedAliases: 0 };
    const usedIds = [];
    for (let i = 0; i < wanted.length; i++) {
      const id = wanted[i];
      const p = byId[id];
      if (!p) { summary.skipped++; continue; }
      const image = imgMap[id] || null;
      if (!image && !existing[id]) { summary.skipped++; continue; }
      const a = p.analysis || {};
      const fields = { fields: a.fields || {}, players: a.players || [], signature: a.signature || null, source: a.source || null };
      const decision = decisionForTraining(p);
      const label = labelForPrint(p);
      const meta = metaForPrint(p);
      meta.learnedAt = Date.now();
      meta.learnedBy = byNick || null;
      await saveTrainingSample(sql, {
        printId: id, image: image, sig: p.serverSig || a.signature || null,
        label: label, fields: fields, decision: decision, meta: meta
      });
      usedIds.push(id);
      summary.used++;
      if (image) summary.withImage++;
      if (label) summary.labels[label] = (summary.labels[label] || 0) + 1;
      const dv = decision && decision.decision ? decision.decision : '';
      if ((label === 'aprovada' && dv === 'approve') || (label === 'recusada' && dv === 'reject')) summary.agreements.correct++;
      else if (label === 'corrigida') summary.agreements.corrected++;
      else if (label === 'aprovada' || label === 'recusada') summary.agreements.wrong++;
      // Aprende correções de nick: leitura (IA/OCR) → nick final reconhecido.
      (Array.isArray(a.players) ? a.players : []).forEach(function (pl) {
        if (!pl) return;
        const mNick = String(pl.matchedNick || '').trim();
        const rNick = String(pl.readNick || '').trim();
        if (mNick && rNick && rNick.toLowerCase() !== mNick.toLowerCase() && rNick.length <= 40 && mNick.length <= 60 && safeLearnedAlias(rNick, mNick, knownKeys)) {
          aliases[rNick] = mNick;
        }
      });
    }
    summary.learnedAliases = Object.keys(aliases).length;
    let aliasesMerged = 0;
    if (summary.learnedAliases) {
      try {
        await sql`
          update site_state set
            data = jsonb_set(data, '{learning,nickAliases}',
              coalesce(data->'learning'->'nickAliases', '{}'::jsonb) || ${JSON.stringify(aliases)}::jsonb, true),
            updated_at = now()
          where id = 1`;
        aliasesMerged = summary.learnedAliases;
      } catch (eAlias) { /* segue */ }
    }
    let runRow = null;
    try {
      runRow = (await sql`
        insert into ai_training_runs (by_nick, count, summary)
        values (${String(byNick || '').slice(0, 60)}, ${summary.used}, ${JSON.stringify(summary)}::jsonb)
        returning id, at`)[0];
    } catch (eRun) { /* segue */ }
    return {
      ok: true, runId: runRow ? runRow.id : null, at: runRow ? runRow.at : new Date().toISOString(),
      summary: summary, learnedAliases: aliases, usedIds: usedIds, aliasesMerged: aliasesMerged
    };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

async function trainingStats(sql) {
  try {
    await ensureTrainingTable(sql);
    const GOAL = 300;
    const totalRow = (await sql`select count(*)::int as total, count(image)::int as with_image from ai_training`)[0] || {};
    const labelRows = await sql`select coalesce(label, 'sem_rotulo') as label, count(*)::int as n from ai_training group by coalesce(label, 'sem_rotulo')`;
    const labels = {};
    labelRows.forEach(function (r) { if (r && r.label) labels[r.label] = Number(r.n) || 0; });
    // Conta como decisão do motor somente as tomadas na hora do envio (as
    // recalculadas depois nos prints antigos ficam como leitura/treino).
    const decisionRows = await sql`
      select coalesce(decision->>'decision', 'sem_decisao') as d, count(*)::int as n
      from ai_training
      where decision is null or coalesce(decision->>'backfilled', 'false') <> 'true'
      group by coalesce(decision->>'decision', 'sem_decisao')`;
    const decisions = {};
    decisionRows.forEach(function (r) { if (r && r.d) decisions[r.d] = Number(r.n) || 0; });
    const withImage = Number(totalRow.with_image) || 0;
    const labeled = (Number(labels.aprovada) || 0) + (Number(labels.recusada) || 0) + (Number(labels.corrigida) || 0);

    // Acerto da IA FANATIC comparado com o rótulo final do ADM/Auxiliar.
    const pairRows = await sql`
      select coalesce(decision->>'decision', '') as d, coalesce(label, '') as l, count(*)::int as n
      from ai_training
      where decision is not null and coalesce(decision->>'backfilled', 'false') <> 'true'
        and label in ('aprovada', 'recusada', 'corrigida')
      group by 1, 2`;
    let agree = 0, disagree = 0, correctedByAdm = 0;
    pairRows.forEach(function (r) {
      const d = r && r.d, l = r && r.l, n = Number(r && r.n) || 0;
      if (!d) return;
      if (d === 'approve' && l === 'aprovada') agree += n;
      else if (d === 'reject' && l === 'recusada') agree += n;
      else if (l === 'corrigida') correctedByAdm += n;
      else disagree += n;
    });
    const judged = agree + disagree + correctedByAdm;
    // Só mostra percentual de acerto quando há amostra suficiente de decisões
    // reais do motor (evita "0%" ou "100%" enganoso com 1 ou 2 prints).
    const accuracy = judged >= 3 ? Math.round((agree / judged) * 100) : null;

    const recentRows = await sql`
      select print_id, label, decision, meta, updated_at
      from ai_training order by updated_at desc limit 10`;
    const recent = (recentRows || []).map(function (r) {
      const d = (r && r.decision && typeof r.decision === 'object') ? r.decision : {};
      const mt = (r && r.meta && typeof r.meta === 'object') ? r.meta : {};
      const wasBackfilled = d.backfilled === true;
      return {
        id: r.print_id,
        label: r.label || '',
        status: mt.status || '',
        rejectNote: mt.rejectNote || '',
        decision: wasBackfilled ? '' : (d.decision || ''),
        verdict: wasBackfilled ? '' : (d.verdict || ''),
        confidence: wasBackfilled ? 0 : (Number(d.confidence) || 0),
        reason: wasBackfilled ? '' : ((Array.isArray(d.reasons) && d.reasons[0]) || ''),
        at: r.updated_at
      };
    });

    let recentRuns = [];
    try {
      await ensureRunsTable(sql);
      const runRows = await sql`select id, at, by_nick, count, summary from ai_training_runs order by id desc limit 5`;
      recentRuns = (runRows || []).map(function (r) {
        return { id: r.id, at: r.at, by: r.by_nick || '', count: Number(r.count) || 0, summary: r.summary || {} };
      });
    } catch (eRuns) { /* opcional */ }

    return {
      ok: true, engine: AI_ENGINE,
      total: Number(totalRow.total) || 0,
      withImage: withImage,
      labeled: labeled,
      labels: labels, decisions: decisions,
      agreement: { correct: agree, wrong: disagree, corrected: correctedByAdm, judged: judged },
      accuracy: accuracy,
      goal: GOAL,
      goalPct: Math.min(100, Math.round((withImage / GOAL) * 100)),
      readyForTraining: withImage >= GOAL,
      recent: recent,
      recentRuns: recentRuns
    };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e), total: 0, withImage: 0, labels: {}, decisions: {}, recent: [] };
  }
}

module.exports = {
  AI_ENGINE,
  decidePrint,
  ensureTrainingTable,
  saveTrainingSample,
  saveTrainingLabelForPrint,
  syncTrainingFromSite,
  learnFromPrints,
  trainingStats,
  labelForPrint
};
