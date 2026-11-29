import type { Config } from "@netlify/functions";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ok, fail } from "./_shared/response";
import { getClientIp, handle, noStore } from "./_shared/handler";
import { logError } from "./_shared/http-utils";
import { sendMail, type MailMessage } from "./_shared/mailer";
import { RateLimiter } from "./_shared/rate-limit";
import { getServiceClient } from "./_shared/supabase";
import { parseEmail, readJsonBody } from "./_shared/validation";

// POST /api/auth/reset-request  (RF35, RN21, RNF15, RNF17)
// Pede o link de redefinição. A resposta é a MESMA exista ou não uma conta com o e-mail (RN21).
// O token vem do Supabase Auth (generateLink, tipo recovery): uso único e validade curta. Nunca é guardado nem logado.
// É um e-mail do sistema independente da fila de pedidos: NOTIFICATIONS_RETRY_ENABLED não influencia aqui.

export interface ResetRequestDeps {
  getClient: () => SupabaseClient;
  send: (message: MailMessage) => Promise<void>;
  limiter: RateLimiter;
  baseUrl: () => string | undefined;
}

const defaultDeps: ResetRequestDeps = {
  getClient: getServiceClient,
  send: sendMail,
  limiter: new RateLimiter(5, 15 * 60 * 1000), // 5 pedidos por 15 minutos, por IP e por e-mail
  baseUrl: () => process.env.APP_BASE_URL,
};

export const RESET_MESSAGE = "Se existir uma conta com este e-mail, enviaremos o link de redefinição. Confira também a caixa de spam.";

export function buildResetMail(to: string, link: string): MailMessage {
  return {
    to,
    subject: "Redefinir sua senha - Jhullymaison",
    text: [
      "Olá!",
      "",
      "Recebemos um pedido para redefinir a senha da sua conta na Jhullymaison.",
      "Para escolher uma nova senha, abra o link abaixo. Ele vale por pouco tempo e só pode ser usado uma vez:",
      "",
      link,
      "",
      "Se você não pediu isso, ignore este e-mail: sua senha continua a mesma.",
    ].join("\n"),
  };
}

export function createResetRequestHandler(deps: ResetRequestDeps = defaultDeps) {
  return handle("POST", async (request) => {
    const body = await readJsonBody(request);
    const email = body ? parseEmail(body.email) : null;
    if (!email || !email.ok) return fail(400, "VALIDATION_ERROR", "Informe um e-mail válido.");

    const ipKey = `ip|${getClientIp(request)}`;
    const mailKey = `mail|${email.value}`;
    if (deps.limiter.isLimited(ipKey) || deps.limiter.isLimited(mailKey)) {
      const response = fail(429, "TOO_MANY_REQUESTS", "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
      response.headers.set("Retry-After", String(Math.max(deps.limiter.retryAfterSeconds(ipKey), deps.limiter.retryAfterSeconds(mailKey))));
      return response;
    }
    deps.limiter.hit(ipKey);
    deps.limiter.hit(mailKey);

    const base = deps.baseUrl();
    const client = deps.getClient();
    try {
      const generated = await client.auth.admin.generateLink({ type: "recovery", email: email.value });
      // Sem conta (ou qualquer falha do Auth): não revela nada, só registra o nome do erro.
      if (generated.error || !generated.data?.properties?.hashed_token) {
        if (generated.error) logError("auth-reset-request generateLink", generated.error);
        return noStore(ok({ message: RESET_MESSAGE }));
      }
      if (!base) throw new Error("APP_BASE_URL_MISSING");

      const link = `${base.replace(/\/$/, "")}/redefinir-senha?token_hash=${encodeURIComponent(generated.data.properties.hashed_token)}`;
      await deps.send(buildResetMail(email.value, link));

      const audit = await client.from("password_reset_audit").insert({ user_id: generated.data.user.id, outcome: "requested" });
      if (audit.error) logError("auth-reset-request audit", audit.error);
    } catch (error) {
      // Falha de e-mail ou de configuração: a resposta continua igual para não revelar se a conta existe.
      logError("auth-reset-request", error);
    }
    return noStore(ok({ message: RESET_MESSAGE }));
  });
}

export default createResetRequestHandler();
export const config: Config = { path: "/api/auth/reset-request" };
