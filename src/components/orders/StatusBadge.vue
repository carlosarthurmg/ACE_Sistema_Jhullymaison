<script setup lang="ts">
import { computed } from "vue";
import { labels } from "@/utils/order-display";

// Selo de status de pedido ou de pagamento. A cor reforça o texto, nunca o substitui.
const props = defineProps<{ status: string }>();

const TONES: Record<string, string> = {
  awaiting_payment: "bg-amber-100 text-amber-900 ring-amber-300",
  pending: "bg-amber-100 text-amber-900 ring-amber-300",
  preparing: "bg-sky-100 text-sky-900 ring-sky-300",
  ready_for_pickup: "bg-violet-100 text-violet-900 ring-violet-300",
  shipped: "bg-violet-100 text-violet-900 ring-violet-300",
  delivered: "bg-emerald-100 text-emerald-900 ring-emerald-300",
  paid: "bg-emerald-100 text-emerald-900 ring-emerald-300",
  cancelled: "bg-red-100 text-red-900 ring-red-300",
};

const tone = computed(() => TONES[props.status] ?? "bg-stone-100 text-stone-900 ring-stone-300");
</script>

<template>
  <span
    class="inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold ring-1 ring-inset"
    :class="tone"
  >{{ labels[status] ?? status }}</span>
</template>
