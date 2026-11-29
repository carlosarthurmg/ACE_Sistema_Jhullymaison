<script setup lang="ts">
import { onMounted, ref } from "vue";
import { api } from "@/services/api-client";
import { usePagedList } from "@/composables/usePagedList";
import StatusBadge from "@/components/orders/StatusBadge.vue";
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

  <div v-if="list.items.value.length" class="table-wrap">
    <table>
      <caption class="sr-only-label">Lista de pedidos</caption>
      <thead>
        <tr>
          <th scope="col">Pedido</th>
          <th scope="col">Cliente</th>
          <th scope="col">Status</th>
          <th scope="col">Pagamento</th>
          <th scope="col" class="num">Total</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="o in list.items.value" :key="o.id">
          <th scope="row">
            <RouterLink :to="'/admin/pedidos/' + o.id">{{ o.order_code }}</RouterLink>
          </th>
          <td>{{ o.customer.name ?? "Cliente anonimizado" }}</td>
          <td><StatusBadge :status="o.order_status" /></td>
          <td><StatusBadge :status="o.payment_status" /></td>
          <td class="num">{{ money(o.total) }}</td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="actions">
    <button type="button" :disabled="!list.hasPrevious.value" @click="list.previous()">
      Anterior
    </button>
    <button type="button" :disabled="!list.hasNext.value" @click="list.next()">
      Próxima
    </button>
  </div>
</template>

<style scoped>
.table-wrap {
  overflow-x: auto;
  background: #fff;
  border-radius: 1rem;
  border: 1px solid color-mix(in srgb, var(--color-brand-black) 15%, transparent);
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 1rem;
}
th,
td {
  padding: 0.5rem 1rem;
  text-align: left;
  vertical-align: middle;
  border-bottom: 1px solid color-mix(in srgb, var(--color-brand-black) 12%, transparent);
}
thead th {
  font-size: 0.8125rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: color-mix(in srgb, var(--color-brand-black) 70%, transparent);
  background: color-mix(in srgb, var(--color-brand-cream) 60%, #fff);
  white-space: nowrap;
}
tbody tr:last-child > * {
  border-bottom: 0;
}
tbody tr:hover {
  background: color-mix(in srgb, var(--color-brand-gold) 8%, transparent);
}
.num {
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
</style>
