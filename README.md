# ACE_Sistema_Jhullymaison

Sistema de e-commerce da loja **Jhullymaison** (buquês, cestas e presentes personalizados).
Projeto ACE — Desenvolvimento e Implementação de Sistemas, UNIFSA, 6º período.

**Stack:** Vue 3 + Vite + TypeScript + Vue Router + Pinia + Tailwind CSS 4 · Netlify Functions (Node.js) · Supabase (PostgreSQL, Auth, Storage).

## Documentos
- `docs/` — requisitos, Guia de Implementação, Adendo 1, `GUIA_CENTRAL` e `CONTEXTO_PARA_IA.md`.
- Em caso de conflito vale o **GUIA_CENTRAL** (escopo, prazos e contratos), depois o **Adendo 1** e por fim o **Guia**.

## O que o sistema faz (fluxo principal)
Visitante abre o catálogo → cadastra-se (com aceite dos Termos) → monta o carrinho (guardado no navegador) → finaliza escolhendo entrega ou retirada, data e horário, destinatário e forma de pagamento → o **pedido é gravado no banco** (código `JM-0001`, estoque baixado numa única transação) → toca em **Enviar resumo pelo WhatsApp** → a administradora entra no painel, vê o pedido, atualiza o status e confirma o pagamento. Cancelar devolve o estoque uma única vez.

## Como rodar no seu computador (Windows ou Mac)
1. Instale o **Node.js 24** (`node -v` deve mostrar v24.x) e o **Git**.
2. Clone o repositório, entre na pasta e rode `npm install` (a CLI do Netlify já vem como dependência de desenvolvimento).
3. **Banco (Supabase):**
   1. Crie um projeto gratuito em supabase.com (um por pessoa, só para desenvolvimento).
   2. Em **SQL Editor**, rode as migrations de `supabase/migrations/` **em ordem numérica** (001 a 010), uma vez, num projeto vazio. Quem preferir pode colar tudo de uma vez: `cat supabase/migrations/*.sql`.
   3. Em **Project Settings → API**, copie a URL, a `anon key`, a `service_role key` e o `JWT secret`.
4. Copie `.env.example` para `.env` e preencha. **Nunca commite o `.env`.** Os campos que você precisa:
   - `SUPABASE_URL` e `VITE_SUPABASE_URL` (a mesma), `SUPABASE_ANON_KEY` e `VITE_SUPABASE_ANON_KEY` (a mesma), `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`.
   - `SESSION_ENCRYPTION_KEY`: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` (uma chave diferente por ambiente).
   - `STORE_WHATSAPP_NUMBER` (só dígitos com DDI, ex.: `5586988627504`) e, se quiser mostrar a chave Pix, `PIX_KEY`.
   - Em desenvolvimento deixe `MAIL_MODE=console`: o e-mail de recuperação de senha aparece **no terminal**, nada é enviado.
5. **Conta da administradora** (nunca nasce do cadastro público, RN19):
   preencha `ADMIN_EMAIL` e `ADMIN_PASSWORD` (mínimo 12 caracteres, letras e números) no `.env`, rode
   `node --env-file=.env scripts/create-admin.mjs` e depois **apague `ADMIN_PASSWORD` do `.env`**.
6. `npm run dev:netlify` e abra **`http://localhost:8888`**.
   - Abra sempre a porta **8888**. A porta 5173 (`npm run dev`) é só o frontend, sem a API; o login não funciona nela.
   - Se o Netlify perguntar para conectar a um site, escolha não conectar.
7. Teste o fluxo: cadastre um cliente, entre no painel com a conta de administradora (`/admin`), cadastre uma categoria e um produto aprovado com estoque, faça um pedido como cliente e acompanhe no painel.

## Comandos
| Comando | O que faz |
|---------|-----------|
| `npm run dev:netlify` | Site + Functions juntos (use este) |
| `npm run dev` | Só o frontend (sem login nem pedidos) |
| `npm run typecheck` | Confere os tipos (frontend, Functions e testes) |
| `npm run build` | Confere tipos e gera a versão de produção |
| `npm test` | Roda todos os testes, **inclusive o banco**: as migrations 001 a 010 rodam num PostgreSQL real em memória (PGlite) |

