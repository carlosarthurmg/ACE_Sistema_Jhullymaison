// Guardas de rota. São só conforto de navegação: quem protege os dados é o servidor
// (requireUser / requireAdmin em toda chamada, RNF14).
import type { RouteLocationNormalized, RouteLocationRaw, Router } from "vue-router";
import { useAuthStore } from "@/stores/auth.store";

declare module "vue-router" {
  interface RouteMeta {
    /** Exige login (cliente ou administradora). */
    requiresAuth?: boolean;
    /** Exige perfil administrador. */
    requiresAdmin?: boolean;
    /** Só para quem NÃO está logado (login, cadastro). */
    guestOnly?: boolean;
    /** Tela com estilo próprio (Tailwind): o layout do admin não aplica o estilo básico antigo. */
    styled?: boolean;
  }
}

/** Só aceita caminho interno do próprio site (evita redirecionar para outro domínio). */
export function safeRedirect(value: unknown, fallback = "/"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  return value;
}

export async function resolveGuard(to: RouteLocationNormalized): Promise<true | RouteLocationRaw> {
  const needsAdmin = to.matched.some((r) => r.meta.requiresAdmin);
  const needsAuth = needsAdmin || to.matched.some((r) => r.meta.requiresAuth);
  const guestOnly = to.matched.some((r) => r.meta.guestOnly);
  if (!needsAuth && !guestOnly) return true;

  const auth = useAuthStore();
  await auth.ensureLoaded();

  if (guestOnly) return auth.isLoggedIn ? safeRedirect(to.query.redirect) : true;
  if (!auth.isLoggedIn) return { path: "/entrar", query: { redirect: to.fullPath } };
  if (needsAdmin && !auth.isAdmin) return { path: "/" };
  return true;
}

export function installGuards(router: Router): void {
  router.beforeEach(resolveGuard);
}
