import { createRouter, createWebHistory, type RouteRecordRaw } from "vue-router";
import { catalogRoutes } from "./catalog.routes";
import { installGuards } from "./guards";

// Catálogo: rotas públicas ficam na raiz; as de administração entram dentro do painel (/admin/...)
// para dividirem o menu e a mesma proteção de administradora.
const publicCatalogRoutes = catalogRoutes.filter((r) => !r.path.startsWith("/admin"));
const adminCatalogRoutes: RouteRecordRaw[] = catalogRoutes
  .filter((r) => r.path.startsWith("/admin"))
  .map((r) => ({ ...r, path: r.path.slice("/admin/".length), meta: { ...r.meta, styled: true } }) as RouteRecordRaw);

const authRoutes: RouteRecordRaw[] = [
  { path: "/entrar", name: "login", component: () => import("@/views/auth/LoginView.vue"), meta: { guestOnly: true } },
  { path: "/cadastro", name: "register", component: () => import("@/views/auth/RegisterView.vue"), meta: { guestOnly: true } },
  { path: "/esqueci-senha", name: "forgot-password", component: () => import("@/views/auth/ForgotPasswordView.vue") },
  { path: "/redefinir-senha", name: "reset-password", component: () => import("@/views/auth/ResetPasswordView.vue") },
];

// "/privacidade" e "/termos" são os endereços usados no rodapé; "/privacidade-e-termos" é o oficial (GUIA_CENTRAL 6).
const legalRoutes: RouteRecordRaw[] = [
  { path: "/privacidade-e-termos", name: "legal", component: () => import("@/views/public/PrivacyTermsView.vue") },
  { path: "/privacidade", redirect: { path: "/privacidade-e-termos", query: { aba: "privacidade" } } },
  { path: "/termos", redirect: { path: "/privacidade-e-termos", query: { aba: "termos" } } },
];

const purchaseRoutes: RouteRecordRaw[] = [
  { path: "/carrinho", name: "cart", component: () => import("@/views/customer/CartView.vue") },
  { path: "/finalizar-pedido", name: "checkout", component: () => import("@/views/customer/CheckoutView.vue"), meta: { requiresAuth: true } },
  { path: "/pedido-confirmado", name: "order-confirmation", component: () => import("@/views/customer/OrderConfirmationView.vue"), meta: { requiresAuth: true } },
  { path: "/meus-pedidos/:id?", name: "my-orders", component: () => import("@/views/customer/CustomerOrders.vue"), meta: { requiresAuth: true } },
];

const adminRoutes: RouteRecordRaw = {
  path: "/admin",
  component: () => import("@/views/admin/AdminLayout.vue"),
  meta: { requiresAdmin: true },
  children: [
    { path: "", redirect: "/admin/pedidos" },
    { path: "pedidos", component: () => import("@/views/admin/AdminOrders.vue") },
    { path: "pedidos/:id", component: () => import("@/views/admin/AdminOrderDetail.vue") },
    { path: "clientes", component: () => import("@/views/admin/AdminCustomers.vue") },
    { path: "clientes/:id", component: () => import("@/views/admin/AdminCustomers.vue") },
    { path: "relatorios", component: () => import("@/views/admin/AdminReports.vue") },
    ...adminCatalogRoutes,
  ],
};

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
  routes: [
    ...publicCatalogRoutes,
    ...authRoutes,
    ...legalRoutes,
    ...purchaseRoutes,
    adminRoutes,
    { path: "/:pathMatch(.*)*", name: "not-found", component: () => import("@/views/public/NotFoundView.vue") },
  ],
});

installGuards(router);

export default router;
