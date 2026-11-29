import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createResetRequestHandler, RESET_MESSAGE } from "../../netlify/functions/auth-reset-request";
import { createResetConfirmHandler } from "../../netlify/functions/auth-reset-confirm";
import { RateLimiter } from "../../netlify/functions/_shared/rate-limit";

const USER = "10000000-0000-4000-8000-000000000001";

function chain(result: unknown) {
  const c: Record<string, unknown> = {};
  for (const m of ["insert", "update", "eq", "is", "select"]) c[m] = () => c;
  c.then = (resolve: (v: unknown) => unknown) => resolve(result);
  return c;
}

function makeClient(over: { link?: unknown; updateUser?: unknown } = {}) {
  const generateLink = vi.fn(async () => over.link ?? { error: null, data: { properties: { hashed_token: "tok_abc/123" }, user: { id: USER } } });
  const updateUserById = vi.fn(async () => over.updateUser ?? { error: null, data: {} });
  const tables: string[] = [];
  const from = vi.fn((table: string) => {
    tables.push(table);
    return chain({ error: null, data: null });
  });
  return { client: { auth: { admin: { generateLink, updateUserById } }, from } as never, generateLink, updateUserById, from, tables };
}

const post = (path: string, payload: unknown, headers: Record<string, string> = {}) =>
  new Request("https://loja.test" + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(payload) });

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe("POST /api/auth/reset-request (RF35, RN21)", () => {
  const build = (over: Parameters<typeof makeClient>[0] = {}, limiter = new RateLimiter(5, 900_000)) => {
    const c = makeClient(over);
    const send = vi.fn(async () => {});
    const run = createResetRequestHandler({ getClient: () => c.client, send, limiter, baseUrl: () => "https://loja.test/" });
    return { ...c, send, run };
  };

  it("envia o link com o token e responde a mensagem padrão", async () => {
    const { run, send, generateLink } = build();
    const response = await run(post("/api/auth/reset-request", { email: "Ana@Exemplo.com" }));
    expect(response.status).toBe(200);
    expect((await response.json()).data.message).toBe(RESET_MESSAGE);
    expect(generateLink).toHaveBeenCalledWith({ type: "recovery", email: "ana@exemplo.com" });
    expect(send).toHaveBeenCalledTimes(1);
    const mail = (send.mock.calls[0] as unknown as [{ to: string; text: string }])[0];
    expect(mail.to).toBe("ana@exemplo.com");
    expect(mail.text).toContain("https://loja.test/redefinir-senha?token_hash=tok_abc%2F123");
  });

  it("RN21: mesma resposta quando a conta não existe, e nenhum e-mail sai", async () => {
    const { run, send } = build({ link: { error: { code: "user_not_found", name: "AuthApiError" }, data: null } });
    const response = await run(post("/api/auth/reset-request", { email: "ninguem@exemplo.com" }));
    expect(response.status).toBe(200);
    expect((await response.json()).data.message).toBe(RESET_MESSAGE);
    expect(send).not.toHaveBeenCalled();
  });

  it("falha no envio do e-mail não revela nada ao cliente", async () => {
    const c = makeClient();
    const run = createResetRequestHandler({
      getClient: () => c.client,
      send: async () => { throw new Error("SMTP_DOWN: senha do gmail"); },
      limiter: new RateLimiter(5, 900_000),
      baseUrl: () => "https://loja.test",
    });
    const response = await run(post("/api/auth/reset-request", { email: "ana@exemplo.com" }));
    expect(response.status).toBe(200);
    expect(JSON.stringify(await response.json())).not.toMatch(/SMTP|gmail/i);
  });

  it("e-mail inválido: 400. Excesso de pedidos: 429 (RNF15)", async () => {
    const { run } = build({}, new RateLimiter(2, 900_000));
    expect((await run(post("/api/auth/reset-request", { email: "nao-e-email" }))).status).toBe(400);
    expect((await run(post("/api/auth/reset-request", { email: "a@b.com" }))).status).toBe(200);
    expect((await run(post("/api/auth/reset-request", { email: "a@b.com" }))).status).toBe(200);
    expect((await run(post("/api/auth/reset-request", { email: "a@b.com" }))).status).toBe(429);
  });

  it("não loga o token nem o e-mail", async () => {
    const spy = vi.spyOn(console, "error");
    const log = vi.spyOn(console, "log");
    const { run } = build({ link: { error: { code: "x", name: "AuthApiError", message: "ana@exemplo.com" }, data: null } });
    await run(post("/api/auth/reset-request", { email: "ana@exemplo.com" }));
    const all = JSON.stringify([...spy.mock.calls, ...log.mock.calls]);
    expect(all).not.toContain("ana@exemplo.com");
    expect(all).not.toContain("tok_abc");
  });
});

describe("POST /api/auth/reset-confirm (RF35, RN21, RNF17)", () => {
  const build = (verify: unknown, over: Parameters<typeof makeClient>[0] = {}, limiter = new RateLimiter(10, 900_000)) => {
    const c = makeClient(over);
    const verifyOtp = vi.fn(async () => verify);
    const run = createResetConfirmHandler({
      getClient: () => c.client,
      getAuthClient: () => ({ auth: { verifyOtp } }) as never,
      limiter,
      now: () => new Date("2026-11-27T12:00:00Z"),
    });
    return { ...c, verifyOtp, run };
  };
  const goodToken = { error: null, data: { user: { id: USER } } };

  it("troca a senha, revoga todas as sessões e audita", async () => {
    const { run, verifyOtp, updateUserById, tables } = build(goodToken);
    const response = await run(post("/api/auth/reset-confirm", { token_hash: "tok", password: "NovaSenha123" }));
    expect(response.status).toBe(200);
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "tok", type: "recovery" });
    expect(updateUserById).toHaveBeenCalledWith(USER, { password: "NovaSenha123" });
    expect(tables).toContain("app_sessions"); // RNF17: revoga as sessões
    expect(tables).toContain("password_reset_audit");
  });

  it("token inválido, vencido ou já usado: 400 e a senha não muda", async () => {
    const { run, updateUserById, tables } = build({ error: { code: "otp_expired", name: "AuthApiError" }, data: { user: null } });
    const response = await run(post("/api/auth/reset-confirm", { token_hash: "velho", password: "NovaSenha123" }));
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("INVALID_OR_EXPIRED_TOKEN");
    expect(updateUserById).not.toHaveBeenCalled();
    expect(tables).not.toContain("app_sessions");
  });

  it("senha fraca: 400 antes de consumir o token", async () => {
    const { run, verifyOtp } = build(goodToken);
    for (const password of ["curta1", "somenteletras", "12345678"]) {
      expect((await run(post("/api/auth/reset-confirm", { token_hash: "tok", password }))).status).toBe(400);
    }
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("sem token ou sem corpo: 400. Muitas tentativas: 429", async () => {
    const { run } = build({ error: { code: "otp_expired" }, data: { user: null } }, {}, new RateLimiter(2, 900_000));
    expect((await run(post("/api/auth/reset-confirm", { password: "NovaSenha123" }))).status).toBe(400);
    await run(post("/api/auth/reset-confirm", { token_hash: "a", password: "NovaSenha123" }));
    await run(post("/api/auth/reset-confirm", { token_hash: "b", password: "NovaSenha123" }));
    expect((await run(post("/api/auth/reset-confirm", { token_hash: "c", password: "NovaSenha123" }))).status).toBe(429);
  });

  it("só aceita POST", async () => {
    const { run } = build(goodToken);
    expect((await run(new Request("https://loja.test/api/auth/reset-confirm"))).status).toBe(405);
  });
});
