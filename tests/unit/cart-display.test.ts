import { describe, expect, it } from "vitest";
import type { CartItem } from "../../src/types/cart.types";
import type { ProductDetail } from "../../src/types/catalog.types";
import { cartTotal, describeLine, findProblems, quantityInOtherLines } from "../../src/utils/cart-display";

const product = (over: Partial<ProductDetail> = {}): ProductDetail => ({
  id: "p1", slug: "buque", name: "Buquê Aurora", categories: [], base_price: 200, effective_price: 180, on_promotion: true, discount_percent: 10,
  stock_available: 5, image_url: null, image_alt: "", description: "", material: null, size_description: null, images: [],
  variants: [{ id: "v1", name: "Clássico", price: 180, original_price: 200 }, { id: "v2", name: "Especial", price: 240, original_price: 240 }],
  addons: [{ id: "a1", name: "Chocolates", price: 25 }, { id: "a2", name: "Embalagem", price: 15 }],
  ...over,
});

const item = (over: Partial<CartItem> = {}): CartItem => ({
  key: "k1", product_id: "p1", product_slug: "buque", variant_id: "v1", addon_ids: ["a1"], quantity: 2, personalization_note: null, ...over,
});

describe("describeLine", () => {
  it("calcula a linha com variação e adicionais (adicional sem desconto, vezes a quantidade)", () => {
    const line = describeLine(item(), product());
    expect(line.status).toBe("ok");
    expect(line.variantName).toBe("Clássico");
    expect(line.unitPrice).toBe(180);
    expect(line.lineTotal).toBe(410); // (180 + 25) x 2
  });

  it("produto sem variações usa o preço efetivo", () => {
    const line = describeLine(item({ variant_id: null, addon_ids: [], quantity: 1 }), product({ variants: [], addons: [] }));
    expect(line).toMatchObject({ status: "ok", unitPrice: 180, lineTotal: 180 });
  });

  it("RN23: produto que sumiu (404) ou sem estoque fica 'missing'", () => {
    expect(describeLine(item(), null).status).toBe("missing");
    expect(describeLine(item(), product({ stock_available: 0 })).status).toBe("missing");
  });

  it("variação ou adicional que sumiu, ou variação não escolhida: 'option_gone'", () => {
    expect(describeLine(item({ variant_id: "v9" }), product()).status).toBe("option_gone");
    expect(describeLine(item({ addon_ids: ["a1", "a9"] }), product()).status).toBe("option_gone");
    expect(describeLine(item({ variant_id: null }), product()).status).toBe("option_gone");
  });

  it("sem dados do catálogo (rede) fica 'unknown' e não entra no total", () => {
    const line = describeLine(item(), undefined);
    expect(line.status).toBe("unknown");
    expect(cartTotal([line])).toBe(0);
  });
});

describe("cartTotal", () => {
  it("soma só as linhas compráveis, em centavos", () => {
    const a = describeLine(item(), product());
    const b = describeLine(item({ key: "k2", variant_id: "v2", addon_ids: [], quantity: 1 }), product());
    const gone = describeLine(item({ key: "k3" }), null);
    expect(cartTotal([a, b, gone])).toBe(650); // 410 + 240
  });
});

describe("findProblems (D17, RN16)", () => {
  it("soma as linhas do mesmo produto contra o estoque único", () => {
    const p = product({ stock_available: 3 });
    const lines = [describeLine(item({ key: "a", variant_id: "v1", quantity: 2 }), p), describeLine(item({ key: "b", variant_id: "v2", quantity: 2 }), p)];
    expect(findProblems(lines)).toEqual([{ product_id: "p1", name: "Buquê Aurora", available_quantity: 3 }]);
  });

  it("sem problemas quando cabe no estoque", () => {
    expect(findProblems([describeLine(item({ quantity: 5 }), product({ stock_available: 5 }))])).toEqual([]);
  });

  it("produto indisponível aparece com 0 disponível", () => {
    expect(findProblems([describeLine(item(), null)])).toEqual([{ product_id: "p1", name: "Produto", available_quantity: 0 }]);
  });

  it("não acusa problema em item que não deu para conferir", () => {
    expect(findProblems([describeLine(item(), undefined)])).toEqual([]);
  });
});

describe("quantityInOtherLines", () => {
  it("conta só as outras linhas do mesmo produto", () => {
    const p = product();
    const a = describeLine(item({ key: "a", quantity: 2 }), p);
    const b = describeLine(item({ key: "b", variant_id: "v2", quantity: 3 }), p);
    const c = describeLine(item({ key: "c", product_id: "p2", quantity: 9 }), product({ id: "p2" }));
    expect(quantityInOtherLines([a, b, c], a)).toBe(3);
  });
});
