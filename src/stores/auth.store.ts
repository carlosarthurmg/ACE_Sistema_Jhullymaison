// Quem está logado. Pergunta ao servidor (GET /api/auth/session) uma vez ao abrir o site.
// Nada de token no navegador: a sessão é um cookie HttpOnly que o JavaScript nem enxerga (RNF17).
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import * as service from "@/services/auth.service";
import type { RegisterInput, SessionUser } from "@/services/auth.service";

export const useAuthStore = defineStore("auth", () => {
  const user = ref<SessionUser | null>(null);
  const ready = ref(false);
  let loading: Promise<void> | null = null;

  const isLoggedIn = computed(() => user.value !== null);
  const isAdmin = computed(() => user.value?.role === "admin");
  const firstName = computed(() => user.value?.full_name.split(" ")[0] ?? "");

  async function refresh(): Promise<void> {
    try {
      user.value = await service.fetchSession();
    } catch {
      // Servidor fora do ar: trata como deslogado em vez de travar o site.
      user.value = null;
    } finally {
      ready.value = true;
      loading = null;
    }
  }

  /** Garante que a sessão já foi consultada. Chamadas simultâneas dividem a mesma consulta. */
  function ensureLoaded(): Promise<void> {
    if (ready.value) return Promise.resolve();
    loading ??= refresh();
    return loading;
  }

  async function login(email: string, password: string): Promise<void> {
    user.value = await service.login(email, password);
    ready.value = true;
  }

  async function register(input: RegisterInput): Promise<void> {
    user.value = await service.register(input);
    ready.value = true;
  }

  async function logout(): Promise<void> {
    try {
      await service.logout();
    } finally {
      // Mesmo se a chamada falhar, esta aba deixa de se mostrar como logada.
      user.value = null;
    }
  }

  return { user, ready, isLoggedIn, isAdmin, firstName, ensureLoaded, refresh, login, register, logout };
});
