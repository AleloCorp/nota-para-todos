# Nota para Todos

Sistema web para **autônomos com CNPJ técnico, empresas e escritórios de contabilidade**:

- **NFS-e Nacional**: emissão pela API da SEFIN Nacional (certificado A1), cancelamento, importação de XML/ZIP.
- **PIX × NF**: importação de extrato (OFX/CSV) e webhook da API PIX; conciliação automática (valor, pagador = tomador, data, txid) com ajuste manual.
- **Impostos 2027**: simulador MEI × PF com CNPJ técnico × Simples Nacional (CBS, IBS, ISS, INSS, IRPF, DAS com Fator R) e apuração estimada pelas notas.
- **Alertas**: PIX sem nota (risco e-Financeira), divergência de valor, devoluções/MED, duplicidade (cobrança híbrida, Res. BCB 587/2026), certificado vencendo.
- **CNPJ alfanumérico** aceito em todo o sistema (validação oficial de DV).
- Multiempresa com perfis: **dono**, **equipe** (todas as empresas) e **cliente** (só a própria empresa).

## Rodar

Requisitos: Node.js 20+ e PostgreSQL 14+.

```bash
cp .env.example .env      # ajuste DATABASE_URL e APP_SECRET
npm install
npm start                 # aplica as migrações e sobe em http://localhost:3000
```

Com Docker: `cp .env.example .env && docker compose up -d`.

Manual do usuário: [docs/MANUAL.md](docs/MANUAL.md). Publicar na Hostinger (VPS): veja [deploy/HOSTINGER.md](deploy/HOSTINGER.md).

Testes: `TEST_DATABASE_URL=postgres://... npm test` (o banco de teste é apagado a cada execução).

## Emissão de NFS-e: o que falta validar

O fluxo (DPS → assinatura XMLDSig → envio gzip/base64 com mTLS → chave de acesso) está implementado em `src/nfse/`,
mas **ainda não foi testado contra a SEFIN real**. Antes de usar em produção:

1. Cadastre a empresa com município (IBGE), inscrição municipal e ambiente **Homologação**.
2. Envie o certificado A1 (.pfx) e emita notas de teste na **Produção Restrita**.
3. Ajuste o leiaute da DPS conforme as rejeições (versão do leiaute, grupo IBS/CBS exigido em 2027, regras do município).
4. Só então mude a empresa para **Produção**.

## Premissas tributárias (revisar todo ano)

`src/lib/tax.js`: CBS 10,4% e IBS 0,1% (2027, PRS 76/2026), IR 2026 com isenção até R$ 5 mil (Lei 15.270/2025),
teto INSS R$ 8.475,55, salário mínimo R$ 1.621, MEI R$ 110 mil e nanoempreendedor R$ 55 mil (2027),
reduções de 30% (art. 127 da LC 214/2025) e 60% (saúde). São estimativas e não substituem a apuração oficial.

## Segurança

- Senhas com bcrypt; sessão em cookie httpOnly (JWT, 12 h); limite de tentativas no login.
- Certificados A1 e senhas guardados criptografados (AES-256-GCM, chave derivada de `APP_SECRET`).
- Todas as consultas filtram pela organização e, para clientes, pela empresa do usuário.
- Webhook PIX autenticado por token aleatório por empresa (gere de novo para revogar).
- Em produção, use HTTPS (proxy reverso) e faça backup do banco.
