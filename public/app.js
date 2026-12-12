// Nota para Todos — interface (JS puro, sem build)
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (v) => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dBR = (s) => (s ? s.slice(0, 10).split('-').reverse().join('/') : '');
const fmtDoc = (d = '') => (d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d);
const pct = (v) => `${(v * 100).toFixed(1).replace('.', ',')}%`;

async function api(url, opt = {}) {
  const o = { credentials: 'same-origin', ...opt };
  if (opt.json !== undefined) { o.method ||= 'POST'; o.headers = { 'Content-Type': 'application/json' }; o.body = JSON.stringify(opt.json); }
  const r = await fetch(url, o);
  if (r.status === 401 && !url.includes('/auth/')) { showAuth(); throw new Error('Faça login.'); }
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new Error(data?.erro || `Erro ${r.status}`);
  return data;
}
function toast(msg, bad) {
  const t = document.createElement('div'); t.className = `toast${bad ? ' bad' : ''}`; t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 5000);
}
const run = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };
const dialog = (html) => { $('dlgBody').innerHTML = html; $('dlg').showModal(); };
$('dlgClose').onclick = () => $('dlg').close();

/* ---------- Autenticação ---------- */
let ME = null, EMPRESAS = [];
function showAuth() { $('auth').classList.remove('hide'); $('appUI').classList.add('hide'); }
$('toReg').onclick = () => { $('fLogin').classList.add('hide'); $('fReg').classList.remove('hide'); };
$('toLogin').onclick = () => { $('fReg').classList.add('hide'); $('fLogin').classList.remove('hide'); };
$('fLogin').onsubmit = async (e) => {
  e.preventDefault(); $('eLogin').textContent = '';
  try { await api('/api/auth/login', { json: Object.fromEntries(new FormData(e.target)) }); await boot(); } catch (err) { $('eLogin').textContent = err.message; }
};
$('fReg').onsubmit = async (e) => {
  e.preventDefault(); $('eReg').textContent = '';
  try { await api('/api/auth/registrar', { json: Object.fromEntries(new FormData(e.target)) }); await boot(); } catch (err) { $('eReg').textContent = err.message; }
};
$('bSair').onclick = run(async () => { await api('/api/auth/sair', { method: 'POST' }); showAuth(); });

