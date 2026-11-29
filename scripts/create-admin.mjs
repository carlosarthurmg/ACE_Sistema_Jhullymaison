// Cria (ou promove) a conta da administradora. RN19, D14.
// Contas admin NUNCA nascem do cadastro público: só por este script, com a senha vinda do .env.
//
// Uso (Node 20.6+):
//   1. No .env, preencha ADMIN_EMAIL e ADMIN_PASSWORD (e opcionalmente ADMIN_FULL_NAME, ADMIN_PHONE).
//   2. node --env-file=.env scripts/create-admin.mjs
//   3. APAGUE ADMIN_PASSWORD do .env depois de usar.
//
// A senha nunca é impressa. Se a conta já existir, o script só garante o perfil "admin"
// (não troca a senha: use "Esqueci minha senha" ou o painel do Supabase para isso).
import { createClient } from "@supabase/supabase-js";

const need = (name) => {
  const value = process.env[name];
  if (!value) {
    console.error(`Falta a variável ${name} no .env.`);
    process.exit(1);
  }
  return value;
};

const url = need("SUPABASE_URL");
const serviceKey = need("SUPABASE_SERVICE_ROLE_KEY");
const email = need("ADMIN_EMAIL").trim().toLowerCase();
const password = need("ADMIN_PASSWORD");
const fullName = (process.env.ADMIN_FULL_NAME || "Administradora Jhullymaison").trim();
const phone = (process.env.ADMIN_PHONE || "86988627504").replace(/\D/g, "");

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("ADMIN_EMAIL não parece um e-mail válido.");
  process.exit(1);
}
if (password.length < 12 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
  console.error("ADMIN_PASSWORD precisa ter pelo menos 12 caracteres, com letras e números.");
  process.exit(1);
}

const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

let userId;
const created = await db.auth.admin.createUser({ email, password, email_confirm: true });
if (!created.error) {
  userId = created.data.user.id;
  console.log("Conta criada no Supabase Auth.");
} else if (created.error.code === "email_exists" || created.error.status === 422) {
  // Conta já existe: procura o id (a lista é pequena neste projeto).
  for (let page = 1; page <= 20 && !userId; page++) {
    const list = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (list.error) break;
    userId = list.data.users.find((u) => u.email?.toLowerCase() === email)?.id;
    if (list.data.users.length < 200) break;
  }
  if (!userId) {
    console.error("A conta existe, mas não foi possível localizá-la. Confira no painel do Supabase.");
    process.exit(1);
  }
  console.log("A conta já existia; a senha NÃO foi alterada.");
} else {
  console.error("Não foi possível criar a conta:", created.error.code ?? created.error.name);
  process.exit(1);
}

const profile = await db.from("profiles").upsert(
  {
    id: userId,
    full_name: fullName,
    phone,
    role: "admin",
    accepted_terms_at: new Date().toISOString(),
    accepted_terms_version: "admin-script",
  },
  { onConflict: "id" },
);
if (profile.error) {
  console.error("Não foi possível gravar o perfil de administradora:", profile.error.code ?? profile.error.name);
  process.exit(1);
}
console.log(`Perfil de administradora pronto para ${email}.`);
console.log("Agora APAGUE a linha ADMIN_PASSWORD do .env.");
