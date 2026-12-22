'use strict';
const crypto = require('crypto');
const { sql } = require('../../server/lib/db');
const { send, fail, readBody, allowMethods } = require('../../server/lib/http');
const auth = require('../../server/lib/auth');

const PROMPT = [
  'Você é o leitor oficial de placares de Point Blank do clã FANATIC.',
  'Analise a imagem do placar final e devolva SOMENTE um JSON válido, sem texto extra, no formato:',
  '{',
  '  "map": string|null,',
  '  "result": "win"|"loss"|null,',
  '  "scoreFanatic": number|null,',
  '  "scoreEnemy": number|null,',
  '  "teamSize": number|null,',
  '  "enemySize": number|null,',
  '  "side": "left"|"right"|null,',
  '  "players": [',
  '    { "nick": string, "order": number, "kills": number|null, "deaths": number|null, "assists": number|null,',
  '      "headshots": number|null, "damage": number|null, "objectives": number|null, "patente": string|null }',
  '  ]',
  '}',
  'Regras:',
  '- A equipe FANATIC é a que tem o brasão dourado do clã FANATIC e nicks com TAG FNTC ou FANATIC. Ela pode estar do lado esquerdo (vermelho) ou direito (azul).',
  '- NUNCA confunda o brasão da FANATIC com o brasão adversário, com patentes ou com os símbolos FR/CT.',
  '- Leia o placar de cima para baixo mantendo a ordem original dos jogadores.',
  '- Liste em "players" apenas os jogadores da equipe FANATIC, na ordem do placar.',
  '- Não invente: campo ilegível = null. "result" é "win" se a FANATIC venceu a partida.'
].join('\n');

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

    const existing = await sql`select player_id from print_signatures where sig = ${sig} limit 1`;
    if (existing[0]) return send(res, 200, { ok: true, duplicate: true });

    const url = process.env.VISION_API_URL || 'https://api.openai.com/v1/chat/completions';
    const model = process.env.VISION_MODEL || 'gpt-4o-mini';
    const payload = {
      model: model,
      temperature: 0,
      messages: [
        { role: 'system', content: PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Leia este print do placar e devolva o JSON no formato pedido.' },
            { type: 'image_url', image_url: { url: image } }
          ]
        }
      ]
    };
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(payload)
    });
    const data = await r.json().catch(function () { return {}; });
    if (!r.ok) return fail(res, 502, (data.error && data.error.message) || 'Falha no serviço de visão');
    const text = data.choices && data.choices[0] && data.choices[0].message ? String(data.choices[0].message.content || '') : '';
    let fields = null;
    try {
      var start = text.indexOf('{');
      var end = text.lastIndexOf('}');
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
