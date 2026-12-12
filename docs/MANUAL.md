# Manual do Nota para Todos

Guia passo a passo para autônomos com CNPJ técnico, empresas e escritórios de contabilidade.

## 1. Primeiro acesso

1. Abra o endereço do sistema no navegador (Chrome, Edge ou Firefox).
2. Clique em **Criar conta**.
3. Escolha o **tipo de conta**:
   - **Autônomo / profissional liberal**: para quem vai usar o CNPJ técnico.
   - **Empresa**: para uma empresa (MEI, ME, Ltda).
   - **Escritório de contabilidade**: para quem cuida de várias empresas.
4. Preencha o nome da conta, seu nome, e-mail e uma senha com pelo menos 8 caracteres.
5. Clique em **Criar conta**. Você entra direto na tela de **Empresas**.

Nas próximas vezes, use **Entrar** com o mesmo e-mail e senha. A sessão dura 12 horas.

## 2. Cadastrar a empresa ou o CNPJ técnico

1. Abra o menu **Empresas**.
2. Em **Nova empresa ou CNPJ técnico**, preencha:
   - **CNPJ**: aceita o formato numérico e o novo alfanumérico (ex.: 12.ABC.345/01DE-35). O sistema confere os dígitos verificadores.
   - **Nome / razão social**.
   - **Regime**:
     - *PF com CNPJ técnico*: autônomo pessoa física.
     - *MEI*.
     - *Simples · Fator R*: o sistema escolhe entre o Anexo III e o V.
     - *Simples · Anexo III, IV ou V*: se o contador já definiu o anexo.
   - **Profissão / serviço**: *Geral*, *Regulamentada (−30%)* para advogados, contadores, engenheiros, arquitetos e outras profissões do art. 127 da LC 214/2025, ou *Saúde (−60%)*.
3. Clique em **Salvar**.
4. No cartão da empresa que aparece abaixo, complete os dados e clique em **Salvar alterações**:
   - **ISS %**: alíquota do seu município (de 2% a 5%).
   - **Inscrição municipal**.
   - **Município (IBGE)**: código de 7 dígitos. Exemplo: São Paulo = 3550308. Consulte em ibge.gov.br.
   - **E-mail**.
   - **Ambiente de emissão**: comece sempre em **Homologação (testes)**.
   - **Série DPS**: normalmente 1.

> Notas importadas de XML criam a empresa automaticamente pelo CNPJ do emitente. Depois é só completar os dados dela.

## 3. Enviar o certificado digital A1

Sem o certificado A1 você não emite notas. Importar XML, PIX e os cálculos funcionam sem ele.

1. Em **Empresas**, no cartão da empresa, clique em **Enviar certificado A1**.
2. Escolha o arquivo **.pfx** (ou .p12) e digite a senha.
3. Clique em **Enviar**.
4. O sistema confere a senha, a validade e se o CNPJ do certificado é o mesmo da empresa. O cartão passa a mostrar *Certificado até dd/mm/aaaa*.

O certificado fica guardado criptografado. O **Painel** avisa quando faltarem menos de 30 dias para ele vencer.

## 4. Emitir NFS-e

1. Abra **Notas**.
2. No quadro **Emitir NFS-e**, preencha:
   - **Empresa**.
   - **Tomador**: CPF ou CNPJ, nome e e-mail. Pode ficar em branco quando a lei permitir.
   - **Valor (R$)**.
   - **Código de tributação nacional**: 6 dígitos, conforme a lista da LC 116 (ex.: 010701 = suporte técnico em informática).
   - **Competência**: em branco usa a data de hoje.
   - **Código NBS**: opcional.
   - **Descrição do serviço**.
3. Clique em **Emitir nota**. O sistema assina e envia para a SEFIN Nacional.
4. Resultado:
   - **autorizada**: a nota é válida. Use **XML** para baixar.
   - **rejeitada**: clique em **Ver erro** para ler o motivo que a SEFIN informou, corrija e emita de novo.

