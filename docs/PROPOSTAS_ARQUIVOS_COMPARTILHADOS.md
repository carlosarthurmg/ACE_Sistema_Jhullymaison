# Propostas para os arquivos compartilhados

Escrito pelo Enzo durante a revisão da área de pedidos/admin. **Nada aqui foi aplicado.** O guia manda combinar com o grupo antes de mexer em `_shared/*`, `api-client.ts`, `router/index.ts`, `netlify.toml`, migrations e `.github/`. Cada item diz o que foi encontrado, por quê importa e quem decide.

## Atualização: o que mudou depois desta lista
Como não houve mais tempo para dividir o trabalho, o projeto passou a ser concluído numa única branch. Isso **resolveu** alguns itens abaixo, que foram aplicados (e por isso mexem em arquivos compartilhados):
- **#1 (guarda de rotas):** feito em `src/router/guards.ts` e `src/router/index.ts`. `/admin/*` exige administradora; `/finalizar-pedido`, `/pedido-confirmado` e `/meus-pedidos` exigem login e voltam ao destino depois do login.
- **#4 (cabeçalhos):** `netlify.toml` ganhou `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` e `Permissions-Policy`. A CSP continua pendente.
- **#10 (`health.ts`):** mantido como está.
- Continuam **sem decisão**: #2 (rede e 401 centralizados no `api-client`), #3 (CI de typecheck, testes e build), #5, #6, #7, #8 e #9.

## Já feito (só na área de pedidos/admin, sem editar arquivo compartilhado)

- **`_shared/http-utils.ts` (arquivo novo).** Reúne o que estava copiado em 4 Functions: validação de UUID e de data, limites de dia no fuso de Fortaleza, paginação, escape de `LIKE`, resposta 405 com `Allow` e `logError`. O `logError` registra só nome, `code` do banco e mensagens que são códigos fixos, nunca mensagem livre, cookie ou token.
- Os `catch {}` de `admin-customers`, `admin-reports` e `customer-order-history` engoliam o erro sem nenhum log. Agora registram.
- Listagens aceitam `page_size` (máx. 50) e sempre devolvem `page_size`; a tela usa esse valor em vez de `20`/`30` fixos. `page` inválido passa a responder 400 `INVALID_PAGE` em todas (antes `admin-orders` corrigia em silêncio).
- Frontend: composables `useAsyncData` e `usePagedList` (em `src/composables/`) no lugar do mesmo bloco de carregar/erro/paginação repetido em 5 telas. `order-display` foi para `src/utils/`.

## Propostas (precisam de decisão do grupo)

| # | Arquivo | Achado | Proposta | Quem decide |
|---|---|---|---|---|
| 1 | `src/router/index.ts` | `/admin/*` e `/meus-pedidos` abrem sem login. A API protege os dados, mas a pessoa vê a tela e só depois a mensagem "Faça login novamente". | `beforeEach` que consulta `GET /api/auth/session` e redireciona para o login; `/admin` exige `role = admin`. | Carlos |
| 2 | `src/services/api-client.ts` | Se a rede cai, o `fetch` lança `TypeError: Failed to fetch`. Nas telas de pedidos isso já não aparece em inglês (o `errorMessage` só repassa mensagens de `ApiError`), mas as telas dos outros módulos ainda podem mostrar. Também não há timeout. | Dentro do `api-client`: capturar a falha de rede e lançar `ApiError(0, "NETWORK_ERROR", "Sem conexão. Tente novamente.")`; `AbortController` com timeout (ex.: 15 s); tratar `401` de forma central (limpar sessão e ir ao login). | Carlos |
| 3 | `.github/workflows/` | O único CI (`orders-db.yml`) valida só as migrations e só em alguns caminhos. **Nada roda `typecheck`, `test` e `build` em PR.** | Novo `ci.yml` em PR para `develop`/`main`: `npm ci`, `npm run typecheck`, `npm test`, `npm run build`. | Carlos |
| 4 | `netlify.toml` | Sem cabeçalhos de segurança (CSP, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors`/`X-Frame-Options`). O site usa cookie de sessão e tem painel admin. | Bloco `[[headers]]` para `/*`. A CSP precisa ser testada com Tailwind/Vite antes. | Carlos |
| 5 | `_shared/auth.ts` | `requireUser` faz 2 consultas em sequência por requisição (`app_sessions` e depois `profiles`). | Uma consulta só, com `profiles(role, anonymized_at)` embutido. Os testes que fixam a ordem das duas chamadas teriam de mudar. É otimização, não correção. | Carlos |
| 6 | `_shared/` | O guia prevê `_shared/validation.ts`. Meu `http-utils.ts` cobre parte disso (UUID, data, página). | Decidir: manter os dois, ou unir em `validation.ts` para todas as Functions. Quem ainda não criou `validation.ts` pode simplesmente usar o `http-utils.ts`. | Grupo |
| 7 | `_shared/response.ts` | `methodNotAllowed(["GET"])` (405 com `Allow`) ficou no meu `http-utils.ts`. | Se o grupo preferir, mover para `response.ts` junto de `ok`/`fail`. | Grupo |
| 8 | `src/views/order-pricing.ts` | O frontend importa `../../netlify/functions/_shared/pricing`. Funciona (arquivo puro, sem dependências), mas liga o bundle do navegador a uma pasta de backend; se alguém colocar um `import` de servidor em `pricing.ts`, o build do frontend quebra ou vaza. | Mover `pricing.ts` para uma pasta neutra (ex.: `shared/pricing.ts`) importada pelos dois lados. O guia fala em "um único arquivo", o que continuaria valendo. | Grupo |
| 9 | `AdminLayout.vue` | Os estilos do painel (`button`, `input`, `li`, `a`, `form` via `:deep`) valem para qualquer tela dentro do layout, e não há componentes de UI compartilhados. | Criar `components/common` (botão, campo, lista paginada) quando houver mais de uma pessoa estilizando. | Grupo |
| 10 | `netlify/functions/health.ts` | O comentário diz "pode ser removida depois do Marco A". Segue exposta e tem teste. | Remover ou manter de propósito (monitoramento). | Carlos |

## O que **não** é problema

Conferido e consistente com as regras do `CONTEXTO_PARA_IA.md`: `createClient` só em `_shared/supabase.ts`; `app_sessions` só em `auth.ts`/`session.ts`; nenhum `localStorage` nem service role no `src/`; erros de API sem detalhe interno; `delivered` só com pagamento `paid`, cancelamento devolvendo estoque uma única vez, histórico de status gravado na mesma função SQL e relatório só com pedidos pagos e não cancelados (`008_order_admin_functions.sql`).
