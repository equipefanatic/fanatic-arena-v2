'use strict';
const crypto = require('crypto');
const { sql } = require('../../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');
const aiApprove = require('../../server/lib/ai-approve');

const PROMPT = [
  'Você é o leitor oficial de placares finais de Point Blank do clã FANATIC.',
  'Analise a imagem do placar final ("PONTUACAO") e devolva SOMENTE um JSON válido, sem markdown e sem texto extra, neste formato exato:',
  '{',
  '  "isScoreboard": true,',
  '  "map": string|null,',
  '  "side": "left"|"right"|null,',
  '  "leftScore": number|null,',
  '  "rightScore": number|null,',
  '  "winnerSide": "left"|"right"|null,',
  '  "result": "win"|"loss"|null,',
  '  "scoreFanatic": number|null,',
  '  "scoreEnemy": number|null,',
  '  "teamSize": number|null,',
  '  "enemySize": number|null,',
  '  "players": [',
  '    { "nick": string, "order": number, "kills": number|null, "assists": number|null, "deaths": number|null,',
  '      "objectives": number|null, "headshots": number|null, "damage": number|null, "hasClanCrest": boolean }',
  '  ]',
  '}',
  'Regras obrigatórias:',
  '1. Existem duas tabelas lado a lado: esquerda (cabeçalho VERMELHO / FR) e direita (cabeçalho AZUL / CT). Os números grandes no topo são o placar: esquerda = FR/vermelho, direita = CT/azul.',
  '2. PRIMEIRO identifique o lado da FANATIC pelo BRASÃO DO CLÃ: procure o ícone circular dourado/verde-oliva na primeira coluna das linhas. "side" é o lado em que os jogadores usam esse brasão FANATIC. Se o brasão não estiver nítido, use a TAG FNTC/FANATIC no nick. NÃO escolha o lado pela cor, por quem venceu ou pelo placar.',
  '3. Membros novos podem NÃO ter TAG FNTC/FANATIC (ex.: "Alice4K", "HiggsFANATIC", "KhanabS"). Se a linha tem o brasão FANATIC, o jogador é da FANATIC mesmo sem TAG e deve ser incluído. O lado adversário usa outros ícones (ex.: roxo, azul, estrela) e NÃO deve entrar em "players".',
  '4. Liste em "players" as linhas do lado "side" que tenham o BRASÃO FANATIC OU a TAG FNTC/FANATIC no nick, mantendo a ordem exata de cima para baixo (a ordem define a colocação: order 1, 2, 3...). Marque "hasClanCrest": true quando houver o brasão. Nunca liste jogadores do lado adversário sem brasão/TAG.',
  '5. Leia "leftScore" e "rightScore" diretamente dos dois números grandes do topo (FR = esquerda; CT = direita), sem trocar.',
  '6. Leia "winnerSide" pela faixa do rodapé ("VITORIA VERMELHO" = "left"; "VITORIA AZUL" = "right"), independente de qual lado é a FANATIC. Se o rodapé não estiver legível, compare leftScore e rightScore.',
  '7. Só DEPOIS calcule: "scoreFanatic" = placar do lado "side"; "scoreEnemy" = placar do outro lado; "result" = "win" quando "winnerSide" === "side", senão "loss". Exemplo: brasão FANATIC à direita (side="right"), leftScore=5, rightScore=1, winnerSide="left" => scoreFanatic=1, scoreEnemy=5, result="loss".',
  '8. ATENÇÃO À ORDEM DAS COLUNAS NUMÉRICAS DO POINT BLANK: "K / A / D" | "Objetivo" | "Headshot" | "Dano". O 1º número de K/A/D é "kills" (K); o 2º (do meio) é "assists" (A); o 3º é "deaths" (D). NUNCA inverta assists com deaths.',
  '9. Alguns nicks estão sobre cartões/banners coloridos ou escritos em azul/roxo escuro (ex.: "NeghajuFNTC") ou branco sobre fundo claro (ex.: "GrowllarFNTC"). Use a lista de nicks conhecidos abaixo e a faixa de retratos no topo para confirmar a grafia exata, mas NUNCA troque por um jogador que não está naquela linha.',
  '10. O nome do mapa fica no topo central, logo abaixo de "Destruicao" (ex.: "Mansao Secreta", "Midtown", "SandStorm", "SafeHouse").',
  '11. Se a imagem NÃO for uma tela de placar final de Point Blank, retorne "isScoreboard": false e "players": []. Mesmo com imagem borrada, escura, cortada ou de baixa qualidade, TENTE AO MÁXIMO ler o placar: só use "isScoreboard": false quando realmente não for uma tela de placar final de Point Blank.',
  '12. Não invente: campo ilegível = null.',
  '13. As estatísticas (kills, assists, deaths, objectives, headshots, damage) são OPCIONAIS: se não der para ler, devolva null. NUNCA deixe de listar um jogador da FANATIC por não conseguir ler os números dele. O essencial é: "side", "winnerSide"/"result" e a lista ORDENADA de jogadores FANATIC (a ordem é a colocação).',
  '14. MEMÓRIA DO EMBLEMA E DAS TAGS DO CLÃ: o brasão FANATIC é o emblema/escudo dourado e verde-oliva (símbolo do clã) que aparece na primeira coluna das linhas dos jogadores FANATIC. As TAGs do clã podem variar (FNTC, FANATIC, Fanatic, fntc, com acento ou espaço); trate todas como FANATIC. Procure primeiro o emblema e depois a TAG — os dois confirmam o jogador do clã.',
  '15. POSIÇÃO/COLOCAÇÃO: a colocação de cada jogador é a ordem das linhas de CIMA PARA BAIXO no lado FANATIC (1º, 2º, 3º...). Liste TODOS os membros do clã nessa ordem exata, mesmo que alguns estejam sem K/D/A legível. Se o placar estiver com baixa qualidade, confie no emblema e nas TAGs para identificar os membros e tente aprovar/entregar a leitura completa.'
].join('\n');

