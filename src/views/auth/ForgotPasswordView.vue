<script setup lang="ts">
import { ref } from "vue";
import { RouterLink } from "vue-router";
import AppFooter from "@/components/layout/AppFooter.vue";
import FormField from "@/components/common/FormField.vue";
import { requestPasswordReset } from "@/services/auth.service";
import { errorMessage } from "@/utils/query";

const email = ref("");
const error = ref("");
const sentMessage = ref("");
const busy = ref(false);

async function submit() {
  if (busy.value) return;
  error.value = "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) {
    error.value = "Informe um e-mail válido.";
    return;
  }
  busy.value = true;
  try {
    // A mensagem vem do servidor e é a mesma exista ou não uma conta com este e-mail (RN21).
    sentMessage.value = await requestPasswordReset(email.value.trim());
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <main class="bg-brand-cream text-brand-black">
    <div class="mx-auto max-w-md px-4 pb-6 pt-10">
      <p class="text-sm font-bold uppercase tracking-widest text-brand-gold-dark">Recuperar acesso</p>
      <h1 class="mt-1 font-display text-4xl leading-tight">Vamos recuperar sua senha.</h1>
      <p class="mt-2 text-base text-brand-black/70">Informe seu e-mail para receber o link de redefinição.</p>

      <form class="mt-8 space-y-4" novalidate @submit.prevent="submit">
        <FormField id="forgot-email" label="E-mail" :error="error">
          <input id="forgot-email" v-model="email" class="field" type="email" autocomplete="email" inputmode="email" required :aria-invalid="!!error" />
        </FormField>
        <button type="submit" class="btn btn-primary w-full" :disabled="busy">{{ busy ? "Enviando…" : "Enviar link de recuperação" }}</button>
      </form>

      <p v-if="sentMessage" role="status" class="mt-6 rounded-xl bg-green-50 p-4 text-base text-green-900">{{ sentMessage }}</p>

      <p class="mt-6 text-center">
        <RouterLink to="/entrar" class="inline-flex min-h-11 items-center text-base font-semibold text-brand-gold-dark underline-offset-4 hover:underline">Voltar ao login</RouterLink>
      </p>
    </div>
    <AppFooter />
  </main>
</template>
