// order-create.ts — monta e grava o pedido (RF14, RF28, RN15, RN16, D12).
//
// Fluxo: o corpo validado chega só com ids, opções e quantidades. Aqui o SERVIDOR
//   1) lê produtos, variações, adicionais e promoções do banco;
//   2) confere se cada produto está aprovado, ativo e com estoque (somando as linhas do mesmo produto);
//   3) escolhe a variação e calcula preço e totais com pricing.ts (única fonte da conta);
//   4) entrega os valores prontos à função SQL create_order, que trava, baixa o estoque e grava tudo.
// Em qualquer falha nada é gravado.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CreateOrderInput } from "./order-validation";
import {
  calculateItemTotals,
  calculateOrderTotals,
  getEffectivePrice,
  PricingError,
  validateVariantSelection,
  type Promotion,
} from "./pricing";

export interface UnavailableDetail {
  product_id: string;
  name: string;
  available_quantity: number;
}

export interface PreparedLine {
  product_id: string;
  product_name: string;
  variant_name: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
  personalization_note: string | null;
  addons: Array<{ name: string; quantity: number; unit_price: number; line_total: number }>;
}

export type OrderRejection = {
  ok: false;
  status: 409;
  code: "PRODUCT_UNAVAILABLE" | "OUT_OF_STOCK" | "VARIANT_INVALID";
  message: string;
  details?: UnavailableDetail[];
};

export type PrepareResult =
  | { ok: true; lines: PreparedLine[]; subtotal: number; total: number }
  | OrderRejection;

interface ProductRow {
  id: string;
  name: string;
  base_price: number | string;
  stock_quantity: number;
  is_approved: boolean;
  is_active: boolean;
  product_variants: Array<{ id: string; name: string; price: number | string; is_active: boolean }> | null;
  product_addons: Array<{ id: string; name: string; price: number | string; is_active: boolean }> | null;
  promotions: Array<{ promotional_price: number | string; starts_at: string; ends_at: string; is_active: boolean }> | null;
}

const PRODUCT_COLUMNS =
  "id,name,base_price,stock_quantity,is_approved,is_active," +
  "product_variants(id,name,price,is_active),product_addons(id,name,price,is_active)," +
  "promotions(promotional_price,starts_at,ends_at,is_active)";

const MESSAGES = {
  PRODUCT_UNAVAILABLE: "Alguns itens deixaram de estar disponíveis. Confira o carrinho.",
  OUT_OF_STOCK: "Alguns itens não têm estoque suficiente. Confira o carrinho.",
  VARIANT_INVALID: "A opção escolhida de um item não está mais disponível.",
} as const;

const reject = (
  code: OrderRejection["code"],
  details?: UnavailableDetail[],
): OrderRejection => ({ ok: false, status: 409, code, message: MESSAGES[code], details });

const toPromotions = (rows: ProductRow["promotions"]): Promotion[] =>
  (rows ?? []).map((p) => ({
    promotionalPrice: p.promotional_price,
    startsAt: p.starts_at,
    endsAt: p.ends_at,
    isActive: p.is_active,
  }));

