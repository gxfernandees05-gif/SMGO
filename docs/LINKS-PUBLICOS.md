# Links públicos

Permitem que uma secretaria preencha um formulário **sem login**, por uma URL com token:

```
https://seu-dominio/f/a3f9c1e07b4d5628fa10c93b7e5d84af
```

---

## Como funciona

1. O administrador cria um link em **Admin → Links públicos**, escolhendo o **formulário** e a
   **secretaria**. Opcionalmente define validade e número máximo de envios.
2. O link é enviado ao responsável.
3. A pessoa abre, preenche, informa nome e e-mail, e envia. Recebe um **protocolo**.
4. O envio entra em **`em_analise`** e **não aparece no painel**.
5. Um administrador **aprova** (vira projeto) ou **devolve** (com motivo, e não vira nada).

---

## O modelo de segurança

O papel `anon` **não tem policy em tabela alguma**. Nenhuma. Ele não lê `projetos`, não lê
`submissions`, não lê nem a lista de `empresas`.

Todo o acesso público passa por duas funções `SECURITY DEFINER` que validam o token antes de
qualquer coisa. A aplicação as chama com `comAnon` (`src/lib/db.ts`), que assume o papel `anon`
na transação — o mesmo modelo de antes, só que sem a anon key: o navegador nunca fala com o
banco.

| Função | O que faz |
| --- | --- |
| `obter_formulario_publico(token)` | Devolve o snapshot da versão publicada, a secretaria do link e as opções de bairro/empresa |
| `enviar_submissao_publica(token, dados, nome, email, …)` | Grava a submissão com status `em_analise` e incrementa `usos` |

Se o token for inválido, revogado, expirado ou esgotado, a função **levanta exceção**. Não há
caminho alternativo.

O `SELECT … FOR UPDATE` no link serializa o incremento de `usos`: dois envios simultâneos no
último uso disponível não passam os dois.

### O que o token é, e o que não é

O token é uma credencial de 128 bits. **Quem tiver a URL pode enviar em nome da secretaria
vinculada.** Trate-o como senha: envie por canal direto, não em grupo de WhatsApp nem em lista
de e-mails ampla.

O nome e o e-mail informados no formulário são **auto-declarados**. Servem para contato e para a
trilha de auditoria — nunca para autorização. É exatamente por isso que existe a moderação.

### A moderação não é opcional

`submissions.created_by` é nulo num envio anônimo. O trigger `submissions_promover_projeto` só
dispara para `enviado` (autenticado) e `aprovado` (moderado). Um envio `em_analise` **não cria
projeto, não promove valores, não entra em nenhum gráfico**.

Isso é o que impede que alguém com o link insira uma obra inexistente no registro da prefeitura.

### Anexos

Uploads anônimos vão para `publico/{token}/…` no disco de anexos (`UPLOADS_DIR`). A rota
`POST /api/anexos` valida o token pela função `link_publico_valido()`, executada como `anon`
(`comAnon`) — a mesma regra da antiga policy do Storage. Um token revogado para de aceitar
uploads na hora, porque a validação acontece a cada envio.

---

## Diferenças em relação ao fluxo autenticado

| | Autenticado | Link público |
| --- | --- | --- |
| Identidade | verificada (sessão própria da aplicação) | auto-declarada |
| `created_by` | preenchido | **nulo** |
| Rascunho | salvo no banco, retomável em qualquer dispositivo | **localStorage** do navegador |
| Status inicial | `enviado` | `em_analise` |
| Cria projeto | imediatamente | **só após aprovação** |
| Consultar protocolo depois | sim, em *Minhas submissões* | não |
| Secretaria | do perfil do usuário | **do link** (campo travado no formulário) |

O rascunho local é por navegador e por token. Fechar a aba não perde o preenchimento; trocar de
computador, sim.

---

## Rate limit

`enviarFormularioPublico` limita a **5 envios por hora por IP**.

Limitação conhecida: o contador vive em memória do processo. No deploy Docker (um único
container de aplicação) isso funciona como anunciado, mas reiniciar o container zera os
contadores, e múltiplas réplicas diluiriam o limite (`5 × réplicas`). Para uma defesa real
contra flood, troque o `Map` de `src/lib/rate-limit.ts` por um Redis — a assinatura de
`verificarLimite` foi mantida compatível.

Uma proteção mais forte já existe e não depende disso: **nada entra no painel sem aprovação**.

---

## Operação

**Revogar um link** — Admin → Links públicos → ícone de proibido. O token continua na tabela (as
submissões que o usaram mantêm a referência) mas para de funcionar imediatamente, tanto para
abrir o formulário quanto para enviar ou anexar.

**Um link por formulário e secretaria.** Se a mesma secretaria precisa preencher os três
formulários, crie três links. A tabela mostra envios recebidos por link.

**Se um link vazar**, revogue e crie outro. As submissões já recebidas continuam na fila; revise
antes de aprovar.

---

## Testes

`npm run db:test:publico` — 49 asserções num PostgreSQL real:

| Seção | O que prova |
| --- | --- |
| 1 | Token de 32 hex gerado pelo banco; só admin cria link |
| 2 | `anon` não lê `submissions`, `projetos`, `links_publicos`, `profiles`, `auditoria`, `empresas` — e não insere direto |
| 3 | `obter_formulario_publico` devolve schema, secretaria e opções; token inexistente é rejeitado |
| 4 | Envio grava `em_analise`, `created_by` nulo, secretaria herdada do link, **nenhum projeto criado**, `usos` incrementado, auditoria sem `usuario_id` |
| 4b | A submissão anônima aparece na listagem (a view fazia INNER JOIN com `profiles` e a escondia) |
| 5 | `anon` não aprova; após a aprovação do admin, o projeto é criado com os valores promovidos |
| 6 | Link revogado, expirado e esgotado são rejeitados |
| 7 | E-mail inválido, nome vazio e dados vazios são rejeitados |
| 8 | Devolução grava o motivo e **não** cria projeto |