## Publicação (Netlify + Supabase de produção)
- Crie um projeto Supabase **separado** para produção e rode as mesmas migrations. Crie a administradora com o script (passo 5), apontando o `.env` para o projeto de produção só nesse momento.
- No painel do Netlify, cadastre as variáveis de ambiente (nunca no código). Diferenças em relação ao desenvolvimento: `COOKIE_NAME=__Host-jm_session` (cookie `Secure`), `APP_BASE_URL=https://<seu-site>.netlify.app` e uma `SESSION_ENCRYPTION_KEY` nova.
- Também cadastre `STORE_WHATSAPP_NUMBER` (sem ele o botão do WhatsApp não aparece na confirmação do pedido) e `PIX_KEY` (RF15: chave Pix exibida ao cliente; a da loja está no documento de requisitos, seção 2.2).
- Recuperação de senha em produção: `MAIL_MODE=smtp` com `GMAIL_USER` e `GMAIL_APP_PASSWORD` (senha de aplicativo de uma conta Gmail só para o sistema). **Se o envio falhar, a recuperação vira atendimento manual** (a administradora redefine a senha pelo painel do Supabase) e isso deve ser dito na apresentação.
- `NOTIFICATIONS_RETRY_ENABLED` fica `false` (o e-mail de novo pedido está adiado). O job agendado só faz a consulta leve que mantém o Supabase gratuito ativo.
- Depois de publicar, teste no site publicado, no celular e em **dois navegadores**: login e logout, fluxo completo até o WhatsApp, painel de pedidos, upload de foto e cancelamento com devolução de estoque.

## Decisões de arquitetura (GUIA_CENTRAL, seção 4)
- **Carrinho só no navegador** (`localStorage`, chave `jm_cart_v1`), logado ou não. Não existe `/api/cart`. O servidor recalcula tudo em `POST /api/orders`.
- **O pedido é gravado antes do WhatsApp.** A confirmação tem um **botão** para abrir o WhatsApp (nunca abre sozinho depois de um `fetch`: o celular bloqueia).
- **Preço e total sempre no servidor**, em `netlify/functions/_shared/pricing.ts`. A função SQL `create_order` (migration 009) só confere, trava os produtos, baixa o estoque (somando as variações do mesmo produto) e grava.
- **O trigger do banco** (migration 008) é a única fonte do histórico inicial e do aviso de novo pedido.
- **Sessão por cookie HttpOnly** + tabela `app_sessions`. Nenhum token no navegador.
- **Contas de administradora** só por script (`scripts/create-admin.mjs`).

## Requisitos adiados nesta versão (GUIA_CENTRAL, seção 11)
Os 42 RF, 20 RNF e 23 RN foram aprovados pela cliente. Os itens abaixo **não** estão completos nesta entrega e devem ser informados à cliente e aos professores:

| Requisito | Situação |
|---|---|
| RF10, RF11 (promoções) | O cadastro de promoção do produto existe no painel de produtos e o preço promocional já é aplicado e exibido no catálogo; **não há telas novas dedicadas**. |
| RF12, RF13 (favoritos) | Adiado. |
| RF20, RNF07 (e-mail de novo pedido, fila e reenvio) | Adiado. A loja é avisada pelo WhatsApp e pelo painel de pedidos. A fila existe no banco; o reenvio fica desligado (`NOTIFICATIONS_RETRY_ENABLED=false`). |
| RF25 (endereços salvos), RF36 (troca de senha logado), RF42 (exclusão de conta) | Adiados. O endereço vai em cada pedido; sair da conta funciona. |
| RF29 ("meus pedidos") | Existe uma versão simples (histórico e detalhe), sem tratamento de qualidade além do básico. |
| RF32 (relatório de vendas) | Existe uma versão simples no painel (período, total, formas de pagamento e produtos mais vendidos). |
| RF26 (carrinho salvo na conta) e RN23 | Parcial: o carrinho fica no navegador; itens indisponíveis ou sem estoque são avisados ao abrir o carrinho e ao finalizar. |
| RF35 (esqueci a senha) | Mantido. Manual se o envio de e-mail falhar em produção. |
| RNF12 (backups) | Não automatizado: exportar o banco antes de mudanças importantes e uma vez por semana. |
| RNF13 (cabeçalhos de segurança, HSTS) | HTTPS e HSTS vêm da Netlify; `netlify.toml` define `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` e `Permissions-Policy`. A `Content-Security-Policy` **não** foi configurada (precisa de teste dedicado). |

