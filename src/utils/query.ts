import { ApiError } from "@/services/api-client";

/** Monta a query string ignorando valores vazios (filtros em branco não vão para a API). */
export function toQuery(
  params: Record<string, string | number | null | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "")
      query.set(key, String(value));
  }
  return query.toString();
}

/**
 * Mensagem segura para mostrar ao usuário. Só repassa o texto de erros da nossa API
 * (ApiError, já em português). Qualquer outro erro (ex.: "Failed to fetch" do navegador
 * quando a rede cai) vira o texto padrão em vez de aparecer em inglês na tela.
 */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError && error.message
    ? error.message
    : "Não foi possível concluir. Verifique sua conexão e tente novamente.";
}
