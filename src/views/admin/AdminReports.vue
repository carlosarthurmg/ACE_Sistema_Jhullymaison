<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { api } from "@/services/api-client";
import { useAsyncData } from "@/composables/useAsyncData";
import { labels, money } from "@/utils/order-display";
import { toQuery } from "@/utils/query";

interface Report {
  orders: number;
  total: number;
  from: string;
  to: string;
  by_method: { payment_method: string; orders: number; total: number }[];
  products: { name: string; quantity: number }[];
}

const from = ref("");
const to = ref("");

const report = useAsyncData(() =>
  api.get<Report>("/api/admin/reports/sales?" + toQuery({ from: from.value, to: to.value })),
);

// O servidor devolve o período efetivamente usado (mês atual por padrão).
watch(report.data, (result) => {
  if (!result) return;
  from.value = result.from;
  to.value = result.to;
});

onMounted(() => report.load());
</script>

<template>
  <h1>Relatório de vendas</h1>
  <form @submit.prevent="report.load()">
    <label>Data inicial<input v-model="from" type="date" /></label>
    <label>Data final<input v-model="to" type="date" /></label>
    <button type="submit" :disabled="report.busy.value">Consultar</button>
  </form>

  <p v-if="report.error.value" role="alert">{{ report.error.value }}</p>
  <p v-else-if="report.busy.value" role="status">Carregando…</p>

  <template v-if="report.data.value">
    <h2>
      {{ money(report.data.value.total) }} em
      {{ report.data.value.orders }} pedido(s) pago(s)
    </h2>
    <h2>Por forma de pagamento</h2>
    <ul>
      <li v-for="m in report.data.value.by_method" :key="m.payment_method">
        {{ labels[m.payment_method] }} · {{ m.orders }} pedido(s) ·
        {{ money(m.total) }}
      </li>
    </ul>
    <h2>Produtos mais vendidos</h2>
    <ol>
      <li v-for="(p, index) in report.data.value.products" :key="index">
        {{ p.name }} · {{ p.quantity }} unidade(s)
      </li>
    </ol>
  </template>
</template>
