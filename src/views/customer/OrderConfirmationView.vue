<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AppFooter from "@/components/layout/AppFooter.vue";
import { useCartStore } from "@/stores/cart.store";
import { formatBRL } from "@/utils/catalog-format";
import { STORE, whatsappUrl } from "@/utils/store-info";

const cart = useCartStore();
const router = useRouter();
const copied = ref(false);

const created = computed(() => cart.lastOrder);
const order = computed(() => created.value?.order ?? null);
const isPix = computed(() => order.value?.payment_method === "pix");

const PAYMENT_LABEL = { pix: "Pix antecipado", cash_on_delivery: "Dinheiro na entrega ou retirada", card_on_delivery: "Cartão na entrega ou retirada" } as const;

const desired = computed(() =>
  order.value?.desired_at
    ? new Date(order.value.desired_at).toLocaleString("pt-BR", { timeZone: "America/Fortaleza", dateStyle: "short", timeStyle: "short" })
    : "a combinar",
);

// RF39: cancelamento por mensagem pronta no WhatsApp (a loja efetiva no painel).
const cancelUrl = computed(() =>
  whatsappUrl(`Olá! Não quero mais o pedido ${order.value?.order_code}. Podem cancelar, por favor?`),
);
// Se o servidor não tiver o número da loja configurado, ainda há um caminho: o número público da loja.
const fallbackUrl = computed(() => whatsappUrl(`Olá! Acabei de fazer o pedido ${order.value?.order_code} no site.`));

onMounted(() => {
  // Atualizou a página sem pedido guardado? Volta para o histórico.
  if (!order.value) router.replace("/meus-pedidos");
});

async function copyPix() {
  const key = created.value?.pix_key;
  if (!key) return;
  try {
    await navigator.clipboard.writeText(key);
    copied.value = true;
    setTimeout(() => (copied.value = false), 3000);
  } catch {
    /* sem permissão da área de transferência: a chave continua visível para copiar à mão */
  }
}
</script>

<template>
  <main class="bg-brand-cream text-brand-black">
    <div v-if="order" class="mx-auto max-w-2xl px-4 pb-6 pt-10 text-center">
      <div class="mx-auto flex size-14 items-center justify-center rounded-full bg-green-100 text-2xl text-green-800" aria-hidden="true">✓</div>
      <h1 class="mt-4 font-display text-4xl leading-tight">Seu pedido foi registrado.</h1>
      <p class="mt-2 text-sm font-bold uppercase tracking-widest text-brand-gold-dark">Código do pedido</p>
      <p class="font-display text-4xl" data-testid="order-code">{{ order.order_code }}</p>
      <p class="mt-1 text-base text-brand-black/70">Pedido: aguardando pagamento · Pagamento: pendente</p>

      <!-- Falta enviar o resumo: o WhatsApp só abre por clique do cliente (D10) -->
      <section class="card mt-8 text-left" aria-labelledby="oc-next">
        <h2 id="oc-next" class="font-display text-xl">Próximo passo: envie o resumo à loja</h2>
        <p class="mt-1 text-base text-brand-black/70">
          Toque no botão para abrir o WhatsApp com a mensagem pronta e envie.
          <template v-if="isPix">Se for Pix, anexe o comprovante na mesma conversa.</template>
        </p>
        <a v-if="created?.whatsapp" :href="created.whatsapp.url" target="_blank" rel="noopener" class="btn btn-primary mt-4 w-full">Enviar resumo pelo WhatsApp</a>
        <template v-else>
          <p class="mt-3 text-base">Não foi possível montar a mensagem automática. Chame a loja no WhatsApp e informe o código <strong>{{ order.order_code }}</strong>.</p>
          <a :href="fallbackUrl" target="_blank" rel="noopener" class="btn btn-primary mt-3 w-full">Falar com a loja ({{ STORE.whatsappDisplay }})</a>
        </template>
      </section>

      <section v-if="isPix" class="card mt-4 text-left" aria-labelledby="oc-pix">
        <h2 id="oc-pix" class="font-display text-xl">Pagamento por Pix</h2>
        <template v-if="created?.pix_key">
          <p class="mt-1 text-base text-brand-black/70">Chave Pix da loja</p>
          <p class="text-2xl font-bold" data-testid="pix-key">{{ created.pix_key }}</p>
          <button type="button" class="btn btn-secondary mt-3" @click="copyPix">{{ copied ? "Chave copiada!" : "Copiar chave Pix" }}</button>
        </template>
        <p v-else class="mt-1 text-base">A loja envia a chave Pix pelo WhatsApp quando receber o seu resumo.</p>
        <p class="mt-3 rounded-xl bg-brand-gold/15 p-3 text-base">Envie o comprovante pelo WhatsApp. A loja confere e confirma o pagamento.</p>
      </section>

      <section class="card mt-4 text-left" aria-labelledby="oc-summary">
        <h2 id="oc-summary" class="font-display text-xl">Resumo do pedido</h2>
        <ul class="mt-3 divide-y divide-brand-black/10">
          <li v-for="(item, index) in order.items" :key="index" class="py-2 text-base">
            <p class="flex justify-between gap-3">
              <span>{{ item.quantity }}× {{ item.product_name }}<span v-if="item.variant_name"> ({{ item.variant_name }})</span></span>
              <span class="shrink-0 font-semibold">{{ formatBRL(item.line_total) }}</span>
            </p>
            <p v-for="addon in item.addons" :key="addon.name" class="flex justify-between gap-3 pl-4 text-brand-black/70">
              <span>+ {{ addon.name }}</span><span>{{ formatBRL(addon.line_total) }}</span>
            </p>
            <p v-if="item.personalization_note" class="pl-4 text-brand-black/70">“{{ item.personalization_note }}”</p>
          </li>
        </ul>
        <dl class="mt-3 space-y-1 border-t border-brand-black/15 pt-3 text-base">
          <div class="flex justify-between"><dt>{{ order.fulfillment_type === "delivery" ? "Entrega" : "Retirada" }} (desejada)</dt><dd>{{ desired }}</dd></div>
          <div class="flex justify-between"><dt>Pagamento</dt><dd>{{ PAYMENT_LABEL[order.payment_method] }}</dd></div>
          <div class="flex justify-between text-xl font-bold"><dt>Total dos itens</dt><dd>{{ formatBRL(order.total) }}</dd></div>
        </dl>
        <p class="mt-2 text-base text-brand-black/70">Taxa de entrega a combinar pelo WhatsApp.</p>
      </section>

      <div class="mt-6 grid gap-3 sm:grid-cols-2">
        <RouterLink :to="`/meus-pedidos/${order.id}`" class="btn btn-secondary">Acompanhar meu pedido</RouterLink>
        <RouterLink to="/catalogo" class="btn btn-secondary">Continuar comprando</RouterLink>
      </div>
      <p class="mt-6">
        <a :href="cancelUrl" target="_blank" rel="noopener" class="inline-flex min-h-11 items-center text-base font-semibold text-red-800 underline-offset-4 hover:underline">
          Cancelar pedido
        </a>
      </p>
      <p class="text-base text-brand-black/70">Abre o WhatsApp com a mensagem pronta. A loja efetiva o cancelamento enquanto o pedido não for entregue.</p>
    </div>
    <AppFooter />
  </main>
</template>
