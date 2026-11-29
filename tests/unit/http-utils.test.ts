import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dayStart,
  isIsoDate,
  isUuid,
  likeContains,
  logError,
  methodNotAllowed,
  nextDayStart,
  parsePage,
  todayInStoreZone,
} from "../../netlify/functions/_shared/http-utils";

afterEach(() => vi.restoreAllMocks());

describe("isUuid", () => {
  it("aceita UUID e rejeita o resto", () => {
    expect(isUuid("10000000-0000-4000-8000-000000000001")).toBe(true);
    expect(isUuid("10000000-0000-4000-8000-00000000000")).toBe(false);
    expect(isUuid("../etc/passwd")).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
});

describe("isIsoDate", () => {
  it.each(["2026-11-29", "2024-02-29"])("aceita %s", (value) =>
    expect(isIsoDate(value)).toBe(true),
  );
  it.each(["2026-13-45", "2026-02-30", "2025-02-29", "29/11/2026", "2026-1-1", "", undefined])(
    "rejeita %s",
    (value) => expect(isIsoDate(value)).toBe(false),
  );
});

describe("limites de data no fuso da loja", () => {
  it("usa o offset -03:00", () => expect(dayStart("2026-11-29")).toBe("2026-11-29T00:00:00-03:00"));
  it("avança o dia, inclusive na virada de mês e de ano", () => {
    expect(nextDayStart("2026-11-29")).toBe("2026-11-30T00:00:00-03:00");
    expect(nextDayStart("2026-11-30")).toBe("2026-12-01T00:00:00-03:00");
    expect(nextDayStart("2026-12-31")).toBe("2027-01-01T00:00:00-03:00");
    expect(nextDayStart("2024-02-28")).toBe("2024-02-29T00:00:00-03:00");
  });
  it("calcula 'hoje' no fuso de Fortaleza, não em UTC", () => {
    // 01:30 UTC de 30/11 ainda é 22:30 de 29/11 em Fortaleza.
    expect(todayInStoreZone(new Date("2026-11-30T01:30:00Z"))).toBe("2026-11-29");
    expect(todayInStoreZone(new Date("2026-11-30T03:00:00Z"))).toBe("2026-11-30");
  });
});

describe("parsePage", () => {
  const parse = (query: string, defaultSize = 20) =>
    parsePage(new URLSearchParams(query), { defaultSize });

  it("usa página 1 e o tamanho padrão quando nada é informado", () => {
    expect(parse("")).toEqual({ page: 1, pageSize: 20, from: 0, to: 19 });
  });
  it("calcula o intervalo da página pedida", () => {
    expect(parse("page=3&page_size=10")).toEqual({ page: 3, pageSize: 10, from: 20, to: 29 });
  });
  it("ajusta page_size ao intervalo 1..50", () => {
    expect(parse("page_size=999")?.pageSize).toBe(50);
    expect(parse("page_size=0")?.pageSize).toBe(1);
    expect(parse("page_size=abc", 30)?.pageSize).toBe(30);
  });
  it.each(["page=0", "page=-1", "page=abc", "page=1.5", "page=1000001", "page="])(
    "rejeita %s",
    (query) => expect(parse(query)).toBeNull(),
  );
});

describe("likeContains", () => {
  it("escapa curingas digitados pelo usuário", () => {
    expect(likeContains("100%_a\\b")).toBe("%100\\%\\_a\\\\b%");
    expect(likeContains("maria")).toBe("%maria%");
  });
});

describe("methodNotAllowed", () => {
  it("responde 405 com o cabeçalho Allow", async () => {
    const response = methodNotAllowed(["GET"]);
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET");
    expect((await response.json()).error.code).toBe("METHOD_NOT_ALLOWED");
  });
});

describe("logError", () => {
  it("registra nome e código, nunca a mensagem livre do banco", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logError("teste", Object.assign(new Error("duplicate key (email)=(ana@x.com)"), { code: "23505" }));
    const line = String(spy.mock.calls[0][0]);
    expect(line).toBe("[teste] Error code=23505");
    expect(line).not.toContain("ana@x.com");
  });
  it("mantém mensagens que são códigos fixos", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logError("teste", new Error("SUPABASE_NOT_CONFIGURED"));
    expect(spy.mock.calls[0][0]).toBe("[teste] Error message=SUPABASE_NOT_CONFIGURED");
  });
  it("aceita valores que não são Error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logError("teste", null);
    logError("teste", "texto");
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
