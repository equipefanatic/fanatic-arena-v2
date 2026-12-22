'use strict';
const crypto = require('crypto');
const { sql } = require('../../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');

const PROMPT = [
  'Você é o leitor oficial de placares finais de Point Blank do clã FANATIC.',
  'Analise a imagem do placar final ("PONTUACAO") e devolva SOMENTE um JSON válido, sem markdown e sem texto extra, neste formato exato:',
  '{',
  '  "isScoreboard": true,',
  '  "map": string|null,',
  '  "result": "win"|"loss"|null,',
  '  "scoreFanatic": number|null,',
  '  "scoreEnemy": number|null,',
  '  "teamSize": number|null,',
  '  "enemySize": number|null,',
  '  "side": "left"|"right"|null,',
  '  "players": [',
  '    { "nick": string, "order": number, "kills": number|null, "assists": number|null, "deaths": number|null,',
  '      "objectives": number|null, "headshots": number|null, "damage": number|null, "hasClanCrest": boolean }',
  '  ]',
  '}',
  'Regras obrigatórias:',
  '1. Existem duas tabelas lado a lado: esquerda (cabeçalho VERMELHO / FR) e direita (cabeçalho AZUL / CT).',
  '2. Identifique qual dos dois lados é a equipe FANATIC: é o lado onde os jogadores possuem o brasão circular dourado/verde-oliva do clã FANATIC na primeira coluna da linha e/ou nicks com TAG FNTC ou FANATIC. Defina "side" como "left" (vermelho) ou "right" (azul).',
  '3. Liste em "players" TODOS os jogadores da tabela do lado da FANATIC que possuem o brasão do clã FANATIC na primeira coluna (mesmo que o nick NÃO tenha FNTC ou FANATIC, ex.: "KhanabS"), mantendo a ordem exata de cima para baixo (order 1, 2, 3...).',
  '4. ATENÇÃO À ORDEM DAS COLUNAS NUMÉRICAS DO POINT BLANK: "K / A / D" | "Objetivo" | "Headshot" | "Dano". O 1º número de K/A/D é "kills" (K); o 2º (do meio) é "assists" (A); o 3º é "deaths" (D). NUNCA inverta assists com deaths.',
  '5. Alguns nicks estão sobre cartões/banners coloridos ou escritos em azul/roxo escuro (ex.: "NeghajuFNTC") ou branco sobre fundo claro (ex.: "GrowllarFNTC"). Use a lista de nicks conhecidos abaixo e a faixa de retratos no topo para confirmar a grafia exata, mas NUNCA troque por um jogador que não está naquela linha.',
  '6. No rodapé aparece a faixa "VITORIA VERMELHO" ou "VITORIA AZUL". Se a cor vencedora for o lado da FANATIC (vermelho=left, azul=right), "result" = "win"; caso contrário, "result" = "loss". Confira também os números grandes do placar no topo (esquerda = FR/vermelho, direita = CT/azul).',
  '7. O nome do mapa fica no topo central, logo abaixo de "Destruicao" (ex.: "Mansao Secreta", "Midtown", "SandStorm", "SafeHouse").',
  '8. Se a imagem NÃO for uma tela de placar final de Point Blank, retorne "isScoreboard": false e "players": [].',
  '9. Não invente: campo ilegível = null.'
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
    const hint = 'Leia este print do placar e devolva o JSON no formato pedido.' +
      (known.length ? ' Nicks conhecidos do clã FANATIC: ' + known.join(', ') + '.' : '');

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
      // Só tenta outro modelo em sobrecarga/limite; chave inválida (401/403) não melhora trocando modelo.
      if (r.status !== 429 && r.status !== 500 && r.status !== 503) break;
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
    return send(res, 200, { ok: true, duplicate: false, sig: sig, fields: fields });
  } catch (err) {
    return fail(res, 500, err.message || 'Erro interno');
  }
};
