const days = (a, b) => Math.abs((new Date(`${a}T12:00:00Z`) - new Date(`${b}T12:00:00Z`)) / 864e5);

/**
 * Motor de conciliação PIX × NFS-e (puro, testável).
 * @param pix   [{id, empresaId, data, valor, pagadorDoc, txid}]
 * @param notas [{id, empresaId, data, valor, tomaDoc, txid, status}]
 * @param fixos [{pixId, notaId}] vínculos manuais que devem ser preservados
 * @returns [{pixId, notaId, tipo:'auto'|'divergencia', score}]
 */
export function conciliar(pix, notas, fixos = []) {
  const usedP = new Set(fixos.map((l) => l.pixId)), usedN = new Set(fixos.map((l) => l.notaId));
  const cands = [];
  for (const p of pix) {
    if (usedP.has(p.id) || !(p.valor > 0)) continue;
    for (const n of notas) {
      if (usedN.has(n.id) || n.empresaId !== p.empresaId || n.status !== 'autorizada') continue;
      const dd = days(p.data, n.data);
      if (dd > 60) continue;
      const sameDoc = p.pagadorDoc && p.pagadorDoc === n.tomaDoc;
      const diff = Math.abs(p.valor - n.valor);
      let score = 0, tipo = 'auto';
      if (p.txid && n.txid && p.txid === n.txid) score = 1000;
      else if (diff < 0.01 && sameDoc) score = 500 - dd;
      else if (diff < 0.01 && !p.pagadorDoc && dd <= 10) score = 200 - dd;
      else if (sameDoc && n.valor > 0 && diff / n.valor <= 0.3) { score = 100 - dd; tipo = 'divergencia'; }
      if (score > 0) cands.push({ pixId: p.id, notaId: n.id, score, tipo });
    }
  }
  cands.sort((a, b) => b.score - a.score);
  const out = [];
  for (const c of cands) {
    if (usedP.has(c.pixId) || usedN.has(c.notaId)) continue;
    usedP.add(c.pixId); usedN.add(c.notaId); out.push(c);
  }
  return out;
}
