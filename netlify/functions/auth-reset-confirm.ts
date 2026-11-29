import type { Config } from "@netlify/functions";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, ok } from "./_shared/response";
import { getClientIp, handle, noStore } from "./_shared/handler";
import { logError } from "./_shared/http-utils";
import { RateLimiter } from "./_shared/rate-limit";
import { revokeAllUserSessions } from "./_shared/session-store";
import { createAuthClient } from "./_shared/supabase-auth";
import { getServiceClient } from "./_shared/supabase";
import { parsePassword, readJsonBody } from "./_shared/validation";

// POST /api/auth/reset-confirm  (RF35, RN21, RNF17)
// Troca a senha com o token do link (token_hash). O token é de uso único e vence rápido: quem valida é o Supabase Auth.
// Depois da troca, TODAS as sessões da pessoa são revogadas (RNF17).

export interface ResetConfirmDeps {
  getClient: () => SupabaseClient;
  getAuthClient: () => SupabaseClient;
  limiter: RateLimiter;
  now: () => Date;
}

const defaultDeps: ResetConfirmDeps = {
  getClient: getServiceClient,
  getAuthClient: createAuthClient,
  limiter: new RateLimiter(10, 15 * 60 * 1000), // 10 tentativas por 15 minutos por IP
  now: () => new Date(),
};

const invalidToken = () => fail(400, "INVALID_OR_EXPIRED_TOKEN", "Este link expirou ou já foi usado. Peça um novo link.");

export function createResetConfirmHandler(deps: ResetConfirmDeps = defaultDeps) {
  return handle("POST", async (request) => {
    const body = await readJsonBody(request);
    const tokenHash = body && typeof body.token_hash === "string" ? body.token_hash.trim() : "";
    const password = body ? parsePassword(body.password) : null;
    if (!tokenHash || tokenHash.length > 300 || !password) return fail(400, "VALIDATION_ERROR", "Revise os dados informados.");
    if (!password.ok) return fail(400, "VALIDATION_ERROR", password.message, { password: password.message });

    const key = getClientIp(request);
    if (deps.limiter.isLimited(key)) {
      const response = fail(429, "TOO_MANY_REQUESTS", "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
      response.headers.set("Retry-After", String(deps.limiter.retryAfterSeconds(key)));
      return response;
    }

    // Consome o token (uso único). Cliente descartável: não reutilizar o de serviço.
    const verified = await deps.getAuthClient().auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
    const userId = verified.data?.user?.id;
    if (verified.error || !userId) {
      deps.limiter.hit(key);
      if (verified.error) logError("auth-reset-confirm verify", verified.error);
      return invalidToken();
    }

    const client = deps.getClient();
    const updated = await client.auth.admin.updateUserById(userId, { password: password.value });
    if (updated.error) throw updated.error;

    await revokeAllUserSessions(client, userId, deps.now());

    const audit = await client
      .from("password_reset_audit")
      .update({ completed_at: deps.now().toISOString(), outcome: "completed" })
      .eq("user_id", userId)
      .eq("outcome", "requested");
    if (audit.error) logError("auth-reset-confirm audit", audit.error);

    return noStore(ok({ message: "Senha alterada. Entre com a nova senha." }));
  });
}

export default createResetConfirmHandler();
export const config: Config = { path: "/api/auth/reset-confirm" };