/* ---------- Navegação ---------- */
const VIEWS = {
  painel: ['Painel', viewPainel], conciliacao: ['Conciliação', viewConc], notas: ['Notas', viewNotas], pix: ['PIX', viewPix],
  impostos: ['Impostos', viewImpostos], cnpj: ['CNPJ técnico', viewCnpj], empresas: ['Empresas', viewEmpresas], usuarios: ['Usuários', viewUsuarios],
};
function nav() {
  const cur = location.hash.slice(1) || 'painel';
  $('nav').innerHTML = Object.entries(VIEWS).filter(([k]) => k !== 'usuarios' || ME.usuario.perfil === 'dono')
    .map(([k, [l]]) => `<button data-v="${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('');
  $('filtros').classList.toggle('hide', ['cnpj', 'usuarios'].includes(cur));
  (VIEWS[cur] || VIEWS.painel)[1]().catch((e) => toast(e.message, true));
}
$('nav').onclick = (e) => { const b = e.target.closest('button'); if (b) location.hash = b.dataset.v; };
addEventListener('hashchange', nav);
$('fEmp').onchange = $('fMes').onchange = nav;
const qs = () => new URLSearchParams(Object.entries({ empresa: $('fEmp').value, mes: $('fMes').value }).filter(([, v]) => v)).toString();

async function carregarEmpresas() {
  EMPRESAS = await api('/api/empresas');
  const v = $('fEmp').value;
  $('fEmp').innerHTML = (EMPRESAS.length > 1 || !EMPRESAS.length ? '<option value="">Todas as empresas</option>' : '') + EMPRESAS.map((e) => `<option value="${e.id}">${esc(e.nome)} · ${esc(fmtDoc(e.doc))}</option>`).join('');
  if (EMPRESAS.some((e) => String(e.id) === v)) $('fEmp').value = v;
}
async function boot() {
  try { ME = await api('/api/auth/eu'); } catch { return showAuth(); }
  $('auth').classList.add('hide'); $('appUI').classList.remove('hide');
  $('uNome').textContent = `${ME.usuario.nome} · ${ME.org.nome}`;
  await carregarEmpresas();
  if (!EMPRESAS.length && !location.hash) location.hash = 'empresas';
  nav();
}

/* ---------- Painel ---------- */
async function viewPainel() {
  const p = await api(`/api/painel?${qs()}`);
  const k = p.kpi;
  const K = [['PIX recebidos', brl(k.pixRecebido), '', 'var(--g)'], ['Faturado em NFS-e', brl(k.faturado), '', 'var(--b)'],
    ['PIX sem nota', brl(k.pixSemNota), `${k.qPixSemNota} recebimentos descobertos`, 'var(--a)'], ['Nota sem PIX', brl(k.notaSemPix), `${k.qNotaSemPix} a receber ou outro meio`, 'var(--b)'],
    ['Conciliação', k.itens ? `${Math.round(k.conciliados / k.itens * 100)}%` : '—', `${k.conciliados} de ${k.itens} itens`, 'var(--g)']];
  const mx = Math.max(1, ...p.serie.map((s) => Math.max(s.pix, s.nf)));
  $('view').innerHTML = `<div class="grid">${K.map((x) => `<div class="card kpi"><small>${x[0]}</small><b style="color:${x[3]}">${x[1]}</b><span>${x[2]}</span></div>`).join('')}</div>
  <div class="two" style="margin-top:14px">
    <div class="card"><h2>PIX recebido × faturado em NF</h2><p class="sub">Últimos 12 meses. A diferença é o faturamento sem nota.</p><div class="bars">${p.serie.map((s) => `<div class="bar"><span class="mono">${s.mes.slice(5)}/${s.mes.slice(0, 4)}</span><div class="tr"><i style="width:${s.pix / mx * 100}%;background:var(--g)"></i><i style="width:${s.nf / mx * 100}%;background:var(--b)"></i><em>PIX ${brl(s.pix)} · NF ${brl(s.nf)}${s.pix - s.nf > 0.01 ? ` · <span style="color:var(--a)">${brl(s.pix - s.nf)} sem nota</span>` : ''}</em></div></div>`).join('') || '<p class="note">Importe notas e PIX para ver o gráfico.</p>'}</div></div>
    <div class="card"><h2>Alertas</h2><p class="sub">Risco fiscal, Res. BCB 587/2026 e certificados</p>${p.alertas.map((a) => `<div class="alert ${a.nivel === 'erro' ? 'r' : ''}">${esc(a.texto)}</div>`).join('') || '<p class="note">Nenhum alerta.</p>'}</div>
  </div>`;
}

/* ---------- Conciliação ---------- */
const ST = { conciliado: ['t-ok', 'Conciliado'], divergencia: ['t-div', 'Divergência'], pix_sem_nota: ['t-pix', 'PIX sem nota'], nota_sem_pix: ['t-nf', 'Nota sem PIX'] };
async function viewConc() {
  const rows = await api(`/api/conciliacao?${qs()}`);
  $('view').innerHTML = `<div class="card"><div class="row" style="justify-content:space-between;margin-bottom:12px"><div><h2>Conciliação PIX × NF</h2><p class="sub" style="margin:0">Por valor, pagador = tomador, data e txid. Vincule manualmente quando precisar.</p></div>
  <div class="row"><label>Status<select id="cSt"><option value="">Todos</option>${Object.entries(ST).map(([k, v]) => `<option value="${k}">${v[1]}</option>`).join('')}</select></label><button class="btn pri" id="cRun">Reconciliar</button><a class="btn blue" style="text-decoration:none;display:inline-grid;place-items:center" href="/api/conciliacao.csv?${qs()}">Baixar CSV</a></div></div>
  <div class="scroll"><table class="stack" id="cTab"></table></div></div>`;
  const draw = () => {
    const f = $('cSt').value, R = rows.filter((r) => !f || r.status === f);
    $('cTab').innerHTML = '<thead><tr><th>Status</th><th>Data</th><th>PIX (pagador)</th><th>Valor PIX</th><th>Nota (tomador)</th><th>Valor NF</th><th></th></tr></thead><tbody>' +
      (R.map((r) => `<tr><td><span class="tag ${r.tipo === 'manual' ? 't-man' : ST[r.status][0]}">${r.tipo === 'manual' ? 'Manual' : ST[r.status][1]}</span></td><td class="mono">${dBR(r.data)}</td>
      <td>${r.pix_id ? `${esc(r.pagador_nome)}<br><span class="note mono">${esc(fmtDoc(r.pagador_doc || ''))}</span>` : '—'}</td><td class="v">${r.pix_id ? brl(r.pix_valor) : ''}</td>
      <td>${r.nota_id ? `#${esc(r.numero)} · ${esc(r.toma_nome)}<br><span class="note mono">${esc(fmtDoc(r.toma_doc || ''))}</span>` : '—'}</td><td class="v" style="color:var(--b)">${r.nota_id ? brl(r.nota_valor) : ''}</td>
      <td>${r.status === 'pix_sem_nota' ? `<button class="btn" data-vinc="${r.pix_id}">Vincular</button>` : r.pix_id && r.nota_id ? `<button class="btn" data-desv="${r.pix_id}">Desvincular</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="note">Nada para mostrar.</td></tr>') + '</tbody>';
  };
  draw();
  $('cSt').onchange = draw;
  $('cRun').onclick = run(async () => { const r = await api('/api/conciliacao/executar', { json: { empresaId: $('fEmp').value || undefined } }); toast(`${r.vinculos} vínculo(s) automático(s).`); viewConc(); });
  $('cTab').onclick = run(async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.desv) { await api(`/api/conciliacao/${b.dataset.desv}`, { method: 'DELETE' }); return viewConc(); }
    const p = rows.find((r) => r.pix_id == b.dataset.vinc);
    const livres = rows.filter((r) => r.status === 'nota_sem_pix' && r.empresa_id === p.empresa_id);
    dialog(`<h2>Vincular PIX de ${brl(p.pix_valor)}</h2><p class="sub">${esc(p.pagador_nome)} · ${dBR(p.data)}</p>` + (livres.map((n) => `<button class="btn" style="display:block;width:100%;text-align:left;margin-bottom:6px" data-nota="${n.nota_id}">#${esc(n.numero)} · ${esc(n.toma_nome)} · ${dBR(n.data)} · <b>${brl(n.nota_valor)}</b></button>`).join('') || '<p class="note">Nenhuma nota livre desta empresa.</p>'));
    $('dlgBody').onclick = run(async (ev) => { const nb = ev.target.closest('[data-nota]'); if (!nb) return; await api('/api/conciliacao/vincular', { json: { pixId: p.pix_id, notaId: +nb.dataset.nota } }); $('dlg').close(); viewConc(); });
  });
}

