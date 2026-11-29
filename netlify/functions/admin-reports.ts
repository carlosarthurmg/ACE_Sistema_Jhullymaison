import type { Config } from "@netlify/functions";
import { requireAdmin } from "./_shared/auth";
import { fail, ok } from "./_shared/response";
import { getServiceClient } from "./_shared/supabase";
import {
  dayStart,
  isIsoDate,
  logError,
  methodNotAllowed,
  nextDayStart,
  todayInStoreZone,
} from "./_shared/http-utils";

// GET /api/admin/reports/sales?from=AAAA-MM-DD&to=AAAA-MM-DD
// Só entram pedidos pagos e não cancelados (regra aplicada em admin_sales_summary).
export default async function sales(request: Request): Promise<Response> {
  try {
    const auth = await requireAdmin(request);
    if (!auth.ok) return auth.response;
    if (request.method !== "GET") return methodNotAllowed(["GET"]);

    const params = new URL(request.url).searchParams;
    const today = todayInStoreZone();
    const from = params.get("from") ?? today.slice(0, 8) + "01";
    const to = params.get("to") ?? today;
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      return fail(400, "INVALID_PERIOD", "Confira o período informado.");

    const { data, error } = await getServiceClient().rpc("admin_sales_summary", {
      p_from: dayStart(from),
      p_until: nextDayStart(to),
    });
    if (error) throw error;
    return ok({ ...data, from, to });
  } catch (error) {
    logError("admin-reports", error);
    return fail(500, "REPORT_ERROR", "Não foi possível gerar o relatório.");
  }
}

export const config: Config = { path: "/api/admin/reports/sales" };
