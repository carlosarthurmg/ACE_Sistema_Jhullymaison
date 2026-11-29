<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { RouterLink, useRoute } from "vue-router";
import AppFooter from "@/components/layout/AppFooter.vue";
import FormField from "@/components/common/FormField.vue";
import { confirmPasswordReset, fieldErrors } from "@/services/auth.service";
import { errorMessage } from "@/utils/query";

const route = useRoute();
// O link do e-mail traz ?token_hash=... (GUIA_CENTRAL 5.1).
const tokenHash = computed(() => (typeof route.query.token_hash === "string" ? route.query.token_hash : ""));

const form = reactive({ password: "", confirm: "" });
const errors = ref<Record<string, string>>({});
const formError = ref("");
const done = ref("");
const busy = ref(false);

async function submit() {
  if (busy.value) return;
  formError.value = "";
  errors.value = {};
  if (form.password.length < 8) errors.value.password = "A senha deve ter pelo menos 8 caracteres.";
  else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) errors.value.password = "A senha deve ter letras e números.";
  if (form.confirm !== form.password) errors.value.confirm = "As senhas não são iguais.";
  if (Object.keys(errors.value).length) return;

  busy.value = true;
  try {
    done.value = await confirmPasswordReset(tokenHash.value, form.password);
    form.password = "";
    form.confirm = "";
  } catch (e) {
    errors.value = fieldErrors(e);
    formError.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <main class="bg-brand-cream text-brand-black">
    <div class="mx-auto max-w-md px-4 pb-6 pt-10">
      <p class="text-sm font-bold uppercase tracking-widest text-brand-gold-dark">Novo começo</p>
      <h1 class="mt-1 font-display text-4xl leading-tight">Defina sua nova senha.</h1>

      <div v-if="!tokenHash" role="alert" class="mt-8 rounded-xl bg-red-50 p-4 text-base text-red-800">
        Este link está incompleto. Peça um novo link de recuperação.
        <RouterLink to="/esqueci-senha" class="mt-2 block font-semibold underline">Solicitar outro link</RouterLink>
      </div>

      <div v-else-if="done" role="status" class="mt-8 rounded-xl bg-green-50 p-4 text-base text-green-900">
        {{ done }}
        <RouterLink to="/entrar" class="btn btn-primary mt-4 w-full">Ir para o login</RouterLink>
      </div>

      <form v-else class="mt-8 space-y-4" novalidate @submit.prevent="submit">
        <FormField id="reset-password" label="Nova senha" hint="Mínimo de 8 caracteres, com letras e números." :error="errors.password">
          <input id="reset-password" v-model="form.password" class="field" type="password" autocomplete="new-password" required :aria-invalid="!!errors.password" />
        </FormField>
        <FormField id="reset-confirm" label="Confirme a nova senha" :error="errors.confirm">
          <input id="reset-confirm" v-model="form.confirm" class="field" type="password" autocomplete="new-password" required :aria-invalid="!!errors.confirm" />
        </FormField>
        <p v-if="formError" role="alert" class="rounded-xl bg-red-50 p-3 text-base text-red-800">
          {{ formError }}
          <RouterLink to="/esqueci-senha" class="font-semibold underline">Solicitar outro link</RouterLink>
        </p>
        <button type="submit" class="btn btn-primary w-full" :disabled="busy">{{ busy ? "Salvando…" : "Salvar nova senha" }}</button>
        <p class="text-base text-brand-black/70">O link só pode ser usado uma vez. Se expirou, solicite um novo.</p>
      </form>
    </div>
    <AppFooter />
  </main>
</template>