/* ---------- Notas ---------- */
async function viewNotas() {
  const notas = await api(`/api/notas?${qs()}`);
  const empOpts = EMPRESAS.map((e) => `<option value="${e.id}">${esc(e.nome)}</option>`).join('');
  $('view').innerHTML = `<div class="two" style="margin-bottom:14px">
  <form class="card" id="fEmit"><h2>Emitir NFS-e</h2><p class="sub">Pela API da NFS-e Nacional, com o certificado A1 da empresa. Teste primeiro em homologação (Produção Restrita).</p>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">
      <label>Empresa<select name="empresaId" required>${empOpts}</select></label>
      <label>Tomador CPF/CNPJ<input name="tdoc"></label><label>Nome do tomador<input name="tnome"></label><label>E-mail do tomador<input name="temail" type="email"></label>
      <label>Valor (R$)<input name="valor" type="number" step="0.01" required></label><label>Código tributação nacional<input name="cTribNac" placeholder="010701" pattern="\\d{6}" required></label>
      <label>Competência<input name="competencia" type="date"></label><label>Código NBS (opcional)<input name="cNBS"></label>
    </div>
    <label style="margin-top:10px">Descrição do serviço<textarea name="descricao" required></textarea></label>
    <div class="row" style="margin-top:10px"><button class="btn pri">Emitir nota</button><span class="note" id="emitMsg"></span></div></form>
  <div class="card"><h2>Importar NFS-e (XML / ZIP)</h2><p class="sub">Notas emitidas em outros sistemas ou no Emissor Nacional. A empresa é identificada pelo CNPJ do emitente.</p>
    <label>Arquivos<input type="file" id="fNf" accept=".xml,.zip" multiple></label><p class="note" id="nfMsg"></p></div></div>
  <div class="card"><div class="scroll"><table class="stack"><thead><tr><th>Nota</th><th>Data</th><th>Empresa</th><th>Tomador</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead><tbody id="nTab">${
    notas.map((n) => `<tr><td>#${esc(n.numero || n.id)}<br><span class="note">${n.ambiente === 'homologacao' ? 'Homologação' : 'Produção'} · ${n.origem}</span></td><td class="mono">${dBR(n.data)}</td><td>${esc(n.empresa)}</td><td>${esc(n.toma_nome || '')}<br><span class="note mono">${esc(fmtDoc(n.toma_doc || ''))}</span></td><td class="v" style="color:var(--b)">${brl(n.valor)}</td>
    <td><span class="tag ${n.status === 'autorizada' ? 't-ok' : n.status === 'fila' ? 't-pix' : 't-div'}" title="${esc(n.erro || '')}">${esc(n.status)}</span></td>
    <td class="row"><a class="btn" style="text-decoration:none" href="/api/notas/${n.id}/xml">XML</a>${n.status === 'autorizada' ? `<button class="btn red" data-canc="${n.id}">Cancelar</button>` : ''}${n.erro ? `<button class="btn" data-erro="${n.id}">Ver erro</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="note">Nenhuma nota no período.</td></tr>'}</tbody></table></div></div>`;
  $('fEmit').onsubmit = run(async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
    $('emitMsg').textContent = 'Enviando à SEFIN Nacional…';
    try {
      const r = await api('/api/notas/emitir', { json: { empresaId: +f.empresaId, valor: +f.valor, cTribNac: f.cTribNac, descricao: f.descricao, competencia: f.competencia || undefined, cNBS: f.cNBS || undefined, tomador: f.tdoc ? { doc: f.tdoc, nome: f.tnome, email: f.temail } : undefined } });
      toast(`Nota autorizada. Chave ${r.chave}`); viewNotas();
    } catch (err) { $('emitMsg').textContent = err.message; throw err; }
  });
  $('fNf').onchange = run(async (e) => {
    const fd = new FormData(); for (const f of e.target.files) fd.append('arquivo', f);
    $('nfMsg').textContent = 'Importando…';
    const r = await api('/api/notas/importar', { method: 'POST', body: fd });
    $('nfMsg').textContent = `${r.importadas} importadas, ${r.existentes} já existiam, ${r.invalidas} não reconhecidas${r.empresasCriadas ? `, ${r.empresasCriadas} empresa(s) criada(s)` : ''}.`;
    await carregarEmpresas(); setTimeout(viewNotas, 1200);
  });
  $('nTab').onclick = run(async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.erro) return dialog(`<h2>Motivo da recusa</h2><p class="mono">${esc(notas.find((n) => n.id == b.dataset.erro).erro)}</p>`);
    dialog(`<h2>Cancelar nota</h2><form id="fCanc" class="grid" style="grid-template-columns:1fr"><label>Motivo (mín. 15 caracteres)<textarea name="motivo" minlength="15" required></textarea></label><button class="btn red">Confirmar cancelamento</button></form>`);
    $('fCanc').onsubmit = run(async (ev) => { ev.preventDefault(); const r = await api(`/api/notas/${b.dataset.canc}/cancelar`, { json: { motivo: new FormData(ev.target).get('motivo') } }); $('dlg').close(); toast(r.observacao || 'Nota cancelada.'); viewNotas(); });
  });
}

