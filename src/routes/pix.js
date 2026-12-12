import { parseExtrato, parseWebhook } from '../lib/pix-parse.js';
import { httpErr, escopo, empresaPermitida, audit } from '../scope.js';
import { reconciliarEmpresa } from './conciliacao.js';

export async function gravarPix(db, empresaId, lista) {
  let novos = 0, existentes = 0;
  for (const p of lista) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.data) || Number.isNaN(p.valor)) continue;
    const r = await db.query(`INSERT INTO pix(empresa_id, data, valor, pagador_nome, pagador_doc, e2eid, txid, origem)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (empresa_id, e2eid) DO NOTHING`,
      [empresaId, p.data, p.valor, p.pagadorNome || null, p.pagadorDoc || null, p.e2eid || null, p.txid || null, p.origem]);
    r.rowCount ? novos++ : existentes++;
  }
  return { novos, existentes };
}

export default async function (app) {
  const db = app.db;
  const pre = { preHandler: app.auth };

  app.get('/pix', pre, async (req) => {
    const q = req.query;
    const ids = await escopo(db, req.user, q.empresa);
    const w = ['p.empresa_id = ANY($1)'], par = [ids];
    if (q.mes) { par.push(q.mes); w.push(`to_char(p.data,'YYYY-MM') = $${par.length}`); }
    return (await db.query(`SELECT p.*, e.nome AS empresa FROM pix p JOIN empresas e ON e.id=p.empresa_id WHERE ${w.join(' AND ')} ORDER BY p.data DESC, p.id DESC LIMIT 5000`, par)).rows;
  });

  app.post('/pix/importar', pre, async (req) => {
    let empresaId, total = { novos: 0, existentes: 0, lidos: 0 };
    const arquivos = [];
    for await (const part of req.parts()) {
      if (part.type === 'file') {
        const buf = await part.toBuffer();
        const utf = buf.toString('utf8');
        arquivos.push({ nome: part.filename, txt: utf.includes('\uFFFD') ? buf.toString('latin1') : utf }); // OFX de bancos costuma vir em ISO-8859-1
      }
      else if (part.fieldname === 'empresaId') empresaId = part.value;
    }
    const e = await empresaPermitida(db, req.user, empresaId);
    for (const a of arquivos) {
      const lista = parseExtrato(a.nome, a.txt);
      total.lidos += lista.length;
      const r = await gravarPix(db, e.id, lista);
      total.novos += r.novos; total.existentes += r.existentes;
    }
    await reconciliarEmpresa(db, e.id);
    audit(db, req.user, 'pix.importar', { empresa: e.id, ...total });
    return total;
  });

  app.delete('/pix/:id', pre, async (req) => {
    const ids = await escopo(db, req.user);
    const r = await db.query('DELETE FROM pix WHERE id=$1 AND empresa_id = ANY($2)', [req.params.id, ids]);
    if (!r.rowCount) throw httpErr(404, 'PIX não encontrado.');
    return { ok: true };
  });

  // Webhook no padrão da API PIX (BCB): o PSP chama <url cadastrada>/pix com {"pix":[...]}
  const webhook = async (req, reply) => {
    const { rows: [e] } = await db.query('SELECT id FROM empresas WHERE pix_webhook_token=$1', [req.params.token]);
    if (!e) return reply.code(404).send({ erro: 'Token inválido.' });
    const r = await gravarPix(db, e.id, parseWebhook(req.body));
    if (r.novos) await reconciliarEmpresa(db, e.id);
    return { ok: true, ...r };
  };
  const rl = { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } };
  app.post('/webhooks/pix/:token', rl, webhook);
  app.post('/webhooks/pix/:token/pix', rl, webhook);
}
