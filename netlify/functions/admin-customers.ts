import type { Config } from "@netlify/functions";
import { requireAdmin } from "./_shared/auth";
import { fail, ok } from "./_shared/response";
import { getServiceClient } from "./_shared/supabase";
import {
  invalidPage,
  isUuid,
  likeContains,
  logError,
  methodNotAllowed,
  parsePage,
} from "./_shared/http-utils";

// /api/admin/customers                -> lista de clientes (busca por nome)
// /api/admin/customers/:id/orders     -> pedidos de um cliente
export default async function customers(request: Request): Promise<Response> {
  try {
    const auth = await requireAdmin(request);
    if (!auth.ok) return auth.response;
    if (request.method !== "GET") return methodNotAllowed(["GET"]);

    const url = new URL(request.url);
    const customerId = url.pathname.split("/")[4];
    if (customerId && !isUuid(customerId))
      return fail(400, "INVALID_ID", "Cliente inválido.");

    const paging = parsePage(url.searchParams, { defaultSize: 30 });
    if (!paging) return invalidPage();

    const db = getServiceClient();
    const query = customerId
      ? db
          .from("orders")
          .select("id,order_code,created_at,total,order_status", {
            count: "exact",
          })
          .eq("customer_id", customerId)
          .order("created_at", { ascending: false })
      : db
          .from("profiles")
          .select("id,full_name,phone", { count: "exact" })
          .eq("role", "customer")
          .is("anonymized_at", null)
          .ilike(
            "full_name",
            likeContains((url.searchParams.get("search") ?? "").trim().slice(0, 80)),
          )
          .order("full_name");

    const { data, error, count } = await query
      .order("id")
      .range(paging.from, paging.to);
    if (error) throw error;

    return ok({
      items: data,
      total: count,
      page: paging.page,
      page_size: paging.pageSize,
    });
  } catch (error) {
    logError("admin-customers", error);
    return fail(
      500,
      "CUSTOMERS_ERROR",
      "Não foi possível consultar os clientes.",
    );
  }
}

export const config: Config = {
  path: ["/api/admin/customers", "/api/admin/customers/:id/orders"],
};
