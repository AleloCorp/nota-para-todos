import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';
import { onlyDoc } from './cnpj.js';

const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false, attributeNamePrefix: '@' });

const find = (o, key) => {
  if (!o || typeof o !== 'object') return undefined;
  if (key in o) return o[key];
  for (const v of Object.values(o)) { const r = find(v, key); if (r !== undefined) return r; }
  return undefined;
};
const txt = (v) => (v == null ? '' : typeof v === 'object' ? String(v['#text'] ?? '') : String(v)).trim();

/** Lê um XML de NFS-e padrão Nacional (SEFIN). Retorna null se não for NFS-e. */
export function parseNFSe(xml) {
  let doc;
  try { doc = parser.parse(xml); } catch { return null; }
  const inf = find(doc, 'infNFSe');
  if (!inf) return null;
  const emit = find(inf, 'emit') || find(inf, 'prest') || {};
  const toma = find(inf, 'toma') || {};
  const dps = find(inf, 'infDPS') || {};
  const valor = parseFloat(txt(find(find(inf, 'valores') || {}, 'vServ')) || txt(find(inf, 'vServ')) || txt(find(inf, 'vLiq')) || '0');
  return {
    chave: txt(inf['@Id']).replace(/^NFS/, ''),
    numero: txt(find(inf, 'nNFSe')),
    data: (txt(find(dps, 'dhEmi')) || txt(find(inf, 'dhProc'))).slice(0, 10),
    emitDoc: onlyDoc(txt(emit.CNPJ) || txt(emit.CPF)),
    emitNome: txt(emit.xNome),
    tomaDoc: onlyDoc(txt(toma.CNPJ) || txt(toma.CPF)),
    tomaNome: txt(toma.xNome),
    tomaEmail: txt(toma.email),
    valor,
    ambiente: txt(find(dps, 'tpAmb') || find(inf, 'ambGer')) === '2' ? 'homologacao' : 'producao',
    status: find(doc, 'infPedReg') || find(doc, 'e101101') ? 'cancelada' : 'autorizada',
    cTribNac: txt(find(inf, 'cTribNac')),
    descricao: txt(find(inf, 'xDescServ')),
  };
}

/** Aceita buffer de XML ou ZIP; devolve lista de {nome, xml}. */
export async function extrairXmls(nome, buf) {
  if (/\.zip$/i.test(nome) || (buf[0] === 0x50 && buf[1] === 0x4b)) {
    const z = await JSZip.loadAsync(buf);
    const out = [];
    for (const [n, f] of Object.entries(z.files)) if (!f.dir && /\.xml$/i.test(n)) out.push({ nome: n, xml: await f.async('string') });
    return out;
  }
  return [{ nome, xml: buf.toString('utf8') }];
}
