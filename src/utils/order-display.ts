// Textos, formatação e regras de exibição de pedidos (painel admin e área do cliente).

export const ORDER_STATUSES = [
  "awaiting_payment",
  "preparing",
  "ready_for_pickup",
  "shipped",
  "delivered",
  "cancelled",
] as const;
export const PAYMENT_STATUSES = ["pending", "paid", "cancelled"] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type FulfillmentType = "delivery" | "pickup";

export const labels: Record<string, string> = {
  awaiting_payment: "Aguardando pagamento",
  preparing: "Em preparação",
  ready_for_pickup: "Disponível para retirada",
  shipped: "Enviado",
  delivered: "Entregue",
  cancelled: "Cancelado",
  paid: "Pago",
  pending: "Pendente",
  pickup: "Retirada",
  delivery: "Entrega",
  pix: "Pix",
  cash_on_delivery: "Dinheiro",
  card_on_delivery: "Cartão",
};

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
export const money = (value: number): string => currency.format(value);

export const date = (value: string): string =>
  new Date(value).toLocaleString("pt-BR", { timeZone: "America/Fortaleza" });

export interface Order {
  id: string;
  order_code: string;
  order_status: string;
  payment_status: string;
  fulfillment_type: string;
  total: number;
}

/**
 * Próximo passo do fluxo do pedido (espelha admin_change_order_status no banco):
 * awaiting_payment -> preparing -> shipped (entrega) | ready_for_pickup (retirada) -> delivered.
 * "delivered" só é oferecido com pagamento confirmado. Devolve "" quando não há próximo passo.
 */
export function nextOrderStatus(
  order: Pick<Order, "order_status" | "payment_status" | "fulfillment_type">,
): OrderStatus | "" {
  switch (order.order_status) {
    case "awaiting_payment":
      return "preparing";
    case "preparing":
      return order.fulfillment_type === "delivery" ? "shipped" : "ready_for_pickup";
    case "ready_for_pickup":
    case "shipped":
      return order.payment_status === "paid" ? "delivered" : "";
    default:
      return "";
  }
}

/** Pedido entregue ou cancelado não aceita mais nenhuma ação. */
export const isOrderFinal = (order: Pick<Order, "order_status">): boolean =>
  order.order_status === "delivered" || order.order_status === "cancelled";
