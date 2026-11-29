<script setup lang="ts">
import { useRoute } from "vue-router";

const route = useRoute();
</script>

<template>
  <div class="mx-auto max-w-5xl p-6">
    <nav aria-label="Administração" class="flex flex-wrap gap-x-6 gap-y-1 border-b pb-4">
      <RouterLink to="/admin/pedidos">Pedidos</RouterLink>
      <RouterLink to="/admin/produtos">Produtos</RouterLink>
      <RouterLink to="/admin/categorias">Categorias</RouterLink>
      <RouterLink to="/admin/clientes">Clientes</RouterLink>
      <RouterLink to="/admin/relatorios">Relatórios</RouterLink>
    </nav>
    <!-- As telas de pedidos, clientes e relatórios usam o estilo básico abaixo; as do catálogo têm estilo próprio. -->
    <div :class="{ legacy: !route.meta.styled }">
      <RouterView :key="$route.path" />
    </div>
  </div>
</template>

<style scoped>
nav a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
}
nav a.router-link-active {
  font-weight: 700;
  text-decoration: underline;
  text-decoration-color: var(--color-brand-gold);
  text-underline-offset: 6px;
}
.legacy :deep(h1) {
  font:
    bold 2rem Georgia,
    serif;
  margin: 1.5rem 0;
}
.legacy :deep(h2) {
  font-weight: bold;
  margin: 1rem 0 0.5rem;
}
.legacy :deep(a) {
  text-decoration: underline;
  display: inline-flex;
  align-items: center;
  min-height: 44px;
}
.legacy :deep(form),
.legacy :deep(.actions) {
  display: flex;
  gap: 0.75rem;
  align-items: end;
  flex-wrap: wrap;
  margin: 1rem 0;
}
.legacy :deep(label) {
  display: grid;
  gap: 0.2rem;
}
.legacy :deep(button),
.legacy :deep(select),
.legacy :deep(input) {
  border: 1px solid;
  padding: 0.45rem 0.75rem;
  border-radius: 0.3rem;
  min-height: 44px;
}
.legacy :deep(button:disabled) {
  opacity: 0.5;
}
.legacy :deep(li) {
  padding: 0.65rem 0;
  border-bottom: 1px solid #ccc;
}
.legacy :deep([role="alert"]) {
  color: #852215;
}
</style>
