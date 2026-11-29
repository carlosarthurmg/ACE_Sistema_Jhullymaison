import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOrderHandler } from "../../netlify/functions/orders";
import { RateLimiter } from "../../netlify/functions/_shared/rate-limit";
import { generateSessionToken } from "../../netlify/functions/_shared/session";

const USER = "10000000-0000-4000-8000-000000000001";
const PROD = "20000000-0000-4000-8000-000000000001";
const VAR = "30000000-0000-4000-8000-000000000001";
const ADDON = "40000000-0000-4000-8000-000000000001";
const NOW = new Date("2026-11-27T12:00:00-03:00");

interface ProductRow {
  id: string; name: string; base_price: number; stock_quantity: number; is_approved: boolean; is_active: boolean;
  product_variants: unknown[]; product_addons: unknown[]; promotions: unknown[];
}
const product = (over: Partial<ProductRow> = {}): ProductRow => ({
  id: PROD, name: "Buquê Aurora", base_price: 200, stock_quantity: 5, is_approved: true, is_active: true,
  product_variants: [{ id: VAR, name: "Clássico", price: 180, is_active: true }],
  product_addons: [{ id: ADDON, name: "Chocolates", price: 25, is_active: true }],
  promotions: [],
  ...over,
});

// Cliente de banco falso: responde o que a Function consulta (sessão, perfil, produtos) e a função SQL.
function fakeClient(opts: { products?: ProductRow[]; rpc?: unknown } = {}) {
  const rpc = vi.fn(async () => ({ error: null, data: opts.rpc ?? { ok: true, order_id: "50000000-0000-4000-8000-000000000001", order_code: "JM-0001" } }));
  const chain = (result: unknown) => {
    const c: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "is", "order", "limit"]) c[m] = () => c;
    c.maybeSingle = async () => result;
    c.then = (resolve: (v: unknown) => unknown) => resolve(result);
    return c;
  };
  const from = vi.fn((table: string) => {
    if (table === "app_sessions") return chain({ error: null, data: { user_id: USER, revoked_at: null, expires_at: new Date(NOW.getTime() + 3_600_000).toISOString() } });
    if (table === "profiles") return chain({ error: null, data: { role: "customer", anonymized_at: null, full_name: "Ana Exemplo" } });
    if (table === "products") return chain({ error: null, data: opts.products ?? [product()] });
    throw new Error("Consulta inesperada: " + table);
  });
  return { client: { from, rpc } as never, rpc, from };
}

const body = (over: Record<string, unknown> = {}) => ({
  items: [{ product_id: PROD, variant_id: VAR, addon_ids: [ADDON], quantity: 2, personalization_note: "Nome: Ana" }],
  fulfillment_type: "delivery",
  desired_date: "2026-11-28",
  desired_time: "15:00",
  delivery_address: { postal_code: "64000000", street: "Rua A", number: "1", complement: "", neighborhood: "Centro", city: "Teresina", state: "PI" },
  recipient_name: "Marina",
  recipient_phone: "86999995678",
  card_message: "Parabéns",
  customer_note: null,
  payment_method: "pix",
  ...over,
});

function post(payload: unknown, headers: Record<string, string> = {}) {
  return new Request("https://loja.test/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: "jm_session=" + generateSessionToken(), Origin: "https://loja.test", ...headers },
    body: JSON.stringify(payload),
  });
}

function handler(opts: Parameters<typeof fakeClient>[0] = {}, limiter = new RateLimiter(10, 600_000)) {
  const fake = fakeClient(opts);
  return { ...fake, run: createOrderHandler({ getClient: () => fake.client, now: () => NOW, limiter }) };
}

