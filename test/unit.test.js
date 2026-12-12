import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import forge from 'node-forge';
import { SignedXml } from 'xml-crypto';
import { dvCnpj, validaCnpj, validaCpf } from '../src/lib/cnpj.js';
import { irMensal, aliquotaSimples, simular, precisaCnpjTecnico } from '../src/lib/tax.js';
import { parseNFSe } from '../src/lib/nfse-parse.js';
import { parseCSV, parseOFX, parseWebhook } from '../src/lib/pix-parse.js';
import { conciliar } from '../src/lib/reconcile.js';
import { montarDps, idDps } from '../src/nfse/dps.js';
import { assinar } from '../src/nfse/sign.js';
import { lerPfx } from '../src/nfse/cert.js';

test('CNPJ alfanumérico: exemplo oficial da Receita 12.ABC.345/01DE-35', () => {
  assert.equal(dvCnpj('12ABC34501DE'), '35');
  assert.ok(validaCnpj('12.ABC.345/01DE-35').ok);
  assert.ok(validaCnpj('12.ABC.345/01DE-35').alfanumerico);
  assert.equal(validaCnpj('12ABC34501DE36').ok, false);
});
test('CNPJ numérico e CPF', () => {
  assert.ok(validaCnpj('31.748.174/0001-60').ok);
  assert.equal(validaCnpj('11111111111111').ok, false);
  assert.ok(validaCpf('123.456.789-09').ok);
  assert.equal(validaCpf('123.456.789-00').ok, false);
});

test('IRPF 2026 com redução (isenção até R$ 5 mil)', () => {
  assert.equal(irMensal(2000), 0);
  assert.equal(irMensal(5000), 0);
  assert.equal(irMensal(6000), 561.52);   // 741,27 - 179,75 (exemplo oficial)
  assert.equal(irMensal(10000), 1841.27);
});
test('Simples: alíquota efetiva', () => {
  assert.equal(aliquotaSimples(120000, 'III'), 0.06);
  assert.ok(Math.abs(aliquotaSimples(300000, 'III') - (300000 * .112 - 9360) / 300000) < 1e-12);
  assert.equal(aliquotaSimples(100000, 'V'), 0.155);
});
test('Simulador compara regimes e escolhe o de maior líquido', () => {
  const r = simular({ receita: 15000, despesas: 2000, compras: 800, reducao: 0, iss: 5, proLabore: 28, anexo: 'auto', contador: 450 });
  const pf = r.resultados.find((x) => x.regime === 'pf'), sn = r.resultados.find((x) => x.regime === 'sn');
  assert.equal(sn.anexo, 'III');
  assert.equal(pf.itens.find((i) => i[0] === 'CBS')[1], 1476.8);
  assert.equal(r.melhor, 'sn');
  const nano = simular({ receita: 4000, atividadeMei: true });
  assert.ok(nano.resultados.some((x) => x.regime === 'nano'));
  assert.equal(nano.melhor, 'mei');
});
test('CNPJ técnico: quem precisa', () => {
  assert.equal(precisaCnpjTecnico({ tipo: 'autonomo', receitaAnual: 120000 }).precisa, true);
  assert.equal(precisaCnpjTecnico({ tipo: 'autonomo', receitaAnual: 50000, atividadeMei: true }).precisa, false);
  assert.equal(precisaCnpjTecnico({ tipo: 'aluguel', receitaAnual: 300000, imoveis: 5 }).precisa, true);
});