Os Termos de Uso e a Política de Privacidade são **textos provisórios** (marcados como tal no site) e precisam de validação antes do uso comercial. Não declare conformidade integral com a LGPD.

## Regras do time
- Nada de trabalho direto na `main` nem na `develop`: branch `feature/RF-XX-descricao` + Pull Request revisado por outra pessoa.
- Cada pessoa commita o próprio código, com a própria conta. ZIP não conta.
- Merge de PR com **Create a merge commit** (não *Squash*).
- Antes de cada commit: `git status` e confirmar que **nenhum `.env`** está na lista.
- Banco: toda mudança vira um arquivo `.sql` novo em `supabase/migrations/`. Nunca edite um arquivo já executado nem altere o banco "na mão".
- Arquivos compartilhados (`src/services/api-client.ts`, `src/router/index.ts`, `src/types/*`, `netlify/functions/_shared/*`, migrations): avise o grupo antes de editar.

## Equivalência DER (português) ↔ banco (inglês)
O DER entregue aos professores é o modelo lógico de partida. Na implementação sobre o Supabase:

| DER entregue | Banco implementado | Observação |
|---|---|---|
| usuarios | `auth.users` + `profiles` | E-mail e senha (hash) no Supabase Auth; nome, telefone, perfil e aceite dos termos em `profiles`. |
| usuarios.versao_token | `app_sessions` | Invalidação por `revoked_at` na sessão. Ao trocar a senha, sair ou excluir a conta, as sessões anteriores deixam de valer (RNF17). |
| enderecos | `customer_addresses` | Nesta versão o endereço vai em `orders.delivery_address_snapshot`. |
| tokens_recuperacao_senha | Supabase Auth + `password_reset_audit` | O token é gerenciado pelo Auth (uso único, validade curta). A auditoria não guarda o token. |
| categorias / produtos | `categories` / `products` | preço → `base_price`; estoque → `stock_quantity`; aprovado → `is_approved`; ativo → `is_active`. |
| campos de promoção em produtos | `promotions` | Tabela própria. |
| produto_categoria / produto_fotos | `product_categories` / `product_images` | |
| variacoes | `product_variants` | preço próprio (`price`). |
| adicionais + produto_adicional | `product_addons` | O adicional é cadastrado por produto. |
| favoritos, carrinhos, carrinho_itens… | `favorites`, `carts`, `cart_items`, `cart_item_addons` | Tabelas existem; o carrinho real está no navegador (D9). |
| pedidos + pagamentos | `orders` | `payment_method`, `payment_status` e `confirmed_at` em `orders`; status do pagamento separado do status do pedido (RN05). |
| pedido_itens / pedido_item_adicionais | `order_items` / `order_item_addons` | Nome, variação e preço copiados no momento da compra (RN15). |
| historico_status_pedido | `order_status_history` | Gravado pelo trigger da migration 008 e pelas funções de status. |
| logs_auditoria / notificacoes | `admin_audit_logs` / `notification_outbox` | |

Valores: `awaiting_payment`, `preparing`, `ready_for_pickup`, `shipped`, `delivered`, `cancelled` (pedido); `pending`, `paid`, `cancelled` (pagamento); `pix`, `cash_on_delivery`, `card_on_delivery`; `delivery`, `pickup`; `customer`, `admin`.
