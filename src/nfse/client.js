import https from 'node:https';
import zlib from 'node:zlib';

export const BASES = {
  homologacao: process.env.NFSE_URL_HOMOLOGACAO || 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional',
  producao: process.env.NFSE_URL_PRODUCAO || 'https://sefin.nfse.gov.br/SefinNacional',
};

export const gz64 = (s) => zlib.gzipSync(Buffer.from(s, 'utf8')).toString('base64');
export const ungz64 = (b) => zlib.gunzipSync(Buffer.from(b, 'base64')).toString('utf8');

function req(method, url, body, { keyPem, certPem }) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : undefined;
    const r = https.request(url, { method, key: keyPem, cert: certPem, headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}) }, timeout: 60000 }, (res) => {
      let buf = '';
      res.on('data', (c) => (buf += c));
      res.on('end', () => { let json; try { json = JSON.parse(buf); } catch { json = { raw: buf }; } resolve({ status: res.statusCode, json }); });
    });
    r.on('timeout', () => r.destroy(new Error('Tempo esgotado ao falar com a SEFIN Nacional')));
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

const erros = (j) => (j?.erros || j?.Erros || []).map((e) => `${e.Codigo || e.codigo}: ${e.Descricao || e.descricao}`).join(' | ') || j?.raw || JSON.stringify(j);

/** Envia a DPS assinada e devolve {chave, xmlNfse} ou lança erro com as mensagens da SEFIN. */
export async function emitir(ambiente, dpsAssinada, cred) {
  const { status, json } = await req('POST', `${BASES[ambiente]}/nfse`, { dpsXmlGZipB64: gz64(dpsAssinada) }, cred);
  if (status >= 200 && status < 300 && json.chaveAcesso) return { chave: json.chaveAcesso, xmlNfse: json.nfseXmlGZipB64 ? ungz64(json.nfseXmlGZipB64) : null, alertas: json.alertas || [] };
  throw new Error(`SEFIN recusou (${status}): ${erros(json)}`);
}

export async function registrarEvento(ambiente, chave, eventoAssinado, cred) {
  const { status, json } = await req('POST', `${BASES[ambiente]}/nfse/${chave}/eventos`, { pedidoRegistroEventoXmlGZipB64: gz64(eventoAssinado) }, cred);
  if (status >= 200 && status < 300) return json;
  throw new Error(`SEFIN recusou o evento (${status}): ${erros(json)}`);
}

export async function consultar(ambiente, chave, cred) {
  const { status, json } = await req('GET', `${BASES[ambiente]}/nfse/${chave}`, null, cred);
  if (status === 200 && json.nfseXmlGZipB64) return ungz64(json.nfseXmlGZipB64);
  throw new Error(`Consulta falhou (${status}): ${erros(json)}`);
}
