<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { api } from "@/services/api-client";
import { useAsyncData } from "@/composables/useAsyncData";
import StatusBadge from "@/components/orders/StatusBadge.vue";
import {
  date,
  isOrderFinal,
  labels,
  money,
  nextOrderStatus,
  type Order,
} from "@/utils/order-display";
import { errorMessage } from "@/utils/query";
import { pricePurchasedItems, type PurchasedItem } from "../order-pricing";

interface OrderItem extends PurchasedItem {
  id: string;
  product_name_snapshot: string;
  variant_name_snapshot: string | null;
  personalization_note: string | null;
  order_item_addons: {
    id: string;
    addon_name_snapshot: string;
    unit_price_snapshot: number;
    quantity: number;
  }[];
}

interface Detail extends Order {
  payment_method: string;
  recipient_name: string | null;
  recipient_phone: string | null;
  card_message: string | null;
  customer_note: string | null;
  desired_at: string | null;
  profiles: { full_name: string; phone: string | null; anonymized_at: string | null };
  delivery_address_snapshot: Record<string, string> | null;
  order_items: OrderItem[];
  order_status_history: { changed_at: string; new_status: string }[];
}

type Action = "status" | "payment" | "cancel";

const url = "/api/admin/orders/" + useRoute().params.id;
const detail = useAsyncData(() => api.get<Detail>(url));
const order = detail.data;

const actionError = ref("");
const acting = ref(false);
const busy = computed(() => detail.busy.value || acting.value);

const next = computed(() => (order.value ? nextOrderStatus(order.value) : ""));
const canAct = computed(() => !!order.value && !isOrderFinal(order.value));
const breakdown = computed(() =>
  pricePurchasedItems(order.value?.order_items ?? []),
);

const CONFIRMATION: Record<Action, string> = {
  status: "Confirma a mudança de status do pedido?",
  payment: "Confirma que o pagamento foi conferido e recebido?",
  cancel:
    "Cancelar este pedido? O estoque será devolvido e isso não pode ser desfeito.",
};

async function run(action: Action) {
  if (busy.value || !window.confirm(CONFIRMATION[action])) return;
  acting.value = true;
  actionError.value = "";
  try {
    if (action === "cancel") await api.post(`${url}/cancel`);
    else if (action === "payment")
      await api.patch(`${url}/payment`, { payment_status: "paid" });
    else await api.patch(`${url}/status`, { status: next.value });
    await detail.load({ keepData: true });
  } catch (e) {
    actionError.value = errorMessage(e);
  } finally {
    acting.value = false;
  }
}

onMounted(() => detail.load());
</script>

<template>
  <p v-if="detail.error.value" role="alert">{{ detail.error.value }}</p>
  <p v-if="actionError" role="alert">{{ actionError }}</p>
  <p v-if="detail.busy.value && !order" role="status">Carregando…</p>

  <template v-if="order">
    <h1>Pedido {{ order.order_code }}</h1>
    <p class="flex flex-wrap items-center gap-2">
      <StatusBadge :status="order.order_status" />
      <StatusBadge :status="order.payment_status" />
      <span>· {{ labels[order.payment_method] }} · <strong>{{ money(order.total) }}</strong></span>
    </p>

    <h2>Cliente e entrega</h2>
    <p>
      {{
        order.profiles.anonymized_at
          ? "Cliente anonimizado"
          : order.profiles.full_name + " · " + order.profiles.phone
      }}
    </p>
    <p>
      {{ labels[order.fulfillment_type] }}
      <span v-if="order.desired_at">· {{ date(order.desired_at) }}</span>
    </p>
    <p v-if="order.delivery_address_snapshot">
      {{ Object.values(order.delivery_address_snapshot).filter(Boolean).join(", ") }}
    </p>
    <p v-if="order.recipient_name">
      Destinatário · {{ order.recipient_name }} {{ order.recipient_phone }}
    </p>
    <p v-if="order.card_message">Cartão · {{ order.card_message }}</p>

    <h2>Itens</h2>
    <ul>
      <li v-for="i in breakdown.lines" :key="i.id">
        {{ i.quantity }} × {{ i.product_name_snapshot }}
        {{ i.variant_name_snapshot }} · {{ money(i.itemTotal) }}
        <p v-if="i.personalization_note">{{ i.personalization_note }}</p>
        <span v-for="a in i.order_item_addons" :key="a.id">
          + {{ a.quantity }} × {{ a.addon_name_snapshot }}
        </span>
      </li>
    </ul>
    <p>Subtotal dos itens: {{ money(breakdown.subtotal) }}</p>
    <p v-if="order.customer_note">{{ order.customer_note }}</p>

    <h2>Histórico</h2>
    <ol>
      <li v-for="(h, index) in order.order_status_history" :key="index">
        {{ date(h.changed_at) }} · {{ labels[h.new_status] }}
      </li>
    </ol>

    <div v-if="canAct" class="actions">
      <button v-if="next" type="button" :disabled="busy" @click="run('status')">
        Marcar como {{ labels[next]?.toLowerCase() }}
      </button>
      <button
        v-if="order.payment_status === 'pending'"
        type="button"
        :disabled="busy"
        @click="run('payment')"
      >
        Confirmar pagamento conferido
      </button>
      <button type="button" :disabled="busy" @click="run('cancel')">
        Cancelar pedido
      </button>
    </div>
  </template>
</template>
