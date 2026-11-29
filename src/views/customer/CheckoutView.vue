<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { RouterLink, useRouter } from "vue-router";
import AppFooter from "@/components/layout/AppFooter.vue";
import FormField from "@/components/common/FormField.vue";
import { useCartProducts } from "@/composables/useCartProducts";
import { createOrder, OrderServiceError } from "@/services/orders.service";
import type { PaymentMethod } from "@/types/cart.types";
import { formatBRL } from "@/utils/catalog-format";
import { buildOrderPayload, emptyAddress, nowInFortaleza, validateCheckout, type CheckoutForm } from "@/utils/checkout-payload";

const router = useRouter();
const { cart, lines, total, loading, loadFailed, hasUnknown, load } = useCartProducts();

const form = reactive<CheckoutForm>({
  fulfillment_type: "delivery",
  desired_date: "",
  desired_time: "",
  address: emptyAddress(),
  gift: false,
  recipient_name: "",
  recipient_phone: "",
  card_message: "",
  customer_note: "",
  payment_method: "pix",
});
const errors = ref<Record<string, string>>({});
const serverError = ref("");
const submitting = ref(false);
const today = nowInFortaleza().date;

const PAYMENTS: { value: PaymentMethod; label: string; hint: string }[] = [
  { value: "pix", label: "Pix antecipado", hint: "A chave Pix aparece no próximo passo. Envie o comprovante pelo WhatsApp." },
  { value: "cash_on_delivery", label: "Dinheiro", hint: "Pagamento na entrega ou retirada." },
  { value: "card_on_delivery", label: "Cartão presencial", hint: "Pagamento na entrega ou retirada, na maquininha." },
];

const okLines = computed(() => lines.value.filter((l) => l.status === "ok"));
const canSubmit = computed(
  () => !submitting.value && !loading.value && !loadFailed.value && !hasUnknown.value && !cart.hasBlockingIssues && !cart.isEmpty,
);

onMounted(async () => {
  if (cart.isEmpty) {
    await router.replace("/carrinho");
    return;
  }
  await load();
});

