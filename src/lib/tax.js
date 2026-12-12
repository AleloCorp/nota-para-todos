// Cálculos tributários 2026/2027 (estimativas). Fontes no README.
export const P = {
  SM: 1621,              // salário mínimo 2026
  TETO_INSS: 8475.55,    // teto INSS 2026
  MEI_LIM: 110000,       // MEI 2027
  NANO_LIM: 55000,       // nanoempreendedor 2027 (metade do MEI)
  CBS: 10.4,             // alíquota-padrão CBS 2027 (PRS 76/2026)
  IBS: 0.1,              // IBS 2027-2028
  DIV_LIM: 50000,        // IR 10% sobre lucros/dividendos acima de R$ 50 mil/mês (Lei 15.270/2025)
};

export const REGIMES = { pf: 'PF com CNPJ técnico', mei: 'MEI', sn3: 'Simples · Anexo III', sn4: 'Simples · Anexo IV', sn5: 'Simples · Anexo V', snauto: 'Simples · Fator R' };

export const ANEXOS = {
  III: [[180e3, .06, 0], [360e3, .112, 9360], [720e3, .135, 17640], [1.8e6, .16, 35640], [3.6e6, .21, 125640], [4.8e6, .33, 648e3]],
  IV: [[180e3, .045, 0], [360e3, .09, 8100], [720e3, .102, 12420], [1.8e6, .14, 39780], [3.6e6, .22, 183780], [4.8e6, .33, 828e3]],
  V: [[180e3, .155, 0], [360e3, .18, 4500], [720e3, .195, 9900], [1.8e6, .205, 17100], [3.6e6, .23, 62100], [4.8e6, .305, 540e3]],
};

export function aliquotaSimples(rbt12, anexo) {
  const t = ANEXOS[anexo];
  if (!t) throw new Error(`Anexo inválido: ${anexo}`);
  if (rbt12 <= 0) return t[0][1];
  const f = t.find((x) => rbt12 <= x[0]) || t[5];
  return Math.max(0, (rbt12 * f[1] - f[2]) / rbt12);
}

// IRPF mensal 2026 com a redução da Lei 15.270/2025 (isenção efetiva até R$ 5.000)
export function irMensal(base) {
  if (base <= 2428.80) return 0;
  const t = [[2826.65, .075, 182.16], [3751.05, .15, 394.16], [4664.68, .225, 675.49], [Infinity, .275, 908.73]].find((x) => base <= x[0]);
  const ir = Math.max(0, base * t[1] - t[2]);
  const red = base <= 5000 ? ir : base <= 7350 ? Math.max(0, 978.62 - 0.133145 * base) : 0;
  return round2(Math.max(0, ir - red));
}

export const round2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

/**
 * Compara regimes para uma receita mensal.
 * @param {object} p {receita, despesas, compras, reducao(0|30|60), iss(%), proLabore(% receita), anexo('auto'|'III'|'IV'|'V'), contador, cbs, ibs, atividadeMei(bool)}
 */