test('Lê NFS-e Nacional', () => {
  const n = parseNFSe(fs.readFileSync(new URL('./fixtures/nfse.xml', import.meta.url), 'utf8'));
  assert.equal(n.numero, '15');
  assert.equal(n.emitDoc, '11222333000181');
  assert.equal(n.tomaDoc, '31748174000160');
  assert.equal(n.valor, 24000);
  assert.equal(n.data, '2026-11-03');
  assert.equal(n.ambiente, 'producao');
  assert.equal(parseNFSe('<foo/>'), null);
});
test('Lê extratos PIX (CSV, OFX, webhook BCB)', () => {
  const c = parseCSV('data;valor;pagador_nome;pagador_doc;e2eid;txid\n05/11/2026;24.000,00;VERO;31.748.174/0001-60;E1;');
  assert.deepEqual(c[0], { data: '2026-11-05', valor: 24000, pagadorNome: 'VERO', pagadorDoc: '31748174000160', e2eid: 'E1', txid: '', origem: 'csv' });
  const o = parseOFX('<OFX><STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261105120000<TRNAMT>199.00<FITID>E2<MEMO>PIX RECEBIDO - INSTITUTO 24.197.080/0001-85</STMTTRN></OFX>');
  assert.equal(o[0].valor, 199); assert.equal(o[0].pagadorDoc, '24197080000185');
  const w = parseWebhook({ pix: [{ endToEndId: 'E3', txid: 'T1', valor: '10.50', horario: '2026-12-01T10:00:00Z', pagador: { cpf: '12345678909', nome: 'Maria' } }] });
  assert.equal(w[0].valor, 10.5); assert.equal(w[0].pagadorDoc, '12345678909');
});
test('Conciliação: valor+tomador, txid, divergência e vínculo manual preservado', () => {
  const pix = [
    { id: 1, empresaId: 1, data: '2026-11-05', valor: 24000, pagadorDoc: 'A' },
    { id: 2, empresaId: 1, data: '2026-11-06', valor: 550, pagadorDoc: 'B' },
    { id: 3, empresaId: 1, data: '2026-11-07', valor: 99, pagadorDoc: 'Z', txid: 'TX' },
    { id: 4, empresaId: 1, data: '2026-11-08', valor: 300, pagadorDoc: 'C' },
  ];
  const notas = [
    { id: 10, empresaId: 1, data: '2026-11-01', valor: 24000, tomaDoc: 'A', status: 'autorizada' },
    { id: 11, empresaId: 1, data: '2026-11-01', valor: 598, tomaDoc: 'B', status: 'autorizada' },
    { id: 12, empresaId: 1, data: '2026-11-01', valor: 150, tomaDoc: 'Y', txid: 'TX', status: 'autorizada' },
    { id: 13, empresaId: 1, data: '2026-11-01', valor: 300, tomaDoc: 'C', status: 'cancelada' },
  ];
  const l = conciliar(pix, notas);
  assert.deepEqual(l.map((x) => [x.pixId, x.notaId, x.tipo]).sort(), [[1, 10, 'auto'], [2, 11, 'divergencia'], [3, 12, 'auto']]);
  assert.equal(conciliar(pix, notas, [{ pixId: 1, notaId: 11 }]).some((x) => x.pixId === 1 || x.notaId === 11), false);
});

function certTeste() {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey; cert.serialNumber = '01';
  cert.validity.notBefore = new Date(); cert.validity.notAfter = new Date(Date.now() + 365 * 864e5);
  const attrs = [{ name: 'commonName', value: 'EMPRESA TESTE LTDA:11222333000181' }];
  cert.setSubject(attrs); cert.setIssuer(attrs); cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], 'senha123', { algorithm: '3des' });
  return Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary');
}
export const PFX_TESTE = certTeste();

test('Certificado A1: abre .pfx, identifica CNPJ e rejeita senha errada', () => {
  const c = lerPfx(PFX_TESTE, 'senha123');
  assert.equal(c.doc, '11222333000181');
  assert.throws(() => lerPfx(PFX_TESTE, 'errada'));
});
test('DPS: Id com 45 caracteres e assinatura XMLDSig válida', () => {
  const e = { doc: '11222333000181', cod_municipio: '3550308', regime: 'sn3', ambiente: 'homologacao', serie_dps: '1', inscricao_municipal: '123' };
  assert.equal(idDps({ codMunicipio: '3550308', docPrestador: e.doc, serie: 1, ndps: 7 }).length, 45);
  const { xml } = montarDps(e, { ndps: 7, dCompet: '2026-12-12', toma: { doc: '31748174000160', nome: 'VERO & CIA' }, valor: 100, cTribNac: '010701', descricao: 'Suporte <técnico>' });
  assert.match(xml, /VERO &amp; CIA/);
  const c = lerPfx(PFX_TESTE, 'senha123');
  const signed = assinar(xml, c, 'infDPS');
  const v = new SignedXml({ publicCert: c.certPem });
  const doc = signed;
  const sigNode = signed.match(/<Signature[\s\S]*<\/Signature>/)[0];
  v.loadSignature(sigNode);
  assert.ok(v.checkSignature(doc), 'assinatura deve validar');
});