/* ---------- PIX ---------- */
async function viewPix() {
  const pix = await api(`/api/pix?${qs()}`);
  $('view').innerHTML = `<div class="card" style="margin-bottom:14px"><h2>Importar PIX recebidos</h2><p class="sub">Extrato OFX do banco ou CSV com <span class="mono">data;valor;pagador_nome;pagador_doc;e2eid;txid</span>. Para receber automaticamente, gere o webhook da empresa em Empresas e cadastre no seu banco (API PIX).</p>
  <div class="row"><label>Empresa recebedora<select id="pEmp">${EMPRESAS.map((e) => `<option value="${e.id}">${esc(e.nome)}</option>`).join('')}</select></label><label>Arquivos<input type="file" id="fPix" accept=".ofx,.csv,.txt" multiple></label></div><p class="note" id="pixMsg"></p></div>
  <div class="card"><div class="scroll"><table class="stack"><thead><tr><th>Data</th><th>Empresa</th><th>Pagador</th><th>CPF/CNPJ</th><th>E2E / txid</th><th>Valor</th><th></th></tr></thead><tbody id="pTab">${
    pix.map((p) => `<tr><td class="mono">${dBR(p.data)}</td><td>${esc(p.empresa)}</td><td>${esc(p.pagador_nome)}</td><td class="mono">${esc(fmtDoc(p.pagador_doc || ''))}</td><td class="mono note">${esc(p.e2eid)}${p.txid ? `<br>${esc(p.txid)}` : ''}</td><td class="v" style="${p.valor < 0 ? 'color:var(--r)' : ''}">${brl(p.valor)}</td><td><button class="btn red" data-del="${p.id}" aria-label="Excluir">✕</button></td></tr>`).join('') || '<tr><td colspan="7" class="note">Nenhum PIX no período.</td></tr>'}</tbody></table></div></div>`;
  if ($('fEmp').value) $('pEmp').value = $('fEmp').value;
  $('fPix').onchange = run(async (e) => {
    const fd = new FormData(); fd.append('empresaId', $('pEmp').value); for (const f of e.target.files) fd.append('arquivo', f);
    const r = await api('/api/pix/importar', { method: 'POST', body: fd });
    $('pixMsg').textContent = `${r.novos} PIX novos, ${r.existentes} já existiam. Conciliação atualizada.`; setTimeout(viewPix, 1200);
  });
  $('pTab').onclick = run(async (e) => { const b = e.target.closest('[data-del]'); if (!b) return; await api(`/api/pix/${b.dataset.del}`, { method: 'DELETE' }); viewPix(); });
}

