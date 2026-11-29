import { describe, expect, it } from "vitest";
import { parseCreateOrderBody } from "../../netlify/functions/_shared/order-validation";

const NOW = new Date("2026-11-27T15:00:00-03:00");
const P = "10000000-0000-4000-8000-000000000001";
const V = "10000000-0000-4000-8000-000000000002";
const A = "10000000-0000-4000-8000-000000000003";

const address = { postal_code: "64000-000", street: "Rua A", number: "10", complement: "", neighborhood: "Centro", city: "Teresina", state: "pi" };
const valid = () => ({
  items: [{ product_id: P, variant_id: V, addon_ids: [A, A], quantity: 2, personalization_note: "  Ana  " }],
  fulfillment_type: "delivery",
  desired_date: "2026-11-28",
  desired_time: "15:00",
  delivery_address: address,
  recipient_name: "Maria",
  recipient_phone: "(86) 99999-0000",
  card_message: "Parabéns",
  customer_note: "",
  payment_method: "pix",
});
const errorsOf = (body: Record<string, unknown>) => {
  const r = parseCreateOrderBody(body, NOW);
  return r.ok ? null : r.errors;
};

describe("parseCreateOrderBody", () => {
  it("normaliza um corpo válido", () => {
    const r = parseCreateOrderBody(valid(), NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.items[0]).toEqual({ product_id: P, variant_id: V, addon_ids: [A], quantity: 2, personalization_note: "Ana" });
    expect(r.value.desired_at).toBe("2026-11-28T15:00:00-03:00");
    expect(r.value.delivery_address).toMatchObject({ postal_code: "64000000", state: "PI", complement: "" });
    expect(r.value.recipient_phone).toBe("86999990000");
    expect(r.value.customer_note).toBeNull();
  });

  it("retirada ignora o endereço enviado", () => {
    const r = parseCreateOrderBody({ ...valid(), fulfillment_type: "pickup", delivery_address: { lixo: true } }, NOW);
    expect(r.ok && r.value.delivery_address).toBeNull();
  });

  it("entrega exige endereço completo (RN12)", () => {
    expect(errorsOf({ ...valid(), delivery_address: undefined })).toHaveProperty("delivery_address");
    const bad = errorsOf({ ...valid(), delivery_address: { ...address, postal_code: "123", street: "" } });
    expect(bad).toHaveProperty(["delivery_address.postal_code"]);
    expect(bad).toHaveProperty(["delivery_address.street"]);
  });

  it("recusa carrinho vazio, mais de 20 itens e quantidade fora de 1 a 20", () => {
    expect(errorsOf({ ...valid(), items: [] })).toHaveProperty("items");
    const many = Array.from({ length: 21 }, () => valid().items[0]);
    expect(errorsOf({ ...valid(), items: many })).toHaveProperty("items");
    for (const quantity of [0, 21, 1.5, "2"]) {
      expect(errorsOf({ ...valid(), items: [{ ...valid().items[0], quantity }] })).toHaveProperty(["items.0.quantity"]);
    }
  });

  it("recusa ids que não são UUID", () => {
    const e = errorsOf({ ...valid(), items: [{ product_id: "1; drop table", variant_id: "x", addon_ids: ["y"], quantity: 1 }] });
    expect(e).toHaveProperty(["items.0.product_id"]);
    expect(e).toHaveProperty(["items.0.variant_id"]);
    expect(e).toHaveProperty(["items.0.addon_ids"]);
  });

  it("ignora preço, total e nome enviados pelo navegador", () => {
    const r = parseCreateOrderBody({ ...valid(), total: 0.01, items: [{ ...valid().items[0], price: 0.01, name: "Hack" }] }, NOW);
    expect(r.ok).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/0\.01|Hack/);
  });

  it("não aceita data no passado nem horário inválido", () => {
    expect(errorsOf({ ...valid(), desired_date: "2026-11-26" })).toHaveProperty("desired_date");
    expect(errorsOf({ ...valid(), desired_date: "2026-11-27", desired_time: "14:00" })).toHaveProperty("desired_date");
    expect(errorsOf({ ...valid(), desired_time: "25:00" })).toHaveProperty("desired_time");
    expect(errorsOf({ ...valid(), desired_date: "2026-02-30" })).toHaveProperty("desired_date");
    expect(errorsOf({ ...valid(), desired_date: "2026-11-27", desired_time: "15:30" })).toBeNull();
  });

  it("valida pagamento, tipo de entrega, telefone e tamanhos de texto", () => {
    expect(errorsOf({ ...valid(), payment_method: "boleto" })).toHaveProperty("payment_method");
    expect(errorsOf({ ...valid(), fulfillment_type: "drone" })).toHaveProperty("fulfillment_type");
    expect(errorsOf({ ...valid(), recipient_phone: "123" })).toHaveProperty("recipient_phone");
    expect(errorsOf({ ...valid(), card_message: "x".repeat(501) })).toHaveProperty("card_message");
    expect(errorsOf({ ...valid(), items: [{ ...valid().items[0], personalization_note: "x".repeat(501) }] })).toHaveProperty(["items.0.personalization_note"]);
  });
});
