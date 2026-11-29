import { computed, ref } from "vue";
import { errorStatus, getProduct } from "@/services/catalog.service";
import { useCartStore } from "@/stores/cart.store";
import type { ProductDetail } from "@/types/catalog.types";
import { cartTotal, describeLine, findProblems } from "@/utils/cart-display";

/**
 * Carrinho + dados do catálogo (nome, foto, preço, estoque) para exibir e para o resumo do checkout.
 * Ao carregar, avisa o cliente dos itens indisponíveis ou sem estoque (RN23), pela marcação do carrinho (D17).
 */
export function useCartProducts() {
  const cart = useCartStore();
  // null = o catálogo disse que não existe (404); ausente = ainda não carregou ou falhou por rede.
  const products = ref<Record<string, ProductDetail | null>>({});
  const loading = ref(false);
  const loadFailed = ref(false);

  const lines = computed(() =>
    cart.items.map((item) => describeLine(item, item.product_slug ? products.value[item.product_slug] : undefined)),
  );
  const total = computed(() => cartTotal(lines.value));
  const hasUnknown = computed(() => lines.value.some((l) => l.status === "unknown"));

  async function load(): Promise<void> {
    const slugs = [...new Set(cart.items.map((i) => i.product_slug).filter((s): s is string => !!s))];
    loading.value = true;
    loadFailed.value = false;
    try {
      const results = await Promise.allSettled(slugs.map((slug) => getProduct(slug)));
      const next: Record<string, ProductDetail | null> = {};
      results.forEach((result, index) => {
        if (result.status === "fulfilled") next[slugs[index]] = result.value;
        else if (errorStatus(result.reason) === 404) next[slugs[index]] = null;
        else loadFailed.value = true;
      });
      products.value = next;
      // RN23: avisa o que não pode ser comprado agora. Só se deu para consultar tudo.
      if (!loadFailed.value) cart.markUnavailable(findProblems(lines.value));
    } finally {
      loading.value = false;
    }
  }

  return { cart, lines, total, loading, loadFailed, hasUnknown, load };
}
