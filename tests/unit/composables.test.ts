import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/services/api-client";
import { useAsyncData } from "../../src/composables/useAsyncData";
import { usePagedList } from "../../src/composables/usePagedList";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("usePagedList", () => {
  it("carrega, calcula as páginas com o tamanho do servidor e navega", async () => {
    const calls: number[] = [];
    const list = usePagedList<string>(async (page) => {
      calls.push(page);
      return { items: ["a"], total: 45, page_size: 20 };
    });
    await list.load();
    expect(list.items.value).toEqual(["a"]);
    expect(list.hasPrevious.value).toBe(false);
    expect(list.hasNext.value).toBe(true);

    await list.next();
    await list.next();
    expect(list.page.value).toBe(3);
    expect(list.hasNext.value).toBe(false); // 3 × 20 >= 45
    await list.previous();
    expect(calls).toEqual([1, 2, 3, 2]);
  });

  it("usa o tamanho padrão quando o servidor não informa page_size", async () => {
    const list = usePagedList<string>(async () => ({ items: [], total: 31 }), 30);
    await list.load();
    expect(list.hasNext.value).toBe(true); // 1 × 30 < 31
  });

  it("mostra a mensagem do erro da API e libera os botões", async () => {
    const list = usePagedList<string>(async () => {
      throw new ApiError(500, "ORDERS_ERROR", "Falhou.");
    });
    await list.load();
    expect(list.error.value).toBe("Falhou.");
    expect(list.busy.value).toBe(false);
    expect(list.items.value).toEqual([]);
  });

  it("troca falha de rede do navegador por texto em português", async () => {
    const list = usePagedList<string>(async () => {
      throw new TypeError("Failed to fetch");
    });
    await list.load();
    expect(list.error.value).not.toContain("fetch");
    expect(list.error.value).toMatch(/conexão/);
  });

  it("descarta a resposta antiga quando uma nova consulta já foi feita", async () => {
    const first = deferred<{ items: string[]; total: number }>();
    const second = deferred<{ items: string[]; total: number }>();
    const queue = [first, second];
    const list = usePagedList<string>(() => queue.shift()!.promise);

    const slow = list.load();
    const fast = list.load();
    second.resolve({ items: ["nova"], total: 1 });
    await fast;
    first.resolve({ items: ["antiga"], total: 9 });
    await slow;

    expect(list.items.value).toEqual(["nova"]);
    expect(list.total.value).toBe(1);
    expect(list.busy.value).toBe(false);
  });
});

describe("useAsyncData", () => {
  it("carrega o dado e limpa o erro anterior", async () => {
    let fail = true;
    const resource = useAsyncData(async () => {
      if (fail) throw new ApiError(503, "UNAVAILABLE", "Sem conexão.");
      return { id: 1 };
    });
    await resource.load();
    expect(resource.error.value).toBe("Sem conexão.");

    fail = false;
    await resource.load();
    expect(resource.error.value).toBe("");
    expect(resource.data.value).toEqual({ id: 1 });
  });

  it("mantém o conteúdo atual durante a recarga com keepData", async () => {
    const gate = deferred<number>();
    let n = 0;
    const resource = useAsyncData(() => (n++ === 0 ? Promise.resolve(1) : gate.promise));
    await resource.load();

    const reload = resource.load({ keepData: true });
    expect(resource.data.value).toBe(1);
    expect(resource.busy.value).toBe(true);
    gate.resolve(2);
    await reload;
    expect(resource.data.value).toBe(2);
  });

  it("sem keepData, limpa o conteúdo ao recarregar", async () => {
    const gate = deferred<number>();
    let n = 0;
    const resource = useAsyncData(() => (n++ === 0 ? Promise.resolve(1) : gate.promise));
    await resource.load();
    const reload = resource.load();
    expect(resource.data.value).toBeUndefined();
    gate.resolve(2);
    await reload;
  });

  it("ignora a resposta antiga", async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const queue = [first, second];
    const resource = useAsyncData(() => queue.shift()!.promise);

    const slow = resource.load();
    const fast = resource.load();
    second.resolve("nova");
    await fast;
    first.resolve("antiga");
    await slow;
    expect(resource.data.value).toBe("nova");
  });
});