/* ---------- Impostos ---------- */
async function viewImpostos() {
  const { regimes } = await api('/api/impostos/parametros');
  const red = '<option value="0">Geral (sem redução)</option><option value="30">Profissão regulamentada (−30%)</option><option value="60">Saúde (−60%)</option>';
  $('view').innerHTML = `<div class="card" style="margin-bottom:14px"><h2>Simulador: qual regime paga menos?</h2><p class="sub">MEI, pessoa física com CNPJ técnico e Simples Nacional com as regras de 2027. Valores mensais. Estimativa para conversar com o contador.</p>
  <form id="sim" class="grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">
    <label>Receita mensal<input name="receita" type="number" step="0.01" value="15000"></label><label>Despesas da atividade/mês<input name="despesas" type="number" step="0.01" value="2000"></label>
    <label>Dessas, compras com crédito IBS/CBS<input name="compras" type="number" step="0.01" value="800"></label><label>Profissão / serviço<select name="reducao">${red}</select></label>
    <label>ISS do município %<input name="iss" type="number" step="0.01" value="5"></label><label>Pró-labore no Simples (% receita)<input name="proLabore" type="number" value="28"></label>
    <label>Anexo do Simples<select name="anexo"><option value="auto">Automático (Fator R)</option><option value="III">III</option><option value="IV">IV</option><option value="V">V</option></select></label>
    <label>Contador no Simples (R$/mês)<input name="contador" type="number" value="450"></label>
    <label style="display:flex;gap:8px;align-items:center;font-size:14px;color:var(--ink)"><input name="atividadeMei" type="checkbox" style="min-height:auto;width:20px;height:20px"> Atividade permitida ao MEI</label>
  </form></div>
  <div class="grid" id="simOut"></div>
  <div class="card" style="margin-top:14px"><h2>Detalhamento</h2><div class="scroll"><table id="simTab"></table></div>
  <p class="note">Premissas: CBS 10,4% e IBS 0,1% (2027), IR 2026 com isenção até R$ 5 mil, teto INSS R$ 8.475,55, salário mínimo R$ 1.621, MEI até R$ 110 mil e nanoempreendedor até R$ 55 mil (2027).</p></div>
  <div class="card" style="margin-top:14px"><h2>Apuração estimada pelas notas</h2><p class="sub">NFS-e autorizadas em produção, com o regime de cada empresa (ajuste em Empresas).</p><div class="scroll"><table class="stack" id="apTab"></table></div></div>`;
  const sim = run(async () => {
    const f = new FormData($('sim')), p = Object.fromEntries(f); p.atividadeMei = f.has('atividadeMei');
    for (const k of ['receita', 'despesas', 'compras', 'reducao', 'iss', 'proLabore', 'contador']) p[k] = +p[k] || 0;
    const r = await api('/api/impostos/simular', { json: p });
    const o = r.resultados;
    $('simOut').innerHTML = o.map((x) => `<div class="card kpi" style="${x.regime === r.melhor ? 'border-color:#059669;background:#06251d' : ''}"><small>${esc(x.nome)}${x.regime === r.melhor ? ' · <span class="ok">menor custo</span>' : ''}</small><b>${brl(x.custo)}<span style="font-size:14px;color:var(--mut)"> /mês</span></b><span>Carga ${pct(x.carga)} · fica com ${brl(x.liquido)}/mês</span></div>`).join('');
    const itens = [...new Set(o.flatMap((x) => x.itens.map((i) => i[0])))];
    $('simTab').innerHTML = `<thead><tr><th>R$/mês</th>${o.map((x) => `<th>${esc(x.nome)}</th>`).join('')}</tr></thead><tbody>` +
      itens.map((n) => `<tr><td>${esc(n)}</td>${o.map((x) => { const i = x.itens.find((y) => y[0] === n); return `<td class="mono">${i ? brl(i[1]) : '—'}</td>`; }).join('')}</tr>`).join('') +
      `<tr><td>Contador</td>${o.map((x) => `<td class="mono">${x.contador ? brl(x.contador) : '—'}</td>`).join('')}</tr><tr><td><b>Total</b></td>${o.map((x) => `<td class="mono"><b>${brl(x.custo)}</b></td>`).join('')}</tr><tr><td><b>Fica com você</b></td>${o.map((x) => `<td class="mono ok"><b>${brl(x.liquido)}</b></td>`).join('')}</tr></tbody>`;
  });
  $('sim').oninput = sim; sim();
  const ap = await api(`/api/impostos/apuracao?${qs()}`);
  $('apTab').innerHTML = '<thead><tr><th>Mês</th><th>Empresa</th><th>Regime</th><th>Notas</th><th>Faturado</th><th>CBS</th><th>IBS</th><th>ISS</th><th>DAS / total</th></tr></thead><tbody>' +
    (ap.map((a) => `<tr><td class="mono">${a.mes.slice(5)}/${a.mes.slice(0, 4)}</td><td>${esc(a.nome)}</td><td>${esc(regimes[a.regime])}${a.reducao ? ` · −${a.reducao}%` : ''}</td><td>${a.notas}</td><td class="v">${brl(a.faturado)}</td>
    <td>${a.tributos.cbs != null ? brl(a.tributos.cbs) : 'no DAS'}</td><td>${a.tributos.ibs != null ? brl(a.tributos.ibs) : 'no DAS'}</td><td>${a.tributos.iss != null ? brl(a.tributos.iss) : 'no DAS'}</td><td class="v" style="color:var(--a)">${brl(a.total)}</td></tr>`).join('') || '<tr><td colspan="9" class="note">Sem notas autorizadas no período.</td></tr>') + '</tbody>';
}

