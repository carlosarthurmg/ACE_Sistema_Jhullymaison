// order-validation.ts — valida o corpo de POST /api/orders (GUIA_CENTRAL 5.3, RNF16).
// O cliente NÃO envia preço, total nem nome de produto: só ids, opções e quantidades.
import { isIsoDate, isUuid } from "./http-utils";
import { parsePhone, type ParsedBody } from "./validation";

export const MAX_ORDER_LINES = 20;
export const MAX_QUANTITY = 20;
export const MAX_ADDONS_PER_LINE = 10;

const PAYMENT_METHODS = ["pix", "cash_on_delivery", "card_on_delivery"] as const;
const FULFILLMENT_TYPES = ["delivery", "pickup"] as const;

export interface OrderLineInput {
  product_id: string;
  variant_id: string | null;
  addon_ids: string[];
  quantity: number;
  personalization_note: string | null;
}

export interface DeliveryAddressInput {
  postal_code: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
}

export interface CreateOrderInput {
  items: OrderLineInput[];
  fulfillment_type: (typeof FULFILLMENT_TYPES)[number];
  desired_at: string; // ISO com offset -03:00
  delivery_address: DeliveryAddressInput | null;
  recipient_name: string | null;
  recipient_phone: string | null;
  card_message: string | null;
  customer_note: string | null;
  payment_method: (typeof PAYMENT_METHODS)[number];
}

const isOneOf = <T extends readonly string[]>(list: T, value: unknown): value is T[number] =>
  typeof value === "string" && (list as readonly string[]).includes(value);

/** Texto livre: remove espaços das pontas; vazio vira null; acima do limite é erro. */
function optionalText(value: unknown, max: number): { ok: true; value: string | null } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false };
  const text = value.trim();
  if (text.length > max) return { ok: false };
  return { ok: true, value: text === "" ? null : text };
}

function requiredText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length >= 1 && text.length <= max ? text : null;
}

function parseLine(raw: unknown, index: number, errors: Record<string, string>): OrderLineInput | null {
  const key = `items.${index}`;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    errors[key] = "Item inválido.";
    return null;
  }
  const r = raw as Record<string, unknown>;
  let valid = true;

  if (!isUuid(r.product_id)) {
    errors[`${key}.product_id`] = "Produto inválido.";
    valid = false;
  }
  const variant = r.variant_id === undefined || r.variant_id === null ? null : r.variant_id;
  if (variant !== null && !isUuid(variant)) {
    errors[`${key}.variant_id`] = "Opção inválida.";
    valid = false;
  }
  const quantity = r.quantity;
  if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    errors[`${key}.quantity`] = `A quantidade deve ser de 1 a ${MAX_QUANTITY}.`;
    valid = false;
  }
  const rawAddons = r.addon_ids === undefined || r.addon_ids === null ? [] : r.addon_ids;
  if (!Array.isArray(rawAddons) || rawAddons.length > MAX_ADDONS_PER_LINE || !rawAddons.every(isUuid)) {
    errors[`${key}.addon_ids`] = "Adicionais inválidos.";
    valid = false;
  }
  const note = optionalText(r.personalization_note, 500);
  if (!note.ok) {
    errors[`${key}.personalization_note`] = "A personalização pode ter até 500 caracteres.";
    valid = false;
  }
  if (!valid || !note.ok) return null;

  return {
    product_id: r.product_id as string,
    variant_id: variant as string | null,
    addon_ids: [...new Set(rawAddons as string[])],
    quantity: quantity as number,
    personalization_note: note.value,
  };
}

