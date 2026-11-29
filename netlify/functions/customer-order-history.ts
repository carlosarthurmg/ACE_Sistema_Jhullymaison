import { requireUser } from "./_shared/auth";
import { getServiceClient } from "./_shared/supabase";
import { ok, fail } from "./_shared/response";
import { invalidPage, isUuid, logError, parsePage } from "./_shared/http-utils";

const LIST_COLUMNS = "id,order_code,order_status,payment_status,total,created_at";
const DETAIL_COLUMNS =
  "id,order_code,total,created_at,order_status,payment_method,payment_status,desired_at,fulfillment_type," +
  "delivery_address_snapshot,recipient_name,recipient_phone,card_message,customer_note," +
  "order_items(*,order_item_addons(*)),order_status_history(new_status,changed_at)";

// GET /api/orders       -> histórico do cliente logado
// GET /api/orders/:id   -> pedido do cliente (a administradora pode ver qualquer um)
export default async function history(request: Request): Promise<Response> {
  try {
    const session = await requireUser(request);
    if (!session.ok) return session.response;

    const url = new URL(request.url);
    const id = url.pathname.split("/")[3];
    const db = getServiceClient();

    if (id) {
      if (!isUuid(id)) return fail(404, "NOT_FOUND", "Pedido não encontrado.");
      let query = db.from("orders").select(DETAIL_COLUMNS).eq("id", id);
      if (session.role !== "admin") query = query.eq("customer_id", session.userId);
      const { data, error } = await query
        .order("changed_at", { referencedTable: "order_status_history" })
        .maybeSingle();
      if (error) throw error;
      return data ? ok(data) : fail(404, "NOT_FOUND", "Pedido não encontrado.");
    }

    const paging = parsePage(url.searchParams, { defaultSize: 20 });
    if (!paging) return invalidPage();

    const { data, error, count } = await db
      .from("orders")
      .select(LIST_COLUMNS, { count: "exact" })
      .eq("customer_id", session.userId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(paging.from, paging.to);
    if (error) throw error;
    return ok({
      items: data,
      page: paging.page,
      page_size: paging.pageSize,
      total: count,
    });
  } catch (error) {
    logError("customer-order-history", error);
    return fail(500, "ORDERS_ERROR", "Não foi possível carregar os pedidos.");
  }
}

// A rota /api/orders é registrada em orders.ts (que despacha GET para cá e POST para a criação do pedido).
