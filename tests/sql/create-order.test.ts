// Aplica TODAS as migrations (001 a 010) num PostgreSQL real (PGlite, WebAssembly) e testa create_order
// junto com o trigger da 008 e o cancelamento. Só entram stubs do que o Supabase fornece
// (roles, schema auth e storage).
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const MIGRATIONS = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));

let db: PGlite;
const CUSTOMER = "10000000-0000-4000-8000-000000000001";
const ADMIN = "10000000-0000-4000-8000-000000000002";

const ids: Record<string, string> = {};

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "OK";
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return err.message ?? err.code ?? "ERR";
  }
}

const q = async <T = Record<string, unknown>>(sql: string, params?: unknown[]) =>
  (await db.query<T>(sql, params)).rows;

function line(productId: string, over: Record<string, unknown> = {}) {
  return {
    product_id: productId,
    product_name: "Produto",
    variant_name: null,
    quantity: 1,
    unit_price: 100,
    line_total: 100,
    personalization_note: null,
    addons: [],
    ...over,
  };
}

async function create(items: unknown[], over: Record<string, unknown> = {}) {
  const total = (items as Array<{ line_total: number; addons: Array<{ line_total: number }> }>).reduce(
    (s, i) => s + i.line_total + i.addons.reduce((a, d) => a + d.line_total, 0),
    0,
  );
  const o = {
    customer: CUSTOMER,
    payment: "pix",
    fulfillment: "delivery",
    address: { street: "Rua A", number: "1" },
    subtotal: total,
    total,
    ...over,
  };
  const rows = await q<{ r: { ok: boolean; code?: string; order_code?: string; order_id?: string; details?: Array<Record<string, unknown>> } }>(
    `SELECT public.create_order($1::uuid, $2::public.payment_method, $3::public.fulfillment_type,
        '2026-12-01T18:00:00Z'::timestamptz, $4::jsonb, 'Maria', '86999990000', 'Parabéns', 'obs', $5::numeric, $6::numeric, $7::jsonb) AS r`,
    [o.customer, o.payment, o.fulfillment, JSON.stringify(o.address), o.subtotal, o.total, JSON.stringify(items)],
  );
  return rows[0].r;
}

const stockOf = async (id: string) =>
  (await q<{ stock_quantity: number }>("SELECT stock_quantity FROM products WHERE id=$1", [id]))[0].stock_quantity;