/* ---------- CNPJ técnico ---------- */
async function viewCnpj() {
  $('view').innerHTML = `<div class="two"><div class="card"><h2>Preciso do CNPJ técnico?</h2><p class="sub">CNPJ da Pessoa Física com Atividade Econômica. Cadastro gratuito desde 30/11/2026, NFS-e obrigatória a partir de 01/01/2027 para contribuintes de IBS/CBS.</p>
    <form id="wz" class="grid" style="grid-template-columns:1fr"><label>Como você trabalha?<select name="tipo"><option value="autonomo">Autônomo / profissional liberal</option><option value="mei">Sou MEI</option><option value="pj">Tenho empresa</option><option value="clt">Só CLT, aposentado ou investidor</option><option value="aluguel">Alugo imóveis</option></select></label>
    <label>Receita anual da atividade (R$)<input name="receitaAnual" type="number" value="80000"></label><label>Imóveis alugados<input name="imoveis" type="number" value="0"></label>
    <label style="display:flex;gap:8px;align-items:center;font-size:14px;color:var(--ink)"><input name="atividadeMei" type="checkbox" style="min-height:auto;width:20px;height:20px"> Minha atividade é permitida ao MEI</label></form><div id="wOut" style="margin-top:12px"></div></div>
  <div class="card"><h2>O que muda em 2027</h2>
    <div class="alert b"><b>Não é abrir empresa.</b> Continua pessoa física: CPF, IR e carnê-leão normais. O CNPJ serve para emitir NFS-e e apurar IBS/CBS.</div>
    <div class="alert b">Cadastro: app "CNPJ Pessoa Física com Atividade Econômica" no Portal de Serviços da Receita, com gov.br prata ou ouro. Depois, cadastre o CNPJ aqui em Empresas com o regime "PF com CNPJ técnico".</div>
    <div class="alert">NFS-e a cada serviço, mesmo que o cliente não peça. Saúde continua emitindo também o recibo do Receita Saúde.</div>
    <div class="alert">Redução de 30% para 18 profissões regulamentadas (art. 127 da LC 214/2025) e de 60% para serviços de saúde. O ISS continua até 2028.</div></div></div>`;
  const w = run(async () => {
    const f = new FormData($('wz')), p = Object.fromEntries(f); p.atividadeMei = f.has('atividadeMei'); p.receitaAnual = +p.receitaAnual; p.imoveis = +p.imoveis;
    const r = await api('/api/impostos/cnpj-tecnico', { json: p });
    $('wOut').innerHTML = `<div class="alert ${r.precisa ? 'r' : 'b'}"><b>${r.precisa ? 'Você precisa do CNPJ técnico.' : 'Você não precisa do CNPJ técnico.'}</b> ${esc(r.motivo)}</div>`;
  });
  $('wz').oninput = w; w();
}

