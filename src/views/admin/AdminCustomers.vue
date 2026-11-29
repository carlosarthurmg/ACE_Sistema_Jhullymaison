<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { api } from "@/services/api-client";
import { usePagedList } from "@/composables/usePagedList";
import { date, labels, money } from "@/utils/order-display";
import { toQuery } from "@/utils/query";

interface CustomerRow {
  id: string;
  full_name: string;
  phone: string;
}
interface CustomerOrderRow {
  id: string;
  order_code: string;
  created_at: string;
  order_status: string;
  total: number;
}

// Mesma tela para /admin/clientes (lista) e /admin/clientes/:id (pedidos do cliente).
const customerId = useRoute().params.id as string | undefined;
const search = ref("");

const list = usePagedList<CustomerRow | CustomerOrderRow>((page) => {
  const endpoint =
    "/api/admin/customers" + (customerId ? `/${customerId}/orders` : "");
  return api.get(
    endpoint + "?" + toQuery({ search: customerId ? "" : search.value, page }),
  );
}, 30);

const customers = computed(() => list.items.value as CustomerRow[]);
const orders = computed(() => list.items.value as CustomerOrderRow[]);

onMounted(() => list.load());
</script>

<template>
  <h1>{{ customerId ? "Pedidos do cliente" : "Clientes" }}</h1>
  <form v-if="!customerId" @submit.prevent="list.load()">
    <label>Nome do cliente<input v-model="search" /></label>
    <button type="submit" :disabled="list.busy.value">Pesquisar</button>
  </form>

  <p v-if="list.error.value" role="alert">{{ list.error.value }}</p>
  <p v-else-if="list.busy.value" role="status">Carregando…</p>
  <p v-else>{{ list.total.value }} registro(s)</p>

  <ul v-if="customerId">
    <li v-for="o in orders" :key="o.id">
      <RouterLink :to="'/admin/pedidos/' + o.id">{{ o.order_code }}</RouterLink>
      · {{ date(o.created_at) }} · {{ labels[o.order_status] }} ·
      {{ money(o.total) }}
    </li>
  </ul>
  <ul v-else>
    <li v-for="c in customers" :key="c.id">
      <RouterLink :to="'/admin/clientes/' + c.id">{{ c.full_name }}</RouterLink>
      · {{ c.phone }}
    </li>
  </ul>

  <div class="actions">
    <button type="button" :disabled="!list.hasPrevious.value" @click="list.previous()">
      Anterior
    </button>
    <button type="button" :disabled="!list.hasNext.value" @click="list.next()">
      Próxima
    </button>
  </div>
</template>