**Homologação primeiro.** Notas em homologação (Produção Restrita) não têm valor fiscal. Quando as notas de teste saírem autorizadas, mude a empresa para **Produção** em **Empresas**.

## 5. Cancelar uma nota

1. Em **Notas**, clique em **Cancelar** na linha da nota autorizada.
2. Escreva o motivo, com pelo menos 15 caracteres, e confirme.
3. Notas **emitidas pelo sistema** são canceladas na SEFIN. Notas **importadas** são marcadas como canceladas só aqui: cancele também no emissor de origem.

## 6. Importar notas de outros sistemas

1. Em **Notas**, no quadro **Importar NFS-e (XML / ZIP)**, escolha os arquivos. Pode ser um XML avulso ou um ZIP com vários.
2. O sistema mostra quantas notas foram importadas, quantas já existiam e quantos arquivos não eram NFS-e Nacional.
3. Os tomadores são cadastrados automaticamente.

Use para trazer as notas emitidas no Emissor Nacional (site ou app do governo) e manter tudo em um só lugar.

## 7. PIX recebidos

### Importar o extrato
1. No banco, exporte o extrato em **OFX**. Também aceita CSV com as colunas `data;valor;pagador_nome;pagador_doc;e2eid;txid`.
2. Abra **PIX**, escolha a **Empresa recebedora** e selecione o arquivo.
3. PIX repetidos (mesmo identificador E2E) são ignorados. A conciliação roda sozinha logo depois.

### Receber automaticamente (webhook)
1. Em **Empresas**, clique em **Webhook PIX** e copie o endereço exibido.
2. Cadastre esse endereço no seu banco, na API PIX, como webhook de recebimentos. Peça ao gerente ou suporte técnico do banco.
3. A partir daí, cada PIX recebido entra sozinho e já é conciliado.

Gerar o webhook de novo invalida o endereço anterior.

## 8. Conciliação PIX × Nota

Abra **Conciliação**. Cada linha mostra um dos status:

| Status | Significado | O que fazer |
|---|---|---|
| **Conciliado** | O PIX bate com uma nota (valor, pagador = tomador e data, ou txid). | Nada. |
| **Divergência** | Mesmo cliente, valor diferente (até 30%). | Confira desconto, retenção ou pagamento parcial. |
| **PIX sem nota** | Você recebeu e não emitiu nota. | Emita a nota ou clique em **Vincular** para ligar a uma nota existente. |
| **Nota sem PIX** | Nota emitida sem pagamento PIX encontrado. | Cobrança em aberto, ou pagamento recebido por outro meio. |
| **Manual** | Vínculo feito por você. | Clique em **Desvincular** para desfazer. |

- **Reconciliar** refaz os vínculos automáticos e mantém os manuais.
- **Baixar CSV** gera a planilha para o contador.
- Use os filtros **Empresa** e **Mês** no topo da tela.

**Por que isso importa:** a Receita recebe dos bancos e fintechs o total movimentado por CPF/CNPJ (e-Financeira). Receber PIX sem emitir nota pode gerar malha fiscal.

## 9. Painel

Mostra, para a empresa e o mês filtrados:
- PIX recebidos, faturado em NFS-e, PIX sem nota, nota sem PIX e a porcentagem conciliada.
- Gráfico dos últimos 12 meses de PIX × NF.
- **Alertas**: PIX sem nota, divergências, devoluções (MED ou estorno), possíveis pagamentos em duplicidade e certificado vencendo.

## 10. Impostos

### Simulador: qual regime paga menos?
1. Abra **Impostos**.
2. Informe a receita mensal, as despesas da atividade, as compras com nota (que geram crédito de IBS/CBS), a profissão, o ISS do município, o pró-labore e o anexo do Simples.
3. Marque **Atividade permitida ao MEI**, se for o caso.
4. O sistema compara **PF com CNPJ técnico**, **MEI** (quando cabe) e **Simples Nacional**, e destaca o de **menor custo**. A tabela **Detalhamento** mostra cada imposto: CBS, IBS, ISS, INSS, IRPF e DAS.