const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-2.5-flash'];
let tableEnsured = false;

async function ensureTable() {
  if (tableEnsured) return;
  await sql`create table if not exists print_signatures (
    sig text primary key,
    player_id uuid not null,
    created_at timestamptz not null default now()
  )`;
  tableEnsured = true;
}

function modelList(configured) {
  const seen = {};
  const out = [];
  [configured].concat(FALLBACK_MODELS).forEach(function (m) {
    const v = String(m || '').trim();
    if (!v || seen[v.toLowerCase()]) return;
    seen[v.toLowerCase()] = true;
    out.push(v);
  });
  return out;
}

function cleanScore(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return isFinite(n) && n >= 0 && n <= 99 ? Math.round(n) : null;
}

function cleanSide(v) {
  const s = String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  if (!s) return null;
  if (['left', 'esquerda', 'red', 'vermelho', 'fr'].indexOf(s) !== -1) return 'left';
  if (['right', 'direita', 'blue', 'azul', 'ct'].indexOf(s) !== -1) return 'right';
  return null;
}

/* Garante que placar/resultado fiquem coerentes com o lado do brasão FANATIC. */
function normalizeFields(fields) {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return fields;
  const side = cleanSide(fields.side || fields.fanaticSide);
  let winner = cleanSide(fields.winnerSide || fields.winner);
  const left = cleanScore(fields.leftScore);
  const right = cleanScore(fields.rightScore);
  let fanatic = cleanScore(fields.scoreFanatic);
  let enemy = cleanScore(fields.scoreEnemy);
  if (side) fields.side = side;
  if (winner) fields.winnerSide = winner;
  if (left !== null) fields.leftScore = left;
  if (right !== null) fields.rightScore = right;
  if (side && left !== null && right !== null) {
    fanatic = side === 'left' ? left : right;
    enemy = side === 'left' ? right : left;
    fields.scoreFanatic = fanatic;
    fields.scoreEnemy = enemy;
  }
  if (side && winner) {
    fields.result = winner === side ? 'win' : 'loss';
  } else if (fanatic !== null && enemy !== null && fanatic !== enemy) {
    fields.result = fanatic > enemy ? 'win' : 'loss';
  }
  if (fields.result !== 'win' && fields.result !== 'loss') fields.result = null;
  if (Array.isArray(fields.players)) {
    fields.players.forEach(function (p) {
      if (!p || typeof p !== 'object') return;
      if (typeof p.hasClanCrest !== 'boolean') {
        if (p.hasClanCrest === 'true' || p.hasClanCrest === 1 || p.hasCrest === true) p.hasClanCrest = true;
        else if (p.hasClanCrest === 'false' || p.hasClanCrest === 0 || p.hasCrest === false) p.hasClanCrest = false;
      }
    });
  }
  return fields;
}

