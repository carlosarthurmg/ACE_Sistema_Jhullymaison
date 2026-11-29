import { describe, expect, it } from "vitest";
import {
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  normalizeStoreNumber,
  type WhatsAppOrder,
} from "../../netlify/functions/_shared/whatsapp";

const order = (over: Partial<WhatsAppOrder> = {}): WhatsAppOrder => ({
  order_code: "JM-0042",
  customer_name: "Ana Exemplo",
  items: [
    {
      product_name: "Buquê Aurora",
      variant_name: "Clássico",
      quantity: 1,
      unit_price: 180,
      line_total: 180,
      personalization_note: "Tons rosados e laço preto",
      addons: [{ name: "Chocolates", quantity: 1, line_total: 25 }],
    },
    { product_name: "Cesta Afeto", variant_name: null, quantity: 2, unit_price: 149, line_total: 298, personalization_note: null, addons: [] },
  ],
  total: 503,
  fulfillment_type: "delivery",
  desired_at: "2026-11-28T18:00:00.000Z",
  delivery_address: { street: "Rua Exemplo", number: "120", neighborhood: "Centro", city: "Teresina", state: "PI", postal_code: "64000000" },
  recipient_name: "Marina",
  recipient_phone: "86999995678",
  card_message: "Com carinho, Ana.",
  customer_note: "Entregar à tarde",
  payment_method: "pix",
  ...over,
});

describe("buildWhatsAppMessage (RF21)", () => {
  it("traz código, cliente, itens, adicionais, personalização, total e pagamento", () => {
    const text = buildWhatsAppMessage(order());
    expect(text).toContain("JM-0042");
    expect(text).toContain("Cliente: Ana Exemplo");
    expect(text).toContain("1x Buquê Aurora (Clássico)");
    expect(text).toContain("2x Cesta Afeto");
    expect(text).toContain("+ Chocolates");
    expect(text).toContain("Personalização: Tons rosados e laço preto");
    expect(text).toMatch(/Total: R\$\s503,00/);
    expect(text).toContain("Pagamento: Pix");
  });

  it("entrega: mostra data no fuso de Fortaleza, endereço, destinatário e cartão", () => {
    const text = buildWhatsAppMessage(order());
    expect(text).toContain("Entrega: 28/11/2026");
    expect(text).toContain("15:00"); // 18:00 UTC = 15:00 em Fortaleza
    expect(text).toContain("Rua Exemplo, 120");
    expect(text).toContain("Teresina/PI");
    expect(text).toContain("Destinatário: Marina - 86999995678");
    expect(text).toContain("Mensagem do cartão: Com carinho, Ana.");
    expect(text).toContain("Observação: Entregar à tarde");
  });

  it("retirada não traz endereço", () => {
    const text = buildWhatsAppMessage(order({ fulfillment_type: "pickup", delivery_address: null, recipient_name: null, card_message: null, customer_note: null }));
    expect(text).toContain("Retirada na loja");
    expect(text).not.toContain("Endereço");
    expect(text).not.toContain("Destinatário");
  });

  it("dinheiro e cartão dizem que o pagamento é presencial", () => {
    expect(buildWhatsAppMessage(order({ payment_method: "cash_on_delivery" }))).toContain("Dinheiro, na entrega ou retirada");
    expect(buildWhatsAppMessage(order({ payment_method: "card_on_delivery" }))).toContain("Cartão, na entrega ou retirada");
  });
});

describe("buildWhatsAppUrl (RNF09)", () => {
  it("monta o link wa.me com a mensagem codificada", () => {
    const url = buildWhatsAppUrl("5586988627504", "Olá & pedido #1\nlinha 2");
    expect(url).toBe("https://wa.me/5586988627504?text=" + encodeURIComponent("Olá & pedido #1\nlinha 2"));
    expect(url).not.toContain("\n");
  });
  it("aceita número com máscara e recusa número ausente ou curto", () => {
    expect(normalizeStoreNumber("+55 (86) 98862-7504")).toBe("5586988627504");
    expect(normalizeStoreNumber("")).toBeNull();
    expect(normalizeStoreNumber(undefined)).toBeNull();
    expect(normalizeStoreNumber("98862-7504")).toBeNull();
    expect(buildWhatsAppUrl(undefined, "x")).toBeNull();
  });
});