/* ---------- Empresas ---------- */
async function viewEmpresas() {
  const { regimes } = await api('/api/impostos/parametros');
  const sel = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}"${k == v ? ' selected' : ''}>${l}</option>`).join('');
  const RED = { 0: 'Geral', 30: 'Regulamentada (−30%)', 60: 'Saúde (−60%)' };
  $('view').innerHTML = `${ME.usuario.perfil !== 'cliente' ? `<form class="card" id="fNova" style="margin-bottom:14px"><h2>Nova empresa ou CNPJ técnico</h2>
    <div class="row"><label>CNPJ (numérico ou alfanumérico)<input name="doc" required placeholder="12.ABC.345/01DE-35"></label><label style="flex:1">Nome / razão social<input name="nome" required></label>
    <label>Regime<select name="regime">${sel(regimes, 'snauto')}</select></label><label>Profissão / serviço<select name="reducao">${sel(RED, 0)}</select></label><button class="btn pri">Salvar</button></div></form>` : ''}
  <div id="eList" style="display:grid;gap:14px">${EMPRESAS.map((e) => `<form class="card" data-id="${e.id}"><div class="row" style="justify-content:space-between"><div><h2>${esc(e.nome)}</h2><p class="sub mono" style="margin:0">${esc(fmtDoc(e.doc))}${/[A-Z]/.test(e.doc) ? ' · alfanumérico' : ''}</p></div>
    <span class="tag ${e.tem_certificado ? 't-ok' : 't-pix'}">${e.tem_certificado ? `Certificado até ${dBR(e.cert_validade)}` : 'Sem certificado A1'}</span></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));margin-top:12px">
      <label>Regime<select name="regime">${sel(regimes, e.regime)}</select></label><label>Profissão / serviço<select name="reducao">${sel(RED, e.reducao)}</select></label>
      <label>ISS %<input name="aliquotaIss" type="number" step="0.01" value="${e.aliquota_iss}"></label><label>Inscrição municipal<input name="inscricaoMunicipal" value="${esc(e.inscricao_municipal || '')}"></label>
      <label>Município (IBGE, 7 dígitos)<input name="codMunicipio" value="${esc(e.cod_municipio || '')}" pattern="\\d{7}"></label><label>E-mail<input name="email" type="email" value="${esc(e.email || '')}"></label>
      <label>Ambiente de emissão<select name="ambiente">${sel({ homologacao: 'Homologação (testes)', producao: 'Produção' }, e.ambiente)}</select></label><label>Série DPS<input name="serieDps" value="${esc(e.serie_dps)}"></label>
    </div>
    <div class="row" style="margin-top:12px"><button class="btn pri">Salvar alterações</button><button type="button" class="btn" data-cert="${e.id}">Enviar certificado A1</button><button type="button" class="btn blue" data-hook="${e.id}">Webhook PIX</button></div></form>`).join('') || '<p class="note">Cadastre sua primeira empresa ou CNPJ técnico, ou importe XMLs em Notas.</p>'}</div>`;
  const nova = $('fNova');
  if (nova) nova.onsubmit = run(async (ev) => { ev.preventDefault(); const p = Object.fromEntries(new FormData(nova)); p.reducao = +p.reducao; await api('/api/empresas', { json: p }); toast('Empresa salva.'); await carregarEmpresas(); viewEmpresas(); });
  $('eList').onsubmit = run(async (ev) => { ev.preventDefault(); const p = Object.fromEntries(new FormData(ev.target)); p.reducao = +p.reducao; p.aliquotaIss = +p.aliquotaIss; await api(`/api/empresas/${ev.target.dataset.id}`, { method: 'PUT', json: p }); toast('Alterações salvas.'); await carregarEmpresas(); });
  $('eList').onclick = run(async (ev) => {
    const b = ev.target.closest('button[type=button]'); if (!b) return;
    if (b.dataset.hook) {
      const r = await api(`/api/empresas/${b.dataset.hook}/webhook-pix`, { method: 'POST' });
      return dialog(`<h2>Webhook PIX</h2><p class="sub">Cadastre esta URL no seu banco (API PIX, webhook de recebimentos). Gerar de novo invalida a anterior.</p><p class="mono" style="word-break:break-all">${esc(location.origin + r.caminho)}</p>`);
    }
    dialog(`<h2>Certificado A1</h2><p class="sub">Arquivo .pfx da empresa. Ele fica guardado criptografado e só é usado para assinar e transmitir notas.</p><form id="fCert" class="grid" style="grid-template-columns:1fr"><label>Arquivo<input type="file" name="pfx" accept=".pfx,.p12" required></label><label>Senha<input type="password" name="senha" required></label><button class="btn pri">Enviar</button></form>`);
    $('fCert').onsubmit = run(async (e2) => { e2.preventDefault(); const r = await api(`/api/empresas/${b.dataset.cert}/certificado`, { method: 'POST', body: new FormData(e2.target) }); $('dlg').close(); toast(`Certificado de ${r.titular} válido até ${new Date(r.validoAte).toLocaleDateString('pt-BR')}.`); await carregarEmpresas(); viewEmpresas(); });
  });
}