beforeEach(() => {
  vi.stubEnv("COOKIE_NAME", "jm_session");
  vi.stubEnv("APP_BASE_URL", "https://loja.test");
  vi.stubEnv("STORE_WHATSAPP_NUMBER", "5586988627504");
  vi.stubEnv("PIX_KEY", "(86) 98862-7504");
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/orders", () => {
  it("cria o pedido: calcula no servidor, grava pela função SQL e devolve código e link do WhatsApp", async () => {
    const { run, rpc } = handler();
    const response = await run(post(body()));
    expect(response.status).toBe(201);
    const { data } = await response.json();

    // (180 variação + 25 adicional por unidade) x 2: produto 360 + adicionais 50 = 410
    expect(data.order).toMatchObject({ order_code: "JM-0001", order_status: "awaiting_payment", payment_status: "pending", subtotal: 410, total: 410 });
    expect(data.order.items[0]).toMatchObject({ product_name: "Buquê Aurora", variant_name: "Clássico", quantity: 2, unit_price: 180, line_total: 360 });
    expect(data.order.items[0].addons).toEqual([{ name: "Chocolates", quantity: 1, line_total: 50 }]);
    expect(data.pix_key).toBe("(86) 98862-7504");
    expect(data.whatsapp.url).toMatch(/^https:\/\/wa\.me\/5586988627504\?text=/);
    expect(data.whatsapp.message).toContain("JM-0001");
    expect(response.headers.get("cache-control")).toBe("no-store");

    expect(rpc).toHaveBeenCalledTimes(1);
    const [name, args] = rpc.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(name).toBe("create_order");
    expect(args).toMatchObject({ p_customer_id: USER, p_payment_method: "pix", p_fulfillment_type: "delivery", p_subtotal: 410, p_total: 410, p_desired_at: "2026-11-28T15:00:00-03:00" });
    expect(args.p_items).toEqual([
      { product_id: PROD, product_name: "Buquê Aurora", variant_name: "Clássico", quantity: 2, unit_price: 180, line_total: 360, personalization_note: "Nome: Ana", addons: [{ name: "Chocolates", quantity: 1, unit_price: 25, line_total: 50 }] },
    ]);
  });

  it("aplica a promoção vigente com a regra do pricing.ts (variação x promoção ÷ preço base)", async () => {
    const promo = [{ promotional_price: 100, starts_at: "2026-11-01T00:00:00-03:00", ends_at: "2026-12-01T00:00:00-03:00", is_active: true }];
    const { run } = handler({ products: [product({ promotions: promo })] });
    const { data } = await (await run(post(body({ items: [{ product_id: PROD, variant_id: VAR, addon_ids: [], quantity: 1 }] })))).json();
    expect(data.order.total).toBe(90); // 180 x 100 ÷ 200
  });

  it("Pix mostra a chave; dinheiro e cartão não", async () => {
    const { run } = handler();
    const { data } = await (await run(post(body({ payment_method: "cash_on_delivery" })))).json();
    expect(data.pix_key).toBeNull();
  });

  it("sem número da loja configurado, o pedido é criado e o link do WhatsApp fica nulo", async () => {
    vi.stubEnv("STORE_WHATSAPP_NUMBER", "");
    const { run } = handler();
    const response = await run(post(body()));
    expect(response.status).toBe(201);
    expect((await response.json()).data.whatsapp).toBeNull();
  });

  it("exige sessão (401) e origem válida (403)", async () => {
    const { run, rpc } = handler();
    expect((await run(new Request("https://loja.test/api/orders", { method: "POST", body: "{}" }))).status).toBe(401);
    expect((await run(post(body(), { Origin: "https://outra.test" }))).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sem cookie responde 401 sem nem abrir o cliente do banco", async () => {
    const getClient = vi.fn(() => {
      throw new Error("SUPABASE_NOT_CONFIGURED");
    });
    const run = createOrderHandler({ getClient, now: () => NOW, limiter: new RateLimiter(10, 600_000) });
    const response = await run(new Request("https://loja.test/api/orders", { method: "POST", headers: { Origin: "https://loja.test" }, body: "{}" }));
    expect(response.status).toBe(401);
    expect(getClient).not.toHaveBeenCalled();
  });

  it("devolve 400 com a primeira mensagem e o mapa de erros", async () => {
    const { run, rpc } = handler();
    const response = await run(post(body({ items: [], payment_method: "boleto" })));
    expect(response.status).toBe(400);
    const { error } = await response.json();
    expect(error.code).toBe("VALIDATION_ERROR");
    expect(error.details).toHaveProperty("items");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("produto sem estoque suficiente: 409 OUT_OF_STOCK com details e nada é gravado", async () => {
    const { run, rpc } = handler({ products: [product({ stock_quantity: 1 })] });
    const response = await run(post(body()));
    expect(response.status).toBe(409);
    const { error } = await response.json();
    expect(error.code).toBe("OUT_OF_STOCK");
    expect(error.details).toEqual([{ product_id: PROD, name: "Buquê Aurora", available_quantity: 1 }]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("duas linhas do mesmo produto somam o estoque", async () => {
    const { run, rpc } = handler({ products: [product({ stock_quantity: 3, product_variants: [{ id: VAR, name: "P", price: 180, is_active: true }, { id: "30000000-0000-4000-8000-000000000002", name: "G", price: 220, is_active: true }] })] });
    const two = (id: string) => ({ product_id: PROD, variant_id: id, addon_ids: [], quantity: 2 });
    const response = await run(post(body({ items: [two(VAR), two("30000000-0000-4000-8000-000000000002")] })));
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("OUT_OF_STOCK");
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["inativo", { is_active: false }],
    ["não aprovado", { is_approved: false }],
  ])("produto %s: 409 PRODUCT_UNAVAILABLE", async (_label, over) => {
    const { run, rpc } = handler({ products: [product(over)] });
    const response = await run(post(body()));
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("PRODUCT_UNAVAILABLE");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("produto que sumiu do banco: 409 PRODUCT_UNAVAILABLE", async () => {
    const { run } = handler({ products: [] });
    expect((await (await run(post(body()))).json()).error.code).toBe("PRODUCT_UNAVAILABLE");
  });

  it("variação ou adicional inválidos: 409 VARIANT_INVALID", async () => {
    const { run } = handler();
    const wrongVariant = await run(post(body({ items: [{ product_id: PROD, variant_id: "30000000-0000-4000-8000-0000000000ff", addon_ids: [], quantity: 1 }] })));
    expect((await wrongVariant.json()).error.code).toBe("VARIANT_INVALID");
    const noVariant = await run(post(body({ items: [{ product_id: PROD, variant_id: null, addon_ids: [], quantity: 1 }] })));
    expect((await noVariant.json()).error.code).toBe("VARIANT_INVALID"); // produto com variações exige escolha
    const wrongAddon = await run(post(body({ items: [{ product_id: PROD, variant_id: VAR, addon_ids: ["40000000-0000-4000-8000-0000000000ff"], quantity: 1 }] })));
    expect((await wrongAddon.json()).error.code).toBe("VARIANT_INVALID");
  });

  it("se a função SQL achar falta de estoque na corrida, devolve 409 com details", async () => {
    const details = [{ product_id: PROD, name: "Buquê Aurora", available_quantity: 0 }];
    const { run } = handler({ rpc: { ok: false, code: "OUT_OF_STOCK", details } });
    const response = await run(post(body()));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatchObject({ code: "OUT_OF_STOCK", details });
  });

  it("erro inesperado do banco vira 500 sem detalhes internos", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { run, rpc } = handler();
    rpc.mockResolvedValueOnce({ error: Object.assign(new Error("relation secret_table does not exist"), { code: "42P01" }), data: null } as never);
    const response = await run(post(body()));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toMatch(/secret_table|42P01/);
    spy.mockRestore();
  });

  it("limita pedidos por pessoa (RNF15)", async () => {
    const { run } = handler({}, new RateLimiter(2, 600_000));
    expect((await run(post(body()))).status).toBe(201);
    expect((await run(post(body()))).status).toBe(201);
    const third = await run(post(body()));
    expect(third.status).toBe(429);
    expect(third.headers.get("Retry-After")).toBeTruthy();
  });

  it("só aceita POST neste manipulador", async () => {
    const { run } = handler();
    expect((await run(new Request("https://loja.test/api/orders"))).status).toBe(405);
  });
});

describe("/api/orders (despacho por método)", async () => {
  const { default: orders } = await import("../../netlify/functions/orders");

  it.each(["PUT", "PATCH", "DELETE"])("%s não é tratado como consulta: 405 com Allow", async (method) => {
    const response = await orders(new Request("https://loja.test/api/orders", { method }));
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET, POST");
  });

  it("GET sem cookie cai no histórico e responde 401", async () => {
    vi.stubEnv("COOKIE_NAME", "jm_session");
    expect((await orders(new Request("https://loja.test/api/orders"))).status).toBe(401);
  });
});
