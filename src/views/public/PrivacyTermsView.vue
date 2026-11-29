<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, useRoute } from "vue-router";
import AppFooter from "@/components/layout/AppFooter.vue";
import { privacyPolicy } from "@/content/privacy-policy";
import { termsOfUse } from "@/content/terms-of-use";

const route = useRoute();
const tab = computed<"privacidade" | "termos">(() => (route.query.aba === "termos" ? "termos" : "privacidade"));
const sections = computed(() => (tab.value === "termos" ? termsOfUse : privacyPolicy));
</script>

<template>
  <main class="bg-brand-cream text-brand-black">
    <div class="mx-auto max-w-2xl px-4 pb-6 pt-10">
      <p class="text-sm font-bold uppercase tracking-widest text-brand-gold-dark">Transparência</p>
      <h1 class="mt-1 font-display text-4xl leading-tight">Seus dados, suas escolhas.</h1>

      <nav aria-label="Documentos" class="mt-6 flex flex-wrap gap-2">
        <RouterLink :to="{ path: '/privacidade-e-termos', query: { aba: 'privacidade' } }" class="chip" :class="{ 'chip-active': tab === 'privacidade' }" :aria-current="tab === 'privacidade' ? 'page' : undefined">
          Privacidade
        </RouterLink>
        <RouterLink :to="{ path: '/privacidade-e-termos', query: { aba: 'termos' } }" class="chip" :class="{ 'chip-active': tab === 'termos' }" :aria-current="tab === 'termos' ? 'page' : undefined">
          Termos de Uso
        </RouterLink>
      </nav>

      <p class="mt-4 rounded-xl bg-brand-gold/15 p-3 text-base">
        Versão provisória para o trabalho acadêmico. Os textos completos ainda precisam ser validados antes do uso comercial.
      </p>

      <article class="mt-6 space-y-6">
        <section v-for="(section, index) in sections" :key="section.title">
          <h2 class="font-display text-xl"><span class="mr-2 text-brand-gold-dark">{{ String(index + 1).padStart(2, "0") }}</span>{{ section.title }}</h2>
          <p v-for="paragraph in section.paragraphs" :key="paragraph" class="mt-2 text-base leading-relaxed text-brand-black/80">{{ paragraph }}</p>
        </section>
      </article>

      <RouterLink to="/cadastro" class="btn btn-secondary mt-8">Voltar ao cadastro</RouterLink>
    </div>
    <AppFooter />
  </main>
</template>
