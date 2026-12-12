import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPool, migrate } from '../src/db.js';
import { buildApp } from '../src/server.js';

process.env.APP_SECRET ||= 'teste-teste-teste-teste-teste-teste-123';
const URL_DB = process.env.TEST_DATABASE_URL || 'postgres://npt:npt@localhost:5432/npt_test';
let app, pool;

const multipart = (fields, files) => {
  const b = '----npt' + Math.random().toString(16).slice(2);
  const parts = [];
  for (const [k, v] of Object.entries(fields)) parts.push(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`);
  for (const f of files) parts.push(`--${b}\r\nContent-Disposition: form-data; name="arquivo"; filename="${f.nome}"\r\nContent-Type: application/octet-stream\r\n\r\n`, f.conteudo, '\r\n');
  parts.push(`--${b}--\r\n`);
  return { payload: Buffer.concat(parts.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p)))), headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
};

async function conta(email, org) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/registrar', payload: { orgNome: org, nome: 'Fulano', email, senha: 'senha-forte-1' } });
  assert.equal(r.statusCode, 200, r.body);
  return { cookie: `npt=${r.cookies.find((c) => c.name === 'npt').value}` };
}

before(async () => {
  pool = createPool(URL_DB);
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
  app = await buildApp({ pool, logger: process.env.LOG ? { level: "error" } : false });
});
after(async () => { await app.close(); await pool.end(); });

test('fluxo completo: conta, empresa, importação de NFS-e e PIX, conciliação, painel e isolamento', async () => {
  const a = await conta('a@ex.com', 'Escritório A');
  const h = { cookie: a.cookie };
  assert.equal((await app.inject({ url: '/api/empresas' })).statusCode, 401);

  let r = await app.inject({ method: 'POST', url: '/api/empresas', headers: h, payload: { doc: '12.ABC.345/01DE-35', nome: 'Nova Ltda', regime: 'pf', reducao: 60 } });
  assert.equal(r.statusCode, 200, r.body);
  r = await app.inject({ method: 'POST', url: '/api/empresas', headers: h, payload: { doc: '12.ABC.345/01DE-36', nome: 'X' } });
  assert.equal(r.statusCode, 400);

  const xml = fs.readFileSync(new URL('./fixtures/nfse.xml', import.meta.url));
  let m = multipart({}, [{ nome: 'nota.xml', conteudo: xml }]);
  r = await app.inject({ method: 'POST', url: '/api/notas/importar', headers: { ...h, ...m.headers }, payload: m.payload });
  assert.equal(r.statusCode, 200, r.body);
  assert.deepEqual([r.json().importadas, r.json().empresasCriadas], [1, 1]);
  r = await app.inject({ method: 'POST', url: '/api/notas/importar', headers: { ...h, ...m.headers }, payload: m.payload });
  assert.equal(r.json().existentes, 1);

  const emp = (await app.inject({ url: '/api/empresas', headers: h })).json().find((e) => e.doc === '11222333000181');
  const csv = 'data;valor;pagador_nome;pagador_doc;e2eid;txid\n05/11/2026;24.000,00;VERO;31.748.174/0001-60;E1;\n06/11/2026;850,00;JOAO;987.654.321-00;E2;';
  m = multipart({ empresaId: emp.id }, [{ nome: 'extrato.csv', conteudo: Buffer.from(csv) }]);
  r = await app.inject({ method: 'POST', url: '/api/pix/importar', headers: { ...h, ...m.headers }, payload: m.payload });
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(r.json().novos, 2);

  const conc = (await app.inject({ url: `/api/conciliacao?empresa=${emp.id}`, headers: h })).json();
  assert.equal(conc.filter((l) => l.status === 'conciliado').length, 1);
  assert.equal(conc.filter((l) => l.status === 'pix_sem_nota').length, 1);

  const painel = (await app.inject({ url: '/api/painel', headers: h })).json();
  assert.equal(painel.kpi.pixSemNota, 850);
  assert.ok(painel.alertas.some((x) => /e-Financeira/.test(x.texto)));

  const ap = (await app.inject({ url: '/api/impostos/apuracao', headers: h })).json();
  assert.equal(ap[0].faturado, 24000);
  assert.ok(ap[0].total > 0);

  // webhook PIX
  const tok = (await app.inject({ method: 'POST', url: `/api/empresas/${emp.id}/webhook-pix`, headers: h })).json().token;
  r = await app.inject({ method: 'POST', url: `/api/webhooks/pix/${tok}/pix`, payload: { pix: [{ endToEndId: 'E9', valor: '10.00', horario: '2026-12-01T10:00:00Z', pagador: { cpf: '12345678909', nome: 'Maria' } }] } });
  assert.equal(r.json().novos, 1);
  assert.equal((await app.inject({ method: 'POST', url: '/api/webhooks/pix/invalido', payload: { pix: [] } })).statusCode, 404);

  // outra organização não enxerga nada
  const b = await conta('b@ex.com', 'Escritório B');
  assert.equal((await app.inject({ url: '/api/empresas', headers: { cookie: b.cookie } })).json().length, 0);
  assert.equal((await app.inject({ url: `/api/notas?empresa=${emp.id}`, headers: { cookie: b.cookie } })).statusCode, 404);
  assert.equal((await app.inject({ url: '/api/pix', headers: { cookie: b.cookie } })).json().length, 0);

  // usuário cliente vê só a própria empresa
  r = await app.inject({ method: 'POST', url: '/api/usuarios', headers: h, payload: { nome: 'Cliente', email: 'c@ex.com', senha: 'senha-forte-2', perfil: 'cliente', empresaId: emp.id } });
  assert.equal(r.statusCode, 200, r.body);
  const l = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'c@ex.com', senha: 'senha-forte-2' } });
  const hc = { cookie: `npt=${l.cookies.find((c) => c.name === 'npt').value}` };
  assert.deepEqual((await app.inject({ url: '/api/empresas', headers: hc })).json().map((e) => e.id), [emp.id]);
  assert.equal((await app.inject({ url: '/api/usuarios', headers: hc })).statusCode, 403);

  // emissão sem certificado é bloqueada com mensagem clara
  await app.inject({ method: 'PUT', url: `/api/empresas/${emp.id}`, headers: h, payload: { codMunicipio: '3550308' } });
  r = await app.inject({ method: 'POST', url: '/api/notas/emitir', headers: h, payload: { empresaId: emp.id, valor: 100, cTribNac: '010701', descricao: 'Teste' } });
  assert.equal(r.statusCode, 400);
  assert.match(r.json().erro, /certificado/);
});