export async function prepareOrderLines(
  client: Pick<SupabaseClient, "from">,
  input: CreateOrderInput,
  now: Date,
): Promise<PrepareResult> {
  const ids = [...new Set(input.items.map((i) => i.product_id))];
  const { data, error } = await client.from("products").select(PRODUCT_COLUMNS).in("id", ids);
  if (error) throw error;
  const products = new Map(((data ?? []) as unknown as ProductRow[]).map((p) => [p.id, p]));

  // Disponibilidade por PRODUTO: variações dividem o estoque, então soma as linhas (RN16).
  const wanted = new Map<string, number>();
  for (const line of input.items) wanted.set(line.product_id, (wanted.get(line.product_id) ?? 0) + line.quantity);

  const unavailable: UnavailableDetail[] = [];
  const short: UnavailableDetail[] = [];
  for (const [productId, quantity] of wanted) {
    const product = products.get(productId);
    if (!product || !product.is_approved || !product.is_active) {
      unavailable.push({ product_id: productId, name: product?.name ?? "Produto", available_quantity: 0 });
    } else if (product.stock_quantity < quantity) {
      short.push({ product_id: productId, name: product.name, available_quantity: product.stock_quantity });
    }
  }
  if (unavailable.length > 0) return reject("PRODUCT_UNAVAILABLE", [...unavailable, ...short]);
  if (short.length > 0) return reject("OUT_OF_STOCK", short);

  const lines: PreparedLine[] = [];
  const itemTotals: number[] = [];
  for (const line of input.items) {
    const product = products.get(line.product_id) as ProductRow;

    let variant: { id: string; name: string; price: number | string } | null;
    try {
      variant = validateVariantSelection(
        (product.product_variants ?? []).map((v) => ({ ...v, isActive: v.is_active })),
        line.variant_id,
      );
    } catch (e) {
      if (e instanceof PricingError) return reject("VARIANT_INVALID");
      throw e;
    }

    const activeAddons = new Map((product.product_addons ?? []).filter((a) => a.is_active).map((a) => [a.id, a]));
    const addons = line.addon_ids.map((id) => activeAddons.get(id));
    if (addons.some((a) => !a)) return reject("VARIANT_INVALID");

    const price = getEffectivePrice({
      basePrice: product.base_price,
      variantPrice: variant?.price ?? null,
      promotions: toPromotions(product.promotions),
      now,
    });
    const totals = calculateItemTotals({
      unitPrice: price.effectivePrice,
      quantity: line.quantity,
      addons: addons.map((a) => ({ price: (a as { price: number | string }).price, quantity: 1 })),
    });

    itemTotals.push(totals.itemTotal);
    lines.push({
      product_id: product.id,
      product_name: product.name,
      variant_name: variant?.name ?? null,
      quantity: line.quantity,
      unit_price: totals.unitPrice,
      line_total: totals.productLineTotal,
      personalization_note: line.personalization_note,
      addons: addons.map((a, index) => ({
        name: (a as { name: string }).name,
        quantity: totals.addons[index].quantity,
        unit_price: totals.addons[index].unitPrice,
        line_total: totals.addons[index].lineTotal,
      })),
    });
  }

  // Totais do pedido = soma dos itemTotal (produto + adicionais) calculados pelo pricing.ts.
  const { subtotal, total } = calculateOrderTotals(itemTotals.map((itemTotal) => ({ itemTotal })));
  return { ok: true, lines, subtotal, total };
}

export type StoredOrder =
  | { ok: true; order_id: string; order_code: string }
  | { ok: false; code: "PRODUCT_UNAVAILABLE" | "OUT_OF_STOCK"; details: UnavailableDetail[] };

/** Chama create_order (migration 009): uma transação que trava, baixa o estoque e grava tudo. */
export async function storeOrder(
  client: Pick<SupabaseClient, "rpc">,
  customerId: string,
  input: CreateOrderInput,
  prepared: { lines: PreparedLine[]; subtotal: number; total: number },
): Promise<StoredOrder> {
  const { data, error } = await client.rpc("create_order", {
    p_customer_id: customerId,
    p_payment_method: input.payment_method,
    p_fulfillment_type: input.fulfillment_type,
    p_desired_at: input.desired_at,
    p_delivery_address: input.delivery_address,
    p_recipient_name: input.recipient_name,
    p_recipient_phone: input.recipient_phone,
    p_card_message: input.card_message,
    p_customer_note: input.customer_note,
    p_subtotal: prepared.subtotal,
    p_total: prepared.total,
    p_items: prepared.lines,
  });
  if (error) throw error;

  const result = data as
    | { ok: true; order_id: string; order_code: string }
    | { ok: false; code: "PRODUCT_UNAVAILABLE" | "OUT_OF_STOCK"; details: UnavailableDetail[] }
    | null;
  if (!result || typeof result.ok !== "boolean") throw new Error("CREATE_ORDER_BAD_RESULT");
  return result;
}
