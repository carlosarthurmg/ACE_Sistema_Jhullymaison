import { createClient } from "@supabase/supabase-js";
import { afterEach, expect, it, vi } from "vitest";
import * as database from "../../netlify/functions/_shared/supabase";
import { generateSessionToken } from "../../netlify/functions/_shared/session";
import reports from "../../netlify/functions/admin-reports";
import orders from "../../netlify/functions/admin-orders";
import customers from "../../netlify/functions/admin-customers";
import history from "../../netlify/functions/customer-order-history";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

const customerId = "10000000-0000-4000-8000-000000000001";
const orderId = "20000000-0000-4000-8000-000000000001";

function session(role: "admin" | "customer", orderRows: Record<string, unknown>[] = []) {
  vi.stubEnv("COOKIE_NAME", "jm_session");
  const requests: URL[] = [];
  const client = createClient("https://db.test", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async input => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      requests.push(url);
      switch (url.pathname.split("/").pop()) {
        case "app_sessions":
          return Response.json([{ user_id: customerId, revoked_at: null,
            expires_at: new Date(Date.now() + 3600000).toISOString() }]);
        case "profiles": return Response.json([{ role, anonymized_at: null }]);
        case "orders": return Response.json(orderRows);
        case "admin_sales_summary": return Response.json({ orders: 0, total: 0 });
        default: throw Error("Consulta inesperada");
      }
    } },
  });
  vi.spyOn(database, "getServiceClient").mockReturnValue(client);
  const headers = { Cookie: "jm_session=" + generateSessionToken() };
  return { requests, request: (path: string) => new Request("https://loja.test" + path, { headers }) };
}

it.each([orders, reports, customers])("rejeita um cliente autenticado nas APIs administrativas", async endpoint => {
  const { request, requests } = session("customer");
  expect((await endpoint(request("/api/admin/orders"))).status).toBe(403);
  expect(requests.map(url => url.pathname)).toEqual(["/rest/v1/app_sessions", "/rest/v1/profiles"]);
});

it("libera o relatório para uma sessão administrativa", async () => {
  const { request, requests } = session("admin");
  expect((await reports(request("/api/admin/reports?from=2026-11-01&to=2026-11-20"))).status).toBe(200);
  expect(requests.at(-1)?.pathname).toBe("/rest/v1/rpc/admin_sales_summary");
});

it("restringe lista e detalhe ao cliente identificado pela sessão", async () => {
  const { request, requests } = session("customer");
  expect((await history(request("/api/orders"))).status).toBe(200);
  expect((await history(request("/api/orders/" + orderId))).status).toBe(404);
  const reads = requests.filter(url => url.pathname === "/rest/v1/orders");
  expect(reads.map(url => url.searchParams.get("customer_id"))).toEqual(["eq." + customerId, "eq." + customerId]);
  expect(reads[1].searchParams.get("id")).toBe("eq." + orderId);
});

it("omite dados pessoais do cliente anonimizado no pedido individual", async () => {
  const { request } = session("admin", [{ id: orderId, profiles: {
    anonymized_at: "2026-01-01", full_name: "Nome privado", phone: "111222333"
  }, recipient_name: "Nome privado", recipient_phone: "111222333", order_items: [] }]);
  const response = await orders(request("/api/admin/orders/" + orderId));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.data.profiles).toMatchObject({ full_name: "Cliente anonimizado", phone: null });
  expect(JSON.stringify(body)).not.toMatch(/Nome privado|111222333/);
});

it("recusa cookies duplicados antes de consultar a sessão", async () => {
  const { requests } = session("admin");
  const cookie = "jm_session=" + generateSessionToken();
  const response = await orders(new Request("https://loja.test/api/admin/orders", {
    headers: { cookie: cookie + "; " + cookie },
  }));
  expect(response.status).toBe(401);
  expect(requests).toHaveLength(0);
});

it("recusa alteração administrativa por cliente com origem válida", async () => {
  vi.stubEnv("APP_BASE_URL", "https://loja.test");
  const { request, requests } = session("customer");
  const r = new Request(request("/api/admin/orders/" + orderId + "/cancel"), {method:"POST"});
  r.headers.set("origin", "https://loja.test");
  expect((await orders(r)).status).toBe(403);
  expect(requests).toHaveLength(2);
});

it.each([
  ["/api/admin/orders?page=0", orders],
  ["/api/admin/orders?page=abc", orders],
  ["/api/admin/customers?page=-1", customers],
  ["/api/orders?page=1.5", history],
])("rejeita página inválida em %s com 400", async (path, endpoint) => {
  const { request } = session("admin");
  const response = await endpoint(request(path));
  expect(response.status).toBe(400);
  expect((await response.json()).error.code).toBe("INVALID_PAGE");
});

it("valida filtros de data e status da listagem de pedidos antes de consultar", async () => {
  const { request, requests } = session("admin");
  for (const path of [
    "/api/admin/orders?from=2026-13-45",
    "/api/admin/orders?from=2026-11-20&to=2026-11-01",
    "/api/admin/orders?status=xxx",
    "/api/admin/orders?payment=xxx",
  ]) {
    const response = await orders(request(path));
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("VALIDATION_ERROR");
  }
  expect(requests.some(url => url.pathname === "/rest/v1/orders")).toBe(false);
});

it("responde 405 com Allow quando a listagem recebe outro método", async () => {
  vi.stubEnv("APP_BASE_URL", "https://loja.test");
  const { request } = session("admin");
  const post = new Request(request("/api/admin/orders"), { method: "POST" });
  post.headers.set("origin", "https://loja.test");
  const response = await orders(post);
  expect(response.status).toBe(405);
  expect(response.headers.get("Allow")).toBe("GET");
});

it("devolve o tamanho de página na listagem do cliente e respeita page_size", async () => {
  const { request, requests } = session("customer");
  const response = await history(request("/api/orders?page=2&page_size=5"));
  expect((await response.json()).data).toMatchObject({ page: 2, page_size: 5 });
  const read = requests.find(url => url.pathname === "/rest/v1/orders");
  expect(read?.searchParams.get("offset")).toBe("5");
  expect(read?.searchParams.get("limit")).toBe("5");
});

it("registra falhas inesperadas sem vazar detalhes na resposta", async () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  const { request } = session("admin");
  vi.spyOn(database, "getServiceClient").mockImplementation(() => {
    throw new Error("SUPABASE_NOT_CONFIGURED");
  });
  const response = await reports(request("/api/admin/reports/sales"));
  expect(response.status).toBe(500);
  expect(JSON.stringify(await response.json())).not.toContain("SUPABASE");
  expect(spy).toHaveBeenCalledWith("[admin-reports] Error message=SUPABASE_NOT_CONFIGURED");
  spy.mockRestore();
});
