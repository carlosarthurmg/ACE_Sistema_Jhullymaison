import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RouteLocationNormalized } from "vue-router";

vi.mock("../../src/services/auth.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/services/auth.service")>()),
  fetchSession: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
}));

import * as service from "../../src/services/auth.service";
import { resolveGuard, safeRedirect } from "../../src/router/guards";
import { useAuthStore } from "../../src/stores/auth.store";

const route = (meta: Record<string, boolean> = {}, extra: Partial<RouteLocationNormalized> = {}) =>
  ({ fullPath: "/finalizar-pedido", query: {}, matched: [{ meta }], ...extra }) as unknown as RouteLocationNormalized;

const customer = { id: "u1", full_name: "Ana Maria", role: "customer" as const };
const admin = { id: "u2", full_name: "Jullyanne", role: "admin" as const };

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(service.fetchSession).mockReset();
});

describe("safeRedirect", () => {
  it.each([
    ["/finalizar-pedido", "/finalizar-pedido"],
    ["/admin/pedidos?x=1", "/admin/pedidos?x=1"],
    ["//evil.com", "/"],
    ["https://evil.com", "/"],
    ["/\\evil.com", "/"],
    ["javascript:alert(1)", "/"],
    [undefined, "/"],
    [["/a"], "/"],
  ])("%s -> %s", (input, expected) => expect(safeRedirect(input)).toBe(expected));
});

describe("auth store", () => {
  it("consulta a sessão uma vez, mesmo com chamadas simultâneas", async () => {
    vi.mocked(service.fetchSession).mockResolvedValue(customer);
    const auth = useAuthStore();
    await Promise.all([auth.ensureLoaded(), auth.ensureLoaded()]);
    await auth.ensureLoaded();
    expect(service.fetchSession).toHaveBeenCalledTimes(1);
    expect(auth.isLoggedIn).toBe(true);
    expect(auth.isAdmin).toBe(false);
    expect(auth.firstName).toBe("Ana");
  });

  it("servidor fora do ar: trata como deslogado e não trava", async () => {
    vi.mocked(service.fetchSession).mockRejectedValue(new Error("rede"));
    const auth = useAuthStore();
    await auth.ensureLoaded();
    expect(auth.ready).toBe(true);
    expect(auth.isLoggedIn).toBe(false);
  });

  it("logout limpa o usuário mesmo se a chamada falhar", async () => {
    vi.mocked(service.fetchSession).mockResolvedValue(customer);
    vi.mocked(service.logout).mockRejectedValue(new Error("rede"));
    const auth = useAuthStore();
    await auth.ensureLoaded();
    await expect(auth.logout()).rejects.toThrow();
    expect(auth.isLoggedIn).toBe(false);
  });

  it("login guarda o usuário", async () => {
    vi.mocked(service.login).mockResolvedValue(admin);
    const auth = useAuthStore();
    await auth.login("a@b.com", "x");
    expect(auth.isAdmin).toBe(true);
    expect(auth.ready).toBe(true);
  });
});

describe("resolveGuard", () => {
  it("rota pública passa sem consultar a sessão", async () => {
    expect(await resolveGuard(route())).toBe(true);
    expect(service.fetchSession).not.toHaveBeenCalled();
  });

  it("rota protegida sem login vai para /entrar guardando o destino", async () => {
    vi.mocked(service.fetchSession).mockResolvedValue(null);
    expect(await resolveGuard(route({ requiresAuth: true }))).toEqual({ path: "/entrar", query: { redirect: "/finalizar-pedido" } });
  });

  it("rota protegida com login passa", async () => {
    vi.mocked(service.fetchSession).mockResolvedValue(customer);
    expect(await resolveGuard(route({ requiresAuth: true }))).toBe(true);
  });

  it("painel admin: cliente é mandado para o início; administradora entra; deslogado vai ao login", async () => {
    vi.mocked(service.fetchSession).mockResolvedValueOnce(customer);
    expect(await resolveGuard(route({ requiresAdmin: true }))).toEqual({ path: "/" });

    setActivePinia(createPinia());
    vi.mocked(service.fetchSession).mockResolvedValueOnce(admin);
    expect(await resolveGuard(route({ requiresAdmin: true }))).toBe(true);

    setActivePinia(createPinia());
    vi.mocked(service.fetchSession).mockResolvedValueOnce(null);
    expect(await resolveGuard(route({ requiresAdmin: true }))).toMatchObject({ path: "/entrar" });
  });

  it("login e cadastro: quem já está logado volta ao destino seguro", async () => {
    vi.mocked(service.fetchSession).mockResolvedValue(customer);
    expect(await resolveGuard(route({ guestOnly: true }, { query: { redirect: "/carrinho" } as never }))).toBe("/carrinho");
    expect(await resolveGuard(route({ guestOnly: true }, { query: { redirect: "//evil.com" } as never }))).toBe("/");
  });

  it("login e cadastro: quem não está logado vê a tela", async () => {
    vi.mocked(service.fetchSession).mockResolvedValue(null);
    expect(await resolveGuard(route({ guestOnly: true }))).toBe(true);
  });
});
