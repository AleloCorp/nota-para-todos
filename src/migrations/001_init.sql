-- Nota para Todos: esquema inicial
CREATE TABLE IF NOT EXISTS orgs (
  id BIGSERIAL PRIMARY KEY,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'escritorio' CHECK (tipo IN ('escritorio','empresa','autonomo')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS empresas (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  doc TEXT NOT NULL,                       -- CNPJ (numérico ou alfanumérico) ou CNPJ técnico (PFAE); sempre texto
  nome TEXT NOT NULL,
  regime TEXT NOT NULL DEFAULT 'snauto' CHECK (regime IN ('pf','mei','sn3','sn4','sn5','snauto')),
  reducao SMALLINT NOT NULL DEFAULT 0 CHECK (reducao IN (0,30,60)),
  aliquota_iss NUMERIC(5,2) NOT NULL DEFAULT 5,
  inscricao_municipal TEXT,
  cod_municipio CHAR(7),                   -- IBGE
  email TEXT,
  ambiente TEXT NOT NULL DEFAULT 'homologacao' CHECK (ambiente IN ('homologacao','producao')),
  serie_dps TEXT NOT NULL DEFAULT '1',
  ultimo_ndps BIGINT NOT NULL DEFAULT 0,
  cert_pfx BYTEA,                          -- criptografado (AES-256-GCM)
  cert_senha BYTEA,                        -- criptografada
  cert_validade DATE,
  pix_webhook_token TEXT UNIQUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, doc)
);

CREATE TABLE IF NOT EXISTS usuarios (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  empresa_id BIGINT REFERENCES empresas(id) ON DELETE CASCADE, -- preenchido para perfil 'cliente'
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  perfil TEXT NOT NULL DEFAULT 'equipe' CHECK (perfil IN ('dono','equipe','cliente')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tomadores (
  id BIGSERIAL PRIMARY KEY,
  empresa_id BIGINT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  doc TEXT NOT NULL,
  nome TEXT NOT NULL,
  email TEXT,
  cod_municipio CHAR(7),
  UNIQUE (empresa_id, doc)
);

CREATE TABLE IF NOT EXISTS notas (
  id BIGSERIAL PRIMARY KEY,
  empresa_id BIGINT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  chave TEXT UNIQUE,
  numero TEXT,
  ndps BIGINT,
  data DATE NOT NULL,
  toma_doc TEXT,
  toma_nome TEXT,
  valor NUMERIC(14,2) NOT NULL,
  descricao TEXT,
  c_trib_nac TEXT,
  status TEXT NOT NULL DEFAULT 'autorizada' CHECK (status IN ('fila','autorizada','cancelada','rejeitada')),
  ambiente TEXT NOT NULL DEFAULT 'producao' CHECK (ambiente IN ('homologacao','producao')),
  origem TEXT NOT NULL DEFAULT 'importada' CHECK (origem IN ('importada','emitida')),
  txid TEXT,
  erro TEXT,
  xml TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notas_emp_data ON notas (empresa_id, data);

CREATE TABLE IF NOT EXISTS pix (
  id BIGSERIAL PRIMARY KEY,
  empresa_id BIGINT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  data DATE NOT NULL,
  valor NUMERIC(14,2) NOT NULL,
  pagador_nome TEXT,
  pagador_doc TEXT,
  e2eid TEXT,
  txid TEXT,
  origem TEXT NOT NULL DEFAULT 'csv',
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, e2eid)
);
CREATE INDEX IF NOT EXISTS pix_emp_data ON pix (empresa_id, data);

CREATE TABLE IF NOT EXISTS vinculos (
  id BIGSERIAL PRIMARY KEY,
  pix_id BIGINT NOT NULL UNIQUE REFERENCES pix(id) ON DELETE CASCADE,
  nota_id BIGINT NOT NULL UNIQUE REFERENCES notas(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('auto','divergencia','manual')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auditoria (
  id BIGSERIAL PRIMARY KEY,
  org_id BIGINT,
  usuario_id BIGINT,
  acao TEXT NOT NULL,
  detalhe JSONB,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
