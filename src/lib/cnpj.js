// CPF/CNPJ helpers. CNPJ alfanumérico (Receita Federal, desde 31/07/2026):
// 12 caracteres [0-9A-Z] + 2 DVs numéricos; valor de cada caractere = ASCII - 48; módulo 11 com pesos 2..9.

export const onlyDoc = (s) => String(s ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');

export function dvCnpj(base12) {
  const calc = (s) => {
    let sum = 0, w = 2;
    for (let i = s.length - 1; i >= 0; i--) { sum += (s.charCodeAt(i) - 48) * w; w = w === 9 ? 2 : w + 1; }
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = calc(base12);
  return `${d1}${calc(base12 + d1)}`;
}

export function validaCnpj(v) {
  const c = onlyDoc(v);
  if (c.length !== 14) return { ok: false, msg: `CNPJ deve ter 14 caracteres (tem ${c.length}).` };
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(c)) return { ok: false, msg: 'Os 2 últimos caracteres (DV) devem ser números.' };
  if (/^(.)\1{13}$/.test(c)) return { ok: false, msg: 'Sequência repetida inválida.' };
  const dv = dvCnpj(c.slice(0, 12));
  return dv === c.slice(12) ? { ok: true, doc: c, alfanumerico: /[A-Z]/.test(c) } : { ok: false, msg: `DV inválido (esperado ${dv}).` };
}

export function validaCpf(v) {
  const c = onlyDoc(v);
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return { ok: false, msg: 'CPF inválido.' };
  const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +c[9] && dv(10) === +c[10] ? { ok: true, doc: c } : { ok: false, msg: 'CPF com DV inválido.' };
}

export const validaDoc = (v) => (onlyDoc(v).length === 11 ? validaCpf(v) : validaCnpj(v));
