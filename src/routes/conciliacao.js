import { conciliar } from '../lib/reconcile.js';
import { httpErr, escopo, audit } from '../scope.js';

/** Refaz os vínculos automáticos de uma empresa, preservando os manuais. */
export async function reconciliarEmpresa(db, empresaId) {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    await c.query("DELETE FROM vinculos v USING pix p WHERE v.pix_id=p.id AND p.empresa_id=$1 AND v.tipo<>'manual'", [empresaId]);
    const { rows: pix } = await c.query('SELECT id, empresa_id AS "empresaId", to_char(data,\'YYYY-MM-DD\') AS data, valor, pagador_doc AS "pagadorDoc", txid FROM pix WHERE empresa_id=$1', [empresaId]);
    const { rows: notas } = await c.query("SELECT id, empresa_id AS \"empresaId\", to_char(data,'YYYY-MM-DD') AS data, valor, toma_doc AS \"tomaDoc\", txid, status FROM notas WHERE empresa_id=$1 AND ambiente='producao'", [empresaId]);
    const { rows: fixos } = await c.query("SELECT v.pix_id AS \"pixId\", v.nota_id AS \"notaId\" FROM vinculos v JOIN pix p ON p.id=v.pix_id WHERE p.empresa_id=$1", [empresaId]);
    const links = conciliar(pix, notas, fixos);
    for (const l of links) await c.query('INSERT INTO vinculos(pix_id, nota_id, tipo) VALUES ($1,$2,$3)', [l.pixId, l.notaId, l.tipo]);
    await c.query('COMMIT');
    return links.length;
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}

export async function linhasConciliacao(db, ids, mes) {
  const fm = mes ? "AND to_char(x.data,'YYYY-MM')=$2" : '';
  const par = mes ? [ids, mes] : [ids];
  const { rows } = await db.query(`
    SELECT * FROM (
      SELECT CASE WHEN v.tipo='divergencia' THEN 'divergencia' ELSE 'conciliado' END AS status, v.tipo, p.data, p.empresa_id,
             p.id AS pix_id, p.pagador_nome, p.pagador_doc, p.valor AS pix_valor, p.e2eid,
             n.id AS nota_id, n.numero, n.toma_nome, n.toma_doc, n.valor AS nota_valor, n.data AS nota_data, n.chave
        FROM vinculos v JOIN pix p ON p.id=v.pix_id JOIN notas n ON n.id=v.nota_id
      UNION ALL
      SELECT 'pix_sem_nota', NULL, p.data, p.empresa_id, p.id, p.pagador_nome, p.pagador_doc, p.valor, p.e2eid, NULL, NULL, NULL, NULL, NULL, NULL, NULL
        FROM pix p WHERE p.valor > 0 AND NOT EXISTS (SELECT 1 FROM vinculos v WHERE v.pix_id=p.id)
      UNION ALL
      SELECT 'nota_sem_pix', NULL, n.data, n.empresa_id, NULL, NULL, NULL, NULL, NULL, n.id, n.numero, n.toma_nome, n.toma_doc, n.valor, n.data, n.chave
        FROM notas n WHERE n.status='autorizada' AND n.ambiente='producao' AND NOT EXISTS (SELECT 1 FROM vinculos v WHERE v.nota_id=n.id)
    ) x WHERE x.empresa_id = ANY($1) ${fm} ORDER BY x.data DESC`, par);
  return rows;
}

export default async function (app) {
  const db = app.db;
  const pre = { preHandler: app.auth };

  app.get('/conciliacao', pre, async (req) => linhasConciliacao(db, await escopo(db, req.user, req.query.empresa), req.query.mes));

  app.post('/conciliacao/executar', pre, async (req) => {
    const ids = await escopo(db, req.user, req.body?.empresaId);
    let vinculos = 0;
    for (const id of ids) vinculos += await reconciliarEmpresa(db, id);
    return { ok: true, vinculos };
  });

  app.post('/conciliacao/vincular', pre, async (req) => {
    const ids = await escopo(db, req.user);
    const { pixId, notaId } = req.body || {};
    const { rows: [p] } = await db.query('SELECT empresa_id FROM pix WHERE id=$1 AND empresa_id = ANY($2)', [pixId, ids]);
    const { rows: [n] } = await db.query("SELECT empresa_id FROM notas WHERE id=$1 AND empresa_id = ANY($2) AND status='autorizada'", [notaId, ids]);
    if (!p || !n || p.empresa_id !== n.empresa_id) throw httpErr(400, 'PIX e nota devem ser da mesma empresa.');
    await db.query('DELETE FROM vinculos WHERE pix_id=$1 OR nota_id=$2', [pixId, notaId]);
    await db.query("INSERT INTO vinculos(pix_id, nota_id, tipo) VALUES ($1,$2,'manual')", [pixId, notaId]);
    audit(db, req.user, 'conciliacao.vincular', { pixId, notaId });
    return { ok: true };
  });

  app.delete('/conciliacao/:pixId', pre, async (req) => {
    const ids = await escopo(db, req.user);
    await db.query('DELETE FROM vinculos v USING pix p WHERE v.pix_id=p.id AND p.id=$1 AND p.empresa_id = ANY($2)', [req.params.pixId, ids]);
    return { ok: true };
  });

  app.get('/conciliacao.csv', pre, async (req, reply) => {
    const rows = await linhasConciliacao(db, await escopo(db, req.user, req.query.empresa), req.query.mes);
    const cols = ['status', 'data', 'pagador_nome', 'pagador_doc', 'pix_valor', 'e2eid', 'numero', 'toma_nome', 'toma_doc', 'nota_valor', 'chave'];
    const esc = (v) => (v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v).replace(/[;\r\n]/g, ' '));
    reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', 'attachment; filename="conciliacao.csv"');
    return '﻿' + [cols.join(';'), ...rows.map((r) => cols.map((c) => esc(r[c])).join(';'))].join('\n');
  });
}
