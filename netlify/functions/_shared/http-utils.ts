// _shared/http-utils.ts — Enzo Morais — pedidos, painel admin e relatórios.
// Utilidades de entrada/saída HTTP que antes estavam copiadas em cada Function
// (UUID, datas no fuso da loja, paginação, escape de LIKE e log seguro de erro).
// Arquivo NOVO: não altera nenhum arquivo compartilhado existente.
import { fail } from "./response";

/** Fuso da loja (Piauí, sem horário de verão). */
export const STORE_TIME_ZONE = "America/Fortaleza";
const STORE_UTC_OFFSET = "-03:00";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PAGE = 1_000_000;

export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID_RE.test(value);

/** AAAA-MM-DD de um dia que existe no calendário (rejeita 2026-13-45 e 2026-02-30). */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

/** Início do dia (00:00 no fuso da loja) como timestamp com offset. */
export const dayStart = (date: string): string =>
  `${date}T00:00:00${STORE_UTC_OFFSET}`;

/** Início do dia seguinte: limite superior exclusivo de um intervalo de datas. */
export function nextDayStart(date: string): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return dayStart(next.toISOString().slice(0, 10));
}

/** Data de hoje (AAAA-MM-DD) no fuso da loja. */
export const todayInStoreZone = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: STORE_TIME_ZONE }).format(now);

export interface PageRequest {
  page: number;
  pageSize: number;
  /** Índices para `.range(from, to)` do Supabase (inclusivos). */
  from: number;
  to: number;
}

/**
 * Lê `page` e `page_size` da URL. `page` inválido (0, negativo, texto, fracionário)
 * devolve null: a Function responde 400. `page_size` fora do intervalo é ajustado.
 */
export function parsePage(
  params: URLSearchParams,
  options: { defaultSize: number; maxSize?: number },
): PageRequest | null {
  const maxSize = options.maxSize ?? 50;
  const rawPage = params.get("page");
  const page = rawPage === null ? 1 : Number(rawPage);
  if (!Number.isSafeInteger(page) || page < 1 || page > MAX_PAGE) return null;

  const rawSize = Number.parseInt(params.get("page_size") ?? "", 10);
  const pageSize = Number.isFinite(rawSize)
    ? Math.min(maxSize, Math.max(1, rawSize))
    : options.defaultSize;

  const from = (page - 1) * pageSize;
  return { page, pageSize, from, to: from + pageSize - 1 };
}

/** Padrão `%texto%` para ILIKE, escapando \, % e _ digitados pelo usuário. */
export const likeContains = (text: string): string =>
  `%${text.replace(/[\\%_]/g, "\\$&")}%`;

export const invalidPage = (): Response =>
  fail(400, "INVALID_PAGE", "Página inválida.");

export const methodNotAllowed = (allow: readonly string[]): Response => {
  const response = fail(405, "METHOD_NOT_ALLOWED", "Método não permitido.");
  response.headers.set("Allow", allow.join(", "));
  return response;
};

const SAFE_CODE = /^[A-Z][A-Z0-9_]{2,60}$/;

/**
 * Registra o erro sem vazar dados: só o nome, o `code` do banco e mensagens que são
 * códigos fixos (ex.: SUPABASE_NOT_CONFIGURED). Nunca loga corpo, cookie ou token.
 */
export function logError(scope: string, error: unknown): void {
  const info = (error ?? {}) as { name?: unknown; code?: unknown; message?: unknown };
  const parts = [typeof info.name === "string" ? info.name : typeof error];
  if (typeof info.code === "string") parts.push(`code=${info.code}`);
  if (typeof info.message === "string" && SAFE_CODE.test(info.message))
    parts.push(`message=${info.message}`);
  console.error(`[${scope}] ${parts.join(" ")}`);
}
