// Chamadas de autenticação (GUIA_CENTRAL 5.1). O cookie HttpOnly vai e volta sozinho; nada é guardado no navegador.
import { api, ApiError } from "@/services/api-client";

export type UserRole = "customer" | "admin";

export interface SessionUser {
  id: string;
  full_name: string;
  role: UserRole;
}

export interface RegisterInput {
  full_name: string;
  phone: string;
  email: string;
  password: string;
  accepted_terms: true;
}

/** Usuário logado, ou null se não há sessão válida (401). Outros erros sobem para quem chamou. */
export async function fetchSession(): Promise<SessionUser | null> {
  try {
    const data = await api.get<{ user: SessionUser }>("/api/auth/session");
    return data.user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function login(email: string, password: string): Promise<SessionUser> {
  const data = await api.post<{ user: SessionUser }>("/api/auth/login", { email, password });
  return data.user;
}

export async function register(input: RegisterInput): Promise<SessionUser> {
  const data = await api.post<{ user: SessionUser }>("/api/auth/register", input);
  return data.user;
}

export async function logout(): Promise<void> {
  await api.post("/api/auth/logout");
}

export async function requestPasswordReset(email: string): Promise<string> {
  const data = await api.post<{ message: string }>("/api/auth/reset-request", { email });
  return data.message;
}

export async function confirmPasswordReset(tokenHash: string, password: string): Promise<string> {
  const data = await api.post<{ message: string }>("/api/auth/reset-confirm", { token_hash: tokenHash, password });
  return data.message;
}

/** Erros por campo (400 VALIDATION_ERROR), se o servidor mandou. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (error instanceof ApiError && error.details && typeof error.details === "object" && !Array.isArray(error.details)) {
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(error.details as Record<string, unknown>)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  }
  return {};
}