function parseAddress(raw: unknown, errors: Record<string, string>): DeliveryAddressInput | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    errors.delivery_address = "Informe o endereço de entrega.";
    return null;
  }
  const r = raw as Record<string, unknown>;
  const postal = typeof r.postal_code === "string" ? r.postal_code.replace(/\D/g, "") : "";
  const street = requiredText(r.street, 150);
  const number = requiredText(r.number, 20);
  const neighborhood = requiredText(r.neighborhood, 100);
  const city = requiredText(r.city, 100);
  const state = typeof r.state === "string" ? r.state.trim().toUpperCase() : "";
  const complement = optionalText(r.complement, 100);

  if (postal.length !== 8) errors["delivery_address.postal_code"] = "Informe o CEP com 8 números.";
  if (!street) errors["delivery_address.street"] = "Informe a rua.";
  if (!number) errors["delivery_address.number"] = "Informe o número.";
  if (!neighborhood) errors["delivery_address.neighborhood"] = "Informe o bairro.";
  if (!city) errors["delivery_address.city"] = "Informe a cidade.";
  if (!/^[A-Z]{2}$/.test(state)) errors["delivery_address.state"] = "Informe a sigla do estado (ex.: PI).";
  if (!complement.ok) errors["delivery_address.complement"] = "O complemento pode ter até 100 caracteres.";

  if (postal.length !== 8 || !street || !number || !neighborhood || !city || !/^[A-Z]{2}$/.test(state) || !complement.ok) {
    return null;
  }
  return {
    postal_code: postal,
    street,
    number,
    complement: complement.value ?? "",
    neighborhood,
    city,
    state,
  };
}

/**
 * `now` entra por parâmetro para o teste da data. A data desejada não pode estar no passado
 * (fuso de Fortaleza, RF37/RN22): vale data + horário informados.
 */
export function parseCreateOrderBody(
  body: Record<string, unknown>,
  now: Date = new Date(),
): ParsedBody<CreateOrderInput> {
  const errors: Record<string, string> = {};

  // Itens
  const rawItems = body.items;
  const items: OrderLineInput[] = [];
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    errors.items = "O carrinho está vazio.";
  } else if (rawItems.length > MAX_ORDER_LINES) {
    errors.items = `O pedido aceita até ${MAX_ORDER_LINES} itens.`;
  } else {
    rawItems.forEach((raw, index) => {
      const line = parseLine(raw, index, errors);
      if (line) items.push(line);
    });
  }

  // Entrega ou retirada (RN06) e endereço (RN12)
  const fulfillment = body.fulfillment_type;
  if (!isOneOf(FULFILLMENT_TYPES, fulfillment)) errors.fulfillment_type = "Escolha entrega ou retirada.";
  const address = fulfillment === "delivery" ? parseAddress(body.delivery_address, errors) : null;

  // Pagamento (RF14)
  const payment = body.payment_method;
  if (!isOneOf(PAYMENT_METHODS, payment)) errors.payment_method = "Escolha a forma de pagamento.";

  // Data e horário desejados (RF37)
  const date = body.desired_date;
  const time = body.desired_time;
  let desiredAt = "";
  if (!isIsoDate(date)) {
    errors.desired_date = "Informe a data desejada.";
  } else if (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    errors.desired_time = "Informe o horário desejado.";
  } else {
    desiredAt = `${date}T${time}:00-03:00`;
    if (Date.parse(desiredAt) < now.getTime()) errors.desired_date = "A data e o horário não podem estar no passado.";
  }

  // Destinatário e cartão (RF38)
  const recipientName = optionalText(body.recipient_name, 150);
  if (!recipientName.ok) errors.recipient_name = "O nome do destinatário pode ter até 150 caracteres.";
  let recipientPhone: string | null = null;
  if (body.recipient_phone !== undefined && body.recipient_phone !== null && body.recipient_phone !== "") {
    const phone = parsePhone(body.recipient_phone);
    if (phone.ok) recipientPhone = phone.value;
    else errors.recipient_phone = phone.message;
  }
  const card = optionalText(body.card_message, 500);
  if (!card.ok) errors.card_message = "A mensagem do cartão pode ter até 500 caracteres.";
  const note = optionalText(body.customer_note, 500);
  if (!note.ok) errors.customer_note = "A observação pode ter até 500 caracteres.";

  if (Object.keys(errors).length > 0 || !recipientName.ok || !card.ok || !note.ok) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    value: {
      items,
      fulfillment_type: fulfillment as CreateOrderInput["fulfillment_type"],
      desired_at: desiredAt,
      delivery_address: address,
      recipient_name: recipientName.value,
      recipient_phone: recipientPhone,
      card_message: card.value,
      customer_note: note.value,
      payment_method: payment as CreateOrderInput["payment_method"],
    },
  };
}
