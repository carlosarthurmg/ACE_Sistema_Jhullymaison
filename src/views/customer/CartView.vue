<script setup lang="ts">
import { computed, onMounted } from "vue";
import { RouterLink } from "vue-router";
import AppFooter from "@/components/layout/AppFooter.vue";
import { useCartProducts } from "@/composables/useCartProducts";
import { MAX_QUANTITY } from "@/stores/cart.store";
import type { CartLineView } from "@/utils/cart-display";
import { quantityInOtherLines } from "@/utils/cart-display";
import { formatBRL } from "@/utils/catalog-format";

const { cart, lines, total, loading, loadFailed, hasUnknown, load } = useCartProducts();

onMounted(load);

const canCheckout = computed(() => !cart.isEmpty && !cart.hasBlockingIssues && !loading.value && !loadFailed.value && !hasUnknown.value);

const issueOf = (line: CartLineView) => cart.unavailable[line.item.product_id];

/** Limite do "+": 20 por linha e o estoque do produto menos o que já está em outras linhas dele. */
function maxFor(line: CartLineView): number {
  const stock = line.product?.stock_available ?? MAX_QUANTITY;
  return Math.max(1, Math.min(MAX_QUANTITY, stock - quantityInOtherLines(lines.value, line)));
}

function change(line: CartLineView, delta: number) {
  cart.setQuantity(line.item.key, Math.min(Math.max(1, line.item.quantity + delta), maxFor(line)));
}
</script>

<template>
  <main class="bg-brand-cream text-brand-black">
    <div class="mx-auto max-w-3xl px-4 pb-6 pt-8">
      <p class="text-sm font-bold uppercase tracking-widest text-brand-gold-dark">Sua seleção</p>
      <h1 class="mt-1 font-display text-4xl leading-tight">Seu carrinho</h1>

      <div v-if="cart.isEmpty" class="card mt-8 text-center">
        <p class="text-lg">Seu carrinho está vazio.</p>
        <RouterLink to="/catalogo" class="btn btn-primary mt-4">Escolher presentes</RouterLink>
      </div>

      <template v-else>
        <p v-if="loadFailed" role="alert" class="mt-6 rounded-xl bg-red-50 p-4 text-base text-red-800">
          Não foi possível conferir preços e estoque agora. Tente novamente em instantes.
          <button type="button" class="ml-2 font-semibold underline" @click="load">Tentar de novo</button>
        </p>

        <div v-if="cart.hasBlockingIssues" role="alert" class="mt-6 rounded-xl bg-amber-50 p-4 text-base text-amber-900">
          <p class="font-semibold">Alguns itens precisam da sua atenção antes de finalizar.</p>
          <p class="mt-1">O carrinho não reserva estoque. Ajuste as quantidades ou remova o que ficou indisponível.</p>
          <button type="button" class="btn btn-secondary mt-3" @click="cart.removeUnavailable()">Remover itens indisponíveis</button>
        </div>

        <ul class="mt-6 space-y-4" aria-label="Itens do carrinho">
          <li v-for="line in lines" :key="line.item.key" class="card">
            <div class="flex gap-4">
              <div class="size-24 shrink-0 overflow-hidden rounded-xl bg-brand-black/5">
                <img
                  v-if="line.product?.images[0]?.url || line.product?.image_url"
                  :src="line.product?.images[0]?.url ?? line.product?.image_url ?? ''"
                  :alt="line.product?.images[0]?.alt_text || line.product?.image_alt || line.product?.name || ''"
                  class="size-full object-cover"
                />
              </div>
              <div class="min-w-0 flex-1">
                <h2 class="font-display text-xl">
                  <RouterLink v-if="line.item.product_slug" :to="`/produto/${line.item.product_slug}`" class="hover:underline">
                    {{ line.product?.name ?? "Produto" }}
                  </RouterLink>
                  <template v-else>Produto</template>
                </h2>
                <p v-if="line.variantName || line.addons.length" class="text-base text-brand-black/70">
                  {{ [line.variantName, ...line.addons.map((a) => `+ ${a.name}`)].filter(Boolean).join(" · ") }}
                </p>
                <p v-if="line.item.personalization_note" class="mt-1 text-base text-brand-black/70">“{{ line.item.personalization_note }}”</p>
                <p v-if="line.status === 'ok'" class="mt-1 text-lg font-bold">{{ formatBRL(line.lineTotal) }}</p>
              </div>
            </div>

            <p v-if="issueOf(line) && line.status === 'missing'" role="alert" class="mt-3 text-base font-semibold text-red-800">
              Este item não está mais disponível. Remova-o para continuar.
            </p>
            <p v-else-if="issueOf(line) && line.status === 'option_gone'" role="alert" class="mt-3 text-base font-semibold text-red-800">
              A opção escolhida não está mais disponível. Remova o item e escolha de novo.
            </p>
            <p v-else-if="issueOf(line)" role="alert" class="mt-3 text-base font-semibold text-amber-900">
              Só há {{ issueOf(line)!.available_quantity }} em estoque.
              <button type="button" class="ml-1 underline" @click="cart.fitToAvailable(line.item.product_id)">Ajustar quantidade</button>
            </p>
            <p v-else-if="line.status === 'unknown'" class="mt-3 text-base text-brand-black/70">Não foi possível conferir este item agora.</p>

            <div class="mt-3 flex items-center justify-between gap-3">
              <div class="flex items-center gap-2" role="group" :aria-label="`Quantidade de ${line.product?.name ?? 'produto'}`">
                <button type="button" class="btn btn-secondary !min-h-11 !w-11 !p-0" aria-label="Diminuir quantidade" :disabled="line.item.quantity <= 1" @click="change(line, -1)">−</button>
                <span class="w-8 text-center text-lg font-semibold" aria-live="polite">{{ line.item.quantity }}</span>
                <button type="button" class="btn btn-secondary !min-h-11 !w-11 !p-0" aria-label="Aumentar quantidade" :disabled="line.item.quantity >= maxFor(line)" @click="change(line, 1)">+</button>
              </div>
              <button type="button" class="min-h-11 px-3 text-base font-semibold text-red-800 underline-offset-4 hover:underline" @click="cart.removeItem(line.item.key)">
                Remover
              </button>
            </div>
          </li>
        </ul>

        <div class="mt-8 border-t border-brand-black/15 pt-4">
          <p class="flex items-baseline justify-between">
            <span class="text-base text-brand-black/70">Total dos itens</span>
            <span class="text-3xl font-bold" aria-live="polite">{{ formatBRL(total) }}</span>
          </p>
          <p class="mt-2 text-base text-brand-black/70">
            O carrinho não reserva estoque e mostra os preços de hoje; o valor final é confirmado ao finalizar. Taxa e região de entrega são combinadas com a loja pelo WhatsApp.
          </p>
          <div class="mt-4 grid gap-3 sm:grid-cols-2">
            <RouterLink to="/catalogo" class="btn btn-secondary">Continuar comprando</RouterLink>
            <RouterLink v-if="canCheckout" to="/finalizar-pedido" class="btn btn-primary">Finalizar pedido</RouterLink>
            <button v-else type="button" class="btn btn-primary" disabled>Finalizar pedido</button>
          </div>
        </div>
      </template>
    </div>
    <AppFooter />
  </main>
</template>
