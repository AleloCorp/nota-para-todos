# Publicar na Hostinger

O sistema precisa de **Node.js + PostgreSQL**, por isso use um **VPS da Hostinger** (planos KVM).
A hospedagem compartilhada (Premium/Business) não serve: ela não oferece PostgreSQL.

## 1. Criar o VPS
1. No hPanel: **VPS → Gerenciar → Sistema operacional** → escolha **Ubuntu 24.04 com Docker** (template "Docker").
2. Anote o IP do VPS e a senha de root.

## 2. Apontar o domínio
No hPanel (ou onde o domínio estiver): **DNS → registro A** `nota` (ou `@`) → IP do VPS.
Espere o DNS propagar (`ping nota.seudominio.com.br` deve responder o IP).

## 3. Instalar
No terminal do navegador do hPanel (ou `ssh root@IP`):

```bash
git clone https://github.com/AleloCorp/nota-para-todos.git /opt/nota-para-todos
cd /opt/nota-para-todos
cp .env.example .env
# gere segredos fortes:
echo "APP_SECRET=$(openssl rand -base64 48)" >> .env
echo "DB_SENHA=$(openssl rand -hex 24)" >> .env
echo "DOMINIO=nota.seudominio.com.br" >> .env
nano .env   # apague as linhas de exemplo de APP_SECRET e DATABASE_URL que vieram do modelo
docker compose --env-file .env -f deploy/docker-compose.prod.yml up -d --build
```

O Caddy emite o certificado HTTPS sozinho. Acesse `https://nota.seudominio.com.br` e crie a primeira conta.

> O repositório é privado: no `git clone`, use um token do GitHub (Settings → Developer settings → Fine-grained token, só leitura deste repositório) como senha.

## 4. Atualizar
```bash
cd /opt/nota-para-todos && git pull && docker compose --env-file .env -f deploy/docker-compose.prod.yml up -d --build
```

## 5. Backup do banco (diário)
```bash
mkdir -p /opt/backups
(crontab -l; echo "0 3 * * * docker compose -f /opt/nota-para-todos/deploy/docker-compose.prod.yml exec -T db pg_dump -U npt npt | gzip > /opt/backups/npt-\$(date +\%F).sql.gz") | crontab -
```
Ative também o backup automático do VPS no hPanel.

## Cuidados
- **Nunca troque o `APP_SECRET`** depois de cadastrar certificados A1: eles ficam criptografados com ele.
- Firewall do VPS (hPanel → Firewall): libere só 22, 80 e 443.
- Comece com as empresas em **Homologação** e só mude para Produção depois de validar a emissão.