/* ---------- Usuários ---------- */
async function viewUsuarios() {
  const us = await api('/api/usuarios');
  $('view').innerHTML = `<form class="card" id="fUser" style="margin-bottom:14px"><h2>Novo usuário</h2><div class="row"><label>Nome<input name="nome" required></label><label>E-mail<input name="email" type="email" required></label><label>Senha inicial<input name="senha" type="password" minlength="8" required></label>
  <label>Perfil<select name="perfil"><option value="equipe">Equipe (todas as empresas)</option><option value="cliente">Cliente (só uma empresa)</option></select></label><label>Empresa do cliente<select name="empresaId"><option value="">—</option>${EMPRESAS.map((e) => `<option value="${e.id}">${esc(e.nome)}</option>`).join('')}</select></label><button class="btn pri">Criar</button></div></form>
  <div class="card"><table class="stack"><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Empresa</th></tr></thead><tbody>${us.map((u) => `<tr><td>${esc(u.nome)}</td><td>${esc(u.email)}</td><td>${esc(u.perfil)}</td><td>${esc(EMPRESAS.find((e) => e.id === u.empresa_id)?.nome || '—')}</td></tr>`).join('')}</tbody></table></div>`;
  $('fUser').onsubmit = run(async (e) => { e.preventDefault(); const p = Object.fromEntries(new FormData(e.target)); p.empresaId = p.empresaId ? +p.empresaId : undefined; await api('/api/usuarios', { json: p }); toast('Usuário criado.'); viewUsuarios(); });
}

boot();
