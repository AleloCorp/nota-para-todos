import forge from 'node-forge';

/** Abre um certificado A1 (.pfx/.p12). Retorna chave/certificado em PEM, validade e CNPJ/CPF do titular (ICP-Brasil). */
export function lerPfx(pfxBuf, senha) {
  let p12;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(pfxBuf.toString('binary')), String(senha ?? ''));
  } catch {
    throw new Error('Não foi possível abrir o certificado: arquivo ou senha inválidos.');
  }
  const keyBag = (p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] || [])[0]
    || (p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] || [])[0];
  const certs = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];
  if (!keyBag || !certs.length) throw new Error('Certificado sem chave privada.');
  // certificado do titular = o que casa com a chave
  const pub = forge.pki.setRsaPublicKey(keyBag.key.n, keyBag.key.e);
  const own = certs.find((c) => c.cert.publicKey.n.equals(pub.n))?.cert || certs[0].cert;
  const cn = own.subject.getField('CN')?.value || '';
  const doc = (cn.match(/:(\d{14}|\d{11}|[0-9A-Z]{12}\d{2})$/) || [])[1] || '';
  return {
    keyPem: forge.pki.privateKeyToPem(keyBag.key),
    certPem: forge.pki.certificateToPem(own),
    certB64: forge.util.encode64(forge.asn1.toDer(forge.pki.certificateToAsn1(own)).getBytes()),
    titular: cn,
    doc,
    validoAte: own.validity.notAfter,
    validoDe: own.validity.notBefore,
  };
}
