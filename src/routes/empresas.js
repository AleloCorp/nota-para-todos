import crypto from 'node:crypto';
import { validaDoc } from '../lib/cnpj.js';
import { encrypt } from '../lib/secret.js';
import { lerPfx } from '../nfse/cert.js';
import { REGIMES } from '../lib/tax.js';
import { httpErr, escopo, empresaPermitida, audit } from '../scope.js';

const COLS = 'id, doc, nome, regime, reducao, aliquota_iss, inscricao_municipal, cod_municipio, email, ambiente, serie_dps, ultimo_ndps, cert_validade, pix_webhook_token, (cert_pfx IS NOT NULL) AS tem_certificado';

function dados(b) {
  const out = {};
  if (b.nome !== undefined) out.nome = String(b.nome).trim();
  if (b.regime !== undefined) { if (!REGIMES[b.regime]) throw httpErr(400, 'Regime inválido.'); out.regime = b.regime; }
  if (b.reducao !== undefined) { if (![0, 30, 60].includes(+b.reducao)) throw httpErr(400, 'Redução deve ser 0, 30 ou 60.'); out.reducao = +b.reducao; }
  if (b.aliquotaIss !== undefined) { const v = +b.aliquotaIss; if (!(v >= 0 && v <= 5)) throw httpErr(400, 'ISS entre 0% e 5%.'); out.aliquota_iss = v; }
  if (b.inscricaoMunicipal !== undefined) out.inscricao_municipal = b.inscricaoMunicipal || null;
  if (b.codMunicipio !== undefined) { if (b.codMunicipio && !/^\d{7}$/.test(b.codMunicipio)) throw httpErr(400, 'Código do município (IBGE) tem 7 dígitos.'); out.cod_municipio = b.codMunicipio || null; }
  if (b.email !== undefined) out.email = b.email || null;
  if (b.ambiente !== undefined) { if (!['homologacao', 'producao'].includes(b.ambiente)) throw httpErr(400, 'Ambiente inválido.'); out.ambiente = b.ambiente; }
  if (b.serieDps !== undefined) { if (!/^\d{1,5}$/.test(String(b.serieDps))) throw httpErr(400, 'Série da DPS: até 5 dígitos.'); out.serie_dps = String(b.serieDps); }
  return out;
}

export default async function (app) {
  const db = app.db;
  const pre = { preHandler: app.auth };

  app.get('/empresas', pre, async (req) => {
    const ids = await escopo(db, req.user);
    return (await db.query(`SELECT ${COLS} FROM empresas WHERE id = ANY($1) ORDER BY nome`, [ids])).rows;
  });

  app.post('/empresas', pre, async (req) => {
    if (req.user.perfil === 'cliente') throw httpErr(403, 'Sem permissão.');
    const v = validaDoc(req.body?.doc);
    if (!v.ok) throw httpErr(400, v.msg);
    const d = dados({ regime: 'snauto', ...req.body });
    if (!d.nome) throw httpErr(400, 'Informe o nome.');
    if (v.doc.length === 11) throw httpErr(400, 'Informe o CNPJ (para autônomo, o CNPJ técnico da pessoa física).');
    try {
      const k = Object.keys(d);
      const { rows: [e] } = await db.query(`INSERT INTO empresas(org_id, doc, ${k.join(',')}) VALUES ($1,$2,${k.map((_, i) => `$${i + 3}`).join(',')}) RETURNING ${COLS}`, [req.user.org, v.doc, ...Object.values(d)]);
      audit(db, req.user, 'empresa.criar', { id: e.id });
      return e;
    } catch (e) { if (e.code === '23505') throw httpErr(409, 'Empresa já cadastrada.'); throw e; }
  });

  app.put('/empresas/:id', pre, async (req) => {
    const e = await empresaPermitida(db, req.user, req.params.id);
    const d = dados(req.body || {});
    if (!Object.keys(d).length) return e;
    const k = Object.keys(d);
    const { rows: [u] } = await db.query(`UPDATE empresas SET ${k.map((c, i) => `${c}=$${i + 2}`).join(',')} WHERE id=$1 RETURNING ${COLS}`, [e.id, ...Object.values(d)]);
    return u;
  });

  app.post('/empresas/:id/certificado', pre, async (req) => {
    const e = await empresaPermitida(db, req.user, req.params.id);
    let buf, senha = '';
    for await (const part of req.parts()) {
      if (part.type === 'file') buf = await part.toBuffer();
      else if (part.fieldname === 'senha') senha = part.value;
    }
    if (!buf) throw httpErr(400, 'Envie o arquivo .pfx.');
    let c;
    try { c = lerPfx(buf, senha); } catch (err) { throw httpErr(400, err.message); }
    if (c.validoAte < new Date()) throw httpErr(400, `Certificado vencido em ${c.validoAte.toLocaleDateString('pt-BR')}.`);
    if (c.doc && c.doc !== e.doc) throw httpErr(400, `O certificado é de ${c.doc}, mas a empresa é ${e.doc}.`);
    await db.query('UPDATE empresas SET cert_pfx=$2, cert_senha=$3, cert_validade=$4 WHERE id=$1', [e.id, encrypt(buf), encrypt(senha), c.validoAte.toISOString().slice(0, 10)]);
    audit(db, req.user, 'empresa.certificado', { id: e.id, validade: c.validoAte });
    return { ok: true, titular: c.titular, validoAte: c.validoAte };
  });

  app.post('/empresas/:id/webhook-pix', pre, async (req) => {
    const e = await empresaPermitida(db, req.user, req.params.id);
    const token = crypto.randomBytes(24).toString('base64url');
    await db.query('UPDATE empresas SET pix_webhook_token=$2 WHERE id=$1', [e.id, token]);
    return { token, caminho: `/api/webhooks/pix/${token}` };
  });

  app.get('/empresas/:id/tomadores', pre, async (req) => {
    const e = await empresaPermitida(db, req.user, req.params.id);
    return (await db.query('SELECT * FROM tomadores WHERE empresa_id=$1 ORDER BY nome', [e.id])).rows;
  });

  app.post('/empresas/:id/tomadores', pre, async (req) => {
    const e = await empresaPermitida(db, req.user, req.params.id);
    const v = validaDoc(req.body?.doc);
    if (!v.ok) throw httpErr(400, v.msg);
    if (!req.body?.nome) throw httpErr(400, 'Informe o nome do tomador.');
    const { rows: [t] } = await db.query(
      `INSERT INTO tomadores(empresa_id, doc, nome, email, cod_municipio) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (empresa_id, doc) DO UPDATE SET nome=EXCLUDED.nome, email=COALESCE(tomadores.email, EXCLUDED.email) RETURNING *`,
      [e.id, v.doc, req.body.nome, req.body.email || null, req.body.codMunicipio || null]);
    return t;
  });
}
