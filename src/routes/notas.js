import { parseNFSe, extrairXmls } from '../lib/nfse-parse.js';
import { validaDoc } from '../lib/cnpj.js';
import { decrypt } from '../lib/secret.js';
import { lerPfx } from '../nfse/cert.js';
import { montarDps, montarCancelamento } from '../nfse/dps.js';
import { assinar } from '../nfse/sign.js';
import * as sefin from '../nfse/client.js';
import { httpErr, escopo, empresaPermitida, audit } from '../scope.js';

export default async function (app) {
  const db = app.db;
  const pre = { preHandler: app.auth };

  app.get('/notas', pre, async (req) => {
    const q = req.query;
    const ids = await escopo(db, req.user, q.empresa);
    const w = ['n.empresa_id = ANY($1)'], p = [ids];
    if (q.de) { p.push(q.de); w.push(`n.data >= $${p.length}`); }
    if (q.ate) { p.push(q.ate); w.push(`n.data <= $${p.length}`); }
    if (q.mes) { p.push(q.mes); w.push(`to_char(n.data,'YYYY-MM') = $${p.length}`); }
    if (q.status) { p.push(q.status); w.push(`n.status = $${p.length}`); }
    if (q.ambiente) { p.push(q.ambiente); w.push(`n.ambiente = $${p.length}`); }
    const { rows } = await db.query(`SELECT n.id, n.empresa_id, e.nome AS empresa, n.chave, n.numero, n.data, n.toma_doc, n.toma_nome, n.valor, n.status, n.ambiente, n.origem, n.erro, n.descricao
      FROM notas n JOIN empresas e ON e.id=n.empresa_id WHERE ${w.join(' AND ')} ORDER BY n.data DESC, n.id DESC LIMIT 2000`, p);
    return rows;
  });

  app.get('/notas/:id/xml', pre, async (req, reply) => {
    const ids = await escopo(db, req.user);
    const { rows: [n] } = await db.query('SELECT xml, chave FROM notas WHERE id=$1 AND empresa_id = ANY($2)', [req.params.id, ids]);
    if (!n?.xml) throw httpErr(404, 'XML não disponível.');
    reply.header('Content-Type', 'application/xml; charset=utf-8').header('Content-Disposition', `attachment; filename="NFSe_${n.chave || req.params.id}.xml"`);
    return n.xml;
  });

  // Importa XML avulsos ou ZIP. A empresa é identificada pelo CNPJ do emitente e criada se não existir (exceto perfil cliente).
  app.post('/notas/importar', pre, async (req) => {
    const res = { importadas: 0, existentes: 0, invalidas: 0, empresasCriadas: 0, erros: [] };
    const ids = await escopo(db, req.user);
    for await (const part of req.parts()) {
      if (part.type !== 'file') continue;
      const arquivos = await extrairXmls(part.filename, await part.toBuffer());
      for (const { nome, xml } of arquivos) {
        const n = parseNFSe(xml);
        if (!n || !n.emitDoc) { res.invalidas++; res.erros.push(`${nome}: não é NFS-e Nacional`); continue; }
        let { rows: [e] } = await db.query('SELECT id FROM empresas WHERE org_id=$1 AND doc=$2', [req.user.org, n.emitDoc]);
        if (!e) {
          if (req.user.perfil === 'cliente') { res.invalidas++; res.erros.push(`${nome}: emitente não é a sua empresa`); continue; }
          ({ rows: [e] } = await db.query('INSERT INTO empresas(org_id, doc, nome) VALUES ($1,$2,$3) RETURNING id', [req.user.org, n.emitDoc, n.emitNome || n.emitDoc]));
          ids.push(Number(e.id)); res.empresasCriadas++;
        }
        if (!ids.includes(Number(e.id))) { res.invalidas++; continue; }
        if (n.tomaDoc && validaDoc(n.tomaDoc).ok) {
          await db.query('INSERT INTO tomadores(empresa_id, doc, nome, email) VALUES ($1,$2,$3,$4) ON CONFLICT (empresa_id, doc) DO NOTHING', [e.id, n.tomaDoc, n.tomaNome || n.tomaDoc, n.tomaEmail || null]);
        }
        const r = await db.query(`INSERT INTO notas(empresa_id, chave, numero, data, toma_doc, toma_nome, valor, descricao, c_trib_nac, status, ambiente, origem, xml)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'importada',$12) ON CONFLICT (chave) DO NOTHING`,
          [e.id, n.chave || null, n.numero, n.data, n.tomaDoc, n.tomaNome, n.valor, n.descricao, n.cTribNac, n.status, n.ambiente, xml]);
        r.rowCount ? res.importadas++ : res.existentes++;
      }
    }
    audit(db, req.user, 'notas.importar', res);
    return res;
  });

  async function credenciais(e) {
    if (!e.cert_pfx) throw httpErr(400, 'Envie o certificado A1 da empresa antes de emitir.');
    return lerPfx(decrypt(e.cert_pfx), decrypt(e.cert_senha).toString('utf8'));
  }

  app.post('/notas/emitir', pre, async (req) => {
    const b = req.body || {};
    const e = await empresaPermitida(db, req.user, b.empresaId);
    if (!e.cod_municipio) throw httpErr(400, 'Cadastre o código IBGE do município da empresa.');
    const valor = +b.valor;
    if (!(valor > 0)) throw httpErr(400, 'Informe o valor do serviço.');
    if (!/^\d{6}$/.test(b.cTribNac || '')) throw httpErr(400, 'Código de tributação nacional (cTribNac) tem 6 dígitos.');
    if (!b.descricao) throw httpErr(400, 'Descreva o serviço.');
    let toma = null;
    if (b.tomador?.doc) {
      const v = validaDoc(b.tomador.doc);
      if (!v.ok) throw httpErr(400, `Tomador: ${v.msg}`);
      toma = { doc: v.doc, nome: b.tomador.nome, email: b.tomador.email };
      await db.query('INSERT INTO tomadores(empresa_id, doc, nome, email) VALUES ($1,$2,$3,$4) ON CONFLICT (empresa_id, doc) DO NOTHING', [e.id, v.doc, toma.nome || v.doc, toma.email || null]);
    }
    const cred = await credenciais(e);
    const { rows: [{ ultimo_ndps: ndps }] } = await db.query('UPDATE empresas SET ultimo_ndps = ultimo_ndps + 1 WHERE id=$1 RETURNING ultimo_ndps', [e.id]);
    const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
    const { rows: [nota] } = await db.query(`INSERT INTO notas(empresa_id, ndps, data, toma_doc, toma_nome, valor, descricao, c_trib_nac, status, ambiente, origem, txid)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'fila',$9,'emitida',$10) RETURNING id`, [e.id, ndps, hoje, toma?.doc, toma?.nome, valor, b.descricao, b.cTribNac, e.ambiente, b.txid || null]);
    try {
      const { xml } = montarDps(e, { ndps, dCompet: b.competencia || hoje, toma, valor, cTribNac: b.cTribNac, descricao: b.descricao, cNBS: b.cNBS, issRetido: !!b.issRetido });
      const assinada = assinar(xml, cred, 'infDPS');
      const r = await sefin.emitir(e.ambiente, assinada, cred);
      const info = r.xmlNfse ? parseNFSe(r.xmlNfse) : null;
      await db.query("UPDATE notas SET status='autorizada', chave=$2, numero=$3, xml=$4, erro=NULL WHERE id=$1", [nota.id, r.chave, info?.numero || null, r.xmlNfse]);
      audit(db, req.user, 'nota.emitir', { id: nota.id, chave: r.chave });
      return { ok: true, id: nota.id, chave: r.chave, numero: info?.numero, alertas: r.alertas };
    } catch (err) {
      await db.query("UPDATE notas SET status='rejeitada', erro=$2 WHERE id=$1", [nota.id, err.message]);
      throw httpErr(422, err.message);
    }
  });

  app.post('/notas/:id/cancelar', pre, async (req) => {
    const ids = await escopo(db, req.user);
    const { rows: [n] } = await db.query('SELECT * FROM notas WHERE id=$1 AND empresa_id = ANY($2)', [req.params.id, ids]);
    if (!n) throw httpErr(404, 'Nota não encontrada.');
    if (n.status !== 'autorizada') throw httpErr(400, 'Só notas autorizadas podem ser canceladas.');
    const motivo = String(req.body?.motivo || '').trim();
    if (motivo.length < 15) throw httpErr(400, 'Descreva o motivo com pelo menos 15 caracteres.');
    const e = await empresaPermitida(db, req.user, n.empresa_id);
    if (n.origem === 'emitida') {
      const cred = await credenciais(e);
      const { xml } = montarCancelamento({ chave: n.chave, docAutor: e.doc, ambiente: n.ambiente, motivo, codigoMotivo: req.body?.codigoMotivo || 1 });
      await sefin.registrarEvento(n.ambiente, n.chave, assinar(xml, cred, 'infPedReg'), cred);
    }
    await db.query("UPDATE notas SET status='cancelada' WHERE id=$1", [n.id]);
    await db.query('DELETE FROM vinculos WHERE nota_id=$1', [n.id]);
    audit(db, req.user, 'nota.cancelar', { id: n.id, motivo });
    return { ok: true, observacao: n.origem === 'importada' ? 'Nota importada: marcada como cancelada só aqui. Cancele também no emissor de origem.' : undefined };
  });
}
