<script setup lang="ts">
import { computed, onMounted } from "vue";
import { RouterLink, useRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth.store";
import { useCartStore } from "@/stores/cart.store";

const auth = useAuthStore();
const cart = useCartStore();
const router = useRouter();

const cartLabel = computed(() =>
  cart.itemCount === 0 ? "Carrinho vazio" : `Carrinho, ${cart.itemCount} ${cart.itemCount === 1 ? "item" : "itens"}`,
);

onMounted(() => auth.ensureLoaded());

async function leave() {
  await auth.logout();
  await router.push("/");
}
</script>

<template>
  <header class="bg-brand-black text-brand-cream">
    <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2">
      <RouterLink to="/" class="font-display text-2xl tracking-wide focus-visible:outline-2 focus-visible:outline-brand-gold">
        jhullymaison
      </RouterLink>
      <nav aria-label="Principal" class="flex flex-wrap items-center gap-x-1 text-base">
        <RouterLink to="/catalogo" class="nav-link">Catálogo</RouterLink>
        <RouterLink to="/sobre" class="nav-link">Sobre a loja</RouterLink>
        <RouterLink v-if="auth.isAdmin" to="/admin" class="nav-link">Painel</RouterLink>
        <RouterLink v-if="auth.isLoggedIn && !auth.isAdmin" to="/meus-pedidos" class="nav-link">Meus pedidos</RouterLink>
        <template v-if="auth.isLoggedIn">
          <span class="px-2 text-brand-gold">Olá, {{ auth.firstName }}</span>
          <button type="button" class="nav-link" @click="leave">Sair</button>
        </template>
        <RouterLink v-else to="/entrar" class="nav-link">Entrar</RouterLink>
        <RouterLink to="/carrinho" class="nav-link" :aria-label="cartLabel">
          Carrinho
          <span
            v-if="cart.itemCount > 0"
            class="ml-1.5 inline-flex min-w-6 items-center justify-center rounded-full bg-brand-gold px-1.5 text-sm font-bold text-brand-black"
            aria-hidden="true"
          >{{ cart.itemCount }}</span>
        </RouterLink>
      </nav>
    </div>
  </header>
</template>

<style scoped>
.nav-link {
  display: inline-flex;
  align-items: center;
  min-height: 2.75rem;
  padding: 0 0.6rem;
  border-radius: 0.5rem;
  background: none;
  color: inherit;
  cursor: pointer;
}
.nav-link:hover,
.nav-link.router-link-active {
  color: var(--color-brand-gold);
}
.nav-link:focus-visible {
  outline: 2px solid var(--color-brand-gold);
  outline-offset: 1px;
}
</style>