### Apuração pelas notas
Logo abaixo, a tabela calcula mês a mês o imposto estimado das notas autorizadas, conforme o regime de cada empresa.

**Premissas de 2027:** CBS de 10,4% e IBS de 0,1%; IR 2026 com isenção até R$ 5 mil; MEI até R$ 110 mil e nanoempreendedor até R$ 55 mil por ano. São **estimativas** para conversar com o contador e não substituem a apuração oficial.

## 11. CNPJ técnico: preciso?

1. Abra **CNPJ técnico**.
2. Responda como você trabalha, sua receita anual e se a atividade é permitida ao MEI.
3. O sistema responde se você precisa do CNPJ técnico e por quê.

**Resumo das regras:**
- O CNPJ técnico (CNPJ da Pessoa Física com Atividade Econômica) **não é abrir empresa**. Você continua com CPF, IR e carnê-leão.
- O cadastro é gratuito, pelo app "CNPJ Pessoa Física com Atividade Econômica" no Portal de Serviços da Receita, com conta gov.br prata ou ouro. Disponível desde 30/11/2026.
- A partir de **01/01/2027**, a NFS-e é obrigatória a cada serviço.
- Ficam de fora: CLT, aposentados sem outra atividade, investidores e nanoempreendedores (até R$ 55 mil por ano em atividade permitida ao MEI).
- Profissionais de saúde continuam emitindo também o recibo do Receita Saúde.

## 12. Usuários (escritórios)

Só o dono da conta vê o menu **Usuários**.
- **Equipe**: acessa todas as empresas da conta.
- **Cliente**: acessa só a empresa escolhida. Ideal para o cliente do escritório acompanhar as próprias notas e PIX.

Para criar, preencha nome, e-mail, senha inicial, perfil e, para cliente, a empresa. Depois clique em **Criar**.

## 13. Manutenção do servidor (Hostinger)

Todos os comandos rodam no terminal do VPS (hPanel → VPS → Terminal do navegador):

| Tarefa | Comando |
|---|---|
| Entrar na pasta | `cd /opt/nota-para-todos` |
| Atualizar o sistema | `git pull && docker compose --env-file .env -f deploy/docker-compose.prod.yml up -d --build` |
| Ver se está rodando | `docker compose -f deploy/docker-compose.prod.yml ps` |
| Ver erros | `docker compose -f deploy/docker-compose.prod.yml logs --tail 100 app` |
| Reiniciar | `docker compose --env-file .env -f deploy/docker-compose.prod.yml restart` |
| Backup manual do banco | `docker compose -f deploy/docker-compose.prod.yml exec -T db pg_dump -U npt npt \| gzip > ~/backup-$(date +%F).sql.gz` |

**Cuidados importantes**
- Guarde uma cópia do arquivo **.env** fora do servidor (`cat .env` mostra o conteúdo). **Nunca troque o APP_SECRET**: sem ele, os certificados A1 cadastrados não podem ser lidos.
- Ative o backup automático do VPS no hPanel e o backup diário do banco (veja `deploy/HOSTINGER.md`).
- No firewall do VPS, deixe abertas só as portas 22, 80 e 443.
- Para usar um domínio próprio: crie um registro **A** apontando para o IP do VPS, troque `DOMINIO=` no `.env` e rode o comando de atualizar.

## 14. Problemas comuns

| Problema | Solução |
|---|---|
| "Envie o certificado A1 da empresa antes de emitir" | Siga a seção 3. |
| "Cadastre o código IBGE do município" | Preencha o código de 7 dígitos em Empresas. |
| Nota rejeitada | Clique em **Ver erro**, corrija o dado e emita de novo. Nas primeiras emissões em homologação, envie o erro ao suporte para ajuste do leiaute. |
| "O certificado é de outro CNPJ" | O .pfx precisa ser da mesma empresa cadastrada. |
| PIX não conciliou | Confira se o extrato traz o CPF/CNPJ do pagador. Se não trouxer, use **Vincular**. |
| Site fora do ar | Rode o comando **Ver se está rodando** e depois **Reiniciar**. |
