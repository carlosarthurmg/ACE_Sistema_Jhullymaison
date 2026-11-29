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
    <!-- As telas de pedidos, clientes e relatórios usam o estilo abaixo; as do catálogo têm estilo próprio. -->
    <div :class="{ legacy: !route.meta.styled }">
      <RouterView :key="$route.path" />
    </div>
  </div>
</template>

<style scoped>
nav {
  border-color: color-mix(in srgb, var(--color-brand-black) 15%, transparent);
}
nav a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 0.25rem;
  color: color-mix(in srgb, var(--color-brand-black) 75%, transparent);
}
nav a:hover {
  color: var(--color-brand-black);
}
nav a.router-link-active {
  font-weight: 700;
  color: var(--color-brand-black);
  text-decoration: underline;
  text-decoration-color: var(--color-brand-gold);
  text-decoration-thickness: 2px;
  text-underline-offset: 8px;
}
nav a:focus-visible,
.legacy :deep(a:focus-visible),
.legacy :deep(button:focus-visible),
.legacy :deep(select:focus-visible),
.legacy :deep(input:focus-visible) {
  outline: 2px solid var(--color-brand-gold-dark);
  outline-offset: 2px;
}
.legacy :deep(h1) {
  font-family: var(--font-display);
  font-size: 2rem;
  line-height: 1.2;
  margin: 1.5rem 0 1rem;
}
.legacy :deep(h2) {
  font-family: var(--font-display);
  font-size: 1.25rem;
  margin: 1.75rem 0 0.5rem;
}
.legacy :deep(p) {
  margin: 0.4rem 0;
}
.legacy :deep(a) {
  color: var(--color-brand-gold-dark);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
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
.legacy :deep(form) {
  background: #fff;
  padding: 1rem;
  border-radius: 1rem;
  border: 1px solid color-mix(in srgb, var(--color-brand-black) 15%, transparent);
}
.legacy :deep(label) {
  display: grid;
  gap: 0.25rem;
  font-size: 0.875rem;
  font-weight: 600;
}
.legacy :deep(input),
.legacy :deep(select) {
  background: #fff;
  font-weight: 400;
  font-size: 1rem;
  border: 1px solid color-mix(in srgb, var(--color-brand-black) 25%, transparent);
  padding: 0.45rem 0.75rem;
  border-radius: 0.75rem;
  min-height: 44px;
}
.legacy :deep(button) {
  background: var(--color-brand-black);
  color: var(--color-brand-cream);
  font-weight: 600;
  border: 1px solid var(--color-brand-black);
  padding: 0.45rem 1.25rem;
  border-radius: 0.75rem;
  min-height: 44px;
  cursor: pointer;
}
.legacy :deep(button:hover:not(:disabled)) {
  background: var(--color-brand-graphite);
}
.legacy :deep(button:disabled) {
  opacity: 0.5;
  cursor: not-allowed;
}
.legacy :deep(ul),
.legacy :deep(ol) {
  background: #fff;
  border-radius: 1rem;
  border: 1px solid color-mix(in srgb, var(--color-brand-black) 15%, transparent);
  padding: 0 1rem;
}
.legacy :deep(ol) {
  list-style: decimal inside;
}
.legacy :deep(li) {
  padding: 0.65rem 0;
  border-bottom: 1px solid color-mix(in srgb, var(--color-brand-black) 12%, transparent);
}
.legacy :deep(li:last-child) {
  border-bottom: 0;
}
.legacy :deep([role="alert"]) {
  color: #991b1b;
  background: #fef2f2;
  padding: 0.75rem 1rem;
  border-radius: 0.75rem;
}
.legacy :deep([role="status"]) {
  color: color-mix(in srgb, var(--color-brand-black) 70%, transparent);
}
</style>
