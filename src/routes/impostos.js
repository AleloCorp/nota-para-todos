import { simular, tributosNota, precisaCnpjTecnico, P, REGIMES, round2 } from '../lib/tax.js';
import { escopo } from '../scope.js';
import { linhasConciliacao } from './conciliacao.js';

export default async function (app) {
  const db = app.db;
  const pre = { preHandler: app.auth };

  app.get('/impostos/parametros', async () => ({ parametros: P, regimes: REGIMES }));
  app.post('/impostos/simular', async (req) => simular(req.body || {}));
  app.post('/impostos/cnpj-tecnico', async (req) => precisaCnpjTecnico(req.body || {}));

  // Apuração estimada por empresa e mês, a partir das NFS-e autorizadas em produção
  app.get('/impostos/apuracao', pre, async (req) => {
    const ids = await escopo(db, req.user, req.query.empresa);
    const { rows } = await db.query(`
      SELECT e.id AS empresa_id, e.nome, e.regime, e.reducao, e.aliquota_iss, to_char(n.data,'YYYY-MM') AS mes, count(*)::int AS notas, sum(n.valor)::float AS faturado,
        (SELECT sum(n2.valor)::float / GREATEST(count(DISTINCT to_char(n2.data,'YYYY-MM')),1) * 12 FROM notas n2
          WHERE n2.empresa_id=e.id AND n2.status='autorizada' AND n2.ambiente='producao'
            AND n2.data >= (date_trunc('month', min(n.data)) - interval '12 months') AND n2.data < date_trunc('month', min(n.data))) AS rbt12
      FROM notas n JOIN empresas e ON e.id=n.empresa_id
      WHERE n.empresa_id = ANY($1) AND n.status='autorizada' AND n.ambiente='producao' ${req.query.mes ? "AND to_char(n.data,'YYYY-MM')=$2" : ''}
      GROUP BY e.id, mes ORDER BY mes DESC, e.nome`, req.query.mes ? [ids, req.query.mes] : [ids]);
    return rows.map((r) => {
      const regime = r.regime === 'snauto' ? 'sn3' : r.regime;
      const t = tributosNota({ valor: r.faturado, regime, reducao: r.reducao, iss: r.aliquota_iss, rbt12: r.rbt12 || r.faturado * 12 });
      const total = round2(r.regime === 'mei' ? P.SM * .05 + 5 : (t.das ?? 0) + (t.cbs ?? 0) + (t.ibs ?? 0) + (t.iss ?? 0));
      return { ...r, tributos: t, total };
    });
  });

  // Painel: indicadores, série mensal e alertas
  app.get('/painel', pre, async (req) => {
    const ids = await escopo(db, req.user, req.query.empresa);
    const mes = req.query.mes;
    const linhas = await linhasConciliacao(db, ids, mes);
    const soma = (st, k) => round2(linhas.filter((l) => l.status === st).reduce((s, l) => s + (l[k] || 0), 0));
    const { rows: serie } = await db.query(`
      SELECT mes, sum(pix)::float AS pix, sum(nf)::float AS nf FROM (
        SELECT to_char(data,'YYYY-MM') mes, valor pix, 0 nf FROM pix WHERE empresa_id = ANY($1) AND valor > 0
        UNION ALL SELECT to_char(data,'YYYY-MM'), 0, valor FROM notas WHERE empresa_id = ANY($1) AND status='autorizada' AND ambiente='producao'
      ) x GROUP BY mes ORDER BY mes DESC LIMIT 12`, [ids]);
    const { rows: [dev] } = await db.query(`SELECT count(*)::int q, coalesce(sum(valor),0)::float v FROM pix WHERE empresa_id = ANY($1) AND valor < 0 ${mes ? "AND to_char(data,'YYYY-MM')=$2" : ''}`, mes ? [ids, mes] : [ids]);
    const { rows: [dup] } = await db.query(`SELECT count(*)::int q FROM (SELECT 1 FROM pix WHERE empresa_id = ANY($1) AND valor>0 AND pagador_doc IS NOT NULL GROUP BY empresa_id, pagador_doc, valor, data HAVING count(*)>1) d`, [ids]);
    const { rows: certs } = await db.query(`SELECT nome, cert_validade FROM empresas WHERE id = ANY($1) AND cert_validade IS NOT NULL AND cert_validade < now() + interval '30 days'`, [ids]);
    const kpi = {
      pixRecebido: soma('conciliado', 'pix_valor') + soma('divergencia', 'pix_valor') + soma('pix_sem_nota', 'pix_valor'),
      faturado: soma('conciliado', 'nota_valor') + soma('divergencia', 'nota_valor') + soma('nota_sem_pix', 'nota_valor'),
      pixSemNota: soma('pix_sem_nota', 'pix_valor'), qPixSemNota: linhas.filter((l) => l.status === 'pix_sem_nota').length,
      notaSemPix: soma('nota_sem_pix', 'nota_valor'), qNotaSemPix: linhas.filter((l) => l.status === 'nota_sem_pix').length,
      conciliados: linhas.filter((l) => l.status === 'conciliado').length, itens: linhas.length,
    };
    const alertas = [];
    if (kpi.pixSemNota > 0) alertas.push({ nivel: 'atencao', texto: `R$ ${kpi.pixSemNota.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} recebidos via PIX sem nota fiscal. A e-Financeira informa à Receita o total mensal movimentado; a diferença para o faturado pode gerar malha.` });
    const div = linhas.filter((l) => l.status === 'divergencia').length;
    if (div) alertas.push({ nivel: 'erro', texto: `${div} pagamento(s) com valor diferente da nota. Verifique descontos, retenções ou pagamento parcial.` });
    if (dev.q) alertas.push({ nivel: 'erro', texto: `${dev.q} devolução(ões) PIX (R$ ${Math.abs(dev.v).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}). Pode ser MED ou estorno: avalie cancelar ou substituir a nota.` });
    if (dup.q) alertas.push({ nivel: 'atencao', texto: `${dup.q} possível(is) pagamento(s) em duplicidade. Na cobrança híbrida PIX/boleto (Res. BCB 587, a partir de 01/02/2027), o valor duplicado deve ser devolvido em até 24 h.` });
    for (const c of certs) alertas.push({ nivel: 'erro', texto: `Certificado A1 de ${c.nome} vence em ${c.cert_validade.split('-').reverse().join('/')}.` });
    return { kpi, serie: serie.reverse(), alertas };
  });
}
