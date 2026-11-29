<script setup lang="ts">
import { reactive, ref } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppFooter from "@/components/layout/AppFooter.vue";
import FormField from "@/components/common/FormField.vue";
import { fieldErrors } from "@/services/auth.service";
import { safeRedirect } from "@/router/guards";
import { useAuthStore } from "@/stores/auth.store";
import { errorMessage } from "@/utils/query";

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();

const form = reactive({ full_name: "", phone: "", email: "", password: "", confirm: "", accepted: false });
const errors = ref<Record<string, string>>({});
const formError = ref("");
const busy = ref(false);

// Mesmas regras do servidor (o servidor confere de novo): mínimo de 8, com letra e número.
function validate(): Record<string, string> {
  const e: Record<string, string> = {};
  if (form.full_name.trim().length < 2) e.full_name = "Informe seu nome completo.";
  const digits = form.phone.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) e.phone = "Informe o telefone com DDD.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = "Informe um e-mail válido.";
  if (form.password.length < 8) e.password = "A senha deve ter pelo menos 8 caracteres.";
  else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) e.password = "A senha deve ter letras e números.";
  if (form.confirm !== form.password) e.confirm = "As senhas não são iguais.";
  if (!form.accepted) e.accepted_terms = "É necessário aceitar os Termos de Uso e a Política de Privacidade.";
  return e;
}

async function submit() {
  if (busy.value) return;
  formError.value = "";
  errors.value = validate();
  if (Object.keys(errors.value).length) return;

  busy.value = true;
  try {
    await auth.register({
      full_name: form.full_name.trim(),
      phone: form.phone,
      email: form.email.trim(),
      password: form.password,
      accepted_terms: true,
    });
    await router.push(safeRedirect(route.query.redirect));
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
      <p class="text-sm font-bold uppercase tracking-widest text-brand-gold-dark">Vamos começar</p>
      <h1 class="mt-1 font-display text-4xl leading-tight">Crie sua conta.</h1>
      <p class="mt-2 text-base text-brand-black/70">Um cadastro para finalizar pedidos e acompanhar cada um deles.</p>

      <form class="mt-8 space-y-4" novalidate @submit.prevent="submit">
        <FormField id="reg-name" label="Nome completo" :error="errors.full_name">
          <input id="reg-name" v-model="form.full_name" class="field" autocomplete="name" required :aria-invalid="!!errors.full_name" />
        </FormField>
        <FormField id="reg-phone" label="Telefone (com DDD)" hint="Usado só para a loja falar com você sobre o pedido." :error="errors.phone">
          <input id="reg-phone" v-model="form.phone" class="field" type="tel" autocomplete="tel" inputmode="tel" placeholder="(86) 99999-0000" required :aria-invalid="!!errors.phone" />
        </FormField>
        <FormField id="reg-email" label="E-mail" :error="errors.email">
          <input id="reg-email" v-model="form.email" class="field" type="email" autocomplete="email" inputmode="email" required :aria-invalid="!!errors.email" />
        </FormField>
        <FormField id="reg-password" label="Senha" hint="Mínimo de 8 caracteres, com letras e números." :error="errors.password">
          <input id="reg-password" v-model="form.password" class="field" type="password" autocomplete="new-password" required :aria-invalid="!!errors.password" />
        </FormField>
        <FormField id="reg-confirm" label="Confirme a senha" :error="errors.confirm">
          <input id="reg-confirm" v-model="form.confirm" class="field" type="password" autocomplete="new-password" required :aria-invalid="!!errors.confirm" />
        </FormField>

        <div class="space-y-1.5">
          <label class="flex min-h-11 cursor-pointer items-start gap-3 text-base">
            <input v-model="form.accepted" type="checkbox" class="mt-1 size-5 shrink-0" :aria-invalid="!!errors.accepted_terms" required />
            <span>
              Li e aceito os
              <RouterLink to="/termos" target="_blank" class="font-semibold text-brand-gold-dark underline">Termos de Uso</RouterLink>
              e a
              <RouterLink to="/privacidade" target="_blank" class="font-semibold text-brand-gold-dark underline">Política de Privacidade</RouterLink>.
            </span>
          </label>
          <p v-if="errors.accepted_terms" role="alert" class="text-sm text-red-800">{{ errors.accepted_terms }}</p>
        </div>

        <p v-if="formError" role="alert" class="rounded-xl bg-red-50 p-3 text-base text-red-800">{{ formError }}</p>
        <button type="submit" class="btn btn-primary w-full" :disabled="busy">{{ busy ? "Criando conta…" : "Criar conta e continuar" }}</button>
      </form>

      <p class="mt-6 text-center">
        <RouterLink :to="{ path: '/entrar', query: route.query.redirect ? { redirect: String(route.query.redirect) } : {} }" class="inline-flex min-h-11 items-center text-base font-semibold text-brand-gold-dark underline-offset-4 hover:underline">
          Já tenho uma conta
        </RouterLink>
      </p>
    </div>
    <AppFooter />
  </main>
</template>
