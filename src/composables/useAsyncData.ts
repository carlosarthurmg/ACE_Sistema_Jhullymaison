import { ref, type Ref } from "vue";
import { errorMessage } from "@/utils/query";

/**
 * Carrega um recurso único (detalhe, relatório) com estado de carregamento e erro.
 * Se `load()` for chamado de novo antes de a resposta anterior chegar, só a última vale.
 */
export function useAsyncData<T>(fetcher: () => Promise<T>) {
  const data = ref<T>() as Ref<T | undefined>;
  const error = ref("");
  const busy = ref(false);
  let latest = 0;

  /** `keepData` mantém o conteúdo atual na tela durante a recarga (sem piscar). */
  async function load(options: { keepData?: boolean } = {}): Promise<void> {
    const current = ++latest;
    busy.value = true;
    error.value = "";
    if (!options.keepData) data.value = undefined;
    try {
      const result = await fetcher();
      if (current === latest) data.value = result;
    } catch (e) {
      if (current === latest) error.value = errorMessage(e);
    } finally {
      if (current === latest) busy.value = false;
    }
  }

  return { data, error, busy, load };
}
