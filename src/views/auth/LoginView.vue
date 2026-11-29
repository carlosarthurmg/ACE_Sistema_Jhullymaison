<script setup lang="ts">
import { reactive, ref } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import AppFooter from "@/components/layout/AppFooter.vue";
import FormField from "@/components/common/FormField.vue";
import { ApiError } from "@/services/api-client";
import { fieldErrors } from "@/services/auth.service";
import { safeRedirect } from "@/router/guards";
import { useAuthStore } from "@/stores/auth.store";
import { errorMessage } from "@/utils/query";

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();

const form = reactive({ email: "", password: "" });
const errors = ref<Record<string, string>>({});
const formError = ref("");
const busy = ref(false);

async function submit() {
  if (busy.value) return;
  errors.value = {};
  formError.value = "";
  if (!form.email.trim()) errors.value.email = "Informe o e-mail.";
  if (!form.password) errors.value.password = "Informe a senha.";
  if (Object.keys(errors.value).length) return;

  busy.value = true;
  try {
    await auth.login(form.email.trim(), form.password);
    // Quem é administradora vai direto ao painel, se não veio de outra página.
    const fallback = auth.isAdmin ? "/admin" : "/";
    await router.push(safeRedirect(route.query.redirect, fallback));
  } catch (e) {
    errors.value = fieldErrors(e);
    formError.value = e instanceof ApiError ? e.message : errorMessage(e);
    form.password = "";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <main class="bg-brand-cream text-brand-black">
    <div class="mx-auto max-w-md px-4 pb-6 pt-10">
      <p class="text-sm font-bold uppercase tracking-widest text-brand-gold-dark">Bem-vindo de volta</p>
      <h1 class="mt-1 font-display text-4xl leading-tight">O seu próximo gesto de carinho.</h1>
      <p class="mt-2 text-base text-brand-black/70">Entre para continuar seu pedido. Seus itens continuam no carrinho.</p>

      <form class="mt-8 space-y-4" novalidate @submit.prevent="submit">
        <FormField id="login-email" label="E-mail" :error="errors.email">
          <input id="login-email" v-model="form.email" class="field" type="email" autocomplete="email" inputmode="email" required :aria-invalid="!!errors.email" />
        </FormField>
        <FormField id="login-password" label="Senha" :error="errors.password">
          <input id="login-password" v-model="form.password" class="field" type="password" autocomplete="current-password" required :aria-invalid="!!errors.password" />
        </FormField>
        <p class="text-right">
          <RouterLink to="/esqueci-senha" class="inline-flex min-h-11 items-center text-base font-semibold text-brand-gold-dark underline-offset-4 hover:underline">
            Esqueci minha senha
          </RouterLink>
        </p>
        <p v-if="formError" role="alert" class="rounded-xl bg-red-50 p-3 text-base text-red-800">{{ formError }}</p>
        <button type="submit" class="btn btn-primary w-full" :disabled="busy">{{ busy ? "Entrando…" : "Entrar e continuar" }}</button>
      </form>

      <div class="mt-8 border-t border-brand-black/15 pt-6 text-center">
        <p class="text-base text-brand-black/70">Primeira vez por aqui?</p>
        <RouterLink :to="{ path: '/cadastro', query: route.query.redirect ? { redirect: String(route.query.redirect) } : {} }" class="btn btn-secondary mt-2 w-full">
          Criar minha conta
        </RouterLink>
      </div>
    </div>
    <AppFooter />
  </main>
</template>
