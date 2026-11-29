<script setup lang="ts">
import { onMounted, ref } from "vue";
import { api } from "@/services/api-client";
import { usePagedList } from "@/composables/usePagedList";
import {
  labels,
  money,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  type Order,
} from "@/utils/order-display";
import { toQuery } from "@/utils/query";

type OrderRow = Order & { customer: { name: string | null } };

const filters = ref({
  code: "",
  customer: "",
  status: "",
  payment: "",
  from: "",
  to: "",
  desired_from: "",
  desired_to: "",
});

const list = usePagedList<OrderRow>((page) =>
  api.get("/api/admin/orders?" + toQuery({ ...filters.value, page })),
);

onMounted(() => list.load());
</script>

<template>
  <h1>Pedidos</h1>
  <form @submit.prevent="list.load()">
    <label>Código<input v-model="filters.code" placeholder="JM-0001" /></label>
    <label>Cliente<input v-model="filters.customer" /></label>
    <label
      >Status<select v-model="filters.status">
        <option value="">Todos</option>
        <option v-for="s in ORDER_STATUSES" :key="s" :value="s">
          {{ labels[s] }}
        </option>
      </select></label
    >
    <label
      >Pagamento<select v-model="filters.payment">
        <option value="">Todos</option>
        <option v-for="s in PAYMENT_STATUSES" :key="s" :value="s">
          {{ labels[s] }}
        </option>
      </select></label
    >
    <label>Pedido de<input type="date" v-model="filters.from" /></label>
    <label>Até<input type="date" v-model="filters.to" /></label>
    <label
      >Data desejada de<input type="date" v-model="filters.desired_from"
    /></label>
    <label
      >Até (desejada)<input type="date" v-model="filters.desired_to"
    /></label>
    <button type="submit" :disabled="list.busy.value">Filtrar</button>
  </form>

  <p v-if="list.error.value" role="alert">{{ list.error.value }}</p>
  <p v-else-if="list.busy.value" role="status">Carregando…</p>
  <p v-else>{{ list.total.value }} pedido(s)</p>

  <ul>
    <li v-for="o in list.items.value" :key="o.id">
      <RouterLink :to="'/admin/pedidos/' + o.id">{{ o.order_code }}</RouterLink>
      · {{ o.customer.name }} · {{ labels[o.order_status] }} ·
      {{ labels[o.payment_status] }} · {{ money(o.total) }}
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