const count = async (table: string) => (await q<{ n: number }>(`SELECT count(*)::int n FROM public.${table}`))[0].n;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean);
  `);
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    const sql = readFileSync(MIGRATIONS + file, "utf8").replace(/CREATE EXTENSION IF NOT EXISTS pgcrypto;/g, "");
    await db.exec(sql);
  }
  await db.exec(`
    GRANT USAGE ON SCHEMA public TO service_role;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
    INSERT INTO auth.users VALUES ('${CUSTOMER}'), ('${ADMIN}');
    INSERT INTO profiles (id, full_name, phone, role, accepted_terms_at, accepted_terms_version) VALUES
      ('${CUSTOMER}', 'Ana', '86999990001', 'customer', now(), 'v1'),
      ('${ADMIN}', 'Admin', '86999990002', 'admin', now(), 'v1');
  `);
  const mk = async (slug: string, stock: number, approved = true, active = true) =>
    (await q<{ id: string }>(
      "INSERT INTO products (name, slug, description, base_price, stock_quantity, is_approved, is_active) VALUES ($1,$1,'x',100,$2,$3,$4) RETURNING id",
      [slug, stock, approved, active],
    ))[0].id;
  ids.a = await mk("produto-a", 5);
  ids.b = await mk("produto-b", 2);
  ids.hidden = await mk("produto-oculto", 9, false);
  ids.inactive = await mk("produto-inativo", 9, true, false);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("create_order (migration 009)", () => {
  it("todas as migrations 001 a 010 executam em sequência", async () => {
    // 6 produtos de demonstração da 006 + os 4 criados neste teste.
    expect(await count("products")).toBe(10);
  });

  it("grava pedido, itens e adicionais e baixa o estoque; o trigger grava histórico e aviso", async () => {
    const result = await create([
      line(ids.a, {
        quantity: 2,
        unit_price: 100,
        line_total: 200,
        personalization_note: "Nome: Ana",
        variant_name: "Grande",
        addons: [{ name: "Chocolate", quantity: 1, unit_price: 25, line_total: 50 }],
      }),
    ]);
    expect(result.ok).toBe(true);
    expect(result.order_code).toBe("JM-0001");
    expect(await stockOf(ids.a)).toBe(3);

    const order = (await q<Record<string, unknown>>("SELECT * FROM orders WHERE order_code='JM-0001'"))[0];
    expect(order).toMatchObject({
      order_status: "awaiting_payment",
      payment_status: "pending",
      payment_method: "pix",
      fulfillment_type: "delivery",
      recipient_name: "Maria",
      card_message: "Parabéns",
    });
    expect(Number(order.total)).toBe(250);
    expect(order.delivery_address_snapshot).toEqual({ street: "Rua A", number: "1" });

    const item = (await q<Record<string, unknown>>("SELECT * FROM order_items WHERE order_id=$1", [order.id]))[0];
    expect(item).toMatchObject({ product_name_snapshot: "Produto", variant_name_snapshot: "Grande", quantity: 2, personalization_note: "Nome: Ana" });
    const addon = (await q<Record<string, unknown>>("SELECT * FROM order_item_addons WHERE order_item_id=$1", [item.id]))[0];
    expect(addon).toMatchObject({ addon_name_snapshot: "Chocolate", quantity: 1 });
    expect(Number(addon.line_total)).toBe(50);

    // D11: uma única linha de histórico e um único aviso, vindos do trigger.
    expect(await q("SELECT * FROM order_status_history WHERE order_id=$1", [order.id])).toHaveLength(1);
    expect(await q("SELECT * FROM notification_outbox WHERE order_id=$1", [order.id])).toHaveLength(1);
  });

  it("o código é sequencial e nunca repete (RN11)", async () => {
    const second = await create([line(ids.b)]);
    expect(second.order_code).toBe("JM-0002");
  });

  it("retirada ignora o endereço (RN12)", async () => {
    const r = await create([line(ids.a)], { fulfillment: "pickup", address: { street: "ignorado" } });
    expect(r.ok).toBe(true);
    const snap = (await q<{ delivery_address_snapshot: unknown }>("SELECT delivery_address_snapshot FROM orders WHERE order_code=$1", [r.order_code]))[0];
    expect(snap.delivery_address_snapshot).toBeNull();
  });

  it("soma o estoque por produto: duas linhas do mesmo produto não passam do estoque", async () => {
    const before = await stockOf(ids.b); // 1 (2 menos 1 do teste anterior)
    const ordersBefore = await count("orders");
    const r = await create([line(ids.b, { variant_name: "P" }), line(ids.b, { variant_name: "G" })]);
    expect(r.ok).toBe(false);
    expect(r.code).toBe("OUT_OF_STOCK");
    expect(r.details).toEqual([{ product_id: ids.b, name: "produto-b", available_quantity: before }]);
    expect(await stockOf(ids.b)).toBe(before);
    expect(await count("orders")).toBe(ordersBefore); // nada gravado
  });

  it("produto não aprovado ou inativo vira PRODUTO_UNAVAILABLE e nada é gravado", async () => {
    const ordersBefore = await count("orders");
    const stockBefore = await stockOf(ids.a);
    const r = await create([line(ids.a), line(ids.hidden), line(ids.inactive)]);
    expect(r.ok).toBe(false);
    expect(r.code).toBe("PRODUCT_UNAVAILABLE");
    expect(r.details?.map((d) => d.product_id).sort()).toEqual([ids.hidden, ids.inactive].sort());
    expect(await count("orders")).toBe(ordersBefore);
    expect(await stockOf(ids.a)).toBe(stockBefore); // o item bom também não baixou
  });

  it("produto inexistente é indisponível", async () => {
    const r = await create([line("20000000-0000-4000-8000-000000000009")]);
    expect(r).toMatchObject({ ok: false, code: "PRODUCT_UNAVAILABLE" });
  });

  it("recusa total que não fecha com a soma das linhas", async () => {
    expect(await code(create([line(ids.a)], { total: 1, subtotal: 1 }))).toContain("TOTAL_MISMATCH");
  });

  it("recusa entrega sem endereço e carrinho vazio", async () => {
    expect(await code(create([line(ids.a)], { address: null }))).toContain("INVALID_ORDER_INPUT");
    expect(await code(create([]))).toContain("INVALID_ORDER_INPUT");
  });

  it("cancelar devolve o estoque uma única vez (008 + 009)", async () => {
    const before = await stockOf(ids.a);
    const r = await create([line(ids.a, { quantity: 2, line_total: 200 })]);
    expect(await stockOf(ids.a)).toBe(before - 2);
    await db.query("SELECT public.admin_cancel_order($1::uuid, $2::uuid)", [r.order_id, ADMIN]);
    expect(await stockOf(ids.a)).toBe(before);
    expect(await code(db.query("SELECT public.admin_cancel_order($1::uuid, $2::uuid)", [r.order_id, ADMIN]))).toContain("ALREADY_CANCELLED");
    expect(await stockOf(ids.a)).toBe(before);
  });

  it("só a service role executa; anon e authenticated não", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      const result = await code(
        db.query(
          `SELECT public.create_order($1::uuid,'pix','pickup',now(),NULL,NULL,NULL,NULL,NULL,100,100,$2::jsonb)`,
          [CUSTOMER, JSON.stringify([line(ids.a)])],
        ),
      );
      await db.exec("RESET ROLE");
      expect(result).toMatch(/permission denied/i);
    }
  });
});
