'use strict';
/* Manutenção automática do armazenamento de prints.
   - Remove as FOTOS (tabela print_images) dos prints com mais de 48h e as
     fotos órfãs (de prints já excluídos da lista).
   - Mantém o registro da partida (análise, jogadores, prêmios, pontos/FG,
     histórico) intacto: só marca hasThumb=false no print.
   Roda no máximo 1x por hora (marcado em maintenance_log). */
const { sql } = require('./db');
const aiApprove = require('./ai-approve');

const RETENTION_HOURS = 48;
const CHECK_EVERY_MS = 60 * 60 * 1000;

let tableReady = false;
async function ensureMaintenanceTable() {
  if (tableReady) return;
  try {
    await sql`create table if not exists maintenance_log (k text primary key, at timestamptz not null default now())`;
    tableReady = true;
  } catch (e) { /* segue */ }
}

async function ensurePrintImages() {
  try {
    await sql`create table if not exists print_images (
      id text primary key,
      image text not null,
      updated_at timestamptz not null default now()
    )`;
  } catch (e) { /* segue */ }
}

async function maybeCleanupPrintImages() {
  try {
    await ensureMaintenanceTable();
    const last = (await sql`select at from maintenance_log where k = 'printCleanup' limit 1`)[0];
    if (last && (Date.now() - new Date(last.at).getTime()) < CHECK_EVERY_MS) return { skipped: true };
    await sql`
      insert into maintenance_log (k, at) values ('printCleanup', now())
      on conflict (k) do update set at = now()`;

    await ensurePrintImages();
    const row = (await sql`select data from site_state where id = 1 limit 1`)[0];
    const data = row && row.data && typeof row.data === 'object' && !Array.isArray(row.data) ? JSON.parse(JSON.stringify(row.data)) : {};
    const list = Array.isArray(data.matchPrints) ? data.matchPrints : [];

    const cutoff = Date.now() - RETENTION_HOURS * 3600 * 1000;
    const liveIds = {};
    const staleIds = [];
    list.forEach(function (p) {
      if (!p || !p.id) return;
      const id = String(p.id).slice(0, 60);
      liveIds[id] = true;
      const ts = Number(p.approvedAt || p.reviewedAt || p.at) || 0;
      // Print em processamento nunca perde a foto; os demais perdem após o prazo.
      if (p.status !== 'processing' && ts && ts < cutoff) staleIds.push(id);
    });

    const imgRows = await sql`select id from print_images`;
    const imgIds = {};
    imgRows.forEach(function (r) {
      if (!r || !r.id) return;
      const id = String(r.id).slice(0, 60);
      imgIds[id] = true;
      if (!liveIds[id] && staleIds.indexOf(id) === -1) staleIds.push(id);
    });

    let changed = false;
    // Print marcado com foto mas sem imagem no banco (ex.: 404): corrige a flag.
    list.forEach(function (p) {
      if (!p || !p.id) return;
      const id = String(p.id).slice(0, 60);
      if (p.hasThumb && !imgIds[id]) {
        p.hasThumb = false;
        if (p.thumb !== undefined) delete p.thumb;
        changed = true;
      }
    });
    // Antes de apagar as fotos públicas antigas, guarda uma cópia no arquivo
    // de treino da IA FANATIC (imagem + leitura + decisão + rótulo do ADM).
    let training = null;
    try {
      training = await aiApprove.syncTrainingFromSite(sql, data, { maxImages: 200 });
    } catch (eTrain) { training = { ok: false }; }

    if (staleIds.length) {
      await sql`delete from print_images where id in (select jsonb_array_elements_text(${JSON.stringify(staleIds)}::jsonb))`;
      const staleSet = {};
      staleIds.forEach(function (id) { staleSet[id] = true; });
      list.forEach(function (p) {
        if (!p || !p.id) return;
        if (staleSet[String(p.id).slice(0, 60)]) {
          if (p.hasThumb !== false || p.thumb !== undefined) {
            p.hasThumb = false;
            if (p.thumb !== undefined) delete p.thumb;
            changed = true;
          }
        }
      });
    }
    if (changed) {
      data.matchPrints = list;
      await sql`update site_state set data = ${JSON.stringify(data)}::jsonb, updated_at = now() where id = 1`;
    }
    return { cleaned: staleIds.length, changed: changed, training: training };
  } catch (e) {
    return { error: true };
  }
}

module.exports = { RETENTION_HOURS, maybeCleanupPrintImages };
