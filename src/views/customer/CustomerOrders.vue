<script setup lang="ts">
import { computed, watch } from "vue";
import { useRoute } from "vue-router";
import { api } from "@/services/api-client";
import { useAsyncData } from "@/composables/useAsyncData";
import { usePagedList } from "@/composables/usePagedList";
import { date, labels, money, type Order } from "@/utils/order-display";
import { pricePurchasedItems, type PurchasedItem } from "../order-pricing";

interface Detail extends Order {
  created_at: string;
  payment_method: string;
  order_items: (PurchasedItem & {
    id: string;
    product_name_snapshot: string;
    variant_name_snapshot: string | null;
  })[];
  order_status_history: { new_status: string; changed_at: string }[];
}

// Mesma tela para /meus-pedidos (lista) e /meus-pedidos/:id (detalhe).
const route = useRoute();
const list = usePagedList<Order>((page) => api.get("/api/orders?page=" + page));
const detail = useAsyncData(() => api.get<Detail>("/api/orders/" + route.params.id));

const order = detail.data;
const viewing = computed(() => !!route.params.id);
const error = computed(() => (viewing.value ? detail.error.value : list.error.value));
const busy = computed(() => (viewing.value ? detail.busy.value : list.busy.value));
const breakdown = computed(() => pricePurchasedItems(order.value?.order_items ?? []));

watch(
  () => route.params.id,
  (id) => (id ? detail.load() : list.load()),
  { immediate: true },
);
</script>

<template>
  <main class="mx-auto max-w-3xl p-6">
    <h1 class="my-4 font-display text-3xl">
      {{ viewing && order ? "Pedido " + order.order_code : "Meus pedidos" }}
    </h1>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="busy" role="status">Carregando…</p>

    <template v-else-if="viewing && order">
      <p>Pedido · {{ labels[order.order_status] }}</p>
      <p>
        Pagamento · {{ labels[order.payment_status] }} ·
        {{ labels[order.payment_method] }}
      </p>
      <p>{{ date(order.created_at) }} · {{ money(order.total) }}</p>

      <h2 class="mt-4 font-bold">Itens</h2>
      <ul>
        <li v-for="i in breakdown.lines" :key="i.id">
          {{ i.quantity }} × {{ i.product_name_snapshot }}
          {{ i.variant_name_snapshot }} · {{ money(i.itemTotal) }}
        </li>
      </ul>
      <p>Subtotal dos itens: {{ money(breakdown.subtotal) }}</p>

      <h2 class="mt-4 font-bold">Histórico</h2>
      <ol>
        <li v-for="(h, index) in order.order_status_history" :key="index">
          {{ date(h.changed_at) }} · {{ labels[h.new_status] }}
        </li>
      </ol>
      <RouterLink class="inline-flex min-h-11 items-center underline" to="/meus-pedidos">
        Voltar aos pedidos
      </RouterLink>
    </template>

    <template v-else-if="!viewing">
      <p>{{ list.total.value }} pedido(s)</p>
      <ul>
        <li v-for="o in list.items.value" :key="o.id">
          <RouterLink
            class="inline-flex min-h-11 items-center underline"
            :to="'/meus-pedidos/' + o.id"
            >{{ o.order_code }}</RouterLink
          >
          · {{ labels[o.order_status] }} · Pagamento
          {{ labels[o.payment_status]?.toLowerCase() }} · {{ money(o.total) }}
        </li>
      </ul>
      <button
        type="button"
        class="min-h-11 px-3"
        :disabled="!list.hasPrevious.value"
        @click="list.previous()"
      >
        Anterior
      </button>
      <button
        type="button"
        class="min-h-11 px-3"
        :disabled="!list.hasNext.value"
        @click="list.next()"
      >
        Próxima
      </button>
    </template>
  </main>
</template>
