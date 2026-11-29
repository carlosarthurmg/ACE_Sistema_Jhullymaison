import { computed, ref, type Ref } from "vue";
import { errorMessage } from "@/utils/query";

export interface PagedResult<T> {
  items: T[];
  total: number;
  /** Tamanho de página usado pelo servidor. Se faltar, vale o `fallbackPageSize`. */
  page_size?: number;
}

/**
 * Lista paginada com carregamento, erro e botões Anterior/Próxima.
 * O tamanho da página vem do servidor (nada de 20 ou 30 fixo na tela) e, se uma
 * resposta antiga chegar depois de uma nova, ela é descartada.
 */
export function usePagedList<T>(
  fetchPage: (page: number) => Promise<PagedResult<T>>,
  fallbackPageSize = 20,
) {
  const items = ref<T[]>([]) as Ref<T[]>;
  const total = ref(0);
  const page = ref(1);
  const pageSize = ref(fallbackPageSize);
  const error = ref("");
  const busy = ref(false);
  let latest = 0;

  async function load(target = 1): Promise<void> {
    const current = ++latest;
    busy.value = true;
    error.value = "";
    items.value = [];
    total.value = 0;
    try {
      const result = await fetchPage(target);
      if (current !== latest) return;
      items.value = result.items;
      total.value = result.total;
      pageSize.value = result.page_size ?? fallbackPageSize;
      page.value = target;
    } catch (e) {
      if (current === latest) error.value = errorMessage(e);
    } finally {
      if (current === latest) busy.value = false;
    }
  }

  const hasPrevious = computed(() => !busy.value && page.value > 1);
  const hasNext = computed(
    () => !busy.value && page.value * pageSize.value < total.value,
  );

  return {
    items,
    total,
    page,
    error,
    busy,
    hasPrevious,
    hasNext,
    load,
    previous: () => load(page.value - 1),
    next: () => load(page.value + 1),
  };
}
