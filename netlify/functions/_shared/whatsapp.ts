// whatsapp.ts — mensagem do WhatsApp com o resumo do pedido (RF16, RF21, RNF09). GUIA_CENTRAL 5.5.
// Montada no SERVIDOR a partir do que foi gravado, nunca do que o navegador mandou.
// Sem API paga: só um link wa.me com a mensagem pré-preenchida. Quem envia é o próprio cliente, ao tocar no botão (D10).
import { STORE_TIME_ZONE } from "./http-utils";

export interface WhatsAppOrderItem {
  product_name: string;
  variant_name: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
  personalization_note: string | null;
  addons: Array<{ name: string; quantity: number; line_total: number }>;
}

export interface WhatsAppOrder {
  order_code: string;
  customer_name: string;
  items: WhatsAppOrderItem[];
  total: number;
  fulfillment_type: "delivery" | "pickup";
  desired_at: string | null;
  delivery_address: Record<string, string> | null;
  recipient_name: string | null;
  recipient_phone: string | null;
  card_message: string | null;
  customer_note: string | null;
  payment_method: "pix" | "cash_on_delivery" | "card_on_delivery";
}

const PAYMENT_LABEL = {
  pix: "Pix (comprovante a seguir)",
  cash_on_delivery: "Dinheiro, na entrega ou retirada",
  card_on_delivery: "Cartão, na entrega ou retirada",
} as const;

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const money = (value: number) => brl.format(value).replace(/ /g, " ");

function when(iso: string | null): string {
  if (!iso) return "a combinar";
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: STORE_TIME_ZONE,
    dateStyle: "short",
    timeStyle: "short",
  });
}

function addressLine(a: Record<string, string> | null): string {
  if (!a) return "";
  const street = [a.street, a.number].filter(Boolean).join(", ");
  const rest = [a.complement, a.neighborhood, [a.city, a.state].filter(Boolean).join("/")].filter(Boolean);
  const cep = a.postal_code ? `CEP ${a.postal_code}` : "";
  return [street, ...rest, cep].filter(Boolean).join(" - ");
}

/** Texto do resumo (RF21): código, cliente, itens, adicionais, personalização, destinatário, data, entrega/retirada, pagamento e total. */
export function buildWhatsAppMessage(order: WhatsAppOrder): string {
  const lines: string[] = [`Olá! Acabei de fazer o pedido *${order.order_code}* na Jhullymaison.`, "", `Cliente: ${order.customer_name}`, "", "*Itens*"];

  for (const item of order.items) {
    const name = item.variant_name ? `${item.product_name} (${item.variant_name})` : item.product_name;
    lines.push(`- ${item.quantity}x ${name}: ${money(item.line_total)}`);
    for (const addon of item.addons) {
      lines.push(`   + ${addon.name} (${money(addon.line_total)})`);
    }
    if (item.personalization_note) lines.push(`   Personalização: ${item.personalization_note}`);
  }

  lines.push("", `*Total: ${money(order.total)}*`, "");
  if (order.fulfillment_type === "delivery") {
    lines.push(`Entrega: ${when(order.desired_at)} (desejado)`);
    const address = addressLine(order.delivery_address);
    if (address) lines.push(`Endereço: ${address}`);
  } else {
    lines.push(`Retirada na loja: ${when(order.desired_at)} (desejado)`);
  }
  if (order.recipient_name) {
    lines.push(`Destinatário: ${[order.recipient_name, order.recipient_phone].filter(Boolean).join(" - ")}`);
  }
  if (order.card_message) lines.push(`Mensagem do cartão: ${order.card_message}`);
  if (order.customer_note) lines.push(`Observação: ${order.customer_note}`);
  lines.push(`Pagamento: ${PAYMENT_LABEL[order.payment_method]}`);
  return lines.join("\n");
}

/** Número da loja: só dígitos com DDI (ex.: 5586988627504). Devolve null se faltar ou for inválido. */
export function normalizeStoreNumber(raw: string | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  return digits.length >= 12 && digits.length <= 15 ? digits : null;
}

/** https://wa.me/<número>?text=<mensagem>. Sem número válido, não há link (a tela mostra só o código). */
export function buildWhatsAppUrl(storeNumber: string | undefined, message: string): string | null {
  const number = normalizeStoreNumber(storeNumber);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : null;
}
