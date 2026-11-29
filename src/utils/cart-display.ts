// Prévia do carrinho para a tela (RF26, RN15, RN23). O PREÇO FINAL é sempre recalculado pelo servidor em POST /api/orders;
// aqui só mostramos o que o catálogo informa, usando a mesma conta do pricing.ts (nada de matemática própria).
import { calculateItemTotals, calculateOrderTotals } from "../../netlify/functions/_shared/pricing";
import type { CartItem, UnavailableDetail } from "@/types/cart.types";
import type { ProductAddon, ProductDetail } from "@/types/catalog.types";

export type LineStatus =
  /** Dados do catálogo carregados e a linha pode ser comprada. */
  | "ok"
  /** O produto não existe mais, foi inativado ou ficou sem estoque (RN23). */
  | "missing"
  /** A variação ou algum adicional escolhido não existe mais, ou falta escolher variação. */
  | "option_gone"
  /** Não foi possível carregar os dados agora (rede) ou o item é antigo, sem endereço do produto. */
  | "unknown";

export interface CartLineView {
  item: CartItem;
  product: ProductDetail | null;
  status: LineStatus;
  variantName: string | null;
  addons: ProductAddon[];
  unitPrice: number;
  lineTotal: number;
}

/** `product`: null = o catálogo respondeu que não existe (404); undefined = ainda não foi possível carregar. */
export function describeLine(item: CartItem, product: ProductDetail | null | undefined): CartLineView {
  const base = { item, product: product ?? null, variantName: null, addons: [] as ProductAddon[], unitPrice: 0, lineTotal: 0 };
  if (product === undefined) return { ...base, status: "unknown" };
  if (product === null || product.stock_available < 1) return { ...base, status: "missing" };

  const variant = item.variant_id ? product.variants.find((v) => v.id === item.variant_id) : undefined;
  const addons = product.addons.filter((a) => item.addon_ids.includes(a.id));
  const needsVariant = product.variants.length > 0 && !item.variant_id;
  if ((item.variant_id && !variant) || needsVariant || addons.length !== item.addon_ids.length) {
    return { ...base, status: "option_gone", variantName: variant?.name ?? null, addons };
  }

  const unitPrice = variant ? variant.price : product.effective_price;
  const totals = calculateItemTotals({ unitPrice, quantity: item.quantity, addons: addons.map((a) => ({ price: a.price, quantity: 1 })) });
  return { ...base, status: "ok", variantName: variant?.name ?? null, addons, unitPrice: totals.unitPrice, lineTotal: totals.itemTotal };
}

/** Soma só as linhas compráveis. */
export function cartTotal(lines: CartLineView[]): number {
  return calculateOrderTotals(lines.filter((l) => l.status === "ok").map((l) => ({ itemTotal: l.lineTotal }))).total;
}

/**
 * Itens que o cliente precisa resolver antes de finalizar (RN23, D17): produto indisponível, opção que sumiu
 * ou estoque menor que o pedido. O estoque é do PRODUTO: linhas do mesmo produto (variações) são somadas.
 */
export function findProblems(lines: CartLineView[]): UnavailableDetail[] {
  const problems = new Map<string, UnavailableDetail>();
  const wanted = new Map<string, number>();

  for (const line of lines) {
    const id = line.item.product_id;
    const name = line.product?.name ?? "Produto";
    if (line.status === "missing" || line.status === "option_gone") {
      problems.set(id, { product_id: id, name, available_quantity: 0 });
    } else if (line.status === "ok") {
      wanted.set(id, (wanted.get(id) ?? 0) + line.item.quantity);
    }
  }
  for (const line of lines) {
    const id = line.item.product_id;
    if (line.status !== "ok" || problems.has(id)) continue;
    const stock = line.product?.stock_available ?? 0;
    if ((wanted.get(id) ?? 0) > stock) problems.set(id, { product_id: id, name: line.product?.name ?? "Produto", available_quantity: stock });
  }
  return [...problems.values()];
}

/** Quantas unidades deste produto já estão em OUTRAS linhas do carrinho (para limitar o "+" pelo estoque). */
export function quantityInOtherLines(lines: CartLineView[], line: CartLineView): number {
  return lines
    .filter((l) => l.item.product_id === line.item.product_id && l.item.key !== line.item.key)
    .reduce((sum, l) => sum + l.item.quantity, 0);
}
