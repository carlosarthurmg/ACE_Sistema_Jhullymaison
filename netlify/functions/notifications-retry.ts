import type { Config } from "@netlify/functions";
import { getServiceClient } from "./_shared/supabase";
import { processPendingNotifications } from "./_shared/notifications";

// Roda a cada 15 minutos.
// 1) Consulta leve ao banco: mantém o projeto Supabase gratuito ativo (Adendo 1, seção 8).
// 2) Reenvio de avisos de novo pedido (RNF07): só com NOTIFICATIONS_RETRY_ENABLED=true.
//    Nesta versão o padrão é DESLIGADO (D16): a loja é avisada pelo WhatsApp e pelo painel de pedidos.
//    Desligado, as linhas de notification_outbox ficam "pending" e não prejudicam nada (D11).
// A recuperação de senha NÃO depende deste job: ela envia o e-mail na hora (auth-reset-request).
export default async function retry(): Promise<void> {
  const { error } = await getServiceClient().from("profiles").select("id").limit(1);
  if (error) throw new Error("DATABASE_UNAVAILABLE");

  if (process.env.NOTIFICATIONS_RETRY_ENABLED !== "true") return;

  const { found } = await processPendingNotifications();
  console.log(`notifications-retry: ${found} aviso(s) processado(s)`);
}

export const config: Config = { schedule: "*/15 * * * *" };
