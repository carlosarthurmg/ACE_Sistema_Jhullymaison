import type { Config } from "@netlify/functions";
import type { PostgrestError } from "@supabase/supabase-js";
import { getServiceClient } from "./_shared/supabase";
import { requireAdmin } from "./_shared/auth";
import { ok, fail } from "./_shared/response";
import {
  dayStart,
  invalidPage,
  isIsoDate,
  isUuid,
  likeContains,
  logError,
  methodNotAllowed,
  nextDayStart,
  parsePage,
} from "./_shared/http-utils";

const SCOPE = "admin-orders";

const ORDER_STATUSES = [
  "awaiting_payment",
  "preparing",
  "ready_for_pickup",
  "shipped",
  "delivered",
  "cancelled",
] as const;
const PAYMENT_STATUSES = ["pending", "paid", "cancelled"] as const;

const isOneOf = <T extends readonly string[]>(
  list: T,
  value: unknown,
): value is T[number] =>
  typeof value === "string" && (list as readonly string[]).includes(value);

const LIST_COLUMNS =
  "id, order_code, order_status, payment_status, payment_method, fulfillment_type, desired_at, total, " +
  "created_at, cancellation_requested_at, profiles!inner(full_name, phone, anonymized_at)";

const DETAIL_COLUMNS =
  "*, profiles(full_name,phone,anonymized_at), order_items(*,order_item_addons(*)), " +
  "order_status_history(previous_status,new_status,changed_at)";

const ANONYMIZED_NAME = "Cliente anonimizado";

// Erro lançado pelas funções SQL (RAISE EXCEPTION) -> HTTP
const RPC_ERRORS: Record<string, { status: number; message: string }> = {
  ORDER_NOT_FOUND: { status: 404, message: "Pedido não encontrado." },
  INVALID_TRANSITION: {
    status: 409,
    message: "Essa mudança de status não é permitida neste momento.",
  },
  PAYMENT_REQUIRED: {
    status: 409,
    message:
      "Só é possível marcar como entregue depois que o pagamento estiver confirmado.",
  },
  ORDER_FINALIZED: {
    status: 409,
    message: "Este pedido já foi finalizado e não pode mais ser alterado.",
  },
  ALREADY_CANCELLED: { status: 409, message: "Este pedido já está cancelado." },
  NO_CHANGE: { status: 409, message: "O pagamento já está com este status." },
  USE_CANCEL_ENDPOINT: {
    status: 400,
    message: "Para cancelar, use a ação de cancelamento do pedido.",
  },
};

function rpcFailure(error: PostgrestError): Response {
  if (Object.hasOwn(RPC_ERRORS, error.message)) {
    const known = RPC_ERRORS[error.message];
    return fail(known.status, error.message, known.message);
  }
  logError(`${SCOPE} rpc`, error);
  return fail(500, "INTERNAL_ERROR", "Não foi possível concluir a operação.");
}

async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

// JM0001, jm-1, "1" -> JM-0001. Texto parcial vira busca por trecho.
function normalizeCodeSearch(raw: string): { exact?: string; partial?: string } {
  const compact = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  const match = /^(?:JM)?(\d{1,6})$/.exec(compact);
  if (match) return { exact: `JM-${match[1].padStart(4, "0")}` };
  return { partial: raw.trim() };
}

// ---------------------------------------------------------------- listagem

type ProfileJoin = {
  full_name: string;
  phone: string;
  anonymized_at: string | null;
};
type ListRow = { profiles: ProfileJoin | ProfileJoin[] | null } & Record<
  string,
  unknown
>;

function toListItem({ profiles, ...order }: ListRow) {
  const profile = Array.isArray(profiles) ? profiles[0] : profiles;
  const customer = profile?.anonymized_at
    ? { name: ANONYMIZED_NAME, phone: null, anonymized: true }
    : {
        name: profile?.full_name ?? null,
        phone: profile?.phone ?? null,
        anonymized: false,
      };
  return { ...order, customer };
}

const DATE_FILTERS = ["from", "to", "desired_from", "desired_to"] as const;

async function listOrders(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const q = Object.fromEntries(params);

  const paging = parsePage(params, { defaultSize: 20 });
  if (!paging) return invalidPage();

  if (q.status && !isOneOf(ORDER_STATUSES, q.status))
    return fail(400, "VALIDATION_ERROR", "Status inválido.");
  if (q.payment && !isOneOf(PAYMENT_STATUSES, q.payment))
    return fail(400, "VALIDATION_ERROR", "Status de pagamento inválido.");
  for (const key of DATE_FILTERS) {
    if (q[key] && !isIsoDate(q[key]))
      return fail(
        400,
        "VALIDATION_ERROR",
        "Data inválida. Use o formato AAAA-MM-DD.",
      );
  }
  if (
    (q.from && q.to && q.from > q.to) ||
    (q.desired_from && q.desired_to && q.desired_from > q.desired_to)
  ) {
    return fail(
      400,
      "VALIDATION_ERROR",
      "A data inicial deve ser anterior ou igual à final.",
    );
  }

  let query = getServiceClient()
    .from("orders")
    .select(LIST_COLUMNS, { count: "exact" });

  if (q.status) query = query.eq("order_status", q.status);
  if (q.payment) query = query.eq("payment_status", q.payment);
  if (q.from) query = query.gte("created_at", dayStart(q.from));
  if (q.to) query = query.lt("created_at", nextDayStart(q.to));
  if (q.desired_from) query = query.gte("desired_at", dayStart(q.desired_from));
  if (q.desired_to) query = query.lt("desired_at", nextDayStart(q.desired_to));

  if (q.code) {
    const code = normalizeCodeSearch(q.code.slice(0, 20));
    query = code.exact
      ? query.eq("order_code", code.exact)
      : query.ilike("order_code", likeContains(code.partial ?? ""));
  }
  if (q.customer) {
    query = query.ilike(
      "profiles.full_name",
      likeContains(q.customer.trim().slice(0, 60)),
    );
  }
  if (q.cancellation_requested === "true") {
    query = query
      .not("cancellation_requested_at", "is", null)
      .neq("order_status", "cancelled");
  }

  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(paging.from, paging.to);

  if (error) {
    logError(`${SCOPE} list`, error);
    return fail(500, "INTERNAL_ERROR", "Não foi possível carregar os pedidos.");
  }

  return ok({
    items: ((data ?? []) as unknown as ListRow[]).map(toListItem),
    page: paging.page,
    page_size: paging.pageSize,
    total: count ?? 0,
  });
}