export function simular(p) {
  const R = +p.receita || 0, D = Math.min(+p.despesas || 0, R), C = Math.min(+p.compras || 0, D);
  const red = (+p.reducao || 0) / 100, cbs = (p.cbs ?? P.CBS) / 100, ibs = (p.ibs ?? P.IBS) / 100, iss = (p.iss ?? 5) / 100;
  const anual = R * 12, out = [];

  const nano = !!p.atividadeMei && anual <= P.NANO_LIM;
  const pCBS = nano ? 0 : Math.max(0, R * cbs * (1 - red) - C * cbs);
  const pIBS = nano ? 0 : Math.max(0, R * ibs * (1 - red) - C * ibs);
  const pISS = R * iss, pINSS = .2 * Math.min(R, P.TETO_INSS);
  const pIR = irMensal(Math.max(0, R - D - pINSS - pISS - pCBS - pIBS));
  out.push({ regime: nano ? 'nano' : 'pf', nome: nano ? 'PF nanoempreendedor' : 'PF com CNPJ técnico', itens: [['CBS', pCBS], ['IBS', pIBS], ['ISS', pISS], ['INSS (20%, autônomo)', pINSS], ['IRPF carnê-leão', pIR]], contador: 0 });

  if (p.atividadeMei && anual <= P.MEI_LIM) out.push({ regime: 'mei', nome: 'MEI', itens: [['DAS (INSS 5% do mínimo + ISS)', P.SM * .05 + 5]], contador: 0 });

  if (anual <= 4.8e6 && R > 0) {
    const pro = Math.max(P.SM, R * (p.proLabore ?? 28) / 100), fr = pro * 12 / anual;
    const anx = !p.anexo || p.anexo === 'auto' ? (fr >= .28 ? 'III' : 'V') : p.anexo;
    const aq = aliquotaSimples(anual, anx), das = R * aq, inss = .11 * Math.min(pro, P.TETO_INSS), cpp = anx === 'IV' ? .2 * pro : 0;
    const irPro = irMensal(pro - inss), cont = +p.contador || 0;
    const lucro = Math.max(0, R - D - das - pro - cpp - cont), irDiv = lucro > P.DIV_LIM ? lucro * .1 : 0;
    out.push({ regime: 'sn', anexo: anx, fatorR: fr, aliquotaEfetiva: aq, nome: `Simples Nacional · Anexo ${anx}`,
      itens: [['DAS', das], ['INSS do pró-labore (11%)', inss], ...(cpp ? [['CPP patronal (20%)', cpp]] : []), ['IRPF do pró-labore', irPro], ...(irDiv ? [['IR 10% sobre lucros > R$ 50 mil/mês', irDiv]] : [])], contador: cont });
  }
  for (const o of out) {
    o.itens = o.itens.map(([k, v]) => [k, round2(v)]);
    o.impostos = round2(o.itens.reduce((s, x) => s + x[1], 0));
    o.custo = round2(o.impostos + o.contador);
    o.liquido = round2(R - D - o.custo);
    o.carga = R ? o.custo / R : 0;
  }
  const melhor = out.reduce((a, b) => (b.liquido > a.liquido ? b : a), out[0]);
  return { resultados: out, melhor: melhor?.regime };
}

/** Tributos de uma nota conforme o regime da empresa (estimativa). */
export function tributosNota({ valor, regime, reducao = 0, iss = 5, rbt12 = 0, cbs = P.CBS, ibs = P.IBS }) {
  const red = reducao / 100;
  if (regime === 'pf') return { cbs: round2(valor * cbs / 100 * (1 - red)), ibs: round2(valor * ibs / 100 * (1 - red)), iss: round2(valor * iss / 100) };
  if (regime === 'mei') return { das: 0 };
  const anx = regime === 'sn5' ? 'V' : regime === 'sn4' ? 'IV' : 'III';
  return { das: round2(valor * aliquotaSimples(rbt12 || valor * 12, anx)), anexo: anx };
}

/** "Preciso do CNPJ técnico?" */
export function precisaCnpjTecnico({ tipo, receitaAnual = 0, atividadeMei = false, imoveis = 0 }) {
  if (tipo === 'clt') return { precisa: false, motivo: 'Sem atividade econômica própria.' };
  if (tipo === 'mei' || tipo === 'pj') return { precisa: false, motivo: 'Já possui CNPJ próprio.' };
  if (tipo === 'aluguel') return imoveis >= 4 && receitaAnual > 260500
    ? { precisa: true, motivo: '4 ou mais imóveis e receita de aluguel acima de R$ 260,5 mil/ano.' }
    : { precisa: false, motivo: 'Locação abaixo dos limites de contribuinte de IBS/CBS.' };
  if (atividadeMei && receitaAnual <= P.NANO_LIM) return { precisa: false, motivo: 'Nanoempreendedor: fora do IBS/CBS (receita até R$ 55 mil em 2027).' };
  return { precisa: true, motivo: 'Profissional autônomo/liberal contribuinte de IBS/CBS: NFS-e obrigatória a partir de 01/01/2027.' };
}