async function submit() {
  if (!canSubmit.value) return;
  serverError.value = "";
  errors.value = validateCheckout(form);
  if (Object.keys(errors.value).length > 0) {
    serverError.value = "Revise os campos destacados.";
    return;
  }

  submitting.value = true;
  try {
    // Nada de preço no envio: o servidor lê o catálogo e calcula tudo (D12).
    const created = await createOrder(buildOrderPayload(cart.toOrderItems(), form));
    cart.finishOrder(created);
    await router.push("/pedido-confirmado");
  } catch (e) {
    if (e instanceof OrderServiceError) {
      if (e.kind === "auth") {
        await router.push({ path: "/entrar", query: { redirect: "/finalizar-pedido" } });
        return;
      }
      // D17: o 409 diz quais produtos ficaram indisponíveis; o carrinho marca e o cliente decide.
      if (e.kind === "unavailable") cart.markUnavailable(e.details);
      serverError.value = e.message;
    } else {
      serverError.value = "Não foi possível registrar o pedido agora. Tente novamente em instantes.";
    }
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <main class="bg-brand-cream text-brand-black">
    <div class="mx-auto max-w-3xl px-4 pb-6 pt-8">
      <p class="text-sm font-bold uppercase tracking-widest text-brand-gold-dark">Últimos detalhes</p>
      <h1 class="mt-1 font-display text-4xl leading-tight">Como vai chegar?</h1>

      <p v-if="cart.hasBlockingIssues" role="alert" class="mt-6 rounded-xl bg-amber-50 p-4 text-base text-amber-900">
        Alguns itens ficaram indisponíveis ou sem estoque.
        <RouterLink to="/carrinho" class="font-semibold underline">Voltar ao carrinho para ajustar</RouterLink>
      </p>
      <p v-else-if="loadFailed" role="alert" class="mt-6 rounded-xl bg-red-50 p-4 text-base text-red-800">
        Não foi possível conferir preços e estoque agora.
        <button type="button" class="font-semibold underline" @click="load">Tentar de novo</button>
      </p>

      <form class="mt-6 space-y-8" novalidate @submit.prevent="submit">
        <!-- 1. Entrega ou retirada (RF17, RN06, RN12) e data/horário desejados (RF37, RN22) -->
        <fieldset class="card space-y-4">
          <legend class="font-display text-xl">1. Entrega ou retirada</legend>
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border bg-white px-4 py-3" :class="form.fulfillment_type === 'delivery' ? 'border-brand-gold' : 'border-brand-black/15'">
              <input v-model="form.fulfillment_type" type="radio" name="fulfillment" value="delivery" class="size-5" />
              <span><span class="block font-semibold">Entrega</span><span class="text-sm text-brand-black/70">No endereço informado</span></span>
            </label>
            <label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border bg-white px-4 py-3" :class="form.fulfillment_type === 'pickup' ? 'border-brand-gold' : 'border-brand-black/15'">
              <input v-model="form.fulfillment_type" type="radio" name="fulfillment" value="pickup" class="size-5" />
              <span><span class="block font-semibold">Retirada</span><span class="text-sm text-brand-black/70">Na loja</span></span>
            </label>
          </div>

          <div v-if="form.fulfillment_type === 'delivery'" class="grid gap-4 sm:grid-cols-2">
            <FormField id="co-cep" label="CEP" :error="errors.postal_code">
              <input id="co-cep" v-model="form.address.postal_code" class="field" inputmode="numeric" autocomplete="postal-code" placeholder="00000-000" :aria-invalid="!!errors.postal_code" />
            </FormField>
            <FormField id="co-street" label="Rua" :error="errors.street">
              <input id="co-street" v-model="form.address.street" class="field" autocomplete="address-line1" :aria-invalid="!!errors.street" />
            </FormField>
            <FormField id="co-number" label="Número" :error="errors.number">
              <input id="co-number" v-model="form.address.number" class="field" :aria-invalid="!!errors.number" />
            </FormField>
            <FormField id="co-complement" label="Complemento (opcional)">
              <input id="co-complement" v-model="form.address.complement" class="field" autocomplete="address-line2" />
            </FormField>
            <FormField id="co-neighborhood" label="Bairro" :error="errors.neighborhood">
              <input id="co-neighborhood" v-model="form.address.neighborhood" class="field" :aria-invalid="!!errors.neighborhood" />
            </FormField>
            <FormField id="co-city" label="Cidade" :error="errors.city">
              <input id="co-city" v-model="form.address.city" class="field" autocomplete="address-level2" :aria-invalid="!!errors.city" />
            </FormField>
            <FormField id="co-state" label="Estado (sigla)" :error="errors.state">
              <input id="co-state" v-model="form.address.state" class="field" maxlength="2" autocomplete="address-level1" :aria-invalid="!!errors.state" />
            </FormField>
            <p class="self-end text-base text-brand-black/70 sm:col-span-2">Taxa e região de entrega são combinadas com a loja pelo WhatsApp.</p>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <FormField id="co-date" label="Data desejada" :error="errors.desired_date">
              <input id="co-date" v-model="form.desired_date" type="date" :min="today" class="field" :aria-invalid="!!errors.desired_date" />
            </FormField>
            <FormField id="co-time" label="Horário desejado" :error="errors.desired_time">
              <input id="co-time" v-model="form.desired_time" type="time" class="field" :aria-invalid="!!errors.desired_time" />
            </FormField>
          </div>
          <p class="text-base text-brand-black/70">Data e horário são desejados e ficam sujeitos à confirmação da loja. Se não der, ela combina outro com você pelo WhatsApp.</p>
        </fieldset>

        <!-- 2. Destinatário e cartão (RF38) -->
        <fieldset class="card space-y-4">
          <legend class="font-display text-xl">2. Quem vai receber?</legend>
          <label class="flex min-h-11 cursor-pointer items-center gap-3 text-base">
            <input v-model="form.gift" type="checkbox" class="size-5" />
            <span class="font-semibold">Presentear outra pessoa</span>
          </label>
          <div v-if="form.gift" class="grid gap-4 sm:grid-cols-2">
            <FormField id="co-rname" label="Nome do destinatário" :error="errors.recipient_name">
              <input id="co-rname" v-model="form.recipient_name" class="field" :aria-invalid="!!errors.recipient_name" />
            </FormField>
            <FormField id="co-rphone" label="Telefone do destinatário" :error="errors.recipient_phone">
              <input id="co-rphone" v-model="form.recipient_phone" class="field" type="tel" inputmode="tel" :aria-invalid="!!errors.recipient_phone" />
            </FormField>
          </div>
          <FormField id="co-card" label="Mensagem do cartão (opcional)">
            <textarea id="co-card" v-model="form.card_message" class="field" rows="3" maxlength="500" placeholder="Para deixar seu dia mais bonito…" />
          </FormField>
          <FormField id="co-note" label="Observações para a loja (opcional)">
            <textarea id="co-note" v-model="form.customer_note" class="field" rows="2" maxlength="500" />
          </FormField>
        </fieldset>

        <!-- 3. Pagamento (RF14) -->
        <fieldset class="card space-y-3">
          <legend class="font-display text-xl">3. Pagamento</legend>
          <label
            v-for="p in PAYMENTS"
            :key="p.value"
            class="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border bg-white px-4 py-3"
            :class="form.payment_method === p.value ? 'border-brand-gold' : 'border-brand-black/15'"
          >
            <input v-model="form.payment_method" type="radio" name="payment" :value="p.value" class="mt-1 size-5" />
            <span><span class="block font-semibold">{{ p.label }}</span><span class="text-base text-brand-black/70">{{ p.hint }}</span></span>
          </label>
        </fieldset>

        <!-- Resumo -->
        <section class="card" aria-labelledby="co-summary">
          <h2 id="co-summary" class="font-display text-xl">Resumo</h2>
          <ul class="mt-3 divide-y divide-brand-black/10">
            <li v-for="line in okLines" :key="line.item.key" class="flex justify-between gap-3 py-2 text-base">
              <span>{{ line.item.quantity }}× {{ line.product?.name }}<span v-if="line.variantName"> ({{ line.variantName }})</span><span v-if="line.addons.length" class="text-brand-black/70"> + {{ line.addons.map((a) => a.name).join(", ") }}</span></span>
              <span class="shrink-0 font-semibold">{{ formatBRL(line.lineTotal) }}</span>
            </li>
          </ul>
          <p class="mt-3 flex items-baseline justify-between border-t border-brand-black/15 pt-3">
            <span class="text-base text-brand-black/70">Total dos itens</span>
            <span class="text-2xl font-bold">{{ formatBRL(total) }}</span>
          </p>
          <p class="mt-1 text-base text-brand-black/70">Taxa de entrega a combinar. O valor final é conferido pelo servidor ao confirmar.</p>
        </section>

        <p v-if="serverError" role="alert" class="rounded-xl bg-red-50 p-4 text-base text-red-800">
          {{ serverError }}
          <RouterLink v-if="cart.hasBlockingIssues" to="/carrinho" class="ml-1 font-semibold underline">Ver carrinho</RouterLink>
        </p>

        <div class="grid gap-3 sm:grid-cols-2">
          <RouterLink to="/carrinho" class="btn btn-secondary">Voltar ao carrinho</RouterLink>
          <button type="submit" class="btn btn-primary" :disabled="!canSubmit">{{ submitting ? "Registrando pedido…" : "Confirmar pedido" }}</button>
        </div>
        <p class="text-center text-base text-brand-black/70">Depois de confirmar, você envia o resumo à loja pelo WhatsApp.</p>
      </form>
    </div>
    <AppFooter />
  </main>
</template>