async function callVision(url, key, model, prompt, image, hint) {
  const payload = {
    model: model,
    temperature: 0,
    messages: [
      { role: 'system', content: prompt },
      {
        role: 'user',
        content: [
          { type: 'text', text: hint },
          { type: 'image_url', image_url: { url: image } }
        ]
      }
    ]
  };
  const ctrl = new AbortController();
  const timer = setTimeout(function () { ctrl.abort(); }, 60000);
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(payload),
      signal: ctrl.signal
    });
    const raw = await r.text().catch(function () { return ''; });
    let data = {};
    try { data = JSON.parse(raw); } catch (e) { data = {}; }
    return { status: r.status, ok: r.ok, data: data, raw: raw };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  if (!allowMethods(req, res, ['POST'])) return;
  try {
    const key = process.env.VISION_API_KEY || process.env.OPENAI_API_KEY;
    if (!key) return fail(res, 503, 'Leitura por IA não configurada no servidor (VISION_API_KEY)');
    const acc = await auth.currentAccount(sql, req);
    if (!acc) return fail(res, 401, 'Entre no site para enviar um print');
    const body = await readBody(req);
    const image = String(body.image || '');
    const m = image.match(/^data:image\/(png|jpeg|jpg|webp);base64,([a-z0-9+/=]+)$/i);
    if (!m) return fail(res, 400, 'Imagem inválida');
    const sig = crypto.createHash('sha256').update(m[2]).digest('hex');

    await ensureTable();
    const existing = await sql`select player_id from print_signatures where sig = ${sig} limit 1`;
    if (existing[0]) return send(res, 200, { ok: true, duplicate: true });

    const known = (Array.isArray(body.known) ? body.known : [])
      .map(function (n) { return String(n || '').trim(); })
      .filter(function (n) { return n && n.length <= 60; })
      .slice(0, 80);
    // Apelidos/nomes já confirmados pelo ADM (aprendizado das correções): ajudam
    // a IA a reconhecer o nick certo, o emblema e a posição de cada jogador.
    const aliasIn = (body.aliases && typeof body.aliases === 'object' && !Array.isArray(body.aliases)) ? body.aliases : {};
    const aliasPairs = Object.keys(aliasIn).slice(0, 40).map(function (k) {
      const a = String(k || '').trim().slice(0, 40), b = String(aliasIn[k] || '').trim().slice(0, 60);
      return (a && b && a.toLowerCase() !== b.toLowerCase()) ? (a + ' → ' + b) : '';
    }).filter(Boolean);
    const hint = 'Leia este print do placar e devolva o JSON no formato pedido.' +
      (known.length ? ' Nicks conhecidos do clã FANATIC: ' + known.join(', ') + '.' : '') +
      (aliasPairs.length ? ' Apelidos/nomes já confirmados pelo ADM (leitura → nick oficial): ' + aliasPairs.join('; ') + '.' : '') +
      ' Procure o emblema/brasão do clã FANATIC (dourado/verde-oliva) e as TAGs FNTC/FANATIC/Fanatic/fntc; mantenha a ordem de cima para baixo = colocação (1º, 2º, 3º...).';

    const url = process.env.VISION_API_URL || 'https://api.openai.com/v1/chat/completions';
    const models = modelList(process.env.VISION_MODEL || 'gpt-4o-mini');
    let lastErr = 'Falha no serviço de visão';
    let lastStatus = 502;
    let data = null;
    for (let i = 0; i < models.length; i++) {
      let r;
      try {
        r = await callVision(url, key, models[i], PROMPT, image, hint);
      } catch (e) {
        lastErr = 'Tempo esgotado ou falha de rede na leitura por IA';
        lastStatus = 504;
        continue;
      }
      if (r.ok) { data = r.data; break; }
      lastStatus = r.status >= 400 && r.status < 500 && r.status !== 429 ? 502 : 503;
      let where = url;
      try { const u = new URL(url); where = u.host + u.pathname; } catch (e) { /* usa url */ }
      lastErr = (r.data && r.data.error && r.data.error.message) ||
        ('Falha no serviço de visão (HTTP ' + r.status + ' em ' + where + (r.raw ? ': ' + String(r.raw).replace(/\s+/g, ' ').slice(0, 160) : '') + ')');
      // Chave inválida (401/403) não melhora trocando de modelo; qualquer outra falha tenta o próximo.
      if (r.status === 401 || r.status === 403) break;
    }
    if (!data) return fail(res, lastStatus, lastErr);

    const text = data.choices && data.choices[0] && data.choices[0].message ? String(data.choices[0].message.content || '') : '';
    let fields = null;
    try {
      const start = text.indexOf('{');
      const end = text.lastIndexOf('}');
      fields = JSON.parse(start !== -1 && end > start ? text.slice(start, end + 1) : text);
    } catch (err) {
      return fail(res, 502, 'A IA não retornou JSON válido');
    }
    await sql`insert into print_signatures (sig, player_id) values (${sig}, ${acc.player_id}) on conflict (sig) do nothing`;
    fields = normalizeFields(fields);

    // Motor próprio da IA FANATIC: decide aprovar / recusar / revisar a partida
    // com regras do clã (resultado + membros + ordem; sem exigir K/D/A ou mapa).
    const decision = aiApprove.decidePrint(fields);

    // Arquivo de treino: guarda a imagem + leitura + decisão da IA. O rótulo
    // final (aprovada / recusada / corrigida) é sincronizado depois com o ADM.
    try {
      const printId = String((body && body.printId) || '').trim().slice(0, 60) ||
        ('sig_' + sig.slice(0, 24));
      await aiApprove.saveTrainingSample(sql, {
        printId: printId,
        image: image,
        sig: sig,
        label: null,
        fields: { fields: fields, source: 'ia' },
        decision: decision,
        meta: { label: 'analise', fileName: (body && body.fileName) ? String(body.fileName).slice(0, 160) : null, at: Date.now() }
      });
    } catch (eTrain) { /* não bloqueia a leitura se o arquivo de treino falhar */ }

    return send(res, 200, {
      ok: true, duplicate: false, sig: sig, fields: fields, source: 'ia',
      decision: decision,
      ai: {
        engine: decision.engine, decision: decision.decision, verdict: decision.verdict,
        confidence: decision.confidence, reasons: decision.reasons
      }
    });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