// ----------------------------------------------------------------- detalhe

/** Remove dados pessoais de pedidos de clientes anonimizados (LGPD). */
function maskAnonymizedOrder(order: Record<string, any>) {
  return {
    ...order,
    profiles: { ...order.profiles, full_name: ANONYMIZED_NAME, phone: null },
    recipient_name: null,
    recipient_phone: null,
    delivery_address_snapshot: null,
    card_message: null,
    customer_note: null,
    order_items: (order.order_items ?? []).map(
      (item: Record<string, unknown>) => ({ ...item, personalization_note: null }),
    ),
  };
}

async function getOrder(id: string): Promise<Response> {
  const { data, error } = await getServiceClient()
    .from("orders")
    .select(DETAIL_COLUMNS)
    .eq("id", id)
    .order("changed_at", { referencedTable: "order_status_history" })
    .maybeSingle();
  if (error) throw error;
  if (!data) return fail(404, "ORDER_NOT_FOUND", "Pedido não encontrado.");

  const order = data as unknown as Record<string, any>;
  return ok(order.profiles?.anonymized_at ? maskAnonymizedOrder(order) : order);
}

// ------------------------------------------------------------------- ações

const toActionResult = (order: Record<string, unknown>) => ({
  id: order.id,
  order_code: order.order_code,
  order_status: order.order_status,
  payment_status: order.payment_status,
  confirmed_at: order.confirmed_at,
  cancelled_at: order.cancelled_at,
});

async function callOrderFunction(
  name: string,
  args: Record<string, string>,
): Promise<Response> {
  const { data, error } = await getServiceClient().rpc(name, args);
  return error
    ? rpcFailure(error)
    : ok(toActionResult(data as Record<string, unknown>));
}

async function changeStatus(
  request: Request,
  id: string,
  adminId: string,
): Promise<Response> {
  const status = (await readJsonObject(request))?.status;
  if (!isOneOf(ORDER_STATUSES, status))
    return fail(400, "VALIDATION_ERROR", "Status inválido.");
  return callOrderFunction("admin_change_order_status", {
    p_order_id: id,
    p_new_status: status,
    p_admin_id: adminId,
  });
}

async function changePayment(
  request: Request,
  id: string,
  adminId: string,
): Promise<Response> {
  const paymentStatus = (await readJsonObject(request))?.payment_status;
  if (!isOneOf(PAYMENT_STATUSES, paymentStatus))
    return fail(400, "VALIDATION_ERROR", "Status de pagamento inválido.");
  return callOrderFunction("admin_set_order_payment", {
    p_order_id: id,
    p_payment_status: paymentStatus,
    p_admin_id: adminId,
  });
}

const cancelOrder = (id: string, adminId: string) =>
  callOrderFunction("admin_cancel_order", { p_order_id: id, p_admin_id: adminId });

// ------------------------------------------------------------------ entrada

export default async function adminOrders(request: Request): Promise<Response> {
  try {
    const auth = await requireAdmin(request);
    if (!auth.ok) return auth.response;

    // /api/admin/orders[/:id[/:action]]
    const segments = new URL(request.url).pathname.split("/").filter(Boolean);
    const at = segments.lastIndexOf("orders");
    const id = at >= 0 ? segments[at + 1] : undefined;
    const action = at >= 0 ? segments[at + 2] : undefined;
    const method = request.method.toUpperCase();

    if (!id)
      return method === "GET" ? await listOrders(request) : methodNotAllowed(["GET"]);
    if (!isUuid(id)) return fail(404, "ORDER_NOT_FOUND", "Pedido não encontrado.");

    if (!action && method === "GET") return await getOrder(id);
    if (action === "status" && method === "PATCH")
      return await changeStatus(request, id, auth.userId);
    if (action === "payment" && method === "PATCH")
      return await changePayment(request, id, auth.userId);
    if (action === "cancel" && method === "POST")
      return await cancelOrder(id, auth.userId);

    return fail(404, "NOT_FOUND", "Rota não encontrada.");
  } catch (error) {
    logError(`${SCOPE} unexpected`, error);
    return fail(500, "INTERNAL_ERROR", "Erro inesperado.");
  }
}

export const config: Config = {
  path: [
    "/api/admin/orders",
    "/api/admin/orders/:id",
    "/api/admin/orders/:id/:action",
  ],
};
