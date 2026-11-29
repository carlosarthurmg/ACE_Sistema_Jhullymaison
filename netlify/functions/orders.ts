import type { Config } from "@netlify/functions";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireUser } from "./_shared/auth";
import { handle, noStore } from "./_shared/handler";
import { methodNotAllowed } from "./_shared/http-utils";
import { created, fail } from "./_shared/response";
import { RateLimiter } from "./_shared/rate-limit";
import { getServiceClient } from "./_shared/supabase";
import { readJsonBody } from "./_shared/validation";
import { parseCreateOrderBody } from "./_shared/order-validation";
import { prepareOrderLines, storeOrder } from "./_shared/order-create";
import { buildWhatsAppMessage, buildWhatsAppUrl } from "./_shared/whatsapp";
import history from "./customer-order-history";

// POST /api/orders  -> cria o pedido (RF14, RF28, D10, D12). GUIA_CENTRAL 5.3.
// GET  /api/orders[/:id] -> histórico do cliente (customer-order-history.ts).
// Um único arquivo despacha pelo método para as duas rotas não brigarem pelo mesmo caminho.

export interface CreateOrderDeps {
  getClient: () => SupabaseClient;
  now: () => Date;
  limiter: RateLimiter;
}

const defaultDeps: CreateOrderDeps = {
  getClient: getServiceClient,
  now: () => new Date(),
  limiter: new RateLimiter(10, 10 * 60 * 1000), // até 10 pedidos a cada 10 minutos por pessoa
};

const isRecord = (v: unknown): v is Record<string, string> => !!v && typeof v === "object" && !Array.isArray(v);

export function createOrderHandler(deps: CreateOrderDeps = defaultDeps) {
  return handle("POST", async (request) => {
    const now = deps.now();

    // Sem cookie válido a resposta é 401 sem abrir conexão com o banco: o cliente só é criado depois da sessão.
    const auth = await requireUser(request, { client: { from: (table: string) => deps.getClient().from(table) }, now });
    if (!auth.ok) return auth.response;
    const client = deps.getClient();

    if (deps.limiter.isLimited(auth.userId)) {
      const response = fail(429, "TOO_MANY_REQUESTS", "Muitos pedidos em pouco tempo. Aguarde alguns minutos.");
      response.headers.set("Retry-After", String(deps.limiter.retryAfterSeconds(auth.userId)));
      return response;
    }

    const body = await readJsonBody(request, 60_000);
    if (!body) return fail(400, "VALIDATION_ERROR", "Envie os dados do pedido em formato JSON.");

    const parsed = parseCreateOrderBody(body, now);
    if (!parsed.ok) {
      const first = Object.values(parsed.errors)[0] ?? "Revise os dados do pedido.";
      return fail(400, "VALIDATION_ERROR", first, parsed.errors);
    }
    const input = parsed.value;

    // 1) Confere o catálogo e calcula tudo no servidor.
    const prepared = await prepareOrderLines(client, input, now);
    if (!prepared.ok) return fail(prepared.status, prepared.code, prepared.message, prepared.details);

    // 2) Uma transação: trava, baixa o estoque e grava (a função SQL confere de novo).
    const stored = await storeOrder(client, auth.userId, input, prepared);
    if (!stored.ok) {
      const message =
        stored.code === "OUT_OF_STOCK"
          ? "Alguns itens não têm estoque suficiente. Confira o carrinho."
          : "Alguns itens deixaram de estar disponíveis. Confira o carrinho.";
      return fail(409, stored.code, message, stored.details);
    }
    deps.limiter.hit(auth.userId);

    // 3) Resposta: resumo + link do WhatsApp. O WhatsApp só abre por clique do cliente (D10).
    const profile = await client.from("profiles").select("full_name").eq("id", auth.userId).maybeSingle();
    if (profile.error) throw profile.error;

    const message = buildWhatsAppMessage({
      order_code: stored.order_code,
      customer_name: profile.data?.full_name ?? "Cliente",
      items: prepared.lines,
      total: prepared.total,
      fulfillment_type: input.fulfillment_type,
      desired_at: new Date(input.desired_at).toISOString(),
      delivery_address: isRecord(input.delivery_address) ? input.delivery_address : null,
      recipient_name: input.recipient_name,
      recipient_phone: input.recipient_phone,
      card_message: input.card_message,
      customer_note: input.customer_note,
      payment_method: input.payment_method,
    });
    const url = buildWhatsAppUrl(process.env.STORE_WHATSAPP_NUMBER, message);

    return noStore(
      created({
        order: {
          id: stored.order_id,
          order_code: stored.order_code,
          order_status: "awaiting_payment",
          payment_status: "pending",
          payment_method: input.payment_method,
          fulfillment_type: input.fulfillment_type,
          subtotal: prepared.subtotal,
          total: prepared.total,
          desired_at: new Date(input.desired_at).toISOString(),
          items: prepared.lines.map((line) => ({
            product_name: line.product_name,
            variant_name: line.variant_name,
            quantity: line.quantity,
            unit_price: line.unit_price,
            line_total: line.line_total,
            personalization_note: line.personalization_note,
            addons: line.addons.map((a) => ({ name: a.name, quantity: a.quantity, line_total: a.line_total })),
          })),
        },
        pix_key: input.payment_method === "pix" ? process.env.PIX_KEY || null : null,
        whatsapp: url ? { url, message } : null,
      }),
    );
  });
}

const createOrder = createOrderHandler();

export default async function orders(request: Request): Promise<Response> {
  if (request.method === "POST") return createOrder(request);
  if (request.method === "GET") return history(request);
  return methodNotAllowed(["GET", "POST"]);
}

export const config: Config = { path: ["/api/orders", "/api/orders/:id"] };
