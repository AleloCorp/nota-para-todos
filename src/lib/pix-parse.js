import { onlyDoc } from './cnpj.js';

const DOC_RE = /\b([0-9A-Z]{2}\.?[0-9A-Z]{3}\.?[0-9A-Z]{3}\/?[0-9A-Z]{4}-?\d{2}|\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/i;

/** Extrato OFX: só créditos (entradas). Devoluções/estornos (valor negativo com "PIX"/"DEVOL") também entram. */
export function parseOFX(txt) {
  const out = [];
  const g = (b, t) => { const m = b.match(new RegExp(`<${t}>([^<\\r\\n]*)`, 'i')); return m ? m[1].trim() : ''; };
  for (const b of txt.split(/<STMTTRN>/i).slice(1)) {
    const valor = parseFloat(g(b, 'TRNAMT').replace(',', '.'));
    const memo = `${g(b, 'NAME')} ${g(b, 'MEMO')}`.trim();
    const isPix = /pix/i.test(memo);
    if (!isPix && !(valor > 0)) continue;
    if (!isPix && !/CREDIT|DEP|XFER/i.test(g(b, 'TRNTYPE'))) continue;
    const dt = g(b, 'DTPOSTED');
    const m = memo.match(DOC_RE);
    out.push({ data: `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`, valor, pagadorNome: memo.replace(/^pix\s*(recebido|enviado)?\s*[-:]?\s*/i, '').slice(0, 120), pagadorDoc: m ? onlyDoc(m[1]) : '', e2eid: g(b, 'FITID'), txid: '', origem: 'ofx' });
  }
  return out;
}

/** CSV: data;valor;pagador_nome;pagador_doc;e2eid;txid (separador ; ou ,). */
export function parseCSV(txt) {
  const lines = txt.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = lines[0].includes(';') ? ';' : ',';
  const h = lines[0].split(sep).map((x) => x.trim().toLowerCase());
  const ix = (n) => h.findIndex((x) => x.startsWith(n));
  const [iD, iV, iN, iP, iE, iT] = ['data', 'valor', 'pagador_nome', 'pagador_doc', 'e2e', 'txid'].map(ix);
  return lines.slice(1).map((l) => {
    const c = l.split(sep).map((x) => x.trim().replace(/^"|"$/g, ''));
    let d = c[iD] || '';
    if (/^\d{2}\/\d{2}\/\d{4}/.test(d)) d = `${d.slice(6, 10)}-${d.slice(3, 5)}-${d.slice(0, 2)}`;
    let v = c[iV] || '0';
    v = v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v;
    return { data: d.slice(0, 10), valor: parseFloat(v), pagadorNome: c[iN] || '', pagadorDoc: onlyDoc(c[iP]), e2eid: c[iE] || '', txid: c[iT] || '', origem: 'csv' };
  }).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.data) && !Number.isNaN(r.valor));
}

/** Webhook padrão API PIX do BCB: { pix: [{ endToEndId, txid, valor, horario, pagador:{cpf|cnpj,nome}, devolucoes }] } */
export function parseWebhook(body) {
  const list = Array.isArray(body?.pix) ? body.pix : [];
  return list.filter((p) => p.endToEndId && p.valor).map((p) => ({
    data: String(p.horario || '').slice(0, 10),
    valor: parseFloat(p.valor),
    pagadorNome: p.pagador?.nome || p.infoPagador || '',
    pagadorDoc: onlyDoc(p.pagador?.cnpj || p.pagador?.cpf || ''),
    e2eid: p.endToEndId,
    txid: p.txid || '',
    origem: 'webhook',
  }));
}

export function parseExtrato(nome, txt) {
  return /<OFX>|<STMTTRN>/i.test(txt) ? parseOFX(txt) : parseCSV(txt);
}
