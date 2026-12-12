// Montagem da DPS (Declaração de Prestação de Serviço) – NFS-e Padrão Nacional.
// Leiaute de referência: DPS v1.00/1.01 (SEFIN Nacional). VALIDAR em Produção Restrita antes de produção.
import { onlyDoc } from '../lib/cnpj.js';

const x = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const tag = (t, v) => (v === undefined || v === null || v === '' ? '' : `<${t}>${x(v)}</${t}>`);
const docTag = (d) => (onlyDoc(d).length === 11 ? tag('CPF', onlyDoc(d)) : tag('CNPJ', onlyDoc(d)));

export function idDps({ codMunicipio, docPrestador, serie, ndps }) {
  const d = onlyDoc(docPrestador);
  const tpInsc = d.length === 11 ? '1' : '2';
  return `DPS${codMunicipio}${tpInsc}${d.padStart(14, '0')}${String(serie).padStart(5, '0')}${String(ndps).padStart(15, '0')}`;
}

function dhLocal(d = new Date()) {
  // horário de Brasília (UTC-3), formato AAAA-MM-DDThh:mm:ss-03:00; 1 min no passado para evitar rejeição de data futura
  const t = new Date(d.getTime() - 3 * 3600e3 - 60e3);
  return `${t.toISOString().slice(0, 19)}-03:00`;
}

/** opSimpNac: 1 = não optante, 2 = MEI, 3 = ME/EPP do Simples. */
const opSimpNac = (regime) => (regime === 'mei' ? 2 : regime === 'pf' ? 1 : 3);

/**
 * @param e empresa {doc, inscricao_municipal, cod_municipio, regime, ambiente, serie_dps}
 * @param n nota {ndps, dCompet, toma:{doc,nome,email}, valor, cTribNac, descricao, cNBS?, ibscbs?}
 */
export function montarDps(e, n, agora = new Date()) {
  const Id = idDps({ codMunicipio: e.cod_municipio, docPrestador: e.doc, serie: e.serie_dps, ndps: n.ndps });
  const tpAmb = e.ambiente === 'producao' ? 1 : 2;
  const toma = n.toma?.doc ? `<toma>${docTag(n.toma.doc)}${tag('xNome', n.toma.nome)}${tag('email', n.toma.email)}</toma>` : '';
  const totTrib = e.regime === 'pf' ? '<totTrib><indTotTrib>0</indTotTrib></totTrib>' : '<totTrib><indTotTrib>0</indTotTrib></totTrib>';
  const xml =
    `<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00">` +
    `<infDPS Id="${Id}">` +
    tag('tpAmb', tpAmb) + tag('dhEmi', dhLocal(agora)) + tag('verAplic', 'NotaParaTodos-0.1') +
    tag('serie', e.serie_dps) + tag('nDPS', n.ndps) + tag('dCompet', n.dCompet) + tag('tpEmit', 1) + tag('cLocEmi', e.cod_municipio) +
    `<prest>${docTag(e.doc)}${tag('IM', e.inscricao_municipal)}${tag('email', e.email)}` +
    `<regTrib>${tag('opSimpNac', opSimpNac(e.regime))}${e.regime.startsWith('sn') ? tag('regApTribSN', 1) : ''}${tag('regEspTrib', 0)}</regTrib></prest>` +
    toma +
    `<serv><locPrest>${tag('cLocPrestacao', n.cLocPrestacao || e.cod_municipio)}</locPrest>` +
    `<cServ>${tag('cTribNac', n.cTribNac)}${tag('xDescServ', n.descricao)}${tag('cNBS', n.cNBS)}</cServ></serv>` +
    `<valores><vServPrest>${tag('vServ', Number(n.valor).toFixed(2))}</vServPrest>` +
    `<trib><tribMun>${tag('tribISSQN', 1)}${tag('tpRetISSQN', n.issRetido ? 2 : 1)}</tribMun>${totTrib}</trib></valores>` +
    (n.ibscbs || '') +
    `</infDPS></DPS>`;
  return { Id, xml };
}

export function montarCancelamento({ chave, docAutor, ambiente, motivo, codigoMotivo = 1, nPedido = 1 }, agora = new Date()) {
  const Id = `PRE${chave}101101${String(nPedido).padStart(3, '0')}`;
  const autor = onlyDoc(docAutor).length === 11 ? tag('CPFAutor', onlyDoc(docAutor)) : tag('CNPJAutor', onlyDoc(docAutor));
  const xml = `<pedRegEvento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00"><infPedReg Id="${Id}">` +
    tag('tpAmb', ambiente === 'producao' ? 1 : 2) + tag('verAplic', 'NotaParaTodos-0.1') + tag('dhEvento', dhLocal(agora)) + autor +
    tag('chNFSe', chave) + tag('nPedRegEvento', nPedido) +
    `<e101101>${tag('xDesc', 'Cancelamento de NFS-e')}${tag('cMotivo', codigoMotivo)}${tag('xMotivo', motivo)}</e101101>` +
    `</infPedReg></pedRegEvento>`;
  return { Id, xml };
}
